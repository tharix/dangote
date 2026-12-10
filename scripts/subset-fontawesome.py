"""Subset the vendored Font Awesome CSS/fonts to icons actually used.

Scans shipped sources (index.html, styles.css, core.js, js/*.js,
supabase-config.js) plus tests/browser-test.html for fa-* classes, prunes
fontawesome.min.css to the matching rules, and subsets the solid/regular
woff2 fonts to the used codepoints. Re-run after adding new icons.
Requires: pip install fonttools brotli
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
CSS_PATH = ROOT / "assets" / "vendor" / "fontawesome" / "fontawesome.min.css"
FONT_PATHS = {
    "solid": ROOT / "assets" / "vendor" / "webfonts" / "fa-solid-900.woff2",
    "regular": ROOT / "assets" / "vendor" / "webfonts" / "fa-regular-400.woff2",
}
STYLE_TOKENS = {"fa-solid", "fa-regular", "fa-brands"}
STYLE_ALIASES = {
    "fa-solid": "solid",
    "fas": "solid",
    "fa-regular": "regular",
    "far": "regular",
    "fa-brands": "brands",
    "fab": "brands",
}
BASE_SELECTORS = {".fa", ".fas", ".far", ".fab", ".fa-solid", ".fa-regular", ".fa-brands"}


def scan_sources() -> str:
    files = [ROOT / "index.html", ROOT / "styles.css", ROOT / "core.js", ROOT / "supabase-config.js"]
    files += sorted((ROOT / "js").glob("*.js"))
    files.append(ROOT / "tests" / "browser-test.html")
    return "\n".join(path.read_text(encoding="utf-8", errors="replace") for path in files if path.exists())


def collect_used_icons(text: str) -> dict[str, set[str]]:
    paired: dict[str, set[str]] = {"solid": set(), "regular": set(), "brands": set()}
    for style_token, icon in re.findall(r"\b(fa-solid|fa-regular|fa-brands|fas|far|fab)\s+(fa-[a-z0-9-]+)", text):
        paired[STYLE_ALIASES[style_token]].add(icon)
    all_tokens = set(re.findall(r"\bfa-[a-z0-9]+(?:-[a-z0-9]+)*", text))
    paired_icons = set().union(*paired.values()) if paired else set()
    bare = all_tokens - paired_icons - STYLE_TOKENS
    paired["solid"] |= bare
    paired["regular"] |= bare
    return paired


def split_rules(css: str) -> list[tuple[str, str]]:
    rules: list[tuple[str, str]] = []
    start = 0
    index = 0
    length = len(css)
    while index < length:
        open_brace = css.find("{", index)
        if open_brace == -1:
            break
        depth = 1
        cursor = open_brace + 1
        while cursor < length and depth:
            if css[cursor] == "{":
                depth += 1
            elif css[cursor] == "}":
                depth -= 1
            cursor += 1
        prelude = re.sub(r"/\*.*?\*/", "", css[start:open_brace], flags=re.S).strip()
        rules.append((prelude, css[start:cursor]))
        start = cursor
        index = cursor
    return rules


def main() -> int:
    text = scan_sources()
    used = collect_used_icons(text)
    all_tokens = set(re.findall(r"\bfa-[a-z0-9]+(?:-[a-z0-9]+)*", text))
    if not (used["solid"] or used["regular"]):
        print("No Font Awesome icons found in scanned sources; refusing to subset.", file=sys.stderr)
        return 1

    css = CSS_PATH.read_text(encoding="utf-8")
    rules = split_rules(css)

    codepoints: dict[str, int] = {}
    for prelude, full in rules:
        match = re.search(r'content\s*:\s*"\\([0-9a-fA-F]+)"', full)
        if not match:
            continue
        for class_name in re.findall(r"\.(fa-[a-z0-9-]+):before", prelude):
            codepoints[class_name] = int(match.group(1), 16)

    unknown = (used["solid"] | used["regular"]) - set(codepoints)
    if unknown:
        print(f"Icons used but not defined in Font Awesome CSS: {sorted(unknown)}", file=sys.stderr)
        return 1

    def keep_rule(prelude: str) -> bool:
        if prelude.startswith("@font-face"):
            return True
        if prelude.startswith("@keyframes"):
            parts = prelude.split()
            return len(parts) > 1 and parts[1] in all_tokens
        if prelude.startswith("@"):
            return True
        selectors = {selector.strip() for selector in prelude.split(",")}
        if selectors & BASE_SELECTORS:
            return True
        return any(f".{token}" in prelude for token in all_tokens)

    pruned_css = "".join(full for prelude, full in rules if keep_rule(prelude))

    options = subset.Options(
        flavor="woff2",
        layout_features=["kern", "liga"],
        hinting=False,
        desubroutinize=True,
        name_IDs=[],
    )
    temp_paths: dict[str, Path] = {}
    try:
        for style in ("solid", "regular"):
            unicodes = sorted(codepoints[icon] for icon in used[style] if icon in codepoints)
            font_path = FONT_PATHS[style]
            font = TTFont(font_path)
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=unicodes)
            subsetter.subset(font)
            temp_path = font_path.with_suffix(".subset.woff2")
            font.save(temp_path)
            retained = set(TTFont(temp_path).getBestCmap())
            missing = [f"U+{cp:04X}" for cp in unicodes if cp not in retained]
            if missing:
                print(f"{style} subset missing glyphs: {missing}", file=sys.stderr)
                return 1
            temp_paths[style] = temp_path
    finally:
        for style, temp_path in temp_paths.items():
            if temp_path.exists():
                temp_path.replace(FONT_PATHS[style])

    before_css = CSS_PATH.stat().st_size
    CSS_PATH.write_text(pruned_css, encoding="utf-8")
    print(f"solid icons: {len(used['solid'])} | regular icons: {len(used['regular'])} | brands (not vendored): {len(used['brands'])}")
    print(f"fontawesome.min.css: {before_css} -> {CSS_PATH.stat().st_size} bytes")
    for style, font_path in FONT_PATHS.items():
        print(f"{font_path.name}: {font_path.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
