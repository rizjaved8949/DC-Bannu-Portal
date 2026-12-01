"""
Build the on-premise equipment specification for NWD Connect, as a PDF and a
Word file in "Final Docs/".

This is the companion to the hosting strategy (v2.0, 27 Nov 2026). That document
compared cloud against local and recommended a Pakistani hosted cloud; this one
answers the question it left open: if the district runs NWD Connect on its own
equipment, exactly what has to be bought, at three levels of ambition, and what
each one costs to buy and to run.

Prices are labelled S (sourced), D (derived) or E (estimate), the same way the
hosting strategy labels them. Every sourced price is a retail listing seen in
Pakistan; none of them is a quotation, and a tender will move them.

Run:  python -I scripts/build_equipment_spec.py
"""

import re
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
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
FIG_DIR = ROOT / "build" / "figures"
OUT = OUT_DIR / "NWD Connect - On-Premise Equipment Specification.pdf"
OUT_DOCX = OUT_DIR / "NWD Connect - On-Premise Equipment Specification.docx"

TITLE = "NWD Connect - On-Premise Equipment Specification"
SUBTITLE = "Running the district system on our own equipment: what to buy, at three levels"
VERSION = "Version 1.0 - 1 December 2026 - companion to the Hosting Strategy v2.0"

INK = colors.HexColor("#1b1b1a")
MUTED = colors.HexColor("#5f5f5c")
LINE = colors.HexColor("#b9b7b1")
HAIR = colors.HexColor("#d8d6d0")
BAND = colors.HexColor("#f1efe9")
ACCENT = colors.HexColor("#2f5d50")
WARN = colors.HexColor("#f7e9dc")

PAGE_W, PAGE_H = A4
MARGIN = 16 * mm
CONTENT_W = PAGE_W - 2 * MARGIN

styles = getSampleStyleSheet()
TRACE = []


def trace(kind, **data):
    TRACE.append({"kind": kind, **data})


def style(name, **kw):
    base = dict(
        name=name, fontName="Helvetica", fontSize=9, leading=12, textColor=INK,
        spaceBefore=0, spaceAfter=0,
    )
    base.update(kw)
    return ParagraphStyle(**base)


S = {
    "title": style("title", fontName="Helvetica-Bold", fontSize=21, leading=25),
    "subtitle": style("subtitle", fontSize=11.5, leading=15, textColor=MUTED),
    "h1": style("h1", fontName="Helvetica-Bold", fontSize=15, leading=19, spaceAfter=3),
    "h2": style("h2", fontName="Helvetica-Bold", fontSize=11, leading=14, spaceBefore=8, spaceAfter=3),
    "h3": style("h3", fontName="Helvetica-Bold", fontSize=9.5, leading=12, spaceBefore=6, spaceAfter=2),
    "body": style("body", fontSize=9.2, leading=13, spaceAfter=5),
    "small": style("small", fontSize=7.8, leading=10.5, textColor=MUTED),
    "cell": style("cell", fontSize=8, leading=10.2),
    "cellb": style("cellb", fontName="Helvetica-Bold", fontSize=8, leading=10.2),
    "th": style("th", fontName="Helvetica-Bold", fontSize=7.8, leading=10),
    "section": style("section", fontName="Helvetica-Bold", fontSize=7.5, leading=10, textColor=ACCENT),
}


def P(text, s="body"):
    trace("para", text=text, style=s)
    return Paragraph(text, S[s])


def table(rows, widths, header=True, align_right=(), note=None, font="cell"):
    trace(
        "info_table",
        data={"rows": [[str(c) for c in row] for row in rows], "header": header, "widths": widths},
    )
    data = [
        [Paragraph(str(c), S["th"] if (header and i == 0) else S[font]) for c in row]
        for i, row in enumerate(rows)
    ]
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
        cmds += [("BACKGROUND", (0, 0), (-1, 0), BAND), ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE)]
    for col in align_right:
        cmds.append(("ALIGN", (col, 0), (col, -1), "RIGHT"))
    t.setStyle(TableStyle(cmds))
    out = [t]
    if note:
        out += [Spacer(1, 3), P(note, "small")]
    return out


def figure(name, caption=None, width=None):
    path = FIG_DIR / f"{name}.png"
    img = Image(str(path))
    scale = (width or CONTENT_W) / img.imageWidth
    img.drawWidth = img.imageWidth * scale
    img.drawHeight = img.imageHeight * scale
    trace("image", path=str(path), width_pt=img.drawWidth)
    out = [img]
    if caption:
        out += [Spacer(1, 3), P(caption, "small")]
    out.append(Spacer(1, 8))
    return out


def draw_page(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(MARGIN, PAGE_H - MARGIN + 4 * mm, "NWD Connect - On-Premise Equipment Specification")
    canvas.drawRightString(PAGE_W - MARGIN, PAGE_H - MARGIN + 4 * mm, "District North Waziristan")
    canvas.setStrokeColor(HAIR)
    canvas.setLineWidth(0.4)
    canvas.line(MARGIN, PAGE_H - MARGIN + 2.5 * mm, PAGE_W - MARGIN, PAGE_H - MARGIN + 2.5 * mm)
    canvas.line(MARGIN, MARGIN - 4 * mm, PAGE_W - MARGIN, MARGIN - 4 * mm)
    canvas.drawString(MARGIN, MARGIN - 8 * mm, "Prices are retail listings and estimates, not quotations. Every figure carries its label.")
    canvas.drawRightString(PAGE_W - MARGIN, MARGIN - 8 * mm, f"Page {canvas.getPageNumber()}")
    canvas.restoreState()


def draw_cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(ACCENT)
    canvas.rect(0, PAGE_H - 58 * mm, PAGE_W, 58 * mm, stroke=0, fill=1)
    canvas.restoreState()


def build_doc():
    doc = BaseDocTemplate(
        str(OUT), pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN,
        topMargin=MARGIN, bottomMargin=MARGIN, title=TITLE,
        author="District Administration North Waziristan",
        subject="On-premise equipment specification for NWD Connect",
    )
    frame = Frame(MARGIN, MARGIN, CONTENT_W, PAGE_H - 2 * MARGIN, id="main")
    doc.addPageTemplates([
        PageTemplate(id="cover", frames=[frame], onPage=draw_cover),
        PageTemplate(id="body", frames=[frame], onPage=draw_page),
    ])
    return doc


def page_break(story):
    story.append(PageBreak())
    trace("page_break")



# --------------------------------------------------------------------------- #
# Money
# --------------------------------------------------------------------------- #
def pkr(value):
    """1234567 -> '12,34,567' (the Pakistani grouping)."""
    value = int(round(value))
    text = str(abs(value))
    if len(text) > 3:
        head, tail = text[:-3], text[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        text = f"{head},{tail}"
    return ("-" if value < 0 else "") + text


def lakh(value):
    """A rounded lakh or crore, the way the hosting strategy writes figures."""
    if abs(value) >= 1_00_00_000:
        return f"PKR {value / 1_00_00_000:.2f} crore"
    return f"PKR {value / 1_00_000:.2f} lakh"


def bom_total(rows):
    return sum(qty * unit for _, _, qty, unit, _ in rows)


def bom_table(rows, total_label):
    """rows: [(item, spec, qty, unit_price, label)] - totals are computed here."""
    body = [["#", "Item", "Specification to ask for", "Qty", "Unit (PKR)", "Total (PKR)", "Lbl"]]
    for i, (item, spec, qty, unit, label) in enumerate(rows, 1):
        body.append([str(i), item, spec, str(qty), pkr(unit), pkr(qty * unit), label])
    total = bom_total(rows)
    body.append(["", total_label, "", "", "", pkr(total), ""])
    return table(
        body,
        [0.045 * W, 0.185 * W, 0.335 * W, 0.045 * W, 0.12 * W, 0.13 * W, 0.06 * W],
        align_right=(3, 4, 5),
    )


# --------------------------------------------------------------------------- #
# Content
# --------------------------------------------------------------------------- #
W = CONTENT_W


def cover():
    return [
        Spacer(1, 4 * mm),
        Paragraph(f'<font color="#ffffff">{TITLE}</font>', S["title"]),
        Spacer(1, 4),
        Paragraph(f'<font color="#dfe9e4">{SUBTITLE}</font>', S["subtitle"]),
        Spacer(1, 3),
        Paragraph(f'<font color="#dfe9e4">{VERSION}</font>', S["small"]),
        Spacer(1, 26 * mm),
        P(
            "The hosting strategy of 27 November 2026 compared three ways to run NWD Connect and "
            "recommended a Pakistani hosted cloud. It priced the on-premise option as a single "
            "lump: about PKR 2.27 crore to buy and PKR 18.43 lakh a month to run. That is the "
            "right number for a decision, and the wrong number for a purchase order."
        ),
        P(
            "This document takes the on-premise option apart. It lists every item that has to be "
            "bought - servers, disks, tape, switches, firewall, UPS, generator, air conditioning, "
            "racks, cabling, cameras, locks, extinguishers, spares - at three levels: a minimum "
            "that runs a pilot, a mid level that runs the district, and an advanced level that "
            "survives losing a building. For each it gives quantities, prices, power draw, rack "
            "space, what it can carry and what it cannot."
        ),
        Spacer(1, 6),
        *table(
            [
                ["", "Tier 1 - Minimum", "Tier 2 - Mid", "Tier 3 - Advanced"],
                ["What it is for", "Pilot: one sub-division, proving the system works", "The whole district, on one site", "The whole district, surviving the loss of a site"],
                ["Institutions served", "Up to about 150", "All 790 (242 health, 548 schools)", "All 790, across two sites"],
                ["Equipment to buy", lakh(TIER1_EQUIP + TIER1_SETUP), lakh(TIER2_EQUIP + TIER2_SETUP), lakh(TIER3_EQUIP + TIER3_SETUP)],
                ["To run, per month", lakh(TIER_MONTHLY["Tier 1"]), lakh(TIER_MONTHLY["Tier 2"]), lakh(TIER_MONTHLY["Tier 3"])],
                ["Over ten years", lakh(TIER_TEN_YEAR["Tier 1"]), lakh(TIER_TEN_YEAR["Tier 2"]), lakh(TIER_TEN_YEAR["Tier 3"])],
                ["Survives", "A disk failing", "A server, a disk, a power cut", "The loss of a whole building"],
                ["Does not survive", "The server, the room or the link failing", "Fire or flood at the site", "Only the loss of both sites"],
            ],
            [0.17 * W, 0.27 * W, 0.28 * W, 0.28 * W],
        ),
        Spacer(1, 5),
        P(
            "<b>Read the running cost before the purchase price.</b> On-premise equipment is "
            "bought once and paid for every month afterwards in electricity, diesel, internet "
            "links, maintenance contracts and, above all, the salaries of the people who keep it "
            "alive. In Tier 2 the equipment is a quarter of the ten-year cost; staff, power and "
            "connectivity are the rest.",
            "small",
        ),
    ]


PAGE_NUMBERS = {}


def chapter_contents():
    """Built twice: once with no page numbers, once the pages are known."""
    rows = [["Section", "Page"]]
    for title in SECTION_TITLES:
        rows.append([title, str(PAGE_NUMBERS.get(title, ""))])
    return [
        P("Contents", "h1"),
        *table(rows, [0.86 * W, 0.14 * W], align_right=(1,)),
        Spacer(1, 8),
        P(
            "This document is the bill of materials behind Option 3 of the hosting strategy. It "
            "does not re-argue the hosting decision; it prices the equipment the district would "
            "need if it runs the system itself.",
            "small",
        ),
    ]


SECTION_TITLES = [
    "1. How to read this document",
    "2. What the equipment has to carry",
    "3. The three tiers",
    "4. Tier 1 - Minimum",
    "5. Tier 2 - Mid level (the realistic district build)",
    "6. Tier 3 - Advanced (two sites)",
    "7. What each item is, and what to insist on",
    "8. Network and connectivity",
    "9. Power, cooling and the room",
    "10. What it costs to run, every month",
    "11. Risks of running it ourselves, and what to do about each",
    "12. How to buy it, and how to accept it",
    "13. Assumptions, and where the prices came from",
    "14. Sources",
]


def chapter_reading():
    return [
        P("1. How to read this document", "h1"),
        P(
            "Each price carries a label saying how much evidence stands behind it, exactly as in "
            "the hosting strategy. Nothing here is a quotation; a tender will move every figure, "
            "and the point of the labels is to show which figures are most likely to move."
        ),
        *table(
            [
                ["Label", "Meaning", "Example in this document"],
                ["S  Sourced", "A retail price seen on a Pakistani seller's page in Nov-Dec 2026, listed in Section 12", "Synology RS1221RP+ at PKR 774,199 [4]"],
                ["D  Derived", "Calculated from sourced figures, with the arithmetic stated", "Electricity: 4.5 kW x 24 h x 30 d x Rs 55"],
                ["E  Estimate", "Our planning estimate where no public price exists; replace with a quote", "Rack server at PKR 18-35 lakh"],
            ],
            [0.16 * W, 0.47 * W, 0.37 * W],
        ),
        Spacer(1, 7),
        P("What this document covers, and what it does not", "h2"),
        *table(
            [
                ["In scope", "Not in scope"],
                [
                    "Every piece of equipment needed to run the application, database, files, "
                    "backup and permanent archive on district premises; the room it sits in; the "
                    "power and cooling that keep it running; the people who operate it.",
                    "Phones or tablets for the 790 institutions; their mobile data bundles; "
                    "building works beyond one server room; developing new features in the "
                    "application; the cloud options, which the hosting strategy already covers.",
                ],
            ],
            [0.5 * W, 0.5 * W],
        ),
        Spacer(1, 7),
        P("A warning worth reading twice", "h2"),
        P(
            "The hosting strategy records that federal policy prefers public-sector bodies to use "
            "cloud services for new IT projects rather than build their own data centres [12 in "
            "that document]. Nothing in this specification changes that. It exists so that if the "
            "district does decide to run the system itself - because a government cloud is not "
            "available in time, or because a department insists on holding the disks - the "
            "decision is made with a real bill of materials rather than a guess, and so that the "
            "monthly bill is understood before the first purchase order is signed."
        ),
    ]


def chapter_workload():
    return [
        P("2. What the equipment has to carry", "h1"),
        P(
            "The sizing below comes from the hosting strategy's workload, repeated here so this "
            "document can be read on its own."
        ),
        *table(
            [
                ["What", "Figure", "Why it matters for equipment"],
                ["Institutions reporting", "790 (242 health facilities, 548 schools)", "Decides the number of simultaneous users and uploads"],
                ["Files created", "About 9.7 million a year, growing 4% a year", "Decides disk capacity and the archive design"],
                ["File size cap", "2 MB, typically about 800 KB", "Decides how fast the disks fill: see Figure 8"],
                ["Storage, 10 years", "35 TB compressed / 93 TB typical / 233 TB worst case", "Decides how many drive bays the storage server needs"],
                ["Peak upload", "5 / 14 / 35 Mbps for the three cases", "Decides the internet link, with headroom"],
                ["Database growth", "About 20 GB a year", "Small: it fits on SSD in every tier"],
                ["Retention", "Every file kept permanently, unalterable", "Decides tape, write-once storage and the off-site copy"],
                ["Availability target", "99.5% in working hours; restored within 4 hours", "Decides redundancy, spares and who is on call"],
            ],
            [0.2 * W, 0.3 * W, 0.5 * W],
        ),
        Spacer(1, 8),
        *figure("fig8_storage"),
        P(
            "The practical consequence: <b>buy drive bays, not drives.</b> A 24-bay storage "
            "server bought once can be filled over twenty years with drives that get cheaper every "
            "year. Buying twenty years of disk on day one spends money early and fills the rack "
            "with drives that will fail before the data needs them.",
        ),
    ]


def chapter_tiers():
    return [
        P("3. The three tiers", "h1"),
        *figure("fig1_tiers"),
        P(
            "The tiers are cumulative. Nothing bought for Tier 1 is wasted when the district moves "
            "to Tier 2: the server becomes a test machine or a second app server, the NAS becomes "
            "the backup target, the UPS moves to the network cabinet. That matters, because the "
            "honest way to start is small."
        ),
        Spacer(1, 4),
        *table(
            [
                ["Question", "Tier 1", "Tier 2", "Tier 3"],
                ["Can it run the whole district?", "No - a pilot or one sub-division", "Yes", "Yes"],
                ["If a server dies at 10 a.m.?", "Service is down until it is repaired", "The second app server carries on; a database failure needs a restart on the replica", "The other site carries on"],
                ["If a disk dies?", "RAID carries on; replace it", "RAID carries on; hot spare takes over", "RAID carries on at both sites"],
                ["If the power is out all day?", "The office UPS lasts minutes", "The generator carries it", "Generator plus solar; the second site is on a different feeder"],
                ["If the fibre is cut?", "Reporting stops; phones queue uploads", "The second link takes over", "The second link, then the second site"],
                ["If the building burns?", "Everything is lost except the tape", "Everything is lost except the off-site tape; days to rebuild", "The second site runs the district"],
                ["How many trained people?", "One part-time", "One full-time plus a trained backup", "Two full-time, on a roster"],
                ["Time to install", "2-4 weeks", "10-16 weeks", "16-24 weeks"],
            ],
            [0.19 * W, 0.27 * W, 0.27 * W, 0.27 * W],
        ),
    ]


TIER1_BOM = [
    ("Server", "Tower or 2U rack server: 1 CPU (8-16 cores), 64 GB ECC RAM, 2 x 480 GB SSD (system, mirrored), 4 x 8 TB SATA in RAID-6, dual power supply", 1, 900_000, "E"),
    ("Backup NAS", "4-bay desktop NAS with 2 x 8 TB; holds the nightly backup, on separate hardware from the server", 1, 320_000, "E"),
    ("Removable archive", "External LTO-7/8 drive, or two rotating 8 TB USB drives if tape is not affordable yet", 1, 250_000, "E"),
    ("Online UPS", "3 kVA online (double conversion), 15-20 minutes at 1 kW, with managed shutdown", 1, 180_000, "E"),
    ("Managed switch", "24-port gigabit managed, TP-Link TL-SG3428 class", 1, 85_000, "S [7]"),
    ("Firewall", "Small business firewall with VPN, FortiGate 60F class", 1, 195_000, "S [6]"),
    ("Wall cabinet", "12U wall-mounted cabinet with fan, lock and power strip", 1, 65_000, "E"),
    ("Cabling and accessories", "Patch panel, 20 labelled leads, cable manager, earthing", 1, 35_000, "E"),
    ("Spares", "One spare 8 TB drive, one spare power supply, spare patch leads", 1, 90_000, "E"),
    ("Air conditioner", "1.5-ton inverter AC for the office room holding the cabinet", 1, 240_000, "E"),
]

TIER2_BOM = [
    ("Application servers", "1U rack server: 1 CPU (16 cores), 64 GB ECC RAM, 2 x 480 GB SSD mirrored, dual power supply, 5-year on-site warranty", 2, 1_800_000, "E"),
    ("Database server", "1U/2U: 1 CPU (16 cores), 128 GB ECC RAM, 4 x 1.92 TB NVMe in RAID-10, dual power supply", 1, 2_400_000, "E"),
    ("Storage server", "2U/3U, 12 hot-swap bays, hardware RAID with battery-backed cache, 2 x 10 GbE, dual power supply", 1, 1_900_000, "E"),
    ("Hard drives", "20 TB enterprise SATA in RAID-6 plus one hot spare; about three years of files at the planning case", 8, 190_000, "S [3]"),
    ("Backup NAS", "8-bay rack NAS as the nightly backup target (Synology RS1221RP+ class) with 4 x 20 TB", 1, 774_000, "S [4]"),
    ("LTO-9 tape drive", "SAS tape drive, 18 TB per cartridge, for the permanent write-once archive", 1, 2_000_000, "D [5]"),
    ("LTO-9 cartridges", "First two years, two copies of everything", 8, 30_000, "D [5]"),
    ("Core switch", "24-port gigabit managed with 10 GbE uplinks, Cisco CBS350 class", 1, 150_000, "S [7]"),
    ("Firewall", "Business firewall with VPN and intrusion prevention, FortiGate 100F class, 3-year licence", 1, 650_000, "S [6]"),
    ("Rack cabinet", "42U floor-standing, 600 x 1100 mm, lockable, two PDUs, shelves", 1, 430_000, "S [8]"),
    ("Online UPS", "6-10 kVA online with extended battery bank, 20-30 minutes at full load", 1, 750_000, "E"),
    ("Diesel generator", "15-20 kVA with canopy, automatic changeover (AMF) panel and fuel tank", 1, 950_000, "S [9]"),
    ("Voltage stabiliser", "Three-phase, sized above the rack and cooling load, with bypass", 1, 180_000, "E"),
    ("Air conditioning", "2-ton inverter AC, two units alternating so one can fail or be serviced", 2, 300_000, "E"),
    ("Fire and alarms", "CO2 or clean-agent extinguishers, smoke detector, temperature alarm to a phone", 1, 160_000, "E"),
    ("CCTV and door access", "4 cameras with a week of recording, card or code lock on the room", 1, 220_000, "E"),
    ("Cabling and patching", "Patch panels, labelled leads, trays, earthing bar and rack earthing", 1, 120_000, "E"),
    ("Spares held on site", "2 spare 20 TB drives, a power supply per server model, a spare switch, a UPS battery set", 1, 650_000, "E"),
    ("Administrator workstation", "Desktop, monitor, small UPS, label printer for drives, tapes and ports", 1, 350_000, "E"),
    ("Off-site tape cabinet", "Fire-rated cabinet at a second government building for the off-site tape copy", 1, 190_000, "E"),
]

TIER3_EXTRA_BOM = [
    ("Application server", "Third app server at Site B, same model as Site A so spares are shared", 1, 1_800_000, "E"),
    ("Database replica server", "Matching database server at Site B, kept in step continuously", 1, 2_400_000, "E"),
    ("Storage server", "24-bay storage server at Site B holding a replicated copy", 1, 2_600_000, "E"),
    ("Hard drives", "20 TB enterprise SATA for the Site B copy", 8, 190_000, "S [3]"),
    ("Second tape drive", "LTO-9 at Site B, so the second copy is written in a different building", 1, 2_000_000, "D [5]"),
    ("Firewall, second unit", "Matching firewall so the pair can fail over", 1, 650_000, "S [6]"),
    ("Switch, Site B", "24-port managed with 10 GbE uplinks", 1, 150_000, "S [7]"),
    ("Rack cabinet, Site B", "42U cabinet with PDUs", 1, 430_000, "S [8]"),
    ("Online UPS, Site B", "10 kVA online with battery bank", 1, 850_000, "E"),
    ("Second UPS, Site A", "So that a UPS failure is not a site failure", 1, 850_000, "E"),
    ("Generator, Site B", "15-20 kVA with AMF panel", 1, 950_000, "S [9]"),
    ("Air conditioning, Site B", "2-ton inverter AC, two units alternating", 2, 300_000, "E"),
    ("Hybrid solar with battery", "5-10 kW with lithium storage, cutting diesel during daylight", 1, 1_600_000, "S [10]"),
    ("Link between sites", "Dedicated fibre or point-to-point radio, hardware at both ends", 1, 700_000, "E"),
    ("Fire, CCTV, access, Site B", "The same protection as Site A", 1, 380_000, "E"),
    ("Spares, second set", "Drives, power supplies and a spare switch held at Site B", 1, 500_000, "E"),
]

TIER1_EQUIP = bom_total(TIER1_BOM)
TIER2_EQUIP = bom_total(TIER2_BOM)
TIER3_EQUIP = TIER2_EQUIP + bom_total(TIER3_EXTRA_BOM)

# One-time installation, room preparation and commissioning (estimates).
TIER1_SETUP, TIER2_SETUP, TIER3_SETUP = 300_000, 1_000_000, 1_800_000

SHARED_MONTHLY = 325_000


def running_costs(equipment, electricity, diesel, internet, senior, junior, tapes):
    """Every monthly line that follows from the equipment total."""
    return {
        "Equipment written down over 5 years": equipment / 60,
        "Electricity": electricity,
        "Diesel for the generator": diesel,
        "Internet links": internet,
        "Maintenance and spares (10% of equipment a year)": equipment * 0.10 / 12,
        "Administrator salaries": senior,
        "Second administrator": junior,
        "Tape cartridges and off-site storage": tapes,
        "Equipment insurance (0.5% a year)": equipment * 0.005 / 12,
    }


TIER_RUNNING = {
    "Tier 1": running_costs(TIER1_EQUIP + TIER1_SETUP, 24_000, 0, 35_000, 55_000, 0, 3_000),
    "Tier 2": running_costs(TIER2_EQUIP + TIER2_SETUP, 178_000, 150_000, 250_000, 220_000, 120_000, 7_000),
    "Tier 3": running_costs(TIER3_EQUIP + TIER3_SETUP, 320_000, 180_000, 400_000, 440_000, 240_000, 12_000),
}
TIER_PLATFORM = {k: sum(v.values()) for k, v in TIER_RUNNING.items()}
TIER_MONTHLY = {k: v + SHARED_MONTHLY for k, v in TIER_PLATFORM.items()}
# Ten years of running, plus the first purchase and one replacement at year five.
TIER_TEN_YEAR = {
    "Tier 1": TIER_MONTHLY["Tier 1"] * 120 + (TIER1_EQUIP + TIER1_SETUP),
    "Tier 2": TIER_MONTHLY["Tier 2"] * 120 + (TIER2_EQUIP + TIER2_SETUP),
    "Tier 3": TIER_MONTHLY["Tier 3"] * 120 + (TIER3_EQUIP + TIER3_SETUP),
}


def chapter_tier1():
    return [
        P("4. Tier 1 - Minimum", "h1"),
        P(
            "<b>The question this tier answers:</b> can the district run NWD Connect on its own "
            "equipment at all? It is a pilot machine - one server doing everything, backed up to a "
            "NAS and copied to removable media. It belongs in an existing office with an air "
            "conditioner, not in a purpose-built room."
        ),
        *figure("fig2_rack_tier1"),
        P("Equipment to buy", "h2"),
        *bom_table(TIER1_BOM, "Equipment total, Tier 1"),
        Spacer(1, 4),
        P(
            f"Installation and configuration add about {lakh(TIER1_SETUP)} one-time (E). "
            f"Total to start: about <b>{lakh(TIER1_EQUIP + TIER1_SETUP)}</b>.",
            "small",
        ),
        Spacer(1, 6),
        P("What this tier cannot do", "h2"),
        P(
            "It has one of everything, so it has a single point of failure everywhere: the server, "
            "the room, the power and the one internet link. A failed motherboard takes the service "
            "down until a replacement arrives - which, for North Waziristan, means days rather than "
            "hours. It is honest as a pilot and dishonest as a district production system, and it "
            "should be presented that way."
        ),
    ]


def chapter_tier2():
    return [
        P("5. Tier 2 - Mid level (the realistic district build)", "h1"),
        P(
            "<b>The question this tier answers:</b> what does it take to run all 790 institutions "
            "on district equipment, keep every file permanently, and still be working on a Tuesday "
            "morning when one server has failed and the grid is down? This is the tier that should "
            "be costed against the cloud, because it is the first one that does the same job."
        ),
        *figure("fig3_rack_tier2"),
        P("Equipment to buy", "h2"),
        *bom_table(TIER2_BOM, "Equipment total, Tier 2"),
        Spacer(1, 4),
        P(
            f"Room preparation, installation, cabling and commissioning add about "
            f"{lakh(TIER2_SETUP)} one-time (E). Total to start: about "
            f"<b>{lakh(TIER2_EQUIP + TIER2_SETUP)}</b>.",
            "small",
        ),
    ]


def chapter_tier3():
    return [
        P("6. Tier 3 - Advanced (two sites)", "h1"),
        P(
            "<b>The question this tier answers:</b> what happens when the building is lost? Tier 3 "
            "puts a working copy of the system in a second building, far enough away that one "
            "fire, one flood or one security incident cannot reach both. It is the only tier that "
            "meets a four-hour recovery target under those conditions."
        ),
        *figure("fig4_rack_tier3"),
        P("Equipment to buy, in addition to everything in Tier 2", "h2"),
        *bom_table(TIER3_EXTRA_BOM, "Additional equipment, Tier 3"),
        Spacer(1, 4),
        P(
            f"Tier 2 equipment ({lakh(TIER2_EQUIP)}) plus the additions above "
            f"({lakh(bom_total(TIER3_EXTRA_BOM))}) gives <b>{lakh(TIER3_EQUIP)}</b> of equipment "
            f"across both sites. Two rooms, installation and commissioning add about "
            f"{lakh(TIER3_SETUP)} one-time (E), for a total to start of about "
            f"<b>{lakh(TIER3_EQUIP + TIER3_SETUP)}</b>.",
            "small",
        ),
        Spacer(1, 5),
        P(
            "The hosting strategy estimated PKR 2.27 crore for a two-site build. This "
            "specification arrives higher because it carries items that estimate did not: the "
            "solar array, the second UPS at Site A, the inter-site link, the second tape drive and "
            "a full set of spares at each site.",
            "small",
        ),
    ]


def chapter_catalogue():
    out = [
        P("7. What each item is, and what to insist on", "h1"),
        P(
            "A bill of materials is only as good as the specification behind each line. This is "
            "what each item does, and the one or two details that separate equipment that lasts "
            "from equipment that is cheap."
        ),
    ]
    groups = [
        (
            "Computing",
            [
                ("Application server", "Runs the web application the officers and institutions use. Two of them means a failure is an inconvenience, not an outage.", "Dual power supplies, ECC memory, 5-year on-site warranty with a named response time. Refuse a desktop in a rack case."),
                ("Database server", "Holds every record: reports, attendance, complaints, review items. The one machine whose loss cannot be recovered from tape alone.", "NVMe SSD in RAID-10, 128 GB RAM, battery-backed write cache. Never put the database on spinning disks."),
                ("Storage server", "Holds the uploaded files: receipts, prescriptions, register pages, attendance sheets.", "Hot-swap bays, hardware RAID-6 plus a hot spare, 10 GbE to the switch, and more empty bays than you need today."),
            ],
        ),
        (
            "Storage and archive",
            [
                ("Enterprise hard drives", "Where the files actually live. Enterprise drives are rated for 24-hour duty and vibration in a multi-bay chassis; desktop drives are not.", "24x7 rated, 5-year warranty, matched model across the array, bought in two batches from different lots so they do not fail together."),
                ("Backup NAS", "The nightly copy, on separate hardware from the storage server, so one failure or one wrong command does not take both.", "Its own disks, its own power supply, and a backup account that cannot delete the originals."),
                ("LTO-9 tape drive and cartridges", "The permanent archive. Tape is write-once, cheap per terabyte, needs no power on the shelf, and belongs to the district rather than to a provider.", "SAS interface, WORM cartridges, a labelled rotation, and a restore test every quarter that somebody signs."),
                ("Off-site tape cabinet", "A fire-rated cabinet in a different building, holding the second tape copy.", "Fire rating in writing, a register of what is in it, and two people who hold keys."),
            ],
        ),
        (
            "Network",
            [
                ("Core switch", "Joins the servers to each other and to the district network. If it fails, everything stops, which is why a spare sits on the shelf.", "Managed, 10 GbE uplinks, VLAN support, dual power supply at Tier 3."),
                ("Firewall", "The only device facing the internet. Everything else sits behind it on a private network.", "VPN for administrators, intrusion prevention, logging to a separate store, and a licence renewal budgeted from day one."),
                ("Internet links", "Two links from two different providers, so a single fibre cut does not end reporting for the day.", "Business circuits with a service level, static addresses, and automatic failover that has actually been tested."),
                ("Cabling and patching", "Labelled patch panels and leads are the difference between a ten-minute fault and a four-hour one.", "Every port labelled at both ends, a port map on the rack door, and spare leads in the cabinet."),
            ],
        ),
        (
            "Power",
            [
                ("Online UPS", "Covers the seconds-to-minutes gap between the grid failing and the generator taking the load, and shuts the servers down cleanly if it does not.", "True online (double conversion), managed shutdown over the network, and a battery replacement date written on the unit."),
                ("Diesel generator", "What actually carries a long load-shedding spell. It is the part most likely to be neglected.", "Automatic start and changeover (AMF), a canopy, a fuel log, a monthly test run under load, and a service contract."),
                ("Voltage stabiliser", "Rural feeders swing. A stabiliser protects power supplies that would otherwise fail early.", "Sized above the full load including air conditioning, with bypass."),
                ("Solar with battery", "Optional, and worth costing: it cuts both the electricity bill and the diesel spend during daylight, which is when the district works.", "Hybrid inverter, lithium storage, and a design that charges from the grid as well as the panels."),
            ],
        ),
        (
            "Room and protection",
            [
                ("Rack cabinet", "Holds and protects the equipment, and keeps the cabling honest.", "Lockable front and rear doors, two PDUs on separate feeds, earthing bar, and the depth to take a 1100 mm server."),
                ("Air conditioning", "Two units alternating weekly, each able to carry the load alone. Heat is what kills servers quietly.", "Inverter units on the UPS or generator circuit, with a temperature alarm independent of the air conditioners."),
                ("Fire protection", "CO2 or clean-agent extinguisher at the door, smoke detector linked to an alarm.", "Serviced yearly with a dated tag; a water sprinkler over a rack is worse than no sprinkler."),
                ("CCTV and door access", "Who entered the room, and when. The audit trail for the equipment matches the audit trail in the application.", "A week of recording kept, access log exported monthly, and the recorder itself inside the locked room."),
            ],
        ),
        (
            "People and spares",
            [
                ("Spares held on site", "In North Waziristan a replacement part is days away. Spares convert an outage into a swap.", "Two drives, one power supply per server model, one switch, one UPS battery set, held in the room and tested yearly."),
                ("Administrator workstation", "Where the administrator works, with its own UPS and a label printer for drives, tapes and ports.", "Not a shared office machine; it holds the keys and the runbooks."),
                ("Runbooks", "Written steps for restore, failover, tape rotation and generator failure. The thing most often missing.", "Printed, kept in the room, and followed once a quarter by somebody who did not write them."),
            ],
        ),
    ]
    for heading, items in groups:
        out.append(P(heading.upper(), "section"))
        out.append(Spacer(1, 3))
        rows = [["Item", "What it does", "What to insist on"]]
        rows += [[a, b, c] for a, b, c in items]
        out += table(rows, [0.2 * W, 0.42 * W, 0.38 * W])
        out.append(Spacer(1, 7))
    return out


def chapter_network():
    return [
        P("8. Network and connectivity", "h1"),
        *figure("fig5_network"),
        P("How much bandwidth the district actually needs", "h2"),
        *table(
            [
                ["Case", "Average file", "Peak upload", "Link to buy", "Why"],
                ["A: compressed", "300 KB", "5 Mbps", "10 Mbps primary + 10 Mbps backup", "Peak plus headroom for officers reading the portal"],
                ["B: typical (plan on this)", "800 KB", "14 Mbps", "30 Mbps primary + 20 Mbps backup", "Uploads, portal use, replication and backups share the link"],
                ["C: worst case", "2 MB", "35 Mbps", "50 Mbps primary + 30 Mbps backup", "Only if phone-side compression is never implemented"],
            ],
            [0.18 * W, 0.12 * W, 0.12 * W, 0.28 * W, 0.3 * W],
            note=(
                "Peak upload assumes the day's uploads arrive over ten working hours with a three "
                "times peak, as in the hosting strategy. The backup link does not need to match the "
                "primary; it needs to keep reporting alive."
            ),
        ),
        Spacer(1, 7),
        P("Satellite as a backup link", "h2"),
        P(
            "Starlink is the obvious question for a district like North Waziristan. As of late "
            "2026 it holds a temporary no-objection certificate but, on the public record we "
            "found, not the operating licence needed to sell service, and the satellite licensing "
            "framework is still being finalised [11][12]. <b>Do not build a design that depends on "
            "it.</b> Keep it as a watch item: if it becomes available, it is a strong second link "
            "precisely because it fails for different reasons than a buried fibre does."
        ),
    ]


def chapter_power():
    return [
        P("9. Power, cooling and the room", "h1"),
        *figure("fig6_power"),
        P("Load calculation (Tier 2)", "h2"),
        *table(
            [
                ["Load", "Watts", "Note"],
                ["2 application servers", "500", "250 W each under normal load"],
                ["Database server", "350", "Higher under heavy write load"],
                ["Storage server with 8 drives", "550", "Drives are about 8 W each, spinning"],
                ["Backup NAS", "120", ""],
                ["Tape drive", "50", "Only while writing"],
                ["Switch, firewall, patching", "150", ""],
                ["Equipment subtotal", "1,720", "Round to 2.0 kW for growth"],
                ["Air conditioning", "2,500", "One 2-ton unit running; the second is standby"],
                ["Total continuous load", "4.5 kW", "The figure the UPS, generator and bill are sized from"],
            ],
            [0.4 * W, 0.15 * W, 0.45 * W],
            align_right=(1,),
        ),
        Spacer(1, 6),
        *table(
            [
                ["Sizing rule", "Tier 1", "Tier 2", "Tier 3 (per site)"],
                ["UPS, equipment only", "3 kVA", "6-10 kVA", "10 kVA x 2"],
                ["UPS runtime at full load", "15-20 min", "20-30 min", "30 min, both units"],
                ["Generator", "Office generator, if any", "15-20 kVA with AMF", "15-20 kVA with AMF, per site"],
                ["Air conditioning", "Office AC", "2 x 2-ton, alternating", "2 x 2-ton per site"],
                ["Monthly electricity (D)", "PKR 24,000", "PKR 1,78,000", "PKR 3,20,000"],
                ["Monthly diesel (E)", "-", "PKR 1,50,000", "PKR 1,80,000, less with solar"],
            ],
            [0.28 * W, 0.2 * W, 0.24 * W, 0.28 * W],
            note=(
                "Electricity derived at about Rs 55 per unit, 24 hours a day: 4.5 kW x 24 x 30 x 55 "
                "= about PKR 1.78 lakh a month at Tier 2. Diesel depends entirely on how many hours "
                "the grid is down, which is why the solar option in Tier 3 pays for itself faster "
                "here than it would in a city."
            ),
        ),
        Spacer(1, 8),
        *figure("fig7_room"),
    ]


def chapter_running():
    order = list(TIER_RUNNING["Tier 2"].keys())
    rows = [["Monthly cost", "Tier 1", "Tier 2", "Tier 3", "Label"]]
    labels = {
        "Equipment written down over 5 years": "D",
        "Electricity": "D [13]",
        "Diesel for the generator": "E",
        "Internet links": "E",
        "Maintenance and spares (10% of equipment a year)": "E",
        "Administrator salaries": "D [14]",
        "Second administrator": "D [14]",
        "Tape cartridges and off-site storage": "D [5]",
        "Equipment insurance (0.5% a year)": "E",
    }
    for line in order:
        cells = []
        for tier in ("Tier 1", "Tier 2", "Tier 3"):
            value = TIER_RUNNING[tier][line]
            cells.append(pkr(value) if value else "-")
        rows.append([line] + cells + [labels[line]])
    rows.append(["Platform total"] + [pkr(TIER_PLATFORM[t]) for t in ("Tier 1", "Tier 2", "Tier 3")] + [""])
    rows.append(["Shared costs (support, audit, SMS, domain)"] + [pkr(SHARED_MONTHLY)] * 3 + ["E"])
    rows.append(
        ["Everything included, per month"]
        + [pkr(TIER_MONTHLY[t]) for t in ("Tier 1", "Tier 2", "Tier 3")]
        + [""]
    )
    return [
        P("10. What it costs to run, every month", "h1"),
        P(
            "This is where on-premise differs most from the cloud: the equipment is bought once, "
            "and then paid for every month in power, fuel, links, contracts and salaries. Every "
            "figure below that depends on the equipment total is calculated from the bills of "
            "materials in Sections 4 to 6, not typed in."
        ),
        *table(
            rows,
            [0.34 * W, 0.15 * W, 0.16 * W, 0.17 * W, 0.08 * W],
            align_right=(1, 2, 3),
            note=(
                "Salaries follow the hosting strategy: senior PKR 2.2 lakh, junior PKR 1.2 lakh, "
                "half-time PKR 55,000. Tier 3 carries two seniors and two juniors, because "
                "somebody has to be able to reach each building."
            ),
        ),
        Spacer(1, 8),
        P("Against the recommended cloud option", "h2"),
        *table(
            [
                ["Option", "To buy", "Per month", "10-year total", "Does it serve the district?"],
                ["Pakistani hosted cloud (the strategy's recommendation)", "Nil", "PKR 7.40 lakh", "PKR 9.15 crore", "Yes"],
                ["Tier 1 - Minimum", lakh(TIER1_EQUIP + TIER1_SETUP), lakh(TIER_MONTHLY["Tier 1"]), lakh(TIER_TEN_YEAR["Tier 1"]), "No - pilot only"],
                ["Tier 2 - Mid", lakh(TIER2_EQUIP + TIER2_SETUP), lakh(TIER_MONTHLY["Tier 2"]), lakh(TIER_TEN_YEAR["Tier 2"]), "Yes"],
                ["Tier 3 - Advanced", lakh(TIER3_EQUIP + TIER3_SETUP), lakh(TIER_MONTHLY["Tier 3"]), lakh(TIER_TEN_YEAR["Tier 3"]), "Yes, and survives losing a site"],
            ],
            [0.3 * W, 0.15 * W, 0.15 * W, 0.16 * W, 0.24 * W],
            align_right=(1, 2, 3),
            note=(
                "Ten-year totals are 120 months of running plus the first purchase and one "
                "replacement cycle at year five. Tier 1 looks cheap because it does less: it "
                "cannot serve the district. Tier 2 is the fair comparison with the cloud."
            ),
        ),
        Spacer(1, 5),
        P("Why these figures sit above the hosting strategy's", "h2"),
        P(
            "The strategy put on-premise at about PKR 18.43 lakh a month. This specification "
            "arrives higher for Tier 3 because it carries what that estimate did not: a second "
            "UPS at Site A, a dedicated link between the sites, a second tape drive, two full sets "
            "of spares, solar with battery storage, and four administrators rather than two - "
            "because two people cannot cover two buildings, leave and night calls. The strategy's "
            "figure is a sound order of magnitude for a decision; these are the lines a purchase "
            "order has to carry."
        ),
        Spacer(1, 4),
        P(
            "<b>What the comparison does not show</b> is that a cloud bill arrives as one invoice, "
            "while the on-premise bill arrives as fuel receipts, salary slips, electricity bills "
            "and emergency purchases. Districts rarely fail to pay a hosting invoice; they "
            "frequently run out of diesel."
        ),
    ]


def chapter_risks():
    return [
        P("11. Risks of running it ourselves, and what to do about each", "h1"),
        *table(
            [
                ["Risk", "Likelihood", "What it looks like on the day", "What removes it"],
                ["The generator does not start", "High", "The UPS runs out after 25 minutes and the district has no reporting until the grid returns", "Monthly test under load, a fuel log, a service contract, and an alarm when the generator fails to start"],
                ["Nobody has tested a restore", "High", "The tapes are written faithfully for two years and cannot be read when needed", "A restore test every quarter, signed, with the date written on the tape register"],
                ["The administrator leaves", "Medium", "Nobody knows the passwords, the tape rotation or the failover steps", "Two trained people from day one, printed runbooks, and credentials in a sealed envelope with the DC's office"],
                ["Air conditioning fails in summer", "Medium", "The room reaches 45 C overnight and drives start failing weeks later", "Two alternating units, a temperature alarm to a phone, and a thermometer log"],
                ["A fibre cut", "High", "Institutions cannot upload; phones queue the reports", "Two providers, tested failover, and an application that queues offline - which NWD Connect already does"],
                ["Theft or a security incident", "Medium", "Equipment or disks leave the building", "Locked room, access log, CCTV, encrypted disks, and the off-site tape copy"],
                ["Dust and rural power quality", "High", "Power supplies and fans fail early", "Stabiliser, filtered room, quarterly cleaning, and spares on the shelf"],
                ["Equipment ages out", "Certain", "Year six arrives and nothing is budgeted", "A replacement line in the budget from year one, not year five"],
            ],
            [0.2 * W, 0.1 * W, 0.35 * W, 0.35 * W],
        ),
    ]


def chapter_buying():
    return [
        P("12. How to buy it, and how to accept it", "h1"),
        P("What to write into the tender", "h2"),
        *table(
            [
                ["Clause", "Why it matters here"],
                ["5-year on-site warranty with a named response time", "A 4-hour target means nothing if the engineer is in Peshawar and the part is in Dubai"],
                ["Spares held in Pakistan, listed by part number", "Ask the bidder to name the warehouse; the answer is revealing"],
                ["Identical models across servers", "One spare power supply then covers three machines"],
                ["Commissioning tests witnessed by the district", "Acceptance should be a test, not a delivery note"],
                ["Training for two named staff, with a written handover", "The second person is what survives the first one leaving"],
                ["Runbooks in English, printed and digital", "The room needs a folder, not a shared drive link"],
                ["Prices held for the option years", "Growth drives should not be re-quoted at a new rate every year"],
                ["Removal of the old equipment at end of life", "Disks must be wiped or destroyed with a certificate, because they hold patient records"],
            ],
            [0.33 * W, 0.67 * W],
        ),
        Spacer(1, 7),
        P("Acceptance tests: what has to pass before the invoice is signed", "h2"),
        *table(
            [
                ["#", "Test", "Pass condition"],
                ["1", "Pull a disk out of the array while the system is running", "No loss of service; the array rebuilds onto the hot spare"],
                ["2", "Switch off the main power at the breaker", "The UPS carries the load; the generator starts and takes it within a minute"],
                ["3", "Run on generator for two hours under load", "Temperature stable, no shutdowns, fuel consumption recorded"],
                ["4", "Pull the primary internet cable", "Reporting continues over the second link within a minute"],
                ["5", "Switch off an application server", "The portal stays up"],
                ["6", "Restore 100 files from tape, chosen by the district", "Every file byte-identical to the original, within one working day"],
                ["7", "Restore the database to a point in time", "Recovery point within 15 minutes of the chosen moment"],
                ["8", "Attempt to delete a file as an ordinary administrator", "Refused, and the attempt appears in the audit log"],
                ["9", "Load test at the worst case (case C peak)", "Uploads keep up; no queue builds that does not clear"],
                ["10", "Power failure during a tape write", "The tape is readable or clearly marked failed; nothing silently corrupts"],
            ],
            [0.04 * W, 0.4 * W, 0.56 * W],
            note="Tests 1-6 apply to every tier. Tests 7-10 apply from Tier 2 upwards.",
        ),
        Spacer(1, 7),
        P("Phased buying: what to purchase first", "h2"),
        *table(
            [
                ["Phase", "Buy", "Why in this order"],
                ["1", "Tier 1 server, NAS, UPS, switch, firewall", "Proves the system runs on district equipment and trains the administrator on something small"],
                ["2", "Room, power and cooling: rack, UPS, generator, AC, fire, access", "The room has to be ready before the production servers arrive, and it is what takes longest"],
                ["3", "Tier 2 servers, storage server and first 8 drives", "The production system, installed into a room that is already working"],
                ["4", "Tape drive, cartridges and the off-site cabinet", "The archive starts the day real files arrive, not a year later"],
                ["5", "Second internet link, spares, workstation", "Resilience and operations, before the district depends on the system"],
                ["6", "Drives as the archive grows; Tier 3 second site when funded", "Spend on disk in step with the files, not years ahead"],
            ],
            [0.08 * W, 0.42 * W, 0.5 * W],
        ),
    ]


def chapter_assumptions():
    return [
        P("13. Assumptions, and where the prices came from", "h1"),
        *table(
            [
                ["Assumption", "Value used", "Label", "Basis"],
                ["Rack server, 1U, 16 cores", "PKR 18 lakh", "E", "One Pakistani listing for a Dell R660xs class machine was PKR 84.5 lakh fully configured [1]; our figure is for a smaller build and needs a quote"],
                ["Database server", "PKR 24 lakh", "E", "Same basis, with NVMe storage"],
                ["Storage server, 12-bay", "PKR 19 lakh", "E", "Quote required"],
                ["20 TB enterprise drive", "PKR 190,000", "S", "PKR 179,990-197,999 at Pakistani retailers [3]"],
                ["8-bay rack NAS", "PKR 774,199", "S", "Synology RS1221RP+ listing [4]"],
                ["LTO-9 drive / cartridge", "PKR 20 lakh / PKR 30,000", "D", "US retail $5,500-9,500 and $70-150 at PKR 280 per USD [5]"],
                ["Firewall", "PKR 1.95 lakh (60F) / 6.5 lakh (100F)", "S", "PKR 189,499-199,708 and PKR 619,999 listed; a bundle with licences was listed at PKR 1,225,000 [6]"],
                ["24-port managed switch", "PKR 85,000-150,000", "S", "TP-Link TL-SG3428MP PKR 81,650-112,700; Cisco CBS350-24T-4G PKR 149,499 [7]"],
                ["42U rack cabinet", "PKR 410,000-466,399", "S", "Vertiv VE 42U PKR 410,000; StarTech open frame PKR 466,399 [8]"],
                ["Online UPS 3 / 6-10 kVA", "PKR 1.8 lakh / 7.5-8.5 lakh", "E", "Classified listings run PKR 50,000-1.5 lakh but are mostly used or refurbished; new online units with battery banks need a quote"],
                ["Diesel generator 15-20 kVA", "PKR 6.5-9.5 lakh", "S", "Perkins and Isuzu sets listed at PKR 8.75-9.5 lakh; 15 kVA from PKR 6.5 lakh [9]"],
                ["Hybrid solar 5-10 kW with battery", "PKR 11-24 lakh", "S", "Pakistani installer guides for 2026; prices move with the budget and battery prices [10]"],
                ["Air conditioner, 2-ton inverter", "PKR 300,000", "E", "Quote required"],
                ["Electricity", "about Rs 55 per unit", "D", "Commercial base plus adjustments and tax, as in the hosting strategy [13]"],
                ["Administrator salaries", "Senior 2.2 lakh, junior 1.2 lakh", "D", "Pakistan range PKR 68,673-397,077 a month [14]"],
                ["Exchange rate", "PKR 280 per USD", "D", "As in the hosting strategy"],
                ["Shared costs", "PKR 3.25 lakh a month", "E", "Hosting strategy, Section 10: developer retainer, audit, SMS, domain"],
            ],
            [0.22 * W, 0.18 * W, 0.06 * W, 0.54 * W],
        ),
        Spacer(1, 6),
        P(
            "<b>Three cautions about these prices.</b> First, several come from classified "
            "listings and retail pages that carry no date, and some are for used equipment; they "
            "establish an order of magnitude, not a budget. Second, hardware in Pakistan is priced "
            "against the dollar even when billed in rupees, so a falling rupee raises the "
            "replacement cost in year five. Third, the largest numbers in this document - "
            "salaries, diesel and internet - are the ones no supplier will quote, and the ones "
            "most likely to be underestimated.",
            "small",
        ),
    ]


def chapter_sources():
    return [
        P("14. Sources", "h1"),
        P("Accessed 1 December 2026. Numbers in square brackets in the text refer to this list.", "small"),
        Spacer(1, 4),
        *table(
            [
                ["#", "Source"],
                ["[1]", "Tejar.pk, Dell PowerEdge R660xs rack server listing: https://tejar.pk/dell-poweredge-r660xs-rack-server"],
                ["[2]", "Tejar.pk, Dell PowerEdge R760xs rack server listing: https://tejar.pk/dell-poweredge-r760xs-rack-server"],
                ["[3]", "Computer Zone and TechGlobe, 20 TB enterprise drive prices: https://www.czone.com.pk ; https://www.techglobe.pk/hard-drives"],
                ["[4]", "Tejar.pk, Synology RackStation RS1221RP+ and DiskStation DS1823xs+ listings: https://www.tejar.pk/synology-rackstation-rs1221rp-8-bay-nas-enclosure ; https://www.tejar.pk/synology-diskstation-ds1823xs-8-bay-nas-enclosure"],
                ["[5]", "CDW, Quantum LTO-9 drive and cartridge listings: https://www.cdw.com/product/quantum-lto-9-tape-drive/6826939"],
                ["[6]", "Serverbasket Pakistan and CNT Karachi, FortiGate 60F and 100F listings: https://serverbasket.net/pk/c/networking/firewalls/fortigate-firewalls ; https://cnt.com.pk/shop/fortinet-fg-100f-firewall/"],
                ["[7]", "Tejar.pk and W11Stop, 24-port managed switch listings (Cisco CBS350, TP-Link TL-SG3428MP, Ubiquiti USW-24-POE): https://www.tejar.pk/cisco-business-350-24t-4g-managed-switch ; https://w11stop.com/tp-link-tl-sg3428mp-gigabit-managed-switch"],
                ["[8]", "Mustafa Computers and Tejar.pk, 42U rack cabinet listings: https://mustafacomputers.pk/products/vertiv-ve-rack-cabinet-42u-600x1100mm ; https://www.tejar.pk/startech-4-post-42u-mobile-open-frame-server-rack"],
                ["[9]", "OLX Pakistan, 15-20 kVA Perkins and Isuzu generator listings (asking prices): https://www.olx.com.pk/generators_c708272"],
                ["[10]", "Powerhouse Express and ToolsFluent, 2026 Pakistani solar system price guides: https://powerhouseexpress.com.pk/blogs/news/10kw-solar-system-cost-in-2026 ; https://www.toolsfluent.com/blog/10kw-solar-system-pakistan-complete-guide"],
                ["[11]", "Dawn, Starlink granted temporary NOC to operate in Pakistan: https://www.dawn.com/news/1899407"],
                ["[12]", "Profit, Licensing delays blamed as satellite internet rollout remains stalled in Pakistan (21 Feb 2026): https://profit.pakistantoday.com.pk/2026/02/21/licensing-delays-blamed-as-satellite-internet-rollout-remains-stalled-in-pakistan/"],
                ["[13]", "Profit, NEPRA uniform tariff CY2026: https://profit.pakistantoday.com.pk/2026/01/13/nepra-approves-uniform-power-tariff-for-cy2026-amid-industry-opposition-to-cross-subsidy-burden/"],
                ["[14]", "WageIndicator, Systems administrators salary in Pakistan 2026: https://wageindicator.org/en-pk/work-in-pakistan/jobs-and-pay/systems-administrators"],
                ["[15]", "NWD Connect, Hosting, Storage and Archive Strategy v2.0, 27 November 2026 (this document's companion)"],
            ],
            [0.06 * W, 0.94 * W],
            font="small",
        ),
    ]


def build_story():
    story = []
    story += cover()
    story.append(NextPageTemplate("body"))
    page_break(story)
    story += chapter_contents()
    page_break(story)
    story += chapter_reading()
    page_break(story)
    story += chapter_workload()
    page_break(story)
    story += chapter_tiers()
    page_break(story)
    story += chapter_tier1()
    page_break(story)
    story += chapter_tier2()
    page_break(story)
    story += chapter_tier3()
    page_break(story)
    story += chapter_catalogue()
    page_break(story)
    story += chapter_network()
    page_break(story)
    story += chapter_power()
    page_break(story)
    story += chapter_running()
    page_break(story)
    story += chapter_risks()
    page_break(story)
    story += chapter_buying()
    page_break(story)
    story += chapter_assumptions()
    page_break(story)
    story += chapter_sources()

    return story


def find_page_numbers(path):
    """Read back the first pass to learn which page each section starts on."""
    from pypdf import PdfReader

    found = {}
    pages = PdfReader(str(path)).pages
    # Pages 1 and 2 are the cover and the contents itself; the contents page
    # lists every title, so scanning it would report every section as page 2.
    for number, page in enumerate(pages[2:], start=3):
        text = page.extract_text() or ""
        for title in SECTION_TITLES:
            if title not in found and title in text:
                found[title] = number
    return found


def main():
    OUT_DIR.mkdir(exist_ok=True)

    # First pass: lay the document out to find where each section lands.
    TRACE.clear()
    build_doc().build(build_story())
    PAGE_NUMBERS.update(find_page_numbers(OUT))

    # Second pass: the same document, with the contents page filled in.
    TRACE.clear()
    build_doc().build(build_story())

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import forms_docx

    blocks = forms_docx.build(TRACE, OUT_DOCX, TITLE, SUBTITLE, VERSION)
    print(f"Wrote {OUT.relative_to(ROOT)}")
    print(f"Wrote {OUT_DOCX.relative_to(ROOT)} ({blocks} blocks)")
    print(f"{len(SECTION_TITLES)} sections, {len(PAGE_NUMBERS)} found for the contents page")


if __name__ == "__main__":
    main()
