"""Сборка DOCX и PDF из Markdown-руководств ТОиР-Проф.

Источники:
    docs/DEPLOYMENT.md  -> docs/DEPLOYMENT.docx, docs/DEPLOYMENT.pdf
    docs/USER-GUIDE.md  -> docs/USER-GUIDE.docx,  docs/USER-GUIDE.pdf

Требования: python-docx, Microsoft Word (обновление TOC и экспорт PDF).
Запуск из корня репозитория:
    python docs/build_docs.py
    python docs/build_docs.py --only deployment
    python docs/build_docs.py --only user-guide
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor, Emu

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"

NAVY = RGBColor(0x1F, 0x33, 0x46)
BLUE = RGBColor(0x2F, 0x4A, 0x63)
RUST = RGBColor(0xA2, 0x4C, 0x2A)
MUTED = RGBColor(0x6B, 0x6B, 0x63)
INK = RGBColor(0x23, 0x23, 0x23)
CODE = RGBColor(0x7A, 0x3E, 0x1D)
LINK = RGBColor(0x1F, 0x4E, 0x79)
GRID = "D9D2C2"
HEADER_FILL = "2F4A63"
STRIPE = "F7F3E8"
CODE_FILL = "F4F1E8"

BODY_FONT = "Segoe UI"
HEAD_FONT = "Segoe UI Semibold"
TITLE_FONT = "Georgia"
MONO_FONT = "Consolas"


# --------------------------------------------------------------------------- helpers


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell_margins(cell, top=40, bottom=40, left=70, right=70) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for name, value in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        node = OxmlElement(f"w:{name}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tc_pr.append(mar)


def set_repeat_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def set_cant_split(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    node = OxmlElement("w:cantSplit")
    node.set(qn("w:val"), "true")
    tr_pr.append(node)


def set_table_borders(table, color=GRID, size=4) -> None:
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), str(size))
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), color)
        borders.append(node)
    tbl_pr.append(borders)


def remove_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "nil")
        borders.append(node)
    tbl_pr.append(borders)


def add_field(paragraph, instruction: str, placeholder: str = "") -> None:
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    run._r.append(begin)

    run = paragraph.add_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {instruction} "
    run._r.append(instr)

    run = paragraph.add_run()
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    run._r.append(separate)

    if placeholder:
        paragraph.add_run(placeholder)

    run = paragraph.add_run()
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(end)


def add_paragraph_border(paragraph, edge="bottom", color=GRID, size=6) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    p_bdr = p_pr.find(qn("w:pBdr"))
    if p_bdr is None:
        p_bdr = OxmlElement("w:pBdr")
        p_pr.append(p_bdr)
    node = OxmlElement(f"w:{edge}")
    node.set(qn("w:val"), "single")
    node.set(qn("w:sz"), str(size))
    node.set(qn("w:space"), "4")
    node.set(qn("w:color"), color)
    p_bdr.append(node)


def shade_paragraph(paragraph, fill: str) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    p_pr.append(shd)


def style_run(run, size=None, bold=None, italic=None, color=None, font=None) -> None:
    if font:
        run.font.name = font
        r_pr = run._element.get_or_add_rPr()
        r_fonts = r_pr.find(qn("w:rFonts"))
        if r_fonts is None:
            r_fonts = OxmlElement("w:rFonts")
            r_pr.append(r_fonts)
        for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
            r_fonts.set(qn(attr), font)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    if color is not None:
        run.font.color.rgb = color


TOKEN_RE = re.compile(
    r"(\*\*.+?\*\*|`[^`]+`|(?<!\*)\*[^*\n]+\*(?!\*)|\[[^\]]+\]\([^)\s]+\)|<https?://[^>]+>|<mailto:[^>]+>)"
)


def add_hyperlink(paragraph, text: str, url: str) -> None:
    part = paragraph.part
    r_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)
    run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "1F4E79")
    r_pr.append(color)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.append(underline)
    run.append(r_pr)
    text_node = OxmlElement("w:t")
    text_node.set(qn("xml:space"), "preserve")
    text_node.text = text
    run.append(text_node)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def add_inline(paragraph, text: str, size: float, bold=False, italic=False, color=INK) -> None:
    text = text.replace("\\|", "|")
    position = 0
    for match in TOKEN_RE.finditer(text):
        if match.start() > position:
            run = paragraph.add_run(text[position : match.start()])
            style_run(run, size=size, bold=bold, italic=italic, color=color)
        token = match.group(0)
        if token.startswith("**") and token.endswith("**") and len(token) > 4:
            add_inline(paragraph, token[2:-2], size, bold=True, italic=italic, color=color)
        elif token.startswith("`") and token.endswith("`") and len(token) > 2:
            run = paragraph.add_run(token[1:-1])
            style_run(run, size=size - 1.0, bold=bold, color=CODE, font=MONO_FONT)
        elif token.startswith("*") and token.endswith("*") and len(token) > 2:
            add_inline(paragraph, token[1:-1], size, bold=bold, italic=True, color=color)
        elif token.startswith("[") and "](" in token:
            label, url = re.match(r"\[([^\]]+)\]\(([^)]+)\)", token).groups()  # type: ignore[union-attr]
            if url.startswith(("http://", "https://", "mailto:")):
                add_hyperlink(paragraph, label, url)
            else:
                add_inline(paragraph, label, size, bold=bold, italic=italic, color=color)
        elif token.startswith("<") and token.endswith(">"):
            url = token[1:-1]
            add_hyperlink(paragraph, url, url)
        position = match.end()
    if position < len(text):
        run = paragraph.add_run(text[position:])
        style_run(run, size=size, bold=bold, italic=italic, color=color)


# --------------------------------------------------------------------------- document setup


def configure_styles(doc: Document, body_size: float, line: float) -> None:
    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = Pt(body_size)
    normal.font.color.rgb = INK
    normal.paragraph_format.line_spacing = line
    normal.paragraph_format.space_after = Pt(2.0)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    for name, size, color, before, after in (
        ("Heading 1", 15.5, NAVY, 10, 4),
        ("Heading 2", 12.2, BLUE, 7, 2),
        ("Heading 3", 10.9, RUST, 5, 2),
    ):
        style = styles[name]
        style.font.name = HEAD_FONT
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.line_spacing = 1.05
        style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
        r_pr = style.element.get_or_add_rPr()
        r_fonts = r_pr.find(qn("w:rFonts"))
        if r_fonts is None:
            r_fonts = OxmlElement("w:rFonts")
            r_pr.append(r_fonts)
        for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
            r_fonts.set(qn(attr), HEAD_FONT)


def setup_section(doc: Document, short_title: str, content_width_cm: float) -> None:
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(1.5)
    section.bottom_margin = Cm(1.5)
    section.left_margin = Cm(1.7)
    section.right_margin = Cm(1.4)
    section.header_distance = Cm(0.9)
    section.footer_distance = Cm(0.9)
    section.different_first_page_header_footer = True

    header = section.header
    default_paragraph = header.paragraphs[0]
    table = header.add_table(rows=1, cols=2, width=Cm(content_width_cm))
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.columns[0].width = Cm(content_width_cm * 0.45)
    table.columns[1].width = Cm(content_width_cm * 0.55)
    row = table.rows[0]
    left, right = row.cells
    left.width = Cm(content_width_cm * 0.45)
    right.width = Cm(content_width_cm * 0.55)
    for cell in (left, right):
        set_cell_margins(cell, top=0, bottom=20, left=0, right=0)
    left.paragraphs[0].text = ""
    run = left.paragraphs[0].add_run("ТОиР-Проф")
    style_run(run, size=8.5, bold=True, color=BLUE)
    left.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.LEFT
    right.paragraphs[0].text = ""
    run = right.paragraphs[0].add_run(short_title)
    style_run(run, size=8.5, color=MUTED)
    right.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT

    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "nil")
        borders.append(node)
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "4")
    bottom.set(qn("w:space"), "0")
    bottom.set(qn("w:color"), GRID)
    borders.append(bottom)
    tbl_pr.append(borders)

    default_paragraph._element.getparent().remove(default_paragraph._element)

    footer = section.footer
    paragraph = footer.paragraphs[0]
    paragraph.text = ""
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run("Стр. ")
    style_run(run, size=8.5, color=MUTED)
    add_field(paragraph, "PAGE", "2")
    run = paragraph.add_run(" из ")
    style_run(run, size=8.5, color=MUTED)
    add_field(paragraph, "NUMPAGES", "10")


def add_title_page(doc: Document, org: str, title: str, subtitle: str, meta: list[tuple[str, str]]) -> None:
    for _ in range(3):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run(org)
    style_run(run, size=10.5, bold=True, color=BLUE)
    p.paragraph_format.space_after = Pt(2)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run("УЧЕБНЫЙ СТЕНД · 2026")
    style_run(run, size=9, bold=True, color=RUST)
    p.paragraph_format.space_after = Pt(48)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run(title)
    style_run(run, size=28, bold=True, color=NAVY, font=TITLE_FONT)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_after = Pt(10)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run(subtitle)
    style_run(run, size=12.5, color=BLUE, font=TITLE_FONT)
    p.paragraph_format.line_spacing = 1.25
    p.paragraph_format.space_after = Pt(24)

    p = doc.add_paragraph()
    add_paragraph_border(p, "bottom", "A24C2A", 12)
    p.paragraph_format.space_after = Pt(28)

    table = doc.add_table(rows=0, cols=2)
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    remove_table_borders(table)
    for key, value in meta:
        row = table.add_row()
        row.cells[0].width = Cm(4.2)
        row.cells[1].width = Cm(10.0)
        c0, c1 = row.cells
        c0.text = ""
        c1.text = ""
        pr = c0.paragraphs[0]
        pr.alignment = WD_ALIGN_PARAGRAPH.LEFT
        r = pr.add_run(key)
        style_run(r, size=9, bold=True, color=MUTED)
        pr.paragraph_format.space_after = Pt(3)
        pr = c1.paragraphs[0]
        pr.alignment = WD_ALIGN_PARAGRAPH.LEFT
        r = pr.add_run(value)
        style_run(r, size=9.5, color=INK)
        pr.paragraph_format.space_after = Pt(3)

    for _ in range(6):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)

    p = doc.add_paragraph()
    run = p.add_run("Документ подготовлен для учебной демонстрации проекта.\n"
                    "Демонстрационные пароли и данные предназначены только для локального стенда.")
    style_run(run, size=8.5, color=MUTED)
    p.paragraph_format.line_spacing = 1.3
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT

    p = doc.add_paragraph()
    run = p.add_run("2026")
    style_run(run, size=10, bold=True, color=BLUE)
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def add_toc_page(doc: Document) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(12)
    run = p.add_run("Содержание")
    style_run(run, size=18, bold=True, color=NAVY, font=TITLE_FONT)

    p = doc.add_paragraph()
    add_field(p, 'TOC \\o "1-1" \\h \\z \\u', "Оглавление обновляется при открытии документа.")
    p.paragraph_format.line_spacing = 1.2


# --------------------------------------------------------------------------- markdown parsing


def table_columns(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def is_table_start(lines: list[str], index: int) -> bool:
    if index + 1 >= len(lines):
        return False
    head = lines[index].strip()
    sep = lines[index + 1].strip()
    if not head.startswith("|") or not sep.startswith("|"):
        return False
    return bool(re.match(r"^\|?\s*:?-{3,}", sep))


def add_table(doc: Document, rows: list[list[str]], content_width: float) -> None:
    if not rows:
        return
    columns = max(len(row) for row in rows)
    table = doc.add_table(rows=0, cols=columns)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)

    weights = []
    for index in range(columns):
        longest = max((len(row[index]) if index < len(row) else 0) for row in rows)
        weights.append(max(8, min(55, longest)))
    total = sum(weights)
    widths = [content_width * weight / total for weight in weights]

    keep_together = len(rows) <= 8
    for r_index, row in enumerate(rows):
        row_obj = table.add_row()
        set_cant_split(row_obj)
        if r_index == 0:
            set_repeat_header(row_obj)
        for c_index in range(columns):
            cell = row_obj.cells[c_index]
            cell.width = Emu(int(widths[c_index]))
            set_cell_margins(cell)
            value = row[c_index] if c_index < len(row) else ""
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.08
            paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
            if keep_together and r_index < len(rows) - 1:
                # небольшую таблицу не разрывать между страницами
                paragraph.paragraph_format.keep_with_next = True
            if r_index == 0:
                set_cell_shading(cell, HEADER_FILL)
                # заголовок без inline-разметки, чтобы сохранить белый цвет
                run = paragraph.add_run(value.replace("**", "").replace("`", ""))
                style_run(run, size=8.0, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
            else:
                if r_index % 2 == 0:
                    set_cell_shading(cell, STRIPE)
                add_inline(paragraph, value, 8.1)

    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def flush_paragraph(doc: Document, buffer: list[str], body_size: float) -> None:
    if not buffer:
        return
    text = " ".join(part.strip() for part in buffer if part.strip())
    if not text:
        buffer.clear()
        return
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Cm(0)
    add_inline(p, text, body_size)
    buffer.clear()


def add_code_block(doc: Document, lines: list[str], body_size: float) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.left_indent = Cm(0.25)
    p.paragraph_format.right_indent = Cm(0.15)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.keep_together = len(lines) <= 22
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    shade_paragraph(p, CODE_FILL)
    add_paragraph_border(p, "left", "B8863B", 12)
    for i, line in enumerate(lines):
        if i:
            p.add_run().add_break()
        run = p.add_run(line.replace("\t", "    "))
        style_run(run, size=body_size - 1.7, color=INK, font=MONO_FONT)


def add_list_item(doc: Document, text: str, level: int, body_size: float, ordered: bool, number: int) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.6 + level * 0.55)
    p.paragraph_format.first_line_indent = Cm(-0.45)
    p.paragraph_format.space_after = Pt(2.0)
    p.paragraph_format.line_spacing = 1.18
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    marker = f"{number}." if ordered else "•"
    run = p.add_run(marker + "  ")
    style_run(run, size=body_size, bold=not ordered, color=BLUE if not ordered else RUST)
    add_inline(p, text, body_size)


def parse_markdown(path: Path, doc: Document, body_size: float, content_width: float) -> None:
    raw = path.read_text(encoding="utf-8").splitlines()
    lines: list[str] = []
    fenced = False
    for line in raw:
        if line.strip().startswith("```"):
            if not fenced:
                fenced = True
                lines.append("```")
                continue
            fenced = False
            lines.append("```")
            continue
        lines.append(line)

    index = 0
    buffer: list[str] = []
    first_h1_skipped = False
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()

        if stripped == "```":
            flush_paragraph(doc, buffer, body_size)
            code: list[str] = []
            index += 1
            while index < len(lines) and lines[index].strip() != "```":
                code.append(lines[index])
                index += 1
            index += 1
            while code and code[-1].strip() == "":
                code.pop()
            add_code_block(doc, code, body_size)
            continue

        if not stripped:
            flush_paragraph(doc, buffer, body_size)
            index += 1
            continue

        heading = re.match(r"^(#{1,4})\s+(.*)$", line)
        if heading:
            flush_paragraph(doc, buffer, body_size)
            level = len(heading.group(1))
            text = heading.group(2).strip()
            if level == 1 and not first_h1_skipped:
                first_h1_skipped = True
                index += 1
                continue
            style = {2: "Heading 1", 3: "Heading 2", 4: "Heading 3"}.get(level, "Heading 3")
            p = doc.add_paragraph(style=style)
            add_inline(p, text, {2: 15.5, 3: 12.2, 4: 10.9}.get(level, 10.9))
            index += 1
            continue

        if stripped in ("---", "***", "___"):
            flush_paragraph(doc, buffer, body_size)
            p = doc.add_paragraph()
            add_paragraph_border(p, "bottom", GRID, 4)
            p.paragraph_format.space_after = Pt(6)
            index += 1
            continue

        if is_table_start(lines, index):
            flush_paragraph(doc, buffer, body_size)
            rows: list[list[str]] = []
            header = table_columns(lines[index])
            rows.append(header)
            index += 2
            while index < len(lines) and lines[index].strip().startswith("|"):
                rows.append(table_columns(lines[index]))
                index += 1
            add_table(doc, rows, content_width)
            continue

        bullet = re.match(r"^(\s*)[-*+]\s+(.*)$", line)
        numbered = re.match(r"^(\s*)(\d+)\.\s+(.*)$", line)
        if bullet or numbered:
            flush_paragraph(doc, buffer, body_size)
            if bullet:
                level = len(bullet.group(1)) // 2
                item_text = bullet.group(2)
                item_number = 0
                ordered = False
            else:
                level = len(numbered.group(1)) // 2
                item_text = numbered.group(3)
                item_number = int(numbered.group(2))
                ordered = True

            index += 1
            # строки-продолжения пункта списка (перенос длинного текста)
            while index < len(lines):
                nxt = lines[index]
                if not nxt.strip():
                    break
                if re.match(r"^\s*([-*+]|\d+\.)\s+", nxt):
                    break
                if nxt.startswith(("#", "```", "|", ">")) or nxt.strip() in ("---", "***", "___"):
                    break
                if nxt[:1].isspace():
                    item_text += " " + nxt.strip()
                    index += 1
                    continue
                break

            add_list_item(doc, item_text, level, body_size, ordered, item_number)
            continue

        if stripped.startswith(">"):
            flush_paragraph(doc, buffer, body_size)
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.5)
            add_inline(p, stripped.lstrip("> ").strip(), body_size, italic=True, color=MUTED)
            index += 1
            continue

        buffer.append(line)
        index += 1

    flush_paragraph(doc, buffer, body_size)


# --------------------------------------------------------------------------- word export


def word_update_and_export(docx_path: Path, pdf_path: Path) -> int | None:
    try:
        import win32com.client as win32
    except ImportError:
        print("pywin32 не установлен: PDF не создан.")
        return None

    word = None
    doc = None
    try:
        word = win32.DispatchEx("Word.Application")
        word.Visible = False
        word.DisplayAlerts = 0
        word.Options.UpdateFieldsAtPrint = True
        doc = word.Documents.Open(str(docx_path), ReadOnly=False)
        doc.Fields.Update()
        for toc in doc.TablesOfContents:
            toc.Update()
        doc.Repaginate()
        doc.Save()
        pages = int(doc.ComputeStatistics(2))  # wdStatisticPages
        doc.ExportAsFixedFormat(str(pdf_path), 17)  # wdExportFormatPDF
        tmp_pages = pages
        return tmp_pages
    finally:
        if doc is not None:
            doc.Close(False)
        if word is not None:
            word.Quit()


def build(markdown: Path, title: str, subtitle: str, meta: list[tuple[str, str]],
          body_size: float, line: float) -> None:
    docx_path = markdown.with_suffix(".docx")
    pdf_path = markdown.with_suffix(".pdf")

    doc = Document()
    configure_styles(doc, body_size, line)
    content_width = Cm(17.9)
    setup_section(doc, title, content_width_cm=17.9)
    add_title_page(doc, "АО «Приволжский машиностроительный завод»", title, subtitle, meta)
    doc.add_page_break()
    add_toc_page(doc)
    doc.add_page_break()

    parse_markdown(markdown, doc, body_size, content_width)

    doc.core_properties.title = f"{title} — ТОиР-Проф"
    doc.core_properties.subject = subtitle
    doc.core_properties.author = "ТОиР-Проф"
    doc.core_properties.language = "ru-RU"
    doc.save(docx_path)
    print(f"DOCX: {docx_path} ({docx_path.stat().st_size} bytes)")

    pages = word_update_and_export(docx_path, pdf_path)
    if pages is not None:
        print(f"PDF: {pdf_path} ({pdf_path.stat().st_size} bytes, {pages} pages)")


def main() -> int:
    parser = argparse.ArgumentParser(description="Собрать DOCX/PDF руководств ТОиР-Проф.")
    parser.add_argument(
        "--only",
        choices=("deployment", "user-guide"),
        help="собрать только одно руководство",
    )
    args = parser.parse_args()

    if args.only in (None, "deployment"):
        build(
            DOCS / "DEPLOYMENT.md",
            "Руководство по развёртыванию",
            "ТОиР-Проф — установка, настройка, сопровождение и обновление учебного стенда",
            [
                ("Документ", "Руководство по развёртыванию"),
                ("Версия", "1.0"),
                ("Стенд", "C# API · PostgreSQL 17 · React · Avalonia · Kotlin"),
                ("Дата", "2026"),
                ("Аудитория", "администратор стенда, инженер, преподаватель"),
            ],
            body_size=9.2,
            line=1.04,
        )
    if args.only in (None, "user-guide"):
        build(
            DOCS / "USER-GUIDE.md",
            "Руководство пользователя",
            "ТОиР-Проф — роли, клиенты и сценарии работы",
            [
                ("Документ", "Руководство пользователя"),
                ("Версия", "1.0"),
                ("Клиенты", "веб-сайт · десктоп мастера · Android"),
                ("Дата", "2026"),
                ("Аудитория", "руководитель, инженер, мастер, бригада, администратор"),
            ],
            body_size=9.2,
            line=1.04,
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())



