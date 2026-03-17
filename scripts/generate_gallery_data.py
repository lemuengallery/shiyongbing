#!/usr/bin/env python3

from __future__ import annotations

import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "gallery-data.js"
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"}
PAREN_PATTERN = re.compile(r"(\([^)]*\)|（[^）]*）)")
WORD_NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
SECTIONS = [
    {"slug": "illustration", "title": "插画/Illustration", "kind": "art"},
    {"slug": "manga", "title": "漫画/Manga", "kind": "art"},
    {"slug": "novel", "title": "小说/Novel", "kind": "novel"},
]


def clean_name(name: str) -> str:
    return PAREN_PATTERN.sub("", name).strip()


def is_draft(name: str) -> bool:
    return "draft" in name.casefold()


def natural_key(path: Path) -> tuple:
    parts = re.split(r"(\d+)", path.name)
    keyed = []
    for part in parts:
        keyed.append(int(part) if part.isdigit() else part.casefold())
    return tuple(keyed)


def created_sort_key(path: Path) -> tuple:
    stat = path.stat()
    created = getattr(stat, "st_birthtime", stat.st_mtime)
    return (-created, natural_key(path))


def collect_art_items(section_slug: str, section_title: str) -> list[dict]:
    section_dir = ROOT / section_slug
    if not section_dir.exists():
        return []

    items: list[dict] = []
    for folder in sorted((path for path in section_dir.iterdir() if path.is_dir()), key=created_sort_key):
        image_paths = sorted(
            (
                file_path
                for file_path in folder.iterdir()
                if file_path.is_file() and file_path.suffix.casefold() in IMAGE_EXTENSIONS
            ),
            key=natural_key,
        )
        if not image_paths:
            continue

        images = [file_path.relative_to(ROOT).as_posix() for file_path in image_paths]
        draft = is_draft(folder.name) or any(is_draft(file_path.stem) for file_path in image_paths)

        items.append(
            {
                "id": f"{section_slug}-{folder.name}",
                "type": "art",
                "section": section_title,
                "folderName": folder.name,
                "illustrator": clean_name(folder.name) or folder.name,
                "draft": draft,
                "imageCount": len(images),
                "coverImage": images[0],
                "images": images,
            }
        )

    return items


def resolve_style_sizes(styles_root: ET.Element | None) -> tuple[dict[str, dict], int]:
    if styles_root is None:
        return {}, 24

    style_entries: dict[str, dict] = {}
    default_size = 24

    default_size_el = styles_root.find(".//w:docDefaults/w:rPrDefault/w:rPr/w:sz", WORD_NS)
    if default_size_el is not None:
        value = default_size_el.get(f"{{{WORD_NS['w']}}}val")
        if value and value.isdigit():
            default_size = int(value)

    for style in styles_root.findall("w:style", WORD_NS):
        style_id = style.get(f"{{{WORD_NS['w']}}}styleId")
        if not style_id:
            continue
        based_on = style.find("w:basedOn", WORD_NS)
        size_el = style.find(".//w:sz", WORD_NS)
        style_entries[style_id] = {
            "size": int(size_el.get(f"{{{WORD_NS['w']}}}val")) if size_el is not None else None,
            "based_on": based_on.get(f"{{{WORD_NS['w']}}}val") if based_on is not None else None,
        }

    def resolve(style_id: str | None, trail: set[str] | None = None) -> int:
        if not style_id or style_id not in style_entries:
            return default_size
        if trail is None:
            trail = set()
        if style_id in trail:
            return default_size
        trail.add(style_id)
        entry = style_entries[style_id]
        if entry["size"] is not None:
            return entry["size"]
        return resolve(entry["based_on"], trail)

    for style_id in list(style_entries):
        style_entries[style_id]["resolved_size"] = resolve(style_id)

    return style_entries, default_size


def paragraph_text(paragraph: ET.Element) -> str:
    pieces: list[str] = []
    for node in paragraph.iter():
        if node.tag == f"{{{WORD_NS['w']}}}t":
            pieces.append(node.text or "")
        elif node.tag == f"{{{WORD_NS['w']}}}tab":
            pieces.append(" ")
        elif node.tag in {f"{{{WORD_NS['w']}}}br", f"{{{WORD_NS['w']}}}cr"}:
            pieces.append("\n")
    text = "".join(pieces)
    return re.sub(r"[ \t]+\n", "\n", text).strip()


def paragraph_size(paragraph: ET.Element, style_entries: dict[str, dict], default_size: int) -> int:
    direct_sizes = []
    for size_el in paragraph.findall(".//w:rPr/w:sz", WORD_NS) + paragraph.findall(".//w:pPr/w:rPr/w:sz", WORD_NS):
        value = size_el.get(f"{{{WORD_NS['w']}}}val")
        if value and value.isdigit():
            direct_sizes.append(int(value))
    if direct_sizes:
        return max(direct_sizes)

    style_sizes = []
    p_style_el = paragraph.find("./w:pPr/w:pStyle", WORD_NS)
    if p_style_el is not None:
        style_id = p_style_el.get(f"{{{WORD_NS['w']}}}val")
        if style_id in style_entries:
            style_sizes.append(style_entries[style_id]["resolved_size"])

    for r_style_el in paragraph.findall(".//w:rPr/w:rStyle", WORD_NS):
        style_id = r_style_el.get(f"{{{WORD_NS['w']}}}val")
        if style_id in style_entries:
            style_sizes.append(style_entries[style_id]["resolved_size"])

    return max(style_sizes) if style_sizes else default_size


def looks_like_chapter_heading(text: str, size: int) -> bool:
    return size >= 36 and len(text) <= 40


def parse_docx_document(docx_path: Path) -> dict:
    with ZipFile(docx_path) as archive:
        document_root = ET.fromstring(archive.read("word/document.xml"))
        styles_root = (
            ET.fromstring(archive.read("word/styles.xml")) if "word/styles.xml" in archive.namelist() else None
        )

    style_entries, default_size = resolve_style_sizes(styles_root)
    paragraphs: list[dict] = []
    for paragraph in document_root.findall(".//w:body/w:p", WORD_NS):
        text = paragraph_text(paragraph)
        if not text:
            continue
        normalized = re.sub(r"\s+", " ", text).strip()
        paragraphs.append(
            {
                "text": normalized,
                "size": paragraph_size(paragraph, style_entries, default_size),
            }
        )

    title = docx_path.stem.strip()
    if paragraphs and paragraphs[0]["text"].strip() == title:
        paragraphs = paragraphs[1:]

    blocks: list[dict] = []
    chapter_count = 0
    for paragraph in paragraphs:
        if looks_like_chapter_heading(paragraph["text"], paragraph["size"]):
            chapter_count += 1
            blocks.append({"type": "chapter", "text": paragraph["text"]})
        else:
            blocks.append({"type": "paragraph", "text": paragraph["text"]})

    if blocks and chapter_count == 0:
        chapter_count = 1

    return {
        "title": title,
        "chapterCount": chapter_count,
        "blocks": blocks,
    }


def collect_novel_items(section_slug: str, section_title: str) -> list[dict]:
    section_dir = ROOT / section_slug
    if not section_dir.exists():
        return []

    items: list[dict] = []
    for folder in sorted((path for path in section_dir.iterdir() if path.is_dir()), key=created_sort_key):
        image_paths = sorted(
            (
                file_path
                for file_path in folder.iterdir()
                if file_path.is_file() and file_path.suffix.casefold() in IMAGE_EXTENSIONS
            ),
            key=natural_key,
        )
        docx_paths = sorted(
            (file_path for file_path in folder.iterdir() if file_path.is_file() and file_path.suffix.casefold() == ".docx"),
            key=natural_key,
        )
        if not docx_paths:
            continue

        document_path = docx_paths[0]
        parsed_document = parse_docx_document(document_path)
        cover_image = image_paths[0].relative_to(ROOT).as_posix() if image_paths else ""

        items.append(
            {
                "id": f"{section_slug}-{folder.name}",
                "type": "novel",
                "section": section_title,
                "folderName": folder.name,
                "title": parsed_document["title"],
                "coverImage": cover_image,
                "documentPath": document_path.relative_to(ROOT).as_posix(),
                "chapterCount": parsed_document["chapterCount"],
                "blocks": parsed_document["blocks"],
            }
        )

    return items


def collect_section(section: dict) -> list[dict]:
    if section["kind"] == "novel":
        return collect_novel_items(section["slug"], section["title"])
    return collect_art_items(section["slug"], section["title"])


def main() -> None:
    data = {
        "title": "蕾缪安与博士的相册",
        "generatedFrom": [section["slug"] for section in SECTIONS],
        "sections": [
            {
                "slug": section["slug"],
                "title": section["title"],
                "kind": section["kind"],
                "items": collect_section(section),
            }
            for section in SECTIONS
        ],
    }

    OUTPUT.write_text(
        "window.GALLERY_DATA = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )

    total_items = sum(len(section["items"]) for section in data["sections"])
    print(f"Wrote {OUTPUT.name} with {total_items} gallery cards.")


if __name__ == "__main__":
    main()
