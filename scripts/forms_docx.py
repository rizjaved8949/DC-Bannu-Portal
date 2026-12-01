"""
Render the data entry manual as a Word document, from the same content that
builds the PDF.

build_forms_manual.py records every block it lays out - a heading, a paragraph,
a reference table, a form's field list, a ruled grid, a checklist, a signature
block, a slip - in document order. This module replays that recording into
Word, so the two files cannot drift apart: whatever is added to the manual
appears in both, or in neither.

Word has no page templates, so the landscape forms (the patient daybook and the
treatment register) are rendered as ordinary tables in a landscape section.
"""

import re

from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

INK = RGBColor(0x1B, 0x1B, 0x1A)
MUTED = RGBColor(0x5F, 0x5F, 0x5C)
ACCENT = RGBColor(0x2F, 0x5D, 0x50)

A4_W, A4_H = Inches(8.27), Inches(11.69)
MARGIN = Inches(0.63)
TEXT_W = A4_W - 2 * MARGIN
LAND_TEXT_W = A4_H - 2 * MARGIN


def plain(text):
    """Strip the little XML markup the PDF uses from a string."""
    if text is None:
        return ""
    out = str(text)
    out = out.replace("<b>", "").replace("</b>", "")
    out = re.sub(r"<font[^>]*>", "", out).replace("</font>", "")
    out = re.sub(r"<su[bp]>", "", out)
    out = re.sub(r"</su[bp]>", "", out)
    out = out.replace("&nbsp;", " ").replace("&middot;", "·")
    out = out.replace("&bull;", "•").replace("&amp;", "&")
    out = re.sub(r"\[\s*\]", "[    ]", out)
    return re.sub(r"\s+", " ", out).strip()


def _shade(cell, hex_colour):
    el = OxmlElement("w:shd")
    el.set(qn("w:val"), "clear")
    el.set(qn("w:fill"), hex_colour)
    cell._tc.get_or_add_tcPr().append(el)


def _row_height(row, points):
    tr = row._tr.get_or_add_trPr()
    el = OxmlElement("w:trHeight")
    el.set(qn("w:val"), str(int(points * 20)))
    el.set(qn("w:hRule"), "atLeast")
    tr.append(el)


def _cell_text(cell, text, *, bold=False, size=8.5, colour=INK, align=None):
    cell.text = ""
    para = cell.paragraphs[0]
    para.paragraph_format.space_before = Pt(1)
    para.paragraph_format.space_after = Pt(1)
    if align is not None:
        para.alignment = align
    run = para.add_run(plain(text))
    run.bold = bold
    run.font.size = Pt(size)
    run.font.color.rgb = colour


def _fixed_layout(table):
    """Word ignores cell widths unless the table layout is fixed."""
    el = OxmlElement("w:tblLayout")
    el.set(qn("w:type"), "fixed")
    table._tbl.tblPr.append(el)


def _table(doc, rows, cols, widths=None, total_width=None):
    table = doc.add_table(rows=rows, cols=cols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    _fixed_layout(table)
    if widths:
        total = total_width or TEXT_W
        share = [w / sum(widths) for w in widths]
        for row in table.rows:
            for cell, part in zip(row.cells, share):
                cell.width = int(total * part)
        for column, part in zip(table.columns, share):
            column.width = int(total * part)
    return table


def _para(doc, text, *, size=9.5, bold=False, colour=INK, italic=False, space_after=5):
    para = doc.add_paragraph()
    para.paragraph_format.space_after = Pt(space_after)
    para.paragraph_format.space_before = Pt(0)
    run = para.add_run(plain(text))
    run.bold = bold
    run.italic = italic
    run.font.size = Pt(size)
    run.font.color.rgb = colour
    return para


def _heading(doc, text, level, colour=INK):
    para = doc.add_paragraph()
    para.paragraph_format.space_before = Pt(10 if level == 1 else 8)
    para.paragraph_format.space_after = Pt(4)
    run = para.add_run(plain(text))
    run.bold = True
    run.font.size = Pt({1: 15, 2: 11, 3: 10.5}[level])
    run.font.color.rgb = colour
    return para


def _landscape(doc, on):
    """Start a new section in the requested orientation."""
    section = doc.add_section(WD_SECTION.NEW_PAGE)
    if on:
        section.orientation = WD_ORIENT.LANDSCAPE
        section.page_width, section.page_height = A4_H, A4_W
    else:
        section.orientation = WD_ORIENT.PORTRAIT
        section.page_width, section.page_height = A4_W, A4_H
    for attr in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, attr, MARGIN)
    return section


# --------------------------------------------------------------------------- #
# block renderers
# --------------------------------------------------------------------------- #
def _render_info_table(doc, data, width):
    rows, header = data["rows"], data["header"]
    if not rows:
        return
    table = _table(doc, len(rows), len(rows[0]), data.get("widths"), width)
    for r, line in enumerate(rows):
        for c, text in enumerate(line):
            cell = table.cell(r, c)
            is_head = header and r == 0
            _cell_text(cell, text, bold=is_head or (not header and c == 0), size=8.5)
            if is_head:
                _shade(cell, "F1EFE9")
            if not header and c == 0:
                _shade(cell, "F1EFE9")
        if not header:
            _row_height(table.rows[r], 16)


def _render_field_rows(doc, data, width):
    fields = data["fields"]
    table = _table(doc, len(fields) + 1, 3, [30, 37, 33], width)
    for i, text in enumerate(("Field", "How to enter it", "Entry")):
        _cell_text(table.cell(0, i), text, bold=True, size=8)
        _shade(table.cell(0, i), "F1EFE9")
    for r, (name, rule) in enumerate(fields, start=1):
        _cell_text(table.cell(r, 0), name, bold=True, size=8.5)
        _cell_text(table.cell(r, 1), rule, size=7.8, colour=MUTED)
        _cell_text(table.cell(r, 2), "")
        _row_height(table.rows[r], 20)


def _render_grid(doc, data, width):
    headers, count = data["headers"], data["rows"]
    table = _table(doc, count + 1, len(headers), data.get("widths"), width)
    for i, text in enumerate(headers):
        _cell_text(table.cell(0, i), text, bold=True, size=8)
        _shade(table.cell(0, i), "F1EFE9")
    for r in range(1, count + 1):
        _row_height(table.rows[r], 17)
    if data.get("note"):
        _para(doc, data["note"], size=7.8, colour=MUTED, space_after=4)
    

def _render_checklist(doc, data, width):
    items, options, extra = data["items"], data["options"], data["extra"]
    headers = [data.get("label", "Item")] + list(options) + list(extra)
    table = _table(doc, len(items) + 1, len(headers), None, width)
    for i, text in enumerate(headers):
        _cell_text(table.cell(0, i), text, bold=True, size=8)
        _shade(table.cell(0, i), "F1EFE9")
    for r, item in enumerate(items, start=1):
        _cell_text(table.cell(r, 0), item, bold=True, size=8.5)
        for c in range(len(options)):
            _cell_text(
                table.cell(r, 1 + c), "[    ]", size=9, align=WD_ALIGN_PARAGRAPH.CENTER
            )
        for c in range(len(extra)):
            _cell_text(table.cell(r, 1 + len(options) + c), "")
        _row_height(table.rows[r], 18)


def _render_text_block(doc, data, width):
    table = _table(doc, 2, 1, None, width)
    _cell_text(table.cell(0, 0), data["label"], size=7.8, colour=MUTED)
    _cell_text(table.cell(1, 0), "")
    _row_height(table.rows[1], data.get("height_pt", 60))


def _render_signature(doc, data, width):
    roles = data["roles"]
    table = _table(doc, 2, len(roles), None, width)
    for i, role in enumerate(roles):
        _cell_text(table.cell(0, i), role, size=7.8, colour=MUTED)
        _cell_text(table.cell(1, i), "")
    _row_height(table.rows[1], 36)


def _render_form_header(doc, data, width):
    _heading(doc, f"{data['code']} · {data['name']}", 1)
    table = _table(doc, 3, 2, [24, 76], width)
    for r, (label, value) in enumerate(
        (
            ("Filled by", data["who"]),
            ("When", data["when"]),
            ("Appears in the portal as", data["screen"]),
        )
    ):
        _cell_text(table.cell(r, 0), label, bold=True, size=8)
        _shade(table.cell(r, 0), "F1EFE9")
        _cell_text(table.cell(r, 1), value, size=8.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def _render_image(doc, data, width):
    """A figure drawn by spec_figures.py, at the same width as in the PDF."""
    from docx.shared import Emu

    doc.add_picture(data["path"], width=Emu(int(min(data["width_pt"], 540) * 12700)))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.LEFT


def _render_slip(doc, spec, width):
    _heading(doc, f"{spec['code']} · {spec['name']}", 3)
    _para(doc, spec["who"], size=8, colour=MUTED, italic=True, space_after=3)
    for line in spec["lines"]:
        weights = [weight for _, weight in line]
        table = _table(doc, 2, len(line), weights, width)
        for c, (label, _) in enumerate(line):
            _cell_text(table.cell(0, c), label, size=7.8, colour=MUTED)
            _cell_text(table.cell(1, c), "")
        _row_height(table.rows[1], 17)
    if spec.get("note"):
        _para(doc, spec["note"], size=7.8, colour=MUTED, space_after=2)
    para = doc.add_paragraph()
    para.paragraph_format.space_after = Pt(10)
    run = para.add_run("Becomes: ")
    run.bold = True
    run.font.size = Pt(7.8)
    run.font.color.rgb = ACCENT
    run = para.add_run(plain(spec["feeds"]))
    run.font.size = Pt(7.8)
    run.font.color.rgb = ACCENT


RENDERERS = {
    "image": _render_image,
    "info_table": _render_info_table,
    "field_rows": _render_field_rows,
    "grid": _render_grid,
    "checklist": _render_checklist,
    "text_block": _render_text_block,
    "signature": _render_signature,
    "form_header": _render_form_header,
    "slip": _render_slip,
}

PARA_SIZES = {
    "body": (9.5, INK, False),
    "small": (8, MUTED, False),
    "mono": (8, INK, False),
    "subtitle": (12, MUTED, False),
    "section": (7.5, ACCENT, True),
}


def build(trace, path, title, subtitle, version):
    """Write the Word version of the manual from the recorded blocks."""
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = A4_W, A4_H
    for attr in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, attr, MARGIN)
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(9.5)

    _heading(doc, title, 1)
    _para(doc, subtitle, size=12, colour=MUTED)
    _para(doc, version, size=9, colour=MUTED, space_after=12)

    landscape_now = False
    width = TEXT_W
    # A new section already starts a page, so the break that follows it is dropped.
    just_sectioned = False
    for index, block in enumerate(trace):
        kind = block["kind"]
        if kind == "page_break":
            if just_sectioned:
                just_sectioned = False
            else:
                doc.add_page_break()
        elif kind == "orientation":
            want = block["landscape"]
            if want != landscape_now:
                _landscape(doc, want)
                landscape_now = want
                width = LAND_TEXT_W if want else TEXT_W
                just_sectioned = True
        elif kind == "para":
            style = block.get("style", "body")
            if style in ("h1", "h2", "title"):
                _heading(doc, block["text"], 1 if style in ("h1", "title") else 2)
            else:
                size, colour, bold = PARA_SIZES.get(style, (9.5, INK, False))
                _para(doc, block["text"], size=size, colour=colour, bold=bold)
        elif kind in RENDERERS:
            payload = block["spec"] if kind == "slip" else block.get("data", block)
            RENDERERS[kind](doc, payload, width)
            # A gap after a table, unless the page is about to end anyway - a trailing
            # empty paragraph on a full page spills into a blank one.
            if index + 1 < len(trace) and trace[index + 1]["kind"] not in (
                "page_break",
                "orientation",
            ):
                doc.add_paragraph().paragraph_format.space_after = Pt(3)
    doc.save(str(path))
    return len(trace)
