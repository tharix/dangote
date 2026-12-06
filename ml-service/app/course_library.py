"""Local, searchable index of instructor-provided course documents."""

from __future__ import annotations

import argparse
from html.parser import HTMLParser
import os
from pathlib import Path
import posixpath
import re
import sqlite3
import tempfile
import zipfile
from typing import Dict, Iterator, List, Optional, Sequence, Tuple, Union
import xml.etree.ElementTree as ET

from pypdf import PdfReader
from pypdf.errors import PdfReadError

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".pptm", ".xlsx", ".html", ".htm"}
MAX_FILE_BYTES = 100 * 1024 * 1024
MAX_DOCUMENT_CHARS = 2_000_000
MAX_ARCHIVE_MEMBER_BYTES = MAX_DOCUMENT_CHARS * 8
MAX_CHUNKS_PER_FILE = 1000
CHUNK_SIZE = 1100
CHUNK_OVERLAP = 120
MAX_SEARCH_EXCERPT = 800
_WORD_RE = re.compile(r"[^\W_]{2,}", re.UNICODE)
_CATALOG_NAME_RE = re.compile(r"\b(?:cat|catalog|lst|cover)\b", re.IGNORECASE)
_STOP_WORDS = {
    "about", "after", "also", "and", "are", "basic", "from", "how", "into",
    "lesson", "learning", "the", "their", "this", "what", "when", "with",
}


def _xml_text(data: bytes, tag_suffix: str) -> List[str]:
    root = ET.fromstring(data)
    parts: List[str] = []
    for node in root.iter():
        if not node.tag.endswith(tag_suffix):
            continue
        text = "".join(node.itertext()).strip()
        if text:
            parts.append(text)
    return parts


def _read_archive_member(archive: zipfile.ZipFile, name: str) -> bytes:
    member = archive.getinfo(name)
    if member.file_size > MAX_ARCHIVE_MEMBER_BYTES:
        raise ValueError("document XML member exceeds the extraction limit")
    return archive.read(name)


def _read_docx(path: Path) -> List[Tuple[str, str]]:
    with zipfile.ZipFile(path) as archive:
        root = ET.fromstring(_read_archive_member(archive, "word/document.xml"))
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    segments: List[Tuple[str, str]] = []
    section = "document"
    paragraph_number = 0
    body = root.find("./w:body", ns)
    if body is None:
        return segments
    for paragraph in body.findall(".//w:p", ns):
        paragraph_number += 1
        text = "".join(node.text or "" for node in paragraph.findall(".//w:t", ns)).strip()
        if not text:
            continue
        style = paragraph.find("./w:pPr/w:pStyle", ns)
        style_value = style.get(f"{{{ns['w']}}}val", "") if style is not None else ""
        if style_value.casefold().startswith("heading"):
            section = text[:180]
        segments.append((f"section {section}, paragraph {paragraph_number}", text))
    return segments


def _read_pptx(path: Path) -> List[Tuple[str, str]]:
    with zipfile.ZipFile(path) as archive:
        archive_names = set(archive.namelist())
        slide_names = []
        if "ppt/presentation.xml" in archive_names and "ppt/_rels/presentation.xml.rels" in archive_names:
            presentation = ET.fromstring(_read_archive_member(archive, "ppt/presentation.xml"))
            relationships = ET.fromstring(_read_archive_member(archive, "ppt/_rels/presentation.xml.rels"))
            relation_ns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
            target_by_id = {
                rel.get("Id"): rel.get("Target", "")
                for rel in relationships
            }
            for slide in presentation.iter():
                if slide.tag.endswith("}sldId"):
                    target = target_by_id.get(slide.get(relation_ns), "")
                    if target:
                        slide_path = posixpath.normpath(posixpath.join("ppt", target.lstrip("/")))
                        if slide_path in archive_names:
                            slide_names.append(slide_path)
        if not slide_names:
            slide_names = sorted(
                (name for name in archive_names
                 if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)),
                key=lambda name: int(re.search(r"slide(\d+)\.xml$", name).group(1)),
            )
        segments = []
        for slide_number, name in enumerate(slide_names, start=1):
            text = " ".join(_xml_text(_read_archive_member(archive, name), "}t"))
            if text:
                segments.append((f"slide {slide_number}", text))
    return segments


def _read_xlsx(path: Path) -> List[Tuple[str, str]]:
    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names:
            shared_root = ET.fromstring(_read_archive_member(archive, "xl/sharedStrings.xml"))
            shared_strings = [
                "".join(node.itertext())
                for node in shared_root
            ]

        sheet_names: Dict[str, str] = {}
        if "xl/workbook.xml" in names and "xl/_rels/workbook.xml.rels" in names:
            workbook = ET.fromstring(_read_archive_member(archive, "xl/workbook.xml"))
            relationships = ET.fromstring(_read_archive_member(archive, "xl/_rels/workbook.xml.rels"))
            relation_ns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
            target_by_id = {
                rel.get("Id"): rel.get("Target", "")
                for rel in relationships
            }
            for sheet in workbook.iter():
                if sheet.tag.endswith("}sheet"):
                    relation_id = sheet.get(relation_ns)
                    target = target_by_id.get(relation_id, "")
                    if target:
                        sheet_path = posixpath.normpath(posixpath.join("xl", target.lstrip("/")))
                        sheet_names[sheet_path] = sheet.get("name", "Sheet")

        segments = []
        for name in sorted(
            entry for entry in names
            if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", entry)
        ):
            sheet_name = sheet_names.get(name, Path(name).stem)
            root = ET.fromstring(_read_archive_member(archive, name))
            for row_index, row in enumerate(
                (node for node in root.iter() if node.tag.endswith("}row")),
                start=1,
            ):
                row_number = row.get("r", str(row_index))
                values = []
                for cell in row:
                    if not cell.tag.endswith("}c"):
                        continue
                    reference = cell.get("r", "")
                    value_node = next(
                        (node for node in cell if node.tag.endswith("}v")),
                        None,
                    )
                    inline_text = " ".join(
                        node.text or ""
                        for node in cell.iter()
                        if node.tag.endswith("}t")
                    )
                    value = inline_text
                    if value_node is not None and value_node.text is not None:
                        value = value_node.text
                        if cell.get("t") == "s":
                            try:
                                value = shared_strings[int(value)]
                            except (ValueError, IndexError):
                                pass
                    if value:
                        values.append(f"{reference}={value}")
                if values:
                    segments.append((f"sheet {sheet_name}, row {row_number}", " | ".join(values)))
    return segments


class _TextOnlyHTML(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._ignored_depth = 0
        self.parts: List[str] = []

    def handle_starttag(self, tag: str, attrs: Sequence[Tuple[str, Optional[str]]]) -> None:
        if tag.casefold() in {"script", "style", "noscript"}:
            self._ignored_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.casefold() in {"script", "style", "noscript"} and self._ignored_depth:
            self._ignored_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self._ignored_depth and data.strip():
            self.parts.append(data.strip())


def _read_html(path: Path) -> List[Tuple[str, str]]:
    parser = _TextOnlyHTML()
    parser.feed(path.read_text(encoding="utf-8", errors="replace"))
    return [("page", " ".join(parser.parts))] if parser.parts else []


def _read_pdf(path: Path) -> List[Tuple[str, str]]:
    reader = PdfReader(str(path), strict=False)
    if reader.is_encrypted:
        raise ValueError("encrypted PDF is not indexed")
    segments = []
    for page_number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        if text.strip():
            segments.append((f"page {page_number}", text))
    return segments


def _read_segments(path: Path) -> List[Tuple[str, str]]:
    extension = path.suffix.casefold()
    if extension == ".pdf":
        return _read_pdf(path)
    if extension == ".docx":
        return _read_docx(path)
    if extension in {".pptx", ".pptm"}:
        return _read_pptx(path)
    if extension == ".xlsx":
        return _read_xlsx(path)
    if extension in {".html", ".htm"}:
        return _read_html(path)
    raise ValueError(f"unsupported document type: {extension}")


def _split_text(text: str) -> Iterator[str]:
    normalized = " ".join(text.split())
    if not normalized:
        return
    if len(normalized) > MAX_DOCUMENT_CHARS:
        normalized = normalized[:MAX_DOCUMENT_CHARS]
    start = 0
    while start < len(normalized):
        end = min(start + CHUNK_SIZE, len(normalized))
        if end < len(normalized):
            boundary = normalized.rfind(" ", start, end)
            if boundary > start + CHUNK_SIZE // 2:
                end = boundary
        chunk = normalized[start:end].strip()
        if chunk:
            yield chunk
        if end >= len(normalized):
            break
        start = max(start + 1, end - CHUNK_OVERLAP)


def _document_chunks(path: Path, relative_path: str) -> Iterator[Tuple[str, str, str, str]]:
    if path.stat().st_size > MAX_FILE_BYTES:
        raise ValueError(f"document exceeds {MAX_FILE_BYTES // (1024 * 1024)} MB limit")
    segments = _read_segments(path)
    title = path.name
    chunk_count = 0
    for locator, text in segments:
        for chunk in _split_text(text):
            chunk_count += 1
            if chunk_count > MAX_CHUNKS_PER_FILE:
                return
            yield title, relative_path, locator, chunk


def _within_root(path: Path, root: Path) -> bool:
    try:
        return os.path.commonpath([str(path), str(root)]) == str(root)
    except ValueError:
        return False


def _iter_documents(source_dir: Path) -> Iterator[Path]:
    root = source_dir.resolve(strict=True)
    seen_directories = set()
    for current, directories, filenames in os.walk(source_dir, followlinks=True):
        current_path = Path(current)
        try:
            resolved_current = current_path.resolve(strict=True)
        except OSError:
            directories[:] = []
            continue
        if not _within_root(resolved_current, root) or resolved_current in seen_directories:
            directories[:] = []
            continue
        seen_directories.add(resolved_current)
        safe_directories = []
        for name in directories:
            candidate = current_path / name
            try:
                resolved = candidate.resolve(strict=True)
            except OSError:
                continue
            if _within_root(resolved, root) and resolved not in seen_directories:
                safe_directories.append(name)
        directories[:] = safe_directories
        for name in filenames:
            candidate = current_path / name
            if candidate.suffix.casefold() not in SUPPORTED_EXTENSIONS:
                continue
            try:
                resolved = candidate.resolve(strict=True)
            except OSError:
                continue
            if _within_root(resolved, root) and resolved.is_file():
                yield candidate


def build_course_index(
    source_dirs: Union[Path, Sequence[Path]],
    index_path: Path,
) -> Dict[str, int]:
    if isinstance(source_dirs, (str, os.PathLike)):
        source_dirs = [Path(source_dirs)]
    roots = [Path(source_dir).resolve(strict=True) for source_dir in source_dirs]
    if not roots or any(not root.is_dir() for root in roots):
        raise ValueError("provide at least one valid course source directory")
    root_names = [root.name for root in roots]
    if len(set(root_names)) != len(root_names):
        raise ValueError("course source directories must have unique folder names")
    index_path = index_path.resolve()
    index_path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{index_path.name}.",
        suffix=".building",
        dir=str(index_path.parent),
    )
    os.close(descriptor)
    indexed_documents = 0
    chunk_count = 0
    processed_documents = 0
    failed_documents = 0
    empty_documents = 0

    try:
        connection = sqlite3.connect(temporary_name)
        try:
            connection.execute(
                "CREATE VIRTUAL TABLE source_chunks USING "
                "fts5(title, path UNINDEXED, locator UNINDEXED, content)"
            )
            for source_root in roots:
                for path in _iter_documents(source_root):
                    processed_documents += 1
                    relative_path = (
                        Path(source_root.name) /
                        path.resolve().relative_to(source_root)
                    ).as_posix()
                    try:
                        chunks = list(_document_chunks(path, relative_path))
                        if not chunks:
                            empty_documents += 1
                        else:
                            connection.executemany(
                                "INSERT INTO source_chunks (title, path, locator, content) "
                                "VALUES (?, ?, ?, ?)",
                                chunks,
                            )
                            indexed_documents += 1
                            chunk_count += len(chunks)
                    except (OSError, ValueError, zipfile.BadZipFile, ET.ParseError, KeyError, PdfReadError) as error:
                        failed_documents += 1
                        print(f"Skipped {relative_path}: {type(error).__name__}: {error}")
                    if processed_documents % 25 == 0:
                        print(
                            f"Processed {processed_documents} readable-document candidates; "
                            f"indexed {indexed_documents} so far.",
                            flush=True,
                        )
            connection.execute("PRAGMA user_version = 1")
            connection.commit()
        finally:
            connection.close()

        if indexed_documents == 0:
            raise RuntimeError("no readable course documents were indexed")
        os.replace(temporary_name, index_path)
    except Exception:
        if os.path.exists(temporary_name):
            os.remove(temporary_name)
        raise

    return {
        "documents": indexed_documents,
        "chunks": chunk_count,
        "failed": failed_documents,
        "empty": empty_documents,
    }


def search_course_index(index_path: Path, query: str, limit: int = 5) -> List[Dict[str, str]]:
    if not index_path.is_file():
        raise FileNotFoundError(f"course index not found: {index_path}")
    terms = [
        term.casefold()
        for term in _WORD_RE.findall(query)
        if term.casefold() not in _STOP_WORDS
    ]
    terms = list(dict.fromkeys(terms))
    if not terms:
        return []
    match_query = " OR ".join(f'"{term.replace(chr(34), chr(34) * 2)}"' for term in terms)
    connection = sqlite3.connect(f"{index_path.resolve().as_uri()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    requested_limit = max(1, min(limit, 8))
    try:
        rows = connection.execute(
            "SELECT title, path, locator, content "
            "FROM source_chunks WHERE source_chunks MATCH ? "
            "ORDER BY bm25(source_chunks), path LIMIT ?",
            (match_query, min(requested_limit * 4, 40)),
        ).fetchall()
    finally:
        connection.close()
    results = []
    seen_chunks = set()
    for row in rows:
        if _CATALOG_NAME_RE.search(Path(row["title"]).stem):
            continue
        identity = row["content"].casefold()
        if identity in seen_chunks:
            continue
        seen_chunks.add(identity)
        results.append({
            "title": row["title"],
            "path": row["path"],
            "locator": row["locator"],
            "content": row["content"][:MAX_SEARCH_EXCERPT],
        })
        if len(results) >= requested_limit:
            break
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a local search index for course documents.")
    parser.add_argument("--source-dir", required=True, action="append", type=Path)
    parser.add_argument("--index-path", required=True, type=Path)
    arguments = parser.parse_args()
    result = build_course_index(arguments.source_dir, arguments.index_path)
    print(
        "Course index built: "
        f"{result['documents']} documents, {result['chunks']} searchable passages, "
        f"{result['failed']} failed documents, {result['empty']} documents without extractable text."
    )


if __name__ == "__main__":
    main()
