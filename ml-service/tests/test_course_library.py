import tempfile
import unittest
import zipfile
from pathlib import Path

from app.course_library import build_course_index, search_course_index


class CourseLibraryTests(unittest.TestCase):
    def test_builds_searchable_index_with_file_and_section_citations(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            source_dir.mkdir()
            docx_path = source_dir / "DA-SC-ELMA 1.1.2 M.docx"
            document_xml = """\
            <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
              <w:body>
                <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Motor starter circuits</w:t></w:r></w:p>
                <w:p><w:r><w:t>A contactor controls the simulated motor circuit.</w:t></w:r></w:p>
              </w:body>
            </w:document>
            """
            with zipfile.ZipFile(docx_path, "w") as archive:
                archive.writestr("word/document.xml", document_xml)

            index_path = root / "index.sqlite"
            result = build_course_index(source_dir, index_path)
            matches = search_course_index(index_path, "motor starter circuit", limit=3)

        self.assertEqual(result["documents"], 1)
        self.assertEqual(result["failed"], 0)
        self.assertTrue(matches)
        self.assertEqual(matches[0]["title"], "DA-SC-ELMA 1.1.2 M.docx")
        self.assertEqual(matches[0]["path"], "course/DA-SC-ELMA 1.1.2 M.docx")
        self.assertIn("Motor starter circuits", matches[0]["locator"])
        self.assertTrue(any("contactor" in match["content"] for match in matches))

    def test_indexes_html_text_without_script_content(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            source_dir.mkdir()
            (source_dir / "lesson.html").write_text(
                "<h1>Testing circuits</h1><script>hidden secret words</script>"
                "<p>Use a documented classroom test record.</p>",
                encoding="utf-8",
            )
            index_path = root / "index.sqlite"
            build_course_index(source_dir, index_path)
            matches = search_course_index(index_path, "classroom test record")

        self.assertEqual(len(matches), 1)
        self.assertIn("documented classroom test record", matches[0]["content"])
        self.assertNotIn("hidden secret", matches[0]["content"])

    def test_search_returns_no_results_for_unmatched_topic(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            source_dir.mkdir()
            (source_dir / "lesson.html").write_text(
                "<p>Electrical installation planning basics.</p>",
                encoding="utf-8",
            )
            index_path = root / "index.sqlite"
            build_course_index(source_dir, index_path)

            matches = search_course_index(index_path, "volcanic geology")

        self.assertEqual(matches, [])

    def test_search_collapses_duplicate_passages_from_copied_course_files(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            for folder in ("module-a", "module-b"):
                directory = source_dir / folder
                directory.mkdir(parents=True)
                (directory / f"lesson-{folder}.html").write_text(
                    "<p>Electrical motor starter learning reference.</p>",
                    encoding="utf-8",
                )
            index_path = root / "index.sqlite"
            build_course_index(source_dir, index_path)

            matches = search_course_index(index_path, "motor starter reference", limit=3)

        self.assertEqual(len(matches), 1)

    def test_search_omits_catalog_documents_as_learning_sources(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            source_dir.mkdir()
            (source_dir / "DA-SC-ELIN LST.html").write_text(
                "<p>Electrical installation safety hazards.</p>",
                encoding="utf-8",
            )
            (source_dir / "DA-SC-ELIN 1.1.2 LS.html").write_text(
                "<p>Electrical installation safety hazards and controls.</p>",
                encoding="utf-8",
            )
            index_path = root / "index.sqlite"
            build_course_index(source_dir, index_path)

            matches = search_course_index(index_path, "electrical installation safety hazards", limit=3)

        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["title"], "DA-SC-ELIN 1.1.2 LS.html")

    def test_build_combines_multiple_folders_and_keeps_source_roots_in_citations(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            first_root = root / "DA_adv"
            second_root = root / "e_&_e-notes"
            first_root.mkdir()
            second_root.mkdir()
            (first_root / "installation.html").write_text(
                "<p>Electrical installation conductor selection lesson.</p>",
                encoding="utf-8",
            )
            (second_root / "motor.pdf.html").write_text(
                "<p>Electrical motor bearing condition notes.</p>",
                encoding="utf-8",
            )
            index_path = root / "combined.sqlite"
            build_course_index([first_root, second_root], index_path)

            installation = search_course_index(index_path, "conductor selection", limit=1)
            motor = search_course_index(index_path, "motor bearing condition", limit=1)

        self.assertEqual(installation[0]["path"], "DA_adv/installation.html")
        self.assertEqual(motor[0]["path"], "e_&_e-notes/motor.pdf.html")


if __name__ == "__main__":
    unittest.main()
