"""
Build docs/NWD_Connect_Data_Entry_Forms.pdf: the data entry manual and the blank
forms for every record the NWD Connect portal shows.

Each form mirrors one record type in src/data/. Change a record's fields in the
code and change its form here in the same commit, so the paper and the portal
never drift apart.

Run:  python -I scripts/build_forms_manual.py
"""

import re
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "Final Docs"
OUT = OUT_DIR / "NWD Connect - Data Entry Forms and Field Manual.pdf"
OUT_DOCX = OUT_DIR / "NWD Connect - Data Entry Forms and Field Manual.docx"

TITLE = "NWD Connect - Data Entry Forms and Field Manual"
SUBTITLE = "District North Waziristan - Education and Public Health monitoring"
VERSION = "Version 1.0 - reporting day 23 November 2026"

INK = colors.HexColor("#1b1b1a")
MUTED = colors.HexColor("#5f5f5c")
LINE = colors.HexColor("#b9b7b1")
HAIR = colors.HexColor("#d8d6d0")
BAND = colors.HexColor("#f1efe9")
ACCENT = colors.HexColor("#2f5d50")

PAGE_W, PAGE_H = A4
LAND_W, LAND_H = landscape(A4)
MARGIN = 16 * mm
CONTENT_W = PAGE_W - 2 * MARGIN
LAND_CONTENT_W = LAND_W - 2 * MARGIN

styles = getSampleStyleSheet()


def style(name, **kw):
    base = dict(
        name=name,
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        textColor=INK,
        spaceBefore=0,
        spaceAfter=0,
    )
    base.update(kw)
    return ParagraphStyle(**base)


S = {
    "title": style("title", fontName="Helvetica-Bold", fontSize=22, leading=26),
    "subtitle": style("subtitle", fontSize=12, leading=16, textColor=MUTED),
    "h1": style("h1", fontName="Helvetica-Bold", fontSize=15, leading=19, spaceAfter=3),
    "h2": style("h2", fontName="Helvetica-Bold", fontSize=11, leading=14, spaceBefore=8, spaceAfter=3),
    "body": style("body", fontSize=9.2, leading=13, spaceAfter=5),
    "small": style("small", fontSize=8, leading=10.5, textColor=MUTED),
    "cell": style("cell", fontSize=8.2, leading=10.5),
    "cellb": style("cellb", fontName="Helvetica-Bold", fontSize=8.2, leading=10.5),
    "cellm": style("cellm", fontSize=7.6, leading=9.8, textColor=MUTED),
    "th": style("th", fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=INK),
    "formcode": style("formcode", fontName="Helvetica-Bold", fontSize=9, textColor=ACCENT),
    "centre": style("centre", fontSize=8.5, leading=11, alignment=TA_CENTER),
    "mono": style("mono", fontName="Courier", fontSize=7.4, leading=9.6),
    "sliptitle": style(
        "sliptitle", fontName="Helvetica-Bold", fontSize=10.5, leading=13, textColor=INK
    ),
    "feeds": style("feeds", fontSize=7.4, leading=9.6, textColor=ACCENT),
    "section": style(
        "section", fontName="Helvetica-Bold", fontSize=7.5, leading=10, textColor=ACCENT
    ),
}


# Every block laid out, in document order, so scripts/forms_docx.py can replay the
# same manual into Word. One content change then lands in both files or in neither.
TRACE = []


def trace(kind, **data):
    TRACE.append({"kind": kind, **data})


def P(text, s="body"):
    trace("para", text=text, style=s)
    return Paragraph(text, S[s])


def bullets(items, s="body"):
    return [Paragraph(f"&bull;&nbsp;&nbsp;{t}", S[s]) for t in items]


# --------------------------------------------------------------------------- #
# Table builders
# --------------------------------------------------------------------------- #
def info_table(rows, widths, header=True, align_right=()):
    """A plain reference table: header band, hairline grid."""
    trace(
        "info_table",
        data={
            "rows": [[cell if isinstance(cell, str) else cell.text for cell in row] for row in rows],
            "header": header,
            "widths": widths,
        },
    )
    data = []
    for i, row in enumerate(rows):
        cells = []
        for cell in row:
            if isinstance(cell, Paragraph):
                cells.append(cell)
            else:
                cells.append(Paragraph(str(cell), S["th"] if (header and i == 0) else S["cell"]))
        data.append(cells)
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    cmds = [
        ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]
    if header:
        cmds += [
            ("BACKGROUND", (0, 0), (-1, 0), BAND),
            ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE),
        ]
    for col in align_right:
        cmds.append(("ALIGN", (col, 0), (col, -1), "RIGHT"))
    t.setStyle(TableStyle(cmds))
    return t


def field_rows(fields):
    """[(field, rule)] -> a three-column form: field, how to enter, blank box."""
    trace("field_rows", data={"fields": list(fields)})
    data = [
        [
            Paragraph("Field", S["th"]),
            Paragraph("How to enter it", S["th"]),
            Paragraph("Entry", S["th"]),
        ]
    ]
    for name, rule in fields:
        data.append(
            [
                Paragraph(name, S["cellb"]),
                Paragraph(rule, S["cellm"]),
                Paragraph("", S["cell"]),
            ]
        )
    t = Table(
        data,
        colWidths=[0.30 * CONTENT_W, 0.37 * CONTENT_W, 0.33 * CONTENT_W],
        rowHeights=[None] + [None] * (len(data) - 1),
        repeatRows=1,
    )
    t.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("BACKGROUND", (0, 0), (-1, 0), BAND),
                ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE),
                ("BACKGROUND", (2, 1), (2, -1), colors.white),
                ("LINEBEFORE", (2, 0), (2, -1), 0.7, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 1), (-1, -1), 6.5),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 6.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return t


def grid_form(headers, rows=8, widths=None, note=None):
    """A repeating-row sheet: one header row then blank lines to write on."""
    trace(
        "grid",
        data={"headers": list(headers), "rows": rows, "widths": widths, "note": note},
    )
    widths = widths or [CONTENT_W / len(headers)] * len(headers)
    data = [[Paragraph(h, S["th"]) for h in headers]]
    for _ in range(rows):
        data.append([Paragraph("", S["cell"]) for _ in headers])
    t = Table(data, colWidths=widths, rowHeights=[None] + [15] * rows, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("BACKGROUND", (0, 0), (-1, 0), BAND),
                ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    out = [t]
    if note:
        out += [Spacer(1, 3), P(note, "small")]
    return out


def tick_row(label, options, per_line=None):
    """A single tick-box line: label then [ ] option [ ] option ..."""
    boxes = "&nbsp;&nbsp;&nbsp;".join(f"[&nbsp;&nbsp;]&nbsp;{o}" for o in options)
    t = Table(
        [[Paragraph(label, S["cellb"]), Paragraph(boxes, S["cell"])]],
        colWidths=[0.30 * CONTENT_W, 0.70 * CONTENT_W],
    )
    t.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return t


def text_block(label, height=22 * mm):
    """A labelled area to write a few lines in."""
    trace("text_block", data={"label": label, "height_pt": height})
    t = Table(
        [[Paragraph(label, S["cellm"])], [Paragraph("", S["cell"])]],
        colWidths=[CONTENT_W],
        rowHeights=[12, height],
    )
    t.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("LINEBELOW", (0, 0), (-1, 0), 0.4, HAIR),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return t


def checklist(items, options, extra_cols, compact=False, label="Item"):
    """One row per item: the item, a tick box per option, then columns to fill."""
    trace(
        "checklist",
        data={
            "items": list(items),
            "options": list(options),
            "extra": list(extra_cols),
            "label": label,
        },
    )
    headers = [label] + list(options) + list(extra_cols)
    widths = [0.30 * CONTENT_W]
    widths += [0.11 * CONTENT_W] * len(options)
    rest = CONTENT_W - sum(widths)
    widths += [rest / len(extra_cols)] * len(extra_cols)
    data = [[Paragraph(h, S["th"]) for h in headers]]
    for item in items:
        row = [Paragraph(item, S["cellb"])]
        row += [Paragraph("[&nbsp;&nbsp;&nbsp;]", S["centre"]) for _ in options]
        row += [Paragraph("", S["cell"]) for _ in extra_cols]
        data.append(row)
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("BACKGROUND", (0, 0), (-1, 0), BAND),
                ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 1), (len(options), -1), "CENTER"),
                ("TOPPADDING", (0, 1), (-1, -1), 3 if compact else 7),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 3 if compact else 7),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return t


def signature_block(roles, width=None):
    trace("signature", data={"roles": list(roles)})
    width = width or CONTENT_W
    data = [[Paragraph(r, S["cellm"]) for r in roles], [Paragraph("", S["cell"]) for _ in roles]]
    t = Table(data, colWidths=[width / len(roles)] * len(roles), rowHeights=[12, 34])
    t.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    # Never let the boxes split across a page: half a signature block is useless.
    return KeepTogether([t])


def slip(spec):
    """One point-of-service slip: a bordered card with labelled boxes to write in.

    `spec["lines"]` is a list of rows; each row is a list of (label, weight)
    pairs that share the width of the card.
    """
    trace("slip", spec=spec)
    rows = []
    styles = []
    width = CONTENT_W
    col_widths = None
    for line in spec["lines"]:
        total = sum(weight for _, weight in line)
        widths = [width * weight / total for _, weight in line]
        if col_widths is None or len(widths) != len(col_widths):
            col_widths = widths
        rows.append(line)

    flow = []
    for line in spec["lines"]:
        total = sum(weight for _, weight in line)
        widths = [width * weight / total for _, weight in line]
        cells = [Paragraph(label, S["cellm"]) for label, _ in line]
        t = Table([cells, [Paragraph("", S["cell"]) for _ in line]], colWidths=widths,
                  rowHeights=[11, 15])
        t.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("LINEBELOW", (0, 0), (-1, 0), 0.3, HAIR),
                ]
            )
        )
        flow.append(t)

    head = Table(
        [
            [
                Paragraph(f"{spec['code']} &nbsp;&middot;&nbsp; {spec['name']}", S["sliptitle"]),
                Paragraph(spec["who"], S["cellm"]),
            ]
        ],
        colWidths=[0.58 * width, 0.42 * width],
    )
    head.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                ("TOPPADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE),
            ]
        )
    )

    body = [head, Spacer(1, 3)] + flow
    if spec.get("note"):
        body += [Spacer(1, 2), Paragraph(spec["note"], S["cellm"])]
    body += [
        Spacer(1, 2),
        Paragraph(
            f"<b>Becomes:</b> {spec['feeds']}",
            S["feeds"],
        ),
    ]
    card = Table([[body]], colWidths=[width])
    card.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    return KeepTogether([card, Spacer(1, 7)])


def form_header(code, name, who, when, screen, width=None):
    """The identification band at the top of every form."""
    trace(
        "form_header",
        data={"code": code, "name": name, "who": who, "when": when, "screen": screen},
    )
    width = width or CONTENT_W
    meta = [
        [Paragraph("Filled by", S["th"]), Paragraph(who, S["cell"])],
        [Paragraph("When", S["th"]), Paragraph(when, S["cell"])],
        [Paragraph("Appears in the portal as", S["th"]), Paragraph(screen, S["cell"])],
    ]
    t = Table(meta, colWidths=[0.24 * width, 0.76 * width])
    t.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
                ("BACKGROUND", (0, 0), (0, -1), BAND),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return [
        Paragraph(f"{code} &nbsp;&middot;&nbsp; {name}", S["h1"]),
        Spacer(1, 2),
        t,
        Spacer(1, 7),
    ]


# --------------------------------------------------------------------------- #
# Page furniture
# --------------------------------------------------------------------------- #
def draw_cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(ACCENT)
    canvas.rect(0, PAGE_H - 62 * mm, PAGE_W, 62 * mm, stroke=0, fill=1)
    canvas.restoreState()


def draw_page(canvas, doc):
    width, height = canvas._pagesize
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(MARGIN, height - MARGIN + 4 * mm, "NWD Connect - Data Entry Forms")
    canvas.drawRightString(width - MARGIN, height - MARGIN + 4 * mm, "District North Waziristan")
    canvas.setStrokeColor(HAIR)
    canvas.setLineWidth(0.4)
    canvas.line(MARGIN, height - MARGIN + 2.5 * mm, width - MARGIN, height - MARGIN + 2.5 * mm)
    canvas.line(MARGIN, MARGIN - 4 * mm, width - MARGIN, MARGIN - 4 * mm)
    canvas.drawString(
        MARGIN,
        MARGIN - 8 * mm,
        "Leave a field blank where the answer is not known - never write an estimate.",
    )
    canvas.drawRightString(width - MARGIN, MARGIN - 8 * mm, f"Page {canvas.getPageNumber()}")
    canvas.restoreState()


def page_break(story):
    """A page break in the PDF, and the same break in the Word file."""
    story.append(PageBreak())
    trace("page_break")


def orientation(story, landscape_on):
    story.append(NextPageTemplate("landscape" if landscape_on else "body"))
    trace("orientation", landscape=landscape_on)


def build_doc():
    doc = BaseDocTemplate(
        str(OUT),
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN,
        title=TITLE,
        author="District administration, North Waziristan",
        subject="Data entry forms for the NWD Connect district monitoring portal",
    )
    frame = Frame(MARGIN, MARGIN, CONTENT_W, PAGE_H - 2 * MARGIN, id="main", showBoundary=0)
    wide = Frame(
        MARGIN, MARGIN, LAND_CONTENT_W, LAND_H - 2 * MARGIN, id="wide", showBoundary=0
    )
    doc.addPageTemplates(
        [
            PageTemplate(id="cover", frames=[frame], onPage=draw_cover),
            PageTemplate(id="body", frames=[frame], onPage=draw_page),
            # Wide registers (the patient daybook) need the long edge across the page.
            PageTemplate(
                id="landscape", frames=[wide], onPage=draw_page, pagesize=landscape(A4)
            ),
        ]
    )
    return doc


# --------------------------------------------------------------------------- #
# Content
# --------------------------------------------------------------------------- #
SUB_DIVISIONS = [
    ("Miranshah", "Miranshah, Ghulam Khan, Datta Khel, Shawal"),
    ("Mirali", "Mirali, Spinwam, Shewa"),
    ("Razmak", "Razmak, Dossali, Garyum"),
]

# What each institution fills every single working day, in the order of the day.
DAILY_ROUTINE = [
    (
        "At opening",
        "Gate attendance register (Form 17)",
        "Both",
        "Each person scans or signs in. The device writes this itself where one is installed.",
    ),
    (
        "First period",
        "Class-wise attendance (Form 18)",
        "School",
        "Each class teacher marks enrolled and present, boys and girls separately.",
    ),
    (
        "By 10:00",
        "Daily school report (Form 11)",
        "School",
        "Staff attendance and class totals, sent by app or SMS. After 10:00 the institution "
        "appears in the review queue as not reported.",
    ),
    (
        "08:00 onwards",
        "Shift report (Form 12)",
        "Health",
        "One per shift: roster versus actual, OPD, beds, services and the handover. Morning only "
        "at dispensaries, mother and child centres and labour suits.",
    ),
    (
        "As patients are seen",
        "Patient daybook (Form 13)",
        "Health",
        "One line per patient. The doctor's own clinical record goes on Form 15.",
    ),
    (
        "As patients are seen",
        "Treatment register (Form 15)",
        "Health",
        "One per doctor: examination, treatment, lab tests, outcome and the fee.",
    ),
    (
        "At close of OPD",
        "Collection summary (Form 16)",
        "Health",
        "The day's fees by head, what was waived, and how many patients each covers.",
    ),
    (
        "At closing",
        "Gate attendance register (Form 17)",
        "Both",
        "Check-out times, and the reason for any manual entry.",
    ),
    (
        "End of day",
        "Daily returns cover sheet (Form 8)",
        "Both",
        "The log of what went out and what did not, closed and signed by the head.",
    ),
]


# The paper handed to a person at the counter. Each one is the source of a row in a
# register, so each says what it becomes. Where a slip carries something the portal
# does not store, the slip says so rather than pretending the field exists.
SLIPS = [
    {
        "code": "Slip 1",
        "name": "OPD slip (patient token)",
        "who": "OPD clerk, at the counter, before the patient is seen",
        "lines": [
            [("Facility code and name", 3), ("Date", 1), ("Token no.", 1)],
            [("Patient's name", 3), ("Age", 1), ("M / F", 1)],
            [("Father's or husband's name", 3), ("CNIC", 2)],
            [("Village / union council", 3), ("Contact number", 2)],
            [("Complaint, in the patient's words", 4), ("Sent to (doctor)", 2)],
            [("OPD fee charged (PKR)", 2), ("Free treatment? Yes / No", 2), ("Receipt no.", 2)],
        ],
        "note": (
            "Written in duplicate: the patient keeps the top copy and brings it to the "
            "doctor; the counterfoil stays at the counter and is entered in the daybook."
        ),
        "feeds": (
            "one line of the patient daybook (Form 13), the OPD count on the shift report "
            "(Form 12), and the OPD fee line of the collection summary (Form 16)"
        ),
    },
    {
        "code": "Slip 2",
        "name": "Prescription and medicine issue",
        "who": "The attending doctor, then the dispenser",
        "lines": [
            [("Token no.", 1), ("Patient's name", 3), ("Age", 1), ("M / F", 1)],
            [("Examination findings", 4), ("Diagnosis", 3)],
            [("Medicine", 3), ("Strength and dose", 2), ("For how many days", 2)],
            [("Medicine", 3), ("Strength and dose", 2), ("For how many days", 2)],
            [("Medicine", 3), ("Strength and dose", 2), ("For how many days", 2)],
            [("Advice to the patient", 4), ("Follow-up date", 2)],
            [("Doctor's name and signature", 3), ("Issued by (dispenser)", 2), ("Issued in full? Yes / No", 2)],
        ],
        "note": (
            "Where a medicine is out of stock, write 'not available' against it rather than "
            "leaving the line blank - that is what a stock-out looks like on the shift report."
        ),
        "feeds": (
            "the medicine and diagnosis columns of the daybook (Form 13), the treatment "
            "register (Form 15), and any stock-out on the shift report's handover (Form 12)"
        ),
    },
    {
        "code": "Slip 3",
        "name": "Fee receipt and free-treatment waiver",
        "who": "Accounts clerk, against every amount taken or waived",
        "lines": [
            [("Facility code and name", 3), ("Date", 1), ("Receipt no.", 1)],
            [("Patient's name and token no.", 3), ("Charged to (head)", 2)],
            [("OPD fee", 1), ("Laboratory", 1), ("Bed", 1), ("Surgery", 1), ("Medicine", 1)],
            [("Total received (PKR), in figures and words", 4), ("Received by", 2)],
            [("Waived? Yes / No", 2), ("Reason for the waiver", 4)],
        ],
        "note": (
            "A waiver needs a reason and the in-charge's initials. A receipt with neither a "
            "payment nor a waiver reason cannot be entered."
        ),
        "feeds": "the five charge heads and the waiver total of the collection summary (Form 16)",
    },
    {
        "code": "Slip 4",
        "name": "Laboratory request and result",
        "who": "Requesting doctor, then the laboratory technician",
        "lines": [
            [("Token no. and patient's name", 3), ("Age", 1), ("M / F", 1)],
            [("Tests requested", 4), ("Urgent? Yes / No", 2)],
            [("Sample taken at (time)", 2), ("Taken by", 2), ("Charges (PKR)", 2)],
            [("Result", 5), ("Reported at (time)", 2)],
            [("Technician's name and signature", 3), ("Seen by the doctor at (time)", 3)],
        ],
        "note": (
            "Where the laboratory is not working, write that on the slip and mark Lab as down "
            "on the shift report. The portal shows the service as down from that mark."
        ),
        "feeds": (
            "the lab tests column of the treatment register (Form 15), the laboratory charge "
            "on the collection summary (Form 16), and the Lab service line on the shift "
            "report (Form 12)"
        ),
    },
    {
        "code": "Slip 5",
        "name": "Referral slip",
        "who": "The attending doctor, when the patient is sent elsewhere",
        "lines": [
            [("From facility (code and name)", 3), ("Date", 1), ("Time", 1)],
            [("Patient's name", 3), ("Age", 1), ("M / F", 1)],
            [("Diagnosis or provisional diagnosis", 4), ("Treatment already given", 3)],
            [("Referred to", 3), ("Why this facility cannot treat the patient", 4)],
            [("Transport used", 2), ("Attendant sent with the patient", 2), ("Condition on leaving", 2)],
            [("Referring doctor's name and signature", 4), ("Patient or attendant's signature", 3)],
        ],
        "note": (
            "Written in duplicate: one copy travels with the patient, one stays in the "
            "facility file."
        ),
        "feeds": (
            "the outcome 'Referred' on the daybook (Form 13) and the treatment register "
            "(Form 15), and the referral count on the shift report (Form 12)"
        ),
    },
    {
        "code": "Slip 6",
        "name": "Admission and discharge slip",
        "who": "Ward in-charge, on admission and again on discharge",
        "lines": [
            [("Facility code and name", 3), ("Admission no.", 1), ("Bed no.", 1)],
            [("Patient's name", 3), ("Age", 1), ("M / F", 1)],
            [("Admitted on (date and time)", 2), ("Admitted by (doctor)", 2), ("Diagnosis", 3)],
            [("Discharged on (date and time)", 2), ("Condition on discharge", 2), ("Discharged by", 2)],
            [("Outcome: discharged / referred / left against advice / died", 5), ("Follow-up date", 2)],
        ],
        "feeds": (
            "the admissions and discharges counts and the beds-occupied figure on the shift "
            "report (Form 12), and the bed charge on the collection summary (Form 16)"
        ),
    },
    {
        "code": "Slip 7",
        "name": "Labour room record",
        "who": "LHV, Dai or Woman Medical Officer, at every delivery",
        "lines": [
            [("Facility code and name", 3), ("Date", 1), ("Time of delivery", 1)],
            [("Mother's name", 3), ("Age", 1), ("Para / gravida", 1)],
            [("Village / union council", 3), ("Contact number", 2)],
            [("Type of delivery", 2), ("Conducted by", 2), ("Attendant present", 2)],
            [("Live birth / still birth", 2), ("Sex of the child", 1), ("Weight", 1), ("Condition of mother", 2)],
            [("Referred during or after delivery? To where, and why", 5), ("Charges (PKR)", 2)],
        ],
        "note": (
            "This is kept at every labour suit and at any facility with a working labour "
            "room. The portal records the delivery as a daybook line and as the labour room "
            "being in use; the clinical detail stays in the facility register."
        ),
        "feeds": (
            "a daybook line (Form 13), the Delivery room service line on the shift report "
            "(Form 12), and any referral through Slip 5"
        ),
    },
    {
        "code": "Slip 8",
        "name": "Immunisation (EPI) record",
        "who": "EPI technician, at every session",
        "lines": [
            [("Facility code and name", 3), ("Session date", 1), ("Outreach or fixed centre", 2)],
            [("Child's name", 3), ("Date of birth", 2), ("M / F", 1)],
            [("Mother's name", 3), ("Village / union council", 3)],
            [("Vaccines given today", 4), ("Next dose due on", 2)],
            [("Children vaccinated in this session", 2), ("Children refused or missed", 2), ("Vaccine fridge working? Yes / No", 3)],
        ],
        "note": (
            "The fridge line matters: a vaccine fridge that is not working is the equipment "
            "failure reported on the shift report and the infrastructure checklist."
        ),
        "feeds": (
            "the EPI service line of the health register (Form 2), the equipment line of the "
            "shift report (Form 12) and the infrastructure checklist (Form 9)"
        ),
    },
    {
        "code": "Slip 9",
        "name": "Ambulance trip log",
        "who": "Ambulance driver, countersigned by the in-charge",
        "lines": [
            [("Facility code and name", 3), ("Date", 1), ("Trip no.", 1)],
            [("Called at (time)", 1), ("Left at (time)", 1), ("Reached at (time)", 1), ("Returned at (time)", 1)],
            [("From", 2), ("To", 2), ("Patient's name", 2)],
            [("Driver", 2), ("Attendant", 2), ("Fuel issued (litres)", 2)],
            [("Charges taken (PKR) or free", 2), ("Odometer start and end", 2), ("Signature of in-charge", 2)],
        ],
        "note": (
            "Where the ambulance is away, the Ambulance service is marked down on the shift "
            "report for as long as it is gone."
        ),
        "feeds": (
            "the Ambulance service line of the shift report (Form 12) and, where a charge was "
            "taken, the collection summary (Form 16)"
        ),
    },
    {
        "code": "Slip 10",
        "name": "Student admission form",
        "who": "School head, at every admission",
        "lines": [
            [("EMIS code and school name", 3), ("Date of admission", 1), ("Admission no.", 1)],
            [("Student's name", 3), ("Date of birth", 2), ("M / F", 1)],
            [("Father's name", 3), ("CNIC of father or guardian", 2)],
            [("Village / locality", 3), ("Contact number", 2)],
            [("Class admitted to", 2), ("Roll no.", 1), ("Previous school, if any", 3)],
            [("Subjects taken", 4), ("Attendance method: biometric / manual", 3)],
        ],
        "feeds": "one student record (Form 10) and the enrolled total of that class (Form 11)",
    },
    {
        "code": "Slip 11",
        "name": "Student absence or leave note",
        "who": "Parent or guardian, kept by the class teacher",
        "lines": [
            [("Student's name, class and roll no.", 4), ("Date(s) absent", 2)],
            [("Reason", 4), ("Expected return", 2)],
            [("Signature of parent or guardian", 3), ("Received by (teacher)", 3)],
        ],
        "note": (
            "A note explains an absence; it does not make the child present. The class totals "
            "count the children in the room."
        ),
        "feeds": "the absent figure on class attendance (Form 18) and the daily report (Form 11)",
    },
    {
        "code": "Slip 12",
        "name": "School leaving certificate",
        "who": "School head, when a student leaves",
        "lines": [
            [("EMIS code and school name", 3), ("Certificate no.", 1), ("Date", 1)],
            [("Student's name", 3), ("Father's name", 3)],
            [("Date of admission", 2), ("Class on leaving", 2), ("Date of leaving", 2)],
            [("Reason for leaving", 3), ("Dues cleared? Yes / No", 2), ("Conduct", 2)],
            [("Signature of school head and school stamp", 5)],
        ],
        "feeds": (
            "the removal of that student record (Form 10) and the reduced enrolled total on "
            "the next daily report (Form 11)"
        ),
    },
    {
        "code": "Slip 13",
        "name": "Staff leave application",
        "who": "Any member of staff, sanctioned by the head of institution",
        "lines": [
            [("Institution code and name", 3), ("Staff code", 1), ("Date of application", 1)],
            [("Name and designation", 3), ("Leave from", 1), ("Leave to", 1)],
            [("Kind of leave: casual / earned / medical / maternity", 4), ("Days", 1)],
            [("Reason", 4), ("Address during leave", 3)],
            [("Arrangement made for the duty", 4), ("Sanctioned / refused by", 3)],
        ],
        "note": (
            "Sanctioned leave is what turns an absence into 'approved leave' on the daily "
            "report. Without this slip the mark is 'absent', and that is what the officer sees."
        ),
        "feeds": (
            "the 'Approved leave' mark on the daily school report (Form 11) or the 'Leave' "
            "mark on the shift report (Form 12)"
        ),
    },
    {
        "code": "Slip 14",
        "name": "Official duty order",
        "who": "The office ordering the duty",
        "lines": [
            [("Institution code and name", 3), ("Staff code", 1), ("Order no. and date", 2)],
            [("Name and designation", 3), ("Duty from", 1), ("Duty to", 1)],
            [("Nature of the duty and where", 4), ("Ordered by (office)", 3)],
            [("Reported back on", 2), ("Signature of head of institution", 4)],
        ],
        "feeds": "the 'Official duty' mark on the daily school report (Form 11)",
    },
    {
        "code": "Slip 15",
        "name": "Shift change and replacement slip",
        "who": "Facility in-charge, whenever someone covers another's duty",
        "lines": [
            [("Facility code and name", 3), ("Date", 1), ("Shift: M / E / N", 1)],
            [("Who was rostered (name and staff code)", 3), ("Why absent", 3)],
            [("Who covered the duty (name and staff code)", 3), ("Called in at (time)", 2)],
            [("Approved by", 3), ("Signature of person covering", 3)],
        ],
        "feeds": (
            "the 'Replacement', 'Late' or 'On-call' mark against that post on the shift "
            "report (Form 12)"
        ),
    },
    {
        "code": "Slip 16",
        "name": "Inspection visit slip",
        "who": "The visiting officer, left with the institution",
        "lines": [
            [("Institution code and name", 3), ("Date", 1), ("Time in and out", 2)],
            [("Officer's name, designation and office", 4), ("Contact number", 2)],
            [("What was checked", 4), ("What was found", 4)],
            [("Instruction given, and by when", 4), ("Finding number raised (Form 21)", 3)],
            [("Signature of officer", 3), ("Signature of head of institution", 3)],
        ],
        "note": (
            "The institution keeps its copy. An instruction with no date to comply by cannot "
            "be followed up, so it must carry one."
        ),
        "feeds": "one review item with its evidence and owner (Form 21)",
    },
    {
        "code": "Slip 17",
        "name": "Complaint acknowledgement",
        "who": "The office registering the complaint, given to the complainant",
        "lines": [
            [("Complaint number", 2), ("Date and time received", 2), ("How it arrived", 2)],
            [("Complainant's name and contact", 3), ("Institution(s) complained about", 3)],
            [("What the complaint is, in one line", 5), ("Priority", 2)],
            [("Assigned to (office)", 3), ("Expected action by (date)", 2), ("Registered by", 2)],
        ],
        "note": (
            "The complainant keeps this slip and quotes the number when asking what happened. "
            "The number is the same one the portal shows."
        ),
        "feeds": "the complaint register (Form 19) and its progress record (Form 20)",
    },
    {
        "code": "Slip 18",
        "name": "Report acknowledgement",
        "who": "Written down by the institution when the district confirms receipt",
        "lines": [
            [("Institution code and name", 3), ("Report date", 1), ("Sequence no.", 1)],
            [("Sent at (time)", 1), ("Channel: app / SMS", 1), ("Segments sent", 1), ("Acknowledged at (time)", 1)],
            [("Acknowledgement text received", 5), ("Received by (name)", 2)],
            [("If rejected, the reason given", 5), ("Corrected report sent at", 2)],
        ],
        "note": (
            "The acknowledgement is the institution's proof that the report arrived. Keep it "
            "with the day's cover sheet (Form 8)."
        ),
        "feeds": (
            "nothing by itself - it is the institution's record of what the district already "
            "holds, and the evidence when a report is said to be missing"
        ),
    },
]


ORGANISATIONS = [
    (
        "Deputy Commissioner's office",
        "District, both departments, both sections",
        "Receives everything. Fills no routine form; signs off review items and joint complaints "
        "that cross a departmental or sub-division scope.",
        "F19, F20, F21, F22, F23, F24",
    ),
    (
        "DEO (Male) office",
        "Boys' schools, district-wide",
        "Owns the boys' school register and its annual return, teacher rosters, inspection "
        "findings and report verification for boys' schools.",
        "F1, F5, F6, F7, F9, F10, F21, F22",
    ),
    (
        "DEO (Female) office",
        "Girls' schools, district-wide",
        "The same for girls' schools. Sees no boys' school and no health facility.",
        "F1, F5, F6, F7, F9, F10, F21, F22",
    ),
    (
        "DHO office (Male section)",
        "Hospitals, health centres, dispensaries",
        "Owns the health facility register, the functional-status return, the closure return and "
        "the sub-division HR returns for general facilities.",
        "F2, F3, F4, F6, F7, F9, F14, F21, F22",
    ),
    (
        "DHO office (Female section)",
        "Mother and child centres, labour suits",
        "The same for the women's services, including LHV and Dai posts.",
        "F2, F3, F4, F6, F7, F9, F14, F21, F22",
    ),
    (
        "Sub-division health offices (Miranshah, Mirali, Razmak)",
        "One sub-division each",
        "Collect the facility-wise HR returns and the monthly closure updates from the facilities "
        "in their sub-division and forward them to the DHO.",
        "F2, F3, F4",
    ),
    (
        "Assistant Commissioner offices (one pair per sub-division)",
        "One sub-division, one section",
        "Monitor both departments inside their sub-division: inspection findings, complaint "
        "follow-up and non-reporting institutions.",
        "F19, F20, F21",
    ),
    (
        "School head (Headmaster / Headmistress)",
        "Own school",
        "Sends the daily school report, keeps the class and student records, the gate register and "
        "the infrastructure checklist, and raises complaints.",
        "F9, F10, F11, F17, F18, F19",
    ),
    (
        "Health facility in-charge",
        "Own facility",
        "Sends the shift report, keeps the patient daybook, the doctor duty record, the daily "
        "collection summary and the gate register, and raises complaints.",
        "F9, F12, F13, F14, F15, F16, F17, F19",
    ),
]

SCREEN_MAP = [
    ("Overview", "District register, reporting progress, incoming reports, budget", "F11, F12, F23"),
    ("Schools", "School register with level, status, students, teachers, principal", "F1, F5, F11"),
    ("School record", "Register fields, roster, classes, students, assets, gate log", "F1, F5-F10, F17, F18"),
    ("Health facilities", "Category, sub-division, union council, posts, services, revenue", "F2, F3, F15"),
    ("Health facility record", "Register, shift roster, daybook, treatments, doctors, billing", "F2-F4, F12-F17"),
    ("Staff", "Directory, posts and vacancies, absences, unmatched HR rows", "F4, F5, F24"),
    ("Facilities and map", "Coordinates and the infrastructure checklist", "F1, F9"),
    ("Reports inbox", "Coded payload, parsed values, checks, lifecycle, accept or reject", "F11, F12, F22"),
    ("Review queue", "Inspection findings, follow-ups and their closure notes", "F21"),
    ("Complaints", "Complaint register, progress, reassignment, resolution", "F19, F20"),
    ("Field app", "The four-step report the institution actually fills", "F11, F12"),
]

VALIDATION = [
    (
        "Roster version must match",
        "A report quoting a roster version the district server does not hold is rejected with "
        "'Roster version mismatch'. Send Form 5 or Form 4 first, then re-send the report.",
    ),
    (
        "Present cannot exceed enrolled",
        "Class totals where present is greater than enrolled are flagged 'Implausible totals' "
        "and the report is held for correction.",
    ),
    (
        "Staff codes must exist",
        "Absent, leave and duty lists may only quote staff codes on the facility's current "
        "roster.",
    ),
    (
        "Minimum staffing",
        "A shift below the minimum for its tier raises 'Below minimum staffing' in the review "
        "queue; the report is still accepted.",
    ),
    (
        "Reporting deadline",
        "An institution with no report by 10:00 raises 'No report by 10:00'. Non-functional and "
        "closed institutions are excluded and are never counted as late.",
    ),
    (
        "Freshness",
        "An infrastructure or asset line older than three days is shown as stale and asks for a "
        "fresh check.",
    ),
    (
        "No estimates",
        "A blank field is stored as 'not given' and is shown that way. An invented figure cannot "
        "be told apart from a measured one, so it is the one thing that must never be entered.",
    ),
]


def cover():
    return [
        Spacer(1, 6 * mm),
        Paragraph(f'<font color="#ffffff">{TITLE}</font>', S["title"]),
        Spacer(1, 4),
        Paragraph(f'<font color="#dfe9e4">{SUBTITLE}</font>', S["subtitle"]),
        Spacer(1, 3),
        Paragraph(f'<font color="#dfe9e4">{VERSION}</font>', S["small"]),
        Spacer(1, 30 * mm),
        P(
            "This manual is the paper side of the NWD Connect portal. Every screen in the portal "
            "shows records that somebody, somewhere, has to write down first. This document says "
            "who writes each record, on which form, how often, which field accepts which value, "
            "and where that value then appears on screen.",
        ),
        P(
            "It covers 24 forms and 18 slips across nine offices and institution types. Nine "
            "of the forms are "
            "filled every working day - the daily school report, the shift report, the "
            "patient daybook, the treatment register, the collection summary, the gate "
            "register, class attendance and the cover sheet that logs them - and the rest "
            "are filled once and corrected when something changes: the two school "
            "registers, the health facility register and its closure return, the sub-division HR "
            "returns, staff rosters, site records, asset registers, infrastructure checklists, the "
            "daily school report, the health shift report, patient daybooks, treatment registers, "
            "doctor duty records, collection summaries, gate registers, class attendance, "
            "complaints and their resolution, inspection findings, the verification decision, the "
            "department budgets, and who is allowed to see what. The slips are the paper "
            "behind those forms - the OPD token, the prescription, the fee receipt, the "
            "lab request, the referral, the admission slip, the leave application and the "
            "inspection note - each one saying which register row it becomes.",
        ),
        Spacer(1, 6),
        P("<b>The one rule that matters</b>", "body"),
        P(
            "Leave a field blank when the answer is not known. The portal stores a blank as "
            "'not given' and says so on screen. It never fills a gap with a guess, and neither "
            "should the form. A figure that was estimated cannot later be told apart from a "
            "figure that was measured, and the district loses the ability to trust either.",
        ),
        Spacer(1, 10 * mm),
        info_table(
            [
                ["What the portal holds today", "Count", "Source of the figure"],
                ["Schools on the register", "950", "DEO(M) schools basic information, 28.11.2026"],
                ["- boys' schools / girls' schools", "472 / 478", "the same workbook, male and female sheets"],
                ["- functional / non-functional / closed", "870 / 70 / 10", "School Status column"],
                ["Health facilities on the register", "330", "DHO health facility list, 21.10.2026"],
                ["- functional / non-functional", "247 / 83", "sub-division sheets and the functional sheet"],
                ["- closed on security grounds", "19", "non-functional (security) sheet"],
                ["Named health staff", "1,871", "the three sub-division HR returns"],
                ["Sub-divisions / tehsils / union councils", "3 / 10 / 34", "DHO sub-division sheets"],
            ],
            [0.52 * CONTENT_W, 0.18 * CONTENT_W, 0.30 * CONTENT_W],
            align_right=(1,),
        ),
        Spacer(1, 6),
        P(
            "Rebuild those registers from the source workbooks with "
            "<font name='Courier' size='7.6'>scripts/build_schools_data.py</font> and "
            "<font name='Courier' size='7.6'>scripts/build_health_data.py</font>. Both scripts "
            "copy values only; they estimate nothing.",
            "small",
        ),
    ]


def chapter_who():
    out = [
        P("1. Who fills what", "h1"),
        P(
            "Nine offices and institution types enter data. Each sees only its own scope in the "
            "portal, and each is responsible for the forms listed against it. A female officer "
            "sees girls' schools, mother and child centres and labour suits; a male officer sees "
            "the rest; an Assistant Commissioner sees one sub-division.",
        ),
        Spacer(1, 4),
        info_table(
            [["Office or institution", "Scope it can see", "What it is responsible for", "Forms"]]
            + [[a, b, c, d] for a, b, c, d in ORGANISATIONS],
            [0.24 * CONTENT_W, 0.19 * CONTENT_W, 0.41 * CONTENT_W, 0.16 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("What is filled every day", "h2"),
        P(
            "Most of the manual is filled once and corrected when something changes. These are "
            "the returns that are filled every working day, in the order the day runs. An "
            "institution that keeps to this list has nothing left to do at the end of the day "
            "but sign the cover sheet.",
        ),
        Spacer(1, 3),
        info_table(
            [["When", "What is filled", "Who", "What goes on it"]]
            + [[a, b, c, d] for a, b, c, d in DAILY_ROUTINE],
            [0.15 * CONTENT_W, 0.24 * CONTENT_W, 0.08 * CONTENT_W, 0.53 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("The district hierarchy", "h2"),
        P(
            "Every institution sits in a sub-division, then a tehsil, then a union council "
            "(health) or a village (schools). Both departments share it, and it is what the "
            "Assistant Commissioner roles are built on.",
        ),
        Spacer(1, 3),
        info_table(
            [["Sub-division", "Tehsils it covers"]] + [[a, b] for a, b in SUB_DIVISIONS],
            [0.26 * CONTENT_W, 0.74 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("Where each form's data appears", "h2"),
        info_table(
            [["Portal screen", "What it shows", "Fed by"]] + [[a, b, c] for a, b, c in SCREEN_MAP],
            [0.24 * CONTENT_W, 0.56 * CONTENT_W, 0.20 * CONTENT_W],
        ),
    ]
    return out


def chapter_rules():
    return [
        P("2. How to fill a form", "h1"),
        P(
            "Each form has the same three columns: the field, how to enter it, and the box you "
            "write in. Fields marked <b>required</b> must be answered for the record to be "
            "accepted; everything else may be left blank and will read 'not given'.",
        ),
        Spacer(1, 2),
        *bullets(
            [
                "<b>Dates</b> are written DD-MM-YYYY. <b>Times</b> are written HH:MM on the "
                "24-hour clock.",
                "<b>Codes</b> are copied exactly from the register: an EMIS code for a school, "
                "a six-digit facility code for a health facility, a staff code such as T104.",
                "<b>Counts</b> are whole numbers. Zero is a real answer and means none; blank "
                "means nobody counted.",
                "<b>Yes / no</b> fields are ticked, never left half-ticked. If the answer is not "
                "known, tick neither and write the reason in Remarks.",
                "<b>Names</b> are written as they appear on the service record, in capitals or "
                "normal case, one spelling per person across every form.",
                "<b>Corrections</b> are never overwritten. Submit the form again with the "
                "corrected value; the portal keeps both versions and shows which is current.",
            ]
        ),
        Spacer(1, 6),
        P("Checks the district server runs", "h2"),
        P(
            "A submitted record is checked before it reaches the registers. These are the checks "
            "that reject or flag a record, and what to do about each.",
        ),
        Spacer(1, 3),
        info_table(
            [["Check", "What it means for the person filling the form"]]
            + [[a, b] for a, b in VALIDATION],
            [0.26 * CONTENT_W, 0.74 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("One spelling per facility, one spelling per post", "h2"),
        P(
            "The HR returns received so far use 196 different spellings of what are perhaps 40 "
            "real posts, and spell facility names differently from the register, which is why "
            "236 of 1,871 staff rows could not be attached to a facility and are listed "
            "separately under Staff. Use the exact facility name and code from the register on "
            "Form 4, and pick the post from the list on that form rather than writing it freely. "
            "That single habit removes the largest source of data loss in the whole system.",
        ),
    ]


# --- form definitions ------------------------------------------------------- #
def f1():
    return [
        *form_header(
            "Form 1",
            "School register entry",
            "DEO (Male) or DEO (Female) office, from the school's own return",
            "Once per school, then whenever a register field changes. Reviewed annually.",
            "Schools - register columns; School record - Register tab; Facilities and map",
        ),
        field_rows(
            [
                ("EMIS code", "required - 5 digits, the school's permanent code"),
                ("School name", "required - as on the school's board, e.g. GHS MUHAMMAD KHEL"),
                ("School level", "required - Primary / Middle / High / Higher Secondary"),
                ("Section", "required - Boys or Girls. Decides which DEO sees the school."),
                ("Tehsil", "required - one of the district's ten tehsils"),
                ("Location (village)", "village or locality as commonly written"),
                ("School status", "required - Functional / Non-functional / Closed"),
                ("Reason, if not functional", "the reason in the officer's own words, e.g. non-availability of teachers, dispute, law and order, border conflict"),
                ("No. of students", "whole number on the rolls on the date of the return. 0 is valid."),
                ("No. of working teachers", "whole number actually working, not sanctioned posts"),
                ("Principal name", "the serving head. Blank if the post is vacant."),
                ("Latitude", "decimal degrees, 7 places, e.g. 32.9557411"),
                ("Longitude", "decimal degrees, 7 places, e.g. 69.8770601"),
                ("Coordinates verified on the ground",
                 "tick yes only if someone stood at the school with a GPS; otherwise leave "
                 "blank and the map shows the point as unverified"),
                ("Reporting mobile number", "the number the daily report will be sent from"),
            ]
        ),
        Spacer(1, 5),
        P(
            "The sub-division is not entered: it follows from the tehsil. A school with no "
            "coordinates is still registered; it simply does not appear on the map.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(
            ["Prepared by (school head) - name, signature, date", "Verified by (DEO office) - name, signature, date"]
        ),
    ]


def f2():
    return [
        *form_header(
            "Form 2",
            "Health facility register entry",
            "Sub-division health office, verified by the DHO",
            "Once per facility, then whenever posts, services or status change",
            "Health facilities - register columns; Health facility record - Register tab",
        ),
        field_rows(
            [
                ("Facility code", "required - 6 digits, e.g. 806017, or 'Not given'"),
                ("Facility name", "required - with the category word, e.g. THQ Hospital Mirali"),
                ("Category", "required - DHQ, THQ, Type D, CH, RHC, BHU, CHC, MCH, CD or L/S"),
                ("Sub-division", "required - Miranshah / Mirali / Razmak"),
                ("Tehsil", "required"),
                ("Union council", "required - as on the sub-division sheet, e.g. Mirali-7"),
                ("Functional status", "required - Functional, or Non-functional with Form 3"),
                ("Doctors sanctioned", "whole number of sanctioned posts"),
                ("Doctors filled", "whole number currently serving"),
                ("Paramedics sanctioned", "whole number"),
                ("Paramedics filled", "whole number"),
                ("Support staff sanctioned", "whole number, class IV included"),
                ("Support staff filled", "whole number"),
                ("Reporting mobile number", "the number the shift report is sent from"),
                ("Remarks", "anything else the register should carry"),
            ]
        ),
        Spacer(1, 6),
        P("Services available at this facility", "h2"),
        checklist(
            ["OPD", "Emergency", "Labour room", "Laboratory", "EPI"],
            ["Yes", "No"],
            ["Remarks"],
            compact=True,
        ),
        Spacer(1, 4),
        P(
            "Mother and child centres (MCH) and labour suits (L/S) belong to the female section; "
            "every other category belongs to the male section. The register holds no coordinates "
            "for health facilities, so they are listed beside the map rather than plotted.",
            "small",
        ),
        Spacer(1, 5),
        signature_block(
            [
                "Prepared by (facility in-charge)",
                "Checked by (sub-division office)",
                "Verified by (DHO)",
            ]
        ),
    ]


def f3():
    return [
        *form_header(
            "Form 3",
            "Non-functional and closure return",
            "Sub-division health office, for every facility not working",
            "On closure, then monthly until the facility reopens",
            "Health facility record - the register notice; Health facilities - Register status",
        ),
        field_rows(
            [
                ("Facility code and name", "required - as on Form 2"),
                ("Cause of closure", "required - Security, or Other"),
                ("Non-functional since", "required - year, or DD-MM-YYYY if the exact date is known"),
                ("Reason", "required - in the officer's own words: class IV staff not created, staff deployed to another facility, salaries closed, partially damaged, NAB case, no-go area"),
                ("Nature of the security issue", "security closures only, e.g. no-go area, security compromised"),
                ("Staff status", "Relocated / Posted elsewhere / Salaries closed / Available"),
                ("Building status", "Intact / Partially damaged / Fully damaged"),
                ("What is needed to reopen", "the concrete step: post creation, salary release, cost estimate from C&amp;W, security clearance"),
                ("Remarks", "anything else the DHO should see"),
            ]
        ),
        Spacer(1, 5),
        P(
            "A facility on this form sends no daily report and is excluded from the reporting "
            "percentage, so it is never counted as late. Its record stays open in the portal and "
            "carries this return on the facility page.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (sub-division office)", "Verified by (DHO)"]),
    ]


def f4():
    return [
        *form_header(
            "Form 4",
            "Health staff HR return (facility-wise roster)",
            "Facility in-charge, collected by the sub-division health office",
            "Once, then on every posting, transfer, retirement or vacancy",
            "Staff - directory and posts; Health facility record - shift roster and attendance",
        ),
        info_table(
            [
                ["Facility code", ""],
                ["Facility name, exactly as on the register", ""],
                ["Tehsil and union council", ""],
                ["Sub-division", ""],
                ["Reports to", ""],
            ],
            [0.38 * CONTENT_W, 0.62 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "#",
                "Name of officer / official",
                "Designation (from the list below)",
                "M/F",
                "Regular / Contract",
                "On roster since",
                "Contact number",
                "Shifts M E N",
                "Vacant?",
            ],
            rows=14,
            widths=[
                0.04 * CONTENT_W,
                0.19 * CONTENT_W,
                0.19 * CONTENT_W,
                0.05 * CONTENT_W,
                0.11 * CONTENT_W,
                0.10 * CONTENT_W,
                0.13 * CONTENT_W,
                0.11 * CONTENT_W,
                0.08 * CONTENT_W,
            ],
            note=(
                "Write one row per person, including vacant posts - put 'Vacant' in the name "
                "column and tick the last column. Under Shifts, circle every shift the person "
                "may be rostered for: M morning, E evening, N night. A facility working office "
                "hours only needs M. Continue on a second sheet if the roster is longer."
            ),
        ),
        Spacer(1, 5),
        info_table(
            [["Area of jurisdiction, where it is wider than this facility", ""]],
            [0.42 * CONTENT_W, 0.58 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        P("Designation list - pick the closest, do not invent a spelling", "h2"),
        info_table(
            [
                ["Group", "Designations"],
                [
                    "Doctors",
                    "Medical Specialist, Senior Medical Officer (SMO), Medical Officer (MO), "
                    "Medical Officer (fixed pay), Woman Medical Officer (WMO), Dental Surgeon",
                ],
                [
                    "Paramedics",
                    "Charge Nurse, Lady Health Visitor (LHV), Dai, Dispenser, Pharmacist, "
                    "Medical Technician, Junior Clinical Technician, Lab Technician, "
                    "EPI Technician, Malaria Supervisor, Physiotherapist, ECG Technician",
                ],
                [
                    "Support staff",
                    "Ward Orderly, Ward Attendant, OT Attendant, Chowkidar, Sweeper, "
                    "Beshti / Water carrier, Laundry man, Mali, Cook, Driver, Plumber, Clerk",
                ],
            ],
            [0.22 * CONTENT_W, 0.78 * CONTENT_W],
        ),
        Spacer(1, 4),
        P(
            "The portal groups every designation into doctor, paramedic or support staff to work "
            "out shift coverage. A spelling it cannot place still appears in the directory, but "
            "it does not count towards minimum staffing - which is why the list above matters.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (facility in-charge)", "Received by (sub-division office)"]),
    ]


def f5():
    return [
        *form_header(
            "Form 5",
            "School staff roster",
            "School head, verified by the DEO office",
            "Once, then on every posting, transfer or retirement. Raises the roster version.",
            "Staff - directory; School record - roster; the daily report's attendance list",
        ),
        info_table(
            [
                ["EMIS code and school name", ""],
                ["New roster version (RV__)", ""],
                ["Effective from (DD-MM-YYYY)", ""],
                ["Working teachers on this roster", ""],
            ],
            [0.38 * CONTENT_W, 0.62 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Staff code",
                "Name",
                "Designation",
                "M/F",
                "BPS",
                "Regular / Contract",
                "On roster since",
            ],
            rows=14,
            widths=[
                0.11 * CONTENT_W,
                0.26 * CONTENT_W,
                0.20 * CONTENT_W,
                0.06 * CONTENT_W,
                0.07 * CONTENT_W,
                0.16 * CONTENT_W,
                0.14 * CONTENT_W,
            ],
            note=(
                "Staff codes run T101, T102, ... within the school and never change once issued. "
                "Designations: Headmaster, Headmistress, SST, PST, CT, AT, TT, DM, PET, "
                "Naib Qasid, Chowkidar."
            ),
        ),
        Spacer(1, 5),
        P(
            "The daily report quotes this roster version. Until this form reaches the district "
            "server, a report that names a new teacher is rejected as a roster mismatch - so send "
            "this form before the first report that uses it.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (school head)", "Verified by (DEO office)"]),
    ]


def f6():
    return [
        *form_header(
            "Form 6",
            "Institution site and profile record",
            "School head or facility in-charge, verified by the monitoring officer",
            "Once, then after any construction, extension or change of tenure",
            "School record and Health facility record - the profile fields",
        ),
        field_rows(
            [
                ("EMIS or facility code", "required"),
                ("Register reference", "office file number for this institution"),
                ("Year established", "4 digits"),
                ("Site address", "village or union council, tehsil, district"),
                ("Operating hours", "e.g. Monday-Friday 08:00-14:00, or 24-hour duty roster"),
                ("Land or site area", "e.g. 12 kanal"),
                ("Building tenure", "Government owned / Rented / Donated / Shared"),
                ("Total rooms", "whole number"),
                ("Usable rooms", "whole number, not more than total rooms"),
                ("Catchment population", "whole number, if a figure exists"),
                ("Last monitoring visit", "DD-MM-YYYY"),
                ("Next monitoring visit", "DD-MM-YYYY"),
                ("Monitoring officer", "name and office"),
            ]
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (institution)", "Verified by (monitoring officer)"]),
    ]


def f7():
    return [
        *form_header(
            "Form 7",
            "Asset register",
            "School head or facility in-charge",
            "Once, then at each physical verification",
            "School record and Health facility record - asset register",
        ),
        info_table(
            [["EMIS or facility code and name", ""], ["Date of verification", ""]],
            [0.38 * CONTENT_W, 0.62 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            ["#", "Asset", "Quantity held", "Of which working", "Checked on", "Custodian"],
            rows=12,
            widths=[
                0.05 * CONTENT_W,
                0.33 * CONTENT_W,
                0.14 * CONTENT_W,
                0.15 * CONTENT_W,
                0.14 * CONTENT_W,
                0.19 * CONTENT_W,
            ],
            note=(
                "'Of which working' can never exceed 'Quantity held'. A line not checked for more "
                "than three days is shown as stale in the portal."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Verified by (institution)", "Countersigned by (office)"]),
    ]


def f8():
    return [
        *form_header(
            "Form 9",
            "Infrastructure and equipment checklist",
            "School head or facility in-charge",
            "Weekly, and immediately when an item fails",
            "Facilities and map - infrastructure checklist; the institution record",
        ),
        info_table(
            [["EMIS or facility code and name", ""], ["Checked on (DD-MM-YYYY)", ""]],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        P(
            "Tick one box per line. A failed item needs a note saying what is wrong - that note "
            "is what the maintenance follow-up is raised from. An item not checked for more than "
            "three days is shown as stale in the portal, so check the whole list together.",
        ),
        Spacer(1, 5),
        checklist(
            [
                "Drinking water",
                "Electricity",
                "Usable toilets",
                "Boundary wall",
                "Ramp access",
                "Equipment: furniture and boards (school)",
                "Equipment: generator or vaccine fridge (health)",
            ],
            ["Working", "Not working"],
            ["What is wrong, and what is needed"],
        ),
        Spacer(1, 7),
        text_block("Any other observation about the building or site", 26 * mm),
        Spacer(1, 7),
        signature_block(["Checked by", "Seen by (monitoring officer)"]),
    ]


def f9():
    return [
        *form_header(
            "Form 10",
            "Class and student record",
            "School head or class teacher",
            "At admission and at each class promotion",
            "School record - students and class tabs",
        ),
        info_table(
            [["EMIS code and school name", ""], ["Class", ""], ["Session", ""]],
            [0.30 * CONTENT_W, 0.70 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Roll",
                "Student name",
                "Father's name",
                "Age",
                "M/F",
                "Days attended",
                "Of total days",
                "Biometric / Manual",
            ],
            rows=14,
            widths=[
                0.06 * CONTENT_W,
                0.22 * CONTENT_W,
                0.22 * CONTENT_W,
                0.06 * CONTENT_W,
                0.06 * CONTENT_W,
                0.12 * CONTENT_W,
                0.12 * CONTENT_W,
                0.14 * CONTENT_W,
            ],
            note="Enrolment totals on the daily report must agree with the number of rows here.",
        ),
        Spacer(1, 5),
        text_block(
            "Subjects taught to this class - list them once for the whole class, "
            "e.g. Urdu, English, Mathematics, Islamiyat, General Science",
            14 * mm,
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (class teacher)", "Verified by (school head)"]),
    ]


def f10():
    return [
        *form_header(
            "Form 11",
            "Daily school report (A1)",
            "School head, every working day",
            "Daily by 10:00. Saturdays, Sundays and holidays are not expected.",
            "Field app - the four-step report; Reports inbox; Overview reporting progress",
        ),
        P(
            "This is the form the field app fills in four steps: <b>Today</b> (date, session and "
            "connection), <b>Staff attendance</b>, <b>Class totals</b>, then <b>Send</b>. On "
            "paper it is one page. Fill it in the morning, send it by app or SMS, and keep this "
            "copy for the file.",
        ),
        Spacer(1, 4),
        info_table(
            [
                ["EMIS code and school name", ""],
                ["Report date (DD-MM-YYYY)", ""],
                ["Roster version quoted (RV__)", ""],
                ["Report sequence number for today", ""],
            ],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        P("Step 1 - Connection used", "h2"),
        tick_row("Connection", ["Online (app)", "SMS only", "No signal - saved on phone"]),
        Spacer(1, 6),
        P("Step 2 - Staff attendance (one line per teacher on the roster)", "h2"),
        *grid_form(
            ["Staff code", "Name", "Present", "Absent", "Approved leave", "Official duty"],
            rows=10,
            widths=[
                0.12 * CONTENT_W,
                0.32 * CONTENT_W,
                0.14 * CONTENT_W,
                0.14 * CONTENT_W,
                0.14 * CONTENT_W,
                0.14 * CONTENT_W,
            ],
            note="Every teacher on the roster must be marked. One tick per line.",
        ),
        Spacer(1, 6),
        P("Step 3 - Class totals", "h2"),
        *grid_form(
            [
                "Class",
                "Enrolled boys",
                "Enrolled girls",
                "Present boys",
                "Present girls",
                "Absent",
            ],
            rows=12,
            widths=[
                0.18 * CONTENT_W,
                0.17 * CONTENT_W,
                0.17 * CONTENT_W,
                0.16 * CONTENT_W,
                0.16 * CONTENT_W,
                0.16 * CONTENT_W,
            ],
            note=(
                "Classes: Katchi and 1-5 for primary, to 8 for middle, to 10 for high, 11-12 for "
                "higher secondary. Present can never exceed enrolled - such a report is held for "
                "correction."
            ),
        ),
        Spacer(1, 5),
        tick_row("Equipment in working order today", ["Yes", "No"]),
        Spacer(1, 6),
        P("Step 4 - Send", "h2"),
        info_table(
            [
                ["Observed at (HH:MM)", ""],
                ["Sent at (HH:MM)", ""],
                ["Sent by (name and mobile)", ""],
                ["Remarks", ""],
            ],
            [0.30 * CONTENT_W, 0.70 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        signature_block(["Reported by (school head)", "Received at district (office use)"]),
    ]


def f11():
    return [
        *form_header(
            "Form 12",
            "Health shift report (H1)",
            "Health facility in-charge, every shift",
            "Morning, evening and night at round-the-clock facilities; morning only at "
            "dispensaries, MCH centres and labour suits",
            "Field app - shift report; Reports inbox; Health facilities - shift coverage",
        ),
        info_table(
            [
                ["Facility code and name", ""],
                ["Shift date (DD-MM-YYYY)", ""],
                ["Roster version quoted (RV__)", ""],
                ["Report sequence number", ""],
            ],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 5),
        tick_row("Shift", ["Morning 08:00-14:00", "Evening 14:00-20:00", "Night 20:00-08:00"]),
        tick_row("Connection", ["Online (app)", "SMS only", "No signal - saved"]),
        Spacer(1, 6),
        P("Roster versus actual (one line per person rostered for this shift)", "h2"),
        *grid_form(
            ["Staff code", "Name", "Group", "Present", "Late", "Absent", "Leave", "Replacement"],
            rows=11,
            widths=[
                0.10 * CONTENT_W,
                0.24 * CONTENT_W,
                0.14 * CONTENT_W,
                0.10 * CONTENT_W,
                0.08 * CONTENT_W,
                0.09 * CONTENT_W,
                0.09 * CONTENT_W,
                0.16 * CONTENT_W,
            ],
            note=(
                "Group is Doctor, Paramedic or Support staff. For a replacement, write whose duty "
                "is being covered in the last column."
            ),
        ),
        Spacer(1, 6),
        P("Patients, beds and services", "h2"),
        info_table(
            [
                ["OPD patients seen this shift", ""],
                ["Emergency cases", ""],
                ["Admissions / discharges / referrals", ""],
                ["Beds available of beds total", ""],
                ["ICU beds occupied of ICU beds total", ""],
            ],
            [0.40 * CONTENT_W, 0.60 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 4),
        checklist(
            [
                "Lab",
                "X-ray",
                "Ultrasound",
                "Ambulance",
                "Oxygen",
                "Delivery room",
                "Equipment: generator or vaccine fridge",
            ],
            ["Up / Yes", "Down / No"],
            ["If down, what is wrong"],
        ),
        Spacer(1, 6),
        P("Handover notes", "h2"),
        info_table(
            [
                ["Faults reported", ""],
                ["Stock-outs", ""],
                ["Service interruptions during the shift", ""],
                ["Handover acknowledged at (HH:MM) and by whom", ""],
            ],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        signature_block(["Shift in-charge", "Next shift in-charge (acknowledgement)"]),
    ]


def f12():
    """Printed landscape: eleven columns do not fit across a portrait page."""
    w = LAND_CONTENT_W
    return [
        *form_header(
            "Form 13",
            "Patient daybook",
            "Health facility in-charge or OPD clerk",
            "Every patient, as seen",
            "Health facility record - Patients tab",
            width=w,
        ),
        info_table(
            [["Facility code and name", ""], ["Date", ""]],
            [0.20 * w, 0.80 * w],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Time",
                "Patient name",
                "Age",
                "Sex",
                "CNIC",
                "Complaint",
                "Diagnosis",
                "Medicine given",
                "Attending doctor",
                "Outcome",
                "Follow-up",
            ],
            rows=17,
            widths=[
                0.050 * w,
                0.140 * w,
                0.040 * w,
                0.040 * w,
                0.110 * w,
                0.120 * w,
                0.120 * w,
                0.115 * w,
                0.115 * w,
                0.080 * w,
                0.070 * w,
            ],
            note=(
                "Sex: M or F. Outcome: Treated, Admitted, Referred or Under observation. "
                "Follow-up is a date, or blank where none is needed."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Entered by", "Checked by (in-charge)"], width=w),
    ]


def f13():
    return [
        *form_header(
            "Form 14",
            "Doctor duty and workload record",
            "Facility in-charge, from the service record",
            "Once per doctor, then on transfer. Workload columns monthly.",
            "Health facility record - Doctors tab; Staff record - doctor detail",
        ),
        info_table(
            [["Facility code and name", ""], ["Month", ""]],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Staff code",
                "Doctor's name",
                "Qualification",
                "Specialisation",
                "Department",
                "Years of service",
                "Patients seen today",
                "Patients this month",
            ],
            rows=10,
            widths=[
                0.09 * CONTENT_W,
                0.18 * CONTENT_W,
                0.13 * CONTENT_W,
                0.15 * CONTENT_W,
                0.15 * CONTENT_W,
                0.10 * CONTENT_W,
                0.10 * CONTENT_W,
                0.10 * CONTENT_W,
            ],
            note=(
                "Only a woman doctor may be recorded against Gynae and Obstetrics. The staff code "
                "must already exist on Form 4."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (in-charge)", "Verified by (DHO office)"]),
    ]


def f14():
    return [
        *form_header(
            "Form 16",
            "Daily collection summary",
            "Facility accounts clerk",
            "Daily at close of OPD",
            "Health facilities - Revenue column; Health facility record - Billing tab",
        ),
        info_table(
            [["Facility code and name", ""], ["Date", ""]],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        field_rows(
            [
                ("OPD fees collected (PKR)", "whole rupees"),
                ("Laboratory charges (PKR)", "whole rupees"),
                ("Bed charges (PKR)", "whole rupees"),
                ("Surgery fees (PKR)", "whole rupees, 0 where no theatre"),
                ("Medicine charges (PKR)", "whole rupees"),
                ("Total collected (PKR)", "must equal the five lines above"),
                ("Total waived (PKR)", "free treatment given, in rupees"),
                ("Patients charged", "count"),
                ("Patients waived", "count"),
                ("Deposited on (date) and receipt no.", "treasury or bank reference"),
            ]
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (accounts clerk)", "Verified by (in-charge)"]),
    ]


def f15():
    return [
        *form_header(
            "Form 17",
            "Gate attendance register and manual override",
            "Institution gate keeper or clerk",
            "Daily. The override part only when the device fails.",
            "School record and Health facility record - Attendance tab",
        ),
        P(
            "Where a biometric device is installed it writes these rows itself. This form is the "
            "paper fallback and the record of any manual override, which the portal shows as "
            "'Manual override' so an officer can see it was not a scan.",
        ),
        Spacer(1, 4),
        info_table(
            [["EMIS or facility code and name", ""], ["Date", ""]],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Staff code",
                "Name",
                "Designation",
                "Check in",
                "Check out",
                "Method",
                "Reason for manual entry",
            ],
            rows=14,
            widths=[
                0.10 * CONTENT_W,
                0.21 * CONTENT_W,
                0.18 * CONTENT_W,
                0.09 * CONTENT_W,
                0.09 * CONTENT_W,
                0.13 * CONTENT_W,
                0.20 * CONTENT_W,
            ],
            note=(
                "Method: Fingerprint, NFC card or Manual override. Expected check-in is 08:00; "
                "the portal marks over 10 minutes late as Late and over 30 as Very late."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Entered by", "Verified by (head of institution)"]),
    ]


def f16():
    return [
        *form_header(
            "Form 18",
            "Class-wise daily attendance",
            "Class teacher, collected by the school head",
            "Daily, kept at the school and reported weekly",
            "School record - Class attendance tab",
        ),
        info_table(
            [["EMIS code and school name", ""], ["Week beginning", ""]],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Date",
                "Day",
                "Class",
                "Enrolled boys",
                "Enrolled girls",
                "Present boys",
                "Present girls",
                "Remarks",
            ],
            rows=12,
            widths=[
                0.10 * CONTENT_W,
                0.08 * CONTENT_W,
                0.12 * CONTENT_W,
                0.12 * CONTENT_W,
                0.12 * CONTENT_W,
                0.12 * CONTENT_W,
                0.12 * CONTENT_W,
                0.22 * CONTENT_W,
            ],
            note=(
                "Schools are closed on Saturday and Sunday; leave those days out. Remarks explain "
                "any day below about 78 per cent attendance."
            ),
        ),
        Spacer(1, 6),
        P("Whole-school summary for the week", "h2"),
        *grid_form(
            [
                "Date",
                "Students enrolled",
                "Students present",
                "Staff on roster",
                "Staff present",
                "Late arrivals",
                "Remarks",
            ],
            rows=5,
            widths=[
                0.11 * CONTENT_W,
                0.14 * CONTENT_W,
                0.14 * CONTENT_W,
                0.13 * CONTENT_W,
                0.13 * CONTENT_W,
                0.11 * CONTENT_W,
                0.24 * CONTENT_W,
            ],
            note=(
                "One line per working day. This is what the school record's attendance history "
                "shows, so it must agree with the daily reports already sent."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (class teacher)", "Verified by (school head)"]),
    ]


def f17():
    return [
        *form_header(
            "Form 19",
            "Complaint registration",
            "Any office or institution in the complaint's scope",
            "On receipt of the complaint",
            "Complaints - register and complaint detail; the institution record",
        ),
        field_rows(
            [
                ("Institutions complained about", "required - one or more codes. One complaint may cover several schools and health facilities together."),
                ("Title", "required - one line, at least 5 characters, e.g. 'No drinking water at three schools in Mirali'"),
                ("Category", "required - Infrastructure / Staff attendance / Service availability / Sanitation / Equipment / Other"),
                ("Priority", "required - Critical / High / Medium / Low"),
                ("Assigned office", "required - the office that will act: DEO office, DHO office, AC office, district coordination cell"),
                ("Description", "required - what happened, which services are affected, what action is needed"),
                ("Raised by", "name, office or complainant, and contact"),
                ("Date and time received", "DD-MM-YYYY and HH:MM"),
                ("How it arrived", "In person / Telephone / SMS / Written / Inspection"),
            ]
        ),
        Spacer(1, 5),
        P(
            "A complaint covering institutions in more than one office's scope can only be "
            "updated by a district-wide officer. Keep the institution list to the facilities "
            "actually affected.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Registered by", "Assigned to (office and officer)"]),
    ]


def f18():
    return [
        *form_header(
            "Form 20",
            "Complaint action and resolution",
            "The assigned office, at every step",
            "On each action, and on closure",
            "Complaints - progress, reassignment and resolution history",
        ),
        info_table(
            [["Complaint number", ""], ["Institutions covered", ""]],
            [0.30 * CONTENT_W, 0.70 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            ["Date", "Time", "Action taken or decision", "New status", "Reassigned to", "By (name and office)"],
            rows=10,
            widths=[
                0.09 * CONTENT_W,
                0.07 * CONTENT_W,
                0.37 * CONTENT_W,
                0.12 * CONTENT_W,
                0.15 * CONTENT_W,
                0.20 * CONTENT_W,
            ],
            note=(
                "Status: Open, In progress or Resolved. Every line is kept; nothing is "
                "overwritten, so the full history stays readable."
            ),
        ),
        Spacer(1, 5),
        text_block("Resolution note - what was actually fixed, and who confirmed it", 24 * mm),
        Spacer(1, 4),
        info_table(
            [["Confirmed by the institution head on (date)", ""]],
            [0.46 * CONTENT_W, 0.54 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        signature_block(["Action officer", "Approved by"]),
    ]


def f19():
    return [
        *form_header(
            "Form 21",
            "Inspection finding and follow-up",
            "Inspector, DEO/DHO office or AC office",
            "On every inspection visit and whenever a finding is raised or closed",
            "Review queue - item detail, evidence and timeline",
        ),
        field_rows(
            [
                ("Institution code and name", "required"),
                ("Type of finding", "required - No report by 10:00 / Implausible totals / Below minimum staffing / Roster version mismatch / Stale record / Critical facility issue / Inspector finding"),
                ("Severity", "required - Critical / High / Medium / Low"),
                ("Date and time detected", "required - DD-MM-YYYY and HH:MM"),
                ("What was found", "required - one or two sentences, plainly"),
                ("Why it matters", "required - the consequence if nothing is done"),
                ("Evidence", "the figures behind it: shift id, OPD count, roster version, photograph reference"),
                ("Assigned owner", "required - the officer who must act"),
                ("Status", "required - Open / In review / Closed"),
            ]
        ),
        Spacer(1, 6),
        P("Follow-up and closure", "h2"),
        *grid_form(
            ["Date", "Action or observation", "By (name and office)", "Status after this entry"],
            rows=6,
            widths=[
                0.11 * CONTENT_W,
                0.46 * CONTENT_W,
                0.23 * CONTENT_W,
                0.20 * CONTENT_W,
            ],
            note="A finding may only be closed with a note saying what was done.",
        ),
        Spacer(1, 6),
        signature_block(["Raised by (inspector)", "Closed by (owner)"]),
    ]


def f20():
    return [
        *form_header(
            "Form 22",
            "Report verification decision",
            "Verifying officer at the DEO or DHO office",
            "On every report held for verification",
            "Reports inbox - accept or request correction; the verified status on every screen",
        ),
        P(
            "A received report is parsed and checked automatically, then waits for an officer. "
            "This form records the decision that turns a received report into a verified one, or "
            "sends it back for correction.",
        ),
        Spacer(1, 4),
        field_rows(
            [
                ("Report number", "required - e.g. RPT-806025-20261123-010"),
                ("Institution code and name", "required"),
                ("Report date and session", "required"),
                ("Channel", "App or SMS"),
                ("Roster version quoted", "must match the district server's version"),
                ("Automatic checks", "note which passed and which flagged"),
                ("Decision", "required - Accept and verify / Request correction"),
                ("Reason, if a correction is requested", "required for a correction - the exact field to fix, so the institution can re-send"),
                ("Verified by", "required - name, designation and office"),
                ("Verified at", "required - DD-MM-YYYY and HH:MM"),
            ]
        ),
        Spacer(1, 5),
        P(
            "A correction is sent as a new revision of the report. Earlier revisions stay in the "
            "register, so the correction history is visible.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Verifying officer", "Countersigned by (head of office)"]),
    ]


def chapter_slips():
    """The small papers that create the register rows."""
    out = [
        P("4. Point-of-service slips", "h1"),
        P(
            "A register row does not begin life in a register. It begins as a slip handed to a "
            "patient at a counter, a prescription carried to a dispenser, a leave application "
            "sanctioned by a head, an inspection note left behind by an officer. These are "
            "those papers. Each one says what it becomes, so a clerk filling a register at the "
            "end of the day knows exactly which slips to work from, and an officer reading a "
            "figure on screen can ask to see the paper behind it.",
        ),
        P(
            "The slips are deliberately small - most are a third of a page, written in "
            "duplicate where someone takes a copy away. Print them as pads. Where a slip "
            "carries something the portal does not store, it says so rather than pretending "
            "the field exists on screen.",
        ),
        Spacer(1, 7),
    ]
    section = None
    groups = [
        ("Health facilities - the patient's journey", [0, 1, 2, 3, 4, 5, 6, 7, 8]),
        ("Schools - the student's record", [9, 10, 11]),
        ("Both - staff, duty and oversight", [12, 13, 14, 15, 16, 17]),
    ]
    for heading, indexes in groups:
        out.append(P(heading.upper(), "section"))
        out.append(Spacer(1, 4))
        for i in indexes:
            out.append(slip(SLIPS[i]))
        section = heading
    assert section
    return out


def appendix_sms():
    payload_school = (
        "A1|64025|20261123|M|RV04|R010|A:T104,T109|L:T112|C:1|S:K=18/0,1=22/0,2=19/0,"
        "3=17/0,4=15/0,5=14/0"
    )
    payload_health = (
        "H1|806017|20261123|M|RV03|R004|A:T118|C:1|X:T121=T,T130=R|B:12/60|P:418|"
        "V:0=1,1=1,2=0,3=1,4=1,5=1|E:1|N:..."
    )
    return [
        P("Appendix A - Sending a report without internet", "h1"),
        P(
            "Where there is no Wi-Fi and no mobile data but cellular SMS service works, a report "
            "goes out as coded text. The app builds the code; this appendix is for reading it, "
            "and for writing it by hand when the app is unavailable. Long reports are split into "
            "several SMS segments and reassembled by the district server.",
        ),
        Spacer(1, 4),
        P("Grammar", "h2"),
        info_table(
            [
                ["Part", "Meaning", "Example"],
                ["Type", "A1 school day, H1 health shift", "A1"],
                ["Code", "EMIS code or facility code", "64025"],
                ["Date", "YYYYMMDD", "20261123"],
                ["Session", "M morning, E evening, N night", "M"],
                ["Roster", "roster version quoted", "RV04"],
                ["Sequence", "R and three digits, counts the day's reports", "R010"],
                ["A:", "staff codes absent", "A:T104,T109"],
                ["L:", "staff codes on approved leave", "L:T112"],
                ["D:", "staff codes on official duty", "D:T107"],
                ["C:", "1 if the report is complete, 0 if partial", "C:1"],
                ["S:", "class totals, class=present boys/present girls (K is Katchi)", "S:K=18/0,1=22/0"],
                ["X:", "shift exceptions: T late, R replacement, C on-call, O off-duty", "X:T121=T"],
                ["B:", "beds available / beds total", "B:12/60"],
                ["P:", "OPD patients this shift", "P:418"],
                ["V:", "services, position=1 up or 0 down, in the order Lab, X-ray, Ultrasound, Ambulance, Oxygen, Delivery room", "V:0=1,1=1,2=0"],
                ["E:", "equipment in order, 1 or 0", "E:1"],
                ["N:", "handover notes, encoded", "N:..."],
            ],
            [0.13 * CONTENT_W, 0.57 * CONTENT_W, 0.30 * CONTENT_W],
        ),
        Spacer(1, 7),
        P("A school day, written out", "h2"),
        Paragraph(payload_school, S["mono"]),
        Spacer(1, 6),
        P("A health shift, written out", "h2"),
        Paragraph(payload_health, S["mono"]),
        Spacer(1, 7),
        P(
            "The vertical bar costs two characters of the 160-character SMS allowance, so a long "
            "school report runs to two or three segments. The district server validates each "
            "reassembled report, updates the institution record, attendance and the district "
            "figures, and sends an acknowledgement back by SMS. SMS carries text and numbers "
            "only - never a photograph or an attachment.",
        ),
    ]


def appendix_lists():
    return [
        P("Appendix B - Code lists", "h1"),
        P("Every list the forms refer to, in one place. Use these exact words.", "body"),
        Spacer(1, 3),
        info_table(
            [
                ["List", "Values"],
                ["Sub-divisions", "Miranshah, Mirali, Razmak"],
                [
                    "Tehsils",
                    "Miranshah, Ghulam Khan, Datta Khel, Shawal, Mirali, Spinwam, Shewa, "
                    "Razmak, Dossali, Garyum",
                ],
                ["School levels", "Primary, Middle, High, Higher Secondary"],
                ["School sections", "Boys (male section), Girls (female section)"],
                ["School register status", "Functional, Non-functional, Closed"],
                [
                    "Health categories",
                    "DHQ district headquarters hospital, THQ tehsil headquarters hospital, "
                    "Type D hospital, CH civil hospital, RHC rural health centre, "
                    "BHU basic health unit, CHC civil health centre, "
                    "MCH mother and child health centre, CD civil dispensary, L/S labour suit",
                ],
                ["Health register status", "Functional, Non-functional (security), Non-functional (other)"],
                ["Female section (health)", "MCH centres and labour suits"],
                ["School staff designations", "Headmaster, Headmistress, SST, PST, CT, AT, TT, DM, PET, Naib Qasid, Chowkidar"],
                ["Staff groups (health)", "Doctor, Paramedic, Support staff"],
                ["School attendance marks", "Present, Absent, Approved leave, Official duty"],
                ["Shift attendance marks", "Present, Late, Replacement, On-call, Off-duty, Absent, Leave"],
                [
                    "Report status",
                    "Draft (saved on phone), Sent, Received, Pending verification, Verified, "
                    "Rejected, No report",
                ],
                ["Services (health)", "Lab, X-ray, Ultrasound, Ambulance, Oxygen, Delivery room"],
                ["Infrastructure items", "Drinking water, Electricity, Usable toilets, Boundary wall, Ramp access, Equipment"],
                ["Complaint categories", "Infrastructure, Staff attendance, Service availability, Sanitation, Equipment, Other"],
                ["Complaint status", "Open, In progress, Resolved"],
                ["Priority and severity", "Critical, High, Medium, Low"],
                [
                    "Review finding types",
                    "No report by 10:00, Implausible totals, Below minimum staffing, "
                    "Roster version mismatch, Stale record, Critical facility issue, "
                    "Inspector finding",
                ],
                ["Review status", "Open, In review, Closed"],
                ["Shifts", "Morning 08:00-14:00, Evening 14:00-20:00, Night 20:00-08:00"],
                ["Attendance methods", "Fingerprint, NFC card, Manual override"],
            ],
            [0.24 * CONTENT_W, 0.76 * CONTENT_W],
        ),
    ]


# Every record the portal holds, and the form that fills it. Checked against the
# exported interfaces in src/data/mock.ts: if a record appears there and not here,
# somebody is being asked to look at data nobody was asked to collect.
COVERAGE = [
    ("Facility (school)", "Name, code, level, section, tehsil, village, status, coordinates", "Form 1"),
    ("Facility (health)", "Name, code, category, sub-division, union council, status", "Forms 2, 3"),
    ("InfraFlag, equipment", "Water, electricity, toilets, boundary wall, ramp, equipment", "Form 9"),
    ("InstitutionProfile", "Established, address, hours, area, tenure, rooms, catchment, visits", "Form 6"),
    ("RegisterAsset", "Asset, quantity, working, checked on, custodian", "Form 7"),
    ("Staff (school)", "Code, name, designation, sex, BPS, employment, on roster since", "Form 5"),
    ("Staff (health)", "Name, designation, sex, employment, contact, shift eligibility", "Form 4"),
    ("PostLine", "Doctors, paramedics and support staff sanctioned and filled", "Form 2"),
    ("SchoolDay, ClassRow", "Staff marks and class enrolled / present totals", "Form 11"),
    ("Report, LifecycleStep", "Date, session, channel, roster, sequence, times sent", "Forms 10, 11"),
    ("Shift, ShiftAssignment", "Roster versus actual, status per person, replacements", "Form 12"),
    ("Shift services, handover", "Services up or down, faults, stock-outs, interruptions", "Form 12"),
    ("FacilityPatientStats", "OPD, emergency, admissions, discharges, referrals, beds, ICU", "Form 12"),
    ("DaybookEntry", "Time, patient, age, sex, CNIC, complaint, diagnosis, medicine", "Form 13"),
    ("TreatmentLogEntry", "Examination, treatment, lab tests, outcome, fee, waiver, follow-up", "Form 15"),
    ("DoctorProfile", "Qualification, specialisation, department, years, workload", "Form 14"),
    ("FacilityBilling", "OPD, lab, bed, surgery and medicine collection, waivers", "Form 16"),
    ("BiometricLog", "Check in, check out, method, manual override reason", "Form 17"),
    ("StudentRecord", "Name, father's name, age, sex, class, roll, subjects, attendance", "Form 10"),
    ("ClassDailyAttendance", "Class-wise enrolled and present, by day", "Form 18"),
    ("DailyAttendanceRow", "Whole-school weekly totals, staff present, late arrivals", "Form 18"),
    ("Complaint", "Institutions, title, category, priority, owner, description", "Form 19"),
    ("Complaint timeline", "Each action, status change, reassignment and the resolution", "Form 20"),
    ("ReviewItem, ReviewEvent", "Finding, severity, evidence, owner, follow-up, closure", "Form 21"),
    ("Report verification", "Accept or request correction, reason, officer, time", "Form 22"),
    ("BudgetLine", "Allocated, spent and committed per category per department", "Form 23"),
    ("Role scope", "Which officer holds which role, department, sub-division, section", "Form 24"),
    ("Report, the day's log", "Which returns went out, when, by which channel, and why not", "Form 8"),
    ("SmsEntry", "Built by the app from the report; never written by hand", "Appendix A"),
]


# Record types the portal derives rather than collects, so they have no form.
DERIVED_RECORDS = {
    "LifecycleStep",  # built from the report's own timestamps
    "ReviewEvent",  # each line of a review item's timeline (Form 21)
    "DailyBillingRow",  # the week, added up from Form 16
    "Shift",  # the shift itself; its contents are Form 12
    "ClassRow",  # one line of Form 11
    "ShiftAssignment",  # one line of Form 12
    "InfraFlag",  # one line of Form 9
}


def check_coverage():
    """Fail the build if a record in src/data/mock.ts has no form in this manual.

    This is the whole point of Appendix D: a screen must never show a value that
    no form asks anyone to write down. Adding an interface to mock.ts without
    adding it here stops the manual from building.
    """
    source = (ROOT / "src" / "data" / "mock.ts").read_text(encoding="utf8")
    declared = set(re.findall(r"export interface (\w+) \{", source))
    mentioned = " ".join(row[0] for row in COVERAGE)
    covered = {name for name in declared if name in mentioned}
    missing = sorted(declared - covered - DERIVED_RECORDS)
    if missing:
        raise SystemExit(
            "These records are in src/data/mock.ts but no form collects them: "
            + ", ".join(missing)
            + ". Add a form and list it in COVERAGE, or add the record to "
            "DERIVED_RECORDS with a note saying what produces it."
        )
    return len(declared), len(DERIVED_RECORDS)


def appendix_index(form_list):
    rows = [["Form", "Name", "Who fills it", "How often"]]
    rows += [[code, name, who, when] for code, name, who, when in form_list]
    return [
        P("Appendix C - Index of forms", "h1"),
        P(
            "The twenty-four forms, in the order they appear. Registers first, then the daily "
            "operational records, then oversight, budget and access.",
        ),
        Spacer(1, 3),
        info_table(
            rows,
            [0.10 * CONTENT_W, 0.33 * CONTENT_W, 0.33 * CONTENT_W, 0.24 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("The slips", "h2"),
        P("The small papers of chapter 4, and the register each one ends up in."),
        Spacer(1, 3),
        info_table(
            [["Slip", "Name", "Who writes it", "It becomes"]]
            + [
                [
                    x["code"],
                    x["name"],
                    x["who"].split(",")[0],
                    ", ".join(
                        f"Form {n}"
                        for n in sorted(
                            {int(m) for m in re.findall(r"Form (\d+)", x["feeds"])}
                        )
                    )
                    or "kept at the institution",
                ]
                for x in SLIPS
            ],
            [0.09 * CONTENT_W, 0.33 * CONTENT_W, 0.28 * CONTENT_W, 0.30 * CONTENT_W],
        ),
        Spacer(1, 8),
        P("Keeping the forms and the portal in step", "h2"),
        P("3. The forms", "h1"),
        P(
            "Each form that follows is a page of its own, so it can be printed and filled on its "
            "own. The band under the title says who fills it, how often, and where its values "
            "appear in the portal. Two forms print landscape, because their columns do not fit "
            "across a portrait page.",
        ),
        Spacer(1, 4),
        P(
            "This manual is generated by "
            "<font name='Courier' size='7.6'>scripts/build_forms_manual.py</font>. When a record "
            "gains or loses a field in the code, change its form in that script in the same "
            "commit and re-run it, so the paper a clerk fills and the screen an officer reads "
            "never disagree.",
        ),
    ]


def f_treatment():
    """Printed landscape: the clinical columns do not fit across a portrait page."""
    w = LAND_CONTENT_W
    return [
        *form_header(
            "Form 15",
            "Doctor's treatment register",
            "The attending doctor, countersigned by the facility in-charge",
            "Every patient the doctor treats",
            "Health facility record - Treatments tab; Staff record - the doctor's own log",
            width=w,
        ),
        info_table(
            [
                ["Facility code and name", ""],
                ["Doctor's name and staff code", ""],
                ["Date", ""],
            ],
            [0.20 * w, 0.80 * w],
            header=False,
        ),
        Spacer(1, 5),
        P(
            "Form 13 is the facility's daybook - who came in. This register is the clinical "
            "record of what the doctor did, and it carries the fee. The two must agree: the "
            "daybook rows naming this doctor and the rows here are the same patients.",
        ),
        Spacer(1, 5),
        *grid_form(
            [
                "Time",
                "Patient name",
                "Age",
                "Sex",
                "Complaint",
                "Examination findings",
                "Diagnosis",
                "Treatment given",
                "Medicine",
                "Lab tests",
                "Outcome",
                "Fee (PKR)",
                "Waived",
                "Follow-up",
            ],
            rows=15,
            widths=[
                0.042 * w,
                0.100 * w,
                0.038 * w,
                0.038 * w,
                0.090 * w,
                0.105 * w,
                0.090 * w,
                0.095 * w,
                0.082 * w,
                0.076 * w,
                0.070 * w,
                0.052 * w,
                0.055 * w,
                0.067 * w,
            ],
            note=(
                "Outcome: Discharged, Follow-up advised, Admitted, Referred or Under "
                "observation. Tick Waived where no fee was taken, and write 0 in the fee "
                "column. Lab tests may be left blank where none were ordered."
            ),
        ),
        Spacer(1, 6),
        signature_block(
            ["Attending doctor", "Countersigned by (facility in-charge)"], width=w
        ),
    ]


def f_daily():
    return [
        *form_header(
            "Form 8",
            "Daily returns cover sheet",
            "School head or facility in-charge, one sheet per day",
            "Every working day, filled as the day goes on and closed at the end of it",
            "Overview - reporting progress and the incoming feed; the institution's own record",
            width=CONTENT_W,
        ),
        P(
            "One sheet per institution per day. It is the day's log: which returns were filled, "
            "when each went out, and what stopped anything that did not. Keep it with the day's "
            "forms, so a monitoring officer can see in one glance whether the day is complete.",
        ),
        Spacer(1, 5),
        info_table(
            [
                ["EMIS or facility code and name", ""],
                ["Date (DD-MM-YYYY) and day", ""],
                ["Filled by (name and designation)", ""],
            ],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 7),
        P("The day's returns", "h2"),
        checklist(
            [
                "Form 11 - Daily school report, by 10:00 (school)",
                "Form 12 - Shift report, morning 08:00-14:00 (health)",
                "Form 12 - Shift report, evening 14:00-20:00 (health)",
                "Form 12 - Shift report, night 20:00-08:00 (health)",
                "Form 13 - Patient daybook, as patients are seen (health)",
                "Form 15 - Treatment register, per doctor (health)",
                "Form 16 - Collection summary, at close of OPD (health)",
                "Form 17 - Gate attendance register, at opening and closing",
                "Form 18 - Class-wise attendance, at first period (school)",
            ],
            ["Done"],
            ["Time sent", "App / SMS / saved", "If not sent, why"],
            compact=True,
            label="Return, and when it is due",
        ),
        Spacer(1, 3),
        P(
            "A school fills the school lines; a health facility fills the health lines; both "
            "fill the gate register. A line that does not apply is struck through, not left "
            "to look forgotten.",
            "small",
        ),
        Spacer(1, 6),
        P("Anything the district should know about today", "h2"),
        *grid_form(
            [
                "Time",
                "What happened",
                "What was done about it",
                "Raised as a complaint or finding?",
            ],
            rows=4,
            widths=[
                0.09 * CONTENT_W,
                0.37 * CONTENT_W,
                0.32 * CONTENT_W,
                0.22 * CONTENT_W,
            ],
            note=(
                "Staff absent without leave, a service down, a stock-out, a closure, a visitor "
                "from the district. Anything that needs an officer's attention goes on Form 19 "
                "or Form 21 as well, and the number is written here."
            ),
        ),
        Spacer(1, 6),
        signature_block(["Closed by (head of institution)", "Seen by (monitoring officer)"]),
    ]


def f_budget():
    return [
        *form_header(
            "Form 23",
            "Budget allocation and utilisation",
            "District accounts, for each department",
            "On allocation, then monthly as money is spent or committed",
            "Overview - budget allocated, spent, committed and utilisation per department",
        ),
        info_table(
            [
                ["Department", ""],
                ["Financial year", ""],
                ["Position as on (DD-MM-YYYY)", ""],
            ],
            [0.34 * CONTENT_W, 0.66 * CONTENT_W],
            header=False,
        ),
        Spacer(1, 6),
        *grid_form(
            [
                "Budget category",
                "Allocated (PKR)",
                "Spent (PKR)",
                "Committed (PKR)",
                "Balance (PKR)",
            ],
            rows=10,
            widths=[
                0.36 * CONTENT_W,
                0.16 * CONTENT_W,
                0.16 * CONTENT_W,
                0.16 * CONTENT_W,
                0.16 * CONTENT_W,
            ],
            note=(
                "Education categories: salaries and allowances, maintenance and repairs, "
                "teaching materials and supplies, furniture and equipment, utilities and "
                "communications, travel and inspection, IT and digital infrastructure. "
                "Health categories: salaries and allowances, medicines and consumables, "
                "medical equipment, maintenance and repairs, utilities, ambulance and fuel, "
                "IT and digital infrastructure."
            ),
        ),
        Spacer(1, 5),
        P(
            "Committed money is contracted but not yet paid. Spent plus committed can never "
            "exceed allocated; where it would, the excess needs a re-appropriation order "
            "before this form is submitted. Balance is allocated minus spent minus committed.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Prepared by (accounts)", "Verified by (department head)"]),
    ]


def f_roles():
    return [
        *form_header(
            "Form 24",
            "Officer, role and scope assignment",
            "District administration, for every officer given portal access",
            "On posting, transfer or change of charge",
            "The role menu: what each officer sees on every page, export and action",
        ),
        P(
            "This form decides what an officer sees. Scope is enforced on every page, every "
            "export and every action, so an officer given the wrong section or sub-division "
            "sees the wrong district.",
        ),
        Spacer(1, 4),
        field_rows(
            [
                ("Officer's name", "required - as on the posting order"),
                ("Designation and office", "required"),
                ("Portal role", "required - one of the seven roles listed below"),
                ("Department", "Education, Health, or both for a district-wide role"),
                ("Sub-division", "Miranshah / Mirali / Razmak, or the whole district"),
                ("Section", "required - Male or Female, or both for a district-wide role"),
                ("Contact number", "the number for follow-up on review items"),
                ("Effective from", "required - DD-MM-YYYY"),
                ("Replaces (name)", "the officer previously holding this charge, if any"),
            ]
        ),
        Spacer(1, 6),
        P("The roles, and what each one sees", "h2"),
        info_table(
            [
                ["Role", "Sees"],
                ["Deputy Commissioner", "The whole district, both departments, both sections"],
                ["District Education Officer (Male)", "Boys' schools, district-wide"],
                ["District Education Officer (Female)", "Girls' schools, district-wide"],
                [
                    "District Health Officer (Male)",
                    "Hospitals, health centres, dispensaries and basic health units",
                ],
                [
                    "District Health Officer (Female)",
                    "Mother and child health centres and labour suits",
                ],
                [
                    "Assistant Commissioner (Male), one per sub-division",
                    "Both departments inside that sub-division, male section only",
                ],
                [
                    "Assistant Commissioner (Female), one per sub-division",
                    "Both departments inside that sub-division, female section only",
                ],
            ],
            [0.42 * CONTENT_W, 0.58 * CONTENT_W],
        ),
        Spacer(1, 5),
        P(
            "A complaint or review item covering institutions in more than one officer's scope "
            "can only be closed by a district-wide officer. That is deliberate: nobody closes a "
            "case over institutions they cannot see.",
            "small",
        ),
        Spacer(1, 6),
        signature_block(["Proposed by", "Approved by (Deputy Commissioner)"]),
    ]


FORM_INDEX = [
    ("Form 1", "School register entry", "DEO (Male) / DEO (Female) office", "Once, then on change"),
    ("Form 2", "Health facility register entry", "Sub-division health office, DHO", "Once, then on change"),
    ("Form 3", "Non-functional and closure return", "Sub-division health office", "On closure, then monthly"),
    ("Form 4", "Health staff HR return", "Facility in-charge", "On every posting change"),
    ("Form 5", "School staff roster", "School head", "On every posting change"),
    ("Form 6", "Institution site and profile record", "School head / facility in-charge", "Once, then on change"),
    ("Form 7", "Asset register", "School head / facility in-charge", "At each verification"),
    ("Form 8", "Daily returns cover sheet", "School head / facility in-charge", "Every working day"),
    ("Form 9", "Infrastructure and equipment checklist", "School head / facility in-charge", "Weekly, and on failure"),
    ("Form 10", "Class and student record", "Class teacher", "At admission and promotion"),
    ("Form 11", "Daily school report (A1)", "School head", "Every working day by 10:00"),
    ("Form 12", "Health shift report (H1)", "Facility in-charge", "Every shift"),
    ("Form 13", "Patient daybook", "OPD clerk / in-charge", "Every patient"),
    ("Form 14", "Doctor duty and workload record", "Facility in-charge", "Per doctor; workload monthly"),
    ("Form 15", "Doctor's treatment register", "Attending doctor", "Every patient treated"),
    ("Form 16", "Daily collection summary", "Accounts clerk", "Daily"),
    ("Form 17", "Gate attendance register", "Gate keeper / clerk", "Daily"),
    ("Form 18", "Class-wise daily attendance", "Class teacher", "Daily, reported weekly"),
    ("Form 19", "Complaint registration", "Any office in scope", "On receipt"),
    ("Form 20", "Complaint action and resolution", "Assigned office", "On each action"),
    ("Form 21", "Inspection finding and follow-up", "Inspector / DEO / DHO / AC", "Per inspection"),
    ("Form 22", "Report verification decision", "Verifying officer", "Per report held"),
    ("Form 23", "Budget allocation and utilisation", "District accounts", "On allocation, then monthly"),
    ("Form 24", "Officer, role and scope assignment", "District administration", "On posting or transfer"),
]


LANDSCAPE_FORMS = (f12, f_treatment)


def appendix_coverage():
    return [
        P("Appendix D - Every record, and the form that fills it", "h1"),
        P(
            "The portal holds the record types below and nothing else. Each one is listed "
            "against the form that collects it, so a reader can check in a minute that no "
            "screen is showing data nobody was asked to write down. When a record gains a "
            "field in the code, its form in this manual gains a line at the same time.",
        ),
        Spacer(1, 3),
        info_table(
            [["Record held by the portal", "What it carries", "Filled by"]]
            + [[a, b, c] for a, b, c in COVERAGE],
            [0.26 * CONTENT_W, 0.56 * CONTENT_W, 0.18 * CONTENT_W],
        ),
        Spacer(1, 6),
        P(
            "Most of these rows are copied from a slip at the end of the day rather than "
            "written straight into the register. Chapter 4 says which slip feeds which "
            "register, and every slip carries that line itself.",
            "small",
        ),
        Spacer(1, 3),
        P(
            "Three things in the portal are produced rather than collected, so they have no "
            "form: the coded SMS payload, which the app builds from the report (Appendix A); "
            "the weekly and monthly trends, which are added up from the daily records; and the "
            "sub-division of an institution, which follows from its tehsil.",
            "small",
        ),
    ]


def main():
    records, derived = check_coverage()
    doc = build_doc()
    story = []
    story += cover()
    story.append(NextPageTemplate("body"))
    page_break(story)
    story += chapter_who()
    page_break(story)
    story += chapter_rules()

    sections = [
        ("Registers - filled once, then whenever something changes", [f1, f2, f3, f4, f5, f6, f7]),
        (
            "Daily and operational records",
            [f_daily, f8, f9, f10, f11, f12, f13, f_treatment, f14, f15, f16],
        ),
        (
            "Oversight, budget and access",
            [f17, f18, f19, f20, f_budget, f_roles],
        ),
    ]
    for heading, forms in sections:
        for index, form in enumerate(forms):
            # One page break per form, with the template of the page it opens. The
            # section heading rides on the first form's page rather than taking one.
            orientation(story, form in LANDSCAPE_FORMS)
            page_break(story)
            if index == 0:
                story.append(P(heading.upper(), "section"))
                story.append(Spacer(1, 4))
            flowables = form()
            # A spacer left at the end of a full page starts an empty one.
            while flowables and isinstance(flowables[-1], Spacer):
                flowables.pop()
            story += flowables
    orientation(story, False)
    page_break(story)

    story += chapter_slips()
    page_break(story)

    story += appendix_sms()
    page_break(story)
    story += appendix_lists()
    page_break(story)
    story += appendix_index(FORM_INDEX)
    page_break(story)
    story += appendix_coverage()

    OUT_DIR.mkdir(exist_ok=True)
    doc.build(story)

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import forms_docx

    blocks = forms_docx.build(TRACE, OUT_DOCX, TITLE, SUBTITLE, VERSION)
    print(
        f"Wrote {OUT.relative_to(ROOT)}\n"
        f"Wrote {OUT_DOCX.relative_to(ROOT)} ({blocks} blocks)\n"
        f"{len(FORM_INDEX)} forms, {len(SLIPS)} slips, "
        f"{records} record types checked ({derived} derived, the rest on a form)"
    )


if __name__ == "__main__":
    main()
