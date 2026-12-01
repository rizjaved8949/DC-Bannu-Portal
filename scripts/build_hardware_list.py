"""
Build "NWD Connect - Hardware Needed" as a PDF and a Word file in "Final Docs/".

A plain list of the equipment needed to run NWD Connect on the district's own
machines, at three levels. What each item is, what it does, and how many.
No prices, no schedules, no procurement text: the hardware, and nothing else.

Run:  python -I scripts/build_hardware_list.py
"""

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
OUT = OUT_DIR / "NWD Connect - Hardware Needed.pdf"
OUT_DOCX = OUT_DIR / "NWD Connect - Hardware Needed.docx"

TITLE = "NWD Connect - Hardware Needed"
SUBTITLE = "The equipment to run the district system on our own machines"
VERSION = "Three levels: minimum, mid and advanced"

INK = colors.HexColor("#1b1b1a")
MUTED = colors.HexColor("#5f5f5c")
LINE = colors.HexColor("#b9b7b1")
HAIR = colors.HexColor("#d8d6d0")
BAND = colors.HexColor("#f1efe9")
ACCENT = colors.HexColor("#2f5d50")

PAGE_W, PAGE_H = A4
MARGIN = 16 * mm
CONTENT_W = PAGE_W - 2 * MARGIN
W = CONTENT_W

styles = getSampleStyleSheet()
TRACE = []


def trace(kind, **data):
    TRACE.append({"kind": kind, **data})


def style(name, **kw):
    base = dict(
        name=name, fontName="Helvetica", fontSize=9.5, leading=13, textColor=INK,
        spaceBefore=0, spaceAfter=0,
    )
    base.update(kw)
    return ParagraphStyle(**base)


S = {
    "title": style("title", fontName="Helvetica-Bold", fontSize=22, leading=26),
    "subtitle": style("subtitle", fontSize=12, leading=16, textColor=MUTED),
    "h1": style("h1", fontName="Helvetica-Bold", fontSize=16, leading=20, spaceAfter=4),
    "h2": style("h2", fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=9, spaceAfter=3),
    "body": style("body", fontSize=10, leading=14, spaceAfter=6),
    "small": style("small", fontSize=8.2, leading=11, textColor=MUTED),
    "cell": style("cell", fontSize=8.8, leading=11.5),
    "cellb": style("cellb", fontName="Helvetica-Bold", fontSize=8.8, leading=11.5),
    "th": style("th", fontName="Helvetica-Bold", fontSize=8.5, leading=11),
    "num": style("num", fontName="Helvetica-Bold", fontSize=9.5, leading=12, alignment=1),
}


def P(text, s="body"):
    trace("para", text=text, style=s)
    return Paragraph(text, S[s])


def table(rows, widths, header=True, centre=(), note=None, bold_first=False):
    trace(
        "info_table",
        data={"rows": [[str(c) for c in row] for row in rows], "header": header, "widths": widths},
    )
    data = []
    for i, row in enumerate(rows):
        cells = []
        for j, cell in enumerate(row):
            if header and i == 0:
                s = "th"
            elif bold_first and j == 0:
                s = "cellb"
            elif j in centre:
                s = "num"
            else:
                s = "cell"
            cells.append(Paragraph(str(cell), S[s]))
        data.append(cells)
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    cmds = [
        ("GRID", (0, 0), (-1, -1), 0.4, HAIR),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        cmds += [("BACKGROUND", (0, 0), (-1, 0), BAND), ("LINEBELOW", (0, 0), (-1, 0), 0.7, LINE)]
    for col in centre:
        cmds.append(("ALIGN", (col, 0), (col, -1), "CENTER"))
    t.setStyle(TableStyle(cmds))
    out = [t]
    if note:
        out += [Spacer(1, 4), P(note, "small")]
    return out


def figure(name, width=None):
    path = FIG_DIR / f"{name}.png"
    img = Image(str(path))
    scale = (width or CONTENT_W) / img.imageWidth
    img.drawWidth = img.imageWidth * scale
    img.drawHeight = img.imageHeight * scale
    trace("image", path=str(path), width_pt=img.drawWidth)
    return [img, Spacer(1, 10)]


def draw_page(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(MARGIN, PAGE_H - MARGIN + 4 * mm, "NWD Connect - Hardware Needed")
    canvas.drawRightString(PAGE_W - MARGIN, PAGE_H - MARGIN + 4 * mm, "District North Waziristan")
    canvas.setStrokeColor(HAIR)
    canvas.setLineWidth(0.4)
    canvas.line(MARGIN, PAGE_H - MARGIN + 2.5 * mm, PAGE_W - MARGIN, PAGE_H - MARGIN + 2.5 * mm)
    canvas.line(MARGIN, MARGIN - 4 * mm, PAGE_W - MARGIN, MARGIN - 4 * mm)
    canvas.drawRightString(PAGE_W - MARGIN, MARGIN - 8 * mm, f"Page {canvas.getPageNumber()}")
    canvas.restoreState()


def draw_cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(ACCENT)
    canvas.rect(0, PAGE_H - 62 * mm, PAGE_W, 62 * mm, stroke=0, fill=1)
    canvas.restoreState()


def build_doc():
    doc = BaseDocTemplate(
        str(OUT), pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN,
        topMargin=MARGIN, bottomMargin=MARGIN, title=TITLE,
        author="District Administration North Waziristan",
        subject="Hardware needed to run NWD Connect on district equipment",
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
# The hardware, by level. (item, what it is, how many)
# --------------------------------------------------------------------------- #
LEVEL1 = [
    ("Server", "One machine running everything: the website, the records and the files. Tower or rack type, with two power supplies and four hard disks arranged so that any two of them can fail without losing anything.", "1"),
    ("Backup box (NAS)", "A small separate box with its own disks. Every night a copy of everything is written here, so a problem on the server does not take the copy with it.", "1"),
    ("Archive drive", "A tape drive, or two USB hard disks used in turn, holding the permanent copy that is kept for good.", "1"),
    ("Battery backup (UPS)", "Keeps the server running through a short power cut, and shuts it down safely if the power stays off.", "1"),
    ("Network switch", "Joins the server, the backup box and the office network together.", "1"),
    ("Firewall", "Sits between the system and the internet. Nothing reaches the server except through it.", "1"),
    ("Wall cabinet", "A small lockable cabinet fixed to the wall of an office. Holds everything above.", "1"),
    ("Cabling", "Patch panel, network leads, labels and earthing.", "1 set"),
    ("Spare parts", "One spare hard disk, one spare power supply, spare network leads.", "1 set"),
    ("Air conditioner", "The room holding the cabinet needs cooling, or the equipment fails early.", "1"),
]

LEVEL2 = [
    ("Website servers (application servers)", "The machines that run the website people use. Two of them, so if one fails the other carries on.", "2"),
    ("Records server (database server)", "Holds every record: reports, attendance, complaints. Fast solid-state disks, protected against disk failure.", "1"),
    ("Files server (storage server)", "Holds the uploaded files: receipts, prescriptions, register pages. Twelve disk slots, so more disks can be added later.", "1"),
    ("Hard disks", "20 TB each, built for running day and night. Arranged so that any two can fail without losing anything.", "8"),
    ("Backup box (NAS)", "Separate box holding the nightly copy, with its own disks and power supply.", "1"),
    ("Tape drive", "Writes the permanent archive on tape. A tape cannot be changed once written, and needs no power on the shelf.", "1"),
    ("Tapes", "Two copies of everything: one kept here, one kept in another building.", "8 to start"),
    ("Network switch", "Joins all the servers together, with fast links to the storage server.", "1"),
    ("Firewall", "The only device facing the internet; everything else sits behind it.", "1"),
    ("Rack cabinet", "A full-height lockable cabinet holding all the equipment, with power strips inside.", "1"),
    ("Battery backup (UPS)", "A large unit with extra batteries, holding the whole rack up until the generator takes over.", "1"),
    ("Generator", "Diesel, starting on its own when the power goes, with its own fuel tank.", "1"),
    ("Voltage stabiliser", "Protects the equipment from the rise and fall of the mains supply.", "1"),
    ("Air conditioners", "Two units, used turn about, so one can be serviced or fail without the room heating up.", "2"),
    ("Fire and alarms", "Extinguisher at the door, smoke detector, and a temperature alarm that calls a phone.", "1 set"),
    ("Cameras and door lock", "Four cameras recording for a week, and a card or code lock on the room door.", "1 set"),
    ("Cabling", "Patch panels, labelled leads, trays, and earthing for the rack.", "1 set"),
    ("Spare parts", "Two spare disks, a spare power supply for each type of server, a spare switch, a spare battery set.", "1 set"),
    ("Workstation", "The desk machine the administrator works from, with its own battery backup and a label printer.", "1"),
    ("Off-site cabinet", "A fire-rated cabinet in a second government building, holding the second set of tapes.", "1"),
]

LEVEL3 = [
    ("Website server", "A third one, placed at the second building.", "1"),
    ("Records server", "A matching machine at the second building, kept up to date with the first all the time.", "1"),
    ("Files server", "Twenty-four disk slots at the second building, holding a copy of all the files.", "1"),
    ("Hard disks", "20 TB each, for the copy at the second building.", "8"),
    ("Tape drive", "A second one, so the two sets of tapes are written in different buildings.", "1"),
    ("Firewall", "A second unit, so the two can take over from one another.", "1"),
    ("Network switch", "For the second building.", "1"),
    ("Rack cabinet", "A full-height cabinet for the second building.", "1"),
    ("Battery backup (UPS)", "One for the second building, and a second one for the first, so a failed unit does not stop a building.", "2"),
    ("Generator", "Diesel generator for the second building.", "1"),
    ("Air conditioners", "Two units for the second building, used turn about.", "2"),
    ("Solar with battery", "Panels and a battery, cutting both the electricity use and the diesel use during the day.", "1 set"),
    ("Link between the sites", "A dedicated line or radio link joining the two buildings, with the equipment at each end.", "1 set"),
    ("Fire, cameras, door lock", "The same protection as the first building.", "1 set"),
    ("Spare parts", "A second set of spares, kept at the second building.", "1 set"),
]


def hardware_table(rows, note=None):
    body = [["Item", "What it is", "How many"]]
    body += [[a, b, c] for a, b, c in rows]
    return table(body, [0.22 * W, 0.63 * W, 0.15 * W], centre=(2,), bold_first=True, note=note)



# --------------------------------------------------------------------------- #
# Machine specifications
# --------------------------------------------------------------------------- #
def spec_table(rows, note=None):
    body = [["Part of the machine", "What to ask for", "Why"]]
    body += [[a, b, c] for a, b, c in rows]
    return table(body, [0.22 * W, 0.44 * W, 0.34 * W], bold_first=True, note=note)


def models_table(rows, note=None):
    body = [["Machine", "Example models (or equivalent)"]]
    body += [[a, b] for a, b in rows]
    return table(body, [0.3 * W, 0.7 * W], bold_first=True, note=note)


def page_sizing():
    return [
        P("What the machines have to do", "h1"),
        P(
            "NWD Connect is not heavy on processing. It is a website, a store of records and a "
            "large and growing store of files. What the machines need is memory, fast disks for "
            "the records, many disk slots for the files, and parts that keep working when one of "
            "them fails."
        ),
        *table(
            [
                ["What the system does", "What that asks of the machines"],
                ["790 schools and health facilities send a report each day, with photographs and scans", "Steady, modest processing; room on disk that keeps growing"],
                ["Officers open the portal through the day", "Memory rather than processor speed; two machines so one can fail"],
                ["Every record is written to the database", "Solid-state disks, mirrored, with a copy kept up to date"],
                ["Every file is kept permanently", "Many disk slots, and tape for the copy that is never changed"],
            ],
            [0.46 * W, 0.54 * W],
            bold_first=True,
        ),
        Spacer(1, 8),
        P(
            "The specifications on the next pages are written as requirements, not as one "
            "supplier's product. Any machine that meets them will do. The example models are "
            "there to show what sort of machine is meant, not to choose a brand.",
            "small",
        ),
    ]


def page_specs_level1():
    return [
        P("Level 1 - the one machine", "h1"),
        P(
            "At this level a single machine runs the website, the records and the files. The "
            "whole specification below is one computer."
        ),
        *spec_table(
            [
                ("Type", "Tower or 2U rack server, not a desktop computer", "Desktop machines have one power supply and no disk protection"),
                ("Processor", "One server processor, 8 cores or more (Intel Xeon E-2400 / Xeon Silver, or AMD EPYC 4004 class)", "More than enough for the website and the records"),
                ("Memory", "64 GB ECC (32 GB is the lowest that will do)", "ECC memory corrects small errors instead of corrupting records"),
                ("System disks", "2 x 480 GB SSD, mirrored", "The machine keeps running if one of them fails"),
                ("File disks", "4 x 8 TB enterprise SATA, arranged so that any two can fail", "Two disks hold the files, two hold the protection: about 16 TB usable"),
                ("Disk controller", "Hardware RAID with a battery or flash-backed cache", "Protects writes that are in progress when the power goes"),
                ("Network", "Two 1 Gbps ports", "One spare port, and the ability to use both"),
                ("Power supplies", "Two, either of which can run the machine", "A failed power supply becomes a replacement, not an outage"),
                ("Warranty", "On-site, next business day, five years", "Parts in the country, not an order from abroad"),
            ]
        ),
        Spacer(1, 7),
        *models_table(
            [
                ("All-in-one server", "Dell PowerEdge T360 or R360; HPE ProLiant ML110 Gen11 or DL20 Gen11; Lenovo ThinkSystem ST250 V3"),
                ("Backup box (NAS)", "Synology DS923+ or DS1522+; QNAP TS-464U; any 4-bay business NAS taking 8 TB disks"),
                ("Archive drive", "External LTO-7 or LTO-8 drive with a SAS card; or two 8 TB USB hard disks used in turn"),
                ("Battery backup (UPS)", "APC Smart-UPS SRT 3000; Vertiv Liebert GXT5 3 kVA; Eaton 9SX 3000"),
                ("Network switch", "TP-Link TL-SG3428; Cisco CBS350-24T; Ubiquiti USW-24"),
                ("Firewall", "FortiGate 60F or 70G; Sophos XGS 107; Cisco Meraki MX68"),
            ]
        ),
    ]


def page_specs_level2():
    return [
        P("Level 2 - the four servers", "h1"),
        P(
            "At this level the work is split across four machines, so that no single failure "
            "stops the district."
        ),
        P("Website servers (two of them)", "h2"),
        *spec_table(
            [
                ("Type", "1U rack server", "Two of them, identical, so spare parts fit both"),
                ("Processor", "One server processor, 8 to 16 cores (Intel Xeon Silver 4410 class or AMD EPYC 9124 class)", "The website is not processor-hungry"),
                ("Memory", "64 GB ECC", "Comfortable for the website and room to grow"),
                ("Disks", "2 x 480 GB SSD, mirrored", "These machines hold no data of their own"),
                ("Network", "Two 10 Gbps ports and two 1 Gbps ports", "Fast path to the files server"),
                ("Power supplies", "Two", ""),
            ]
        ),
        Spacer(1, 6),
        P("Records server (the database)", "h2"),
        *spec_table(
            [
                ("Type", "1U or 2U rack server", "One machine, with its copy at Level 3"),
                ("Processor", "One server processor, 16 cores", "Handles every report, search and export"),
                ("Memory", "128 GB ECC", "The database keeps the busiest records in memory"),
                ("Disks", "4 x 1.92 TB NVMe solid-state, arranged in mirrored pairs (about 3.8 TB usable)", "Records are written constantly; spinning disks are too slow here"),
                ("Network", "Two 10 Gbps ports", ""),
                ("Power supplies", "Two", ""),
            ]
        ),
        Spacer(1, 6),
        P("Files server (the storage)", "h2"),
        *spec_table(
            [
                ("Type", "2U or 3U rack server with 12 hot-swap disk slots", "Disks can be changed without switching the machine off"),
                ("Processor", "One server processor, 8 to 16 cores", ""),
                ("Memory", "128 GB ECC", "Storage software uses memory to keep files moving quickly"),
                ("Disks, to start", "8 x 20 TB enterprise SATA, arranged so that any two can fail (about 120 TB usable)", "Six disks hold the files and two hold the protection; enough for roughly the first three years"),
                ("Disk slots", "12, so four stay empty on the first day", "More disks go into the empty slots as the files grow"),
                ("Disk controller", "Hardware RAID with battery-backed cache, or a plain HBA if the storage software manages the disks", ""),
                ("Network", "Two 10 Gbps ports", "Files move between this machine and the rest"),
                ("Power supplies", "Two", ""),
            ]
        ),
        Spacer(1, 7),
        *models_table(
            [
                ("Website servers", "Dell PowerEdge R360 or R660; HPE ProLiant DL20 Gen11 or DL360 Gen11; Lenovo ThinkSystem SR630 V3"),
                ("Records server", "Dell PowerEdge R660 (NVMe); HPE ProLiant DL360 Gen11; Lenovo ThinkSystem SR650 V3"),
                ("Files server", "Dell PowerEdge R760xd2; HPE ProLiant DL380 Gen11 with 12 large-form-factor bays; Supermicro SuperStorage 6029P"),
                ("Backup box (NAS)", "Synology RS1221RP+ or RS2423RP+; QNAP TS-873AeU-RP"),
                ("Tape drive", "LTO-9 half-height SAS drive (Quantum, HPE StoreEver or IBM) with a SAS card in the files server"),
            ]
        ),
    ]


def page_specs_level3():
    return [
        P("Level 3 - the second building", "h1"),
        P(
            "The second building repeats the machines of Level 2, with two differences: its files "
            "server is larger, because it holds a copy of everything, and its firewall is paired "
            "with the first so that either can take over."
        ),
        *spec_table(
            [
                ("Website server", "The same specification as the Level 2 website servers", "Spare parts fit all three machines"),
                ("Records server", "The same as the Level 2 records server, kept up to date with it continuously", "Takes over if the first building is lost"),
                ("Files server", "The same, but with 24 disk slots and 8 x 20 TB to start, arranged the same way", "Holds a copy of every file, and room to follow the first building as it grows"),
                ("Tape drive", "A second LTO-9 drive", "The two sets of tapes are then written in different buildings"),
                ("Firewall", "A second unit of the same model, paired with the first", "Either one can carry the traffic"),
                ("Link between buildings", "A dedicated line, or a protected connection over two different internet companies, with the equipment at both ends", "The copy is only useful if it is kept up to date"),
                ("Solar with battery", "A hybrid system with battery storage, sized to carry the room during daylight", "Cuts both the electricity used and the diesel burned"),
            ]
        ),
    ]


def page_specs_other():
    return [
        P("Network, power and the rest", "h1"),
        *spec_table(
            [
                ("Network switch", "24 ports at 1 Gbps, managed, with four 10 Gbps uplink sockets", "The 10 Gbps sockets join the servers to the files server"),
                ("Firewall", "At least 1 Gbps of throughput, support for protected remote access, and a three-year subscription", "The only device facing the internet"),
                ("Internet connections", "Two, from two different companies, each at least 30 Mbps upload, with fixed addresses", "A single cut cable then does not stop reporting"),
                ("Battery backup, Level 1", "3 kVA online type, holding about 1 kW for fifteen minutes", "Online means the equipment is always fed from the batteries"),
                ("Battery backup, Level 2", "6 to 10 kVA online type, holding about 2 kW for twenty to thirty minutes, with a network card for safe shutdown", "Long enough for the generator to start, or for a clean shutdown"),
                ("Generator", "15 to 20 kVA diesel, with a canopy, an automatic start panel and its own fuel tank", "Starts by itself when the power goes"),
                ("Voltage stabiliser", "Rated above the full load of the room, with a bypass switch", "Rural supply rises and falls; this protects the power supplies"),
                ("Air conditioners", "Two units of about 2 tons each, used turn about", "Either one alone can cool the room"),
                ("Rack cabinet", "42U, 600 mm wide, 1000 to 1100 mm deep, lockable front and back, with two power strips inside", "Deep enough to take a full-size server"),
                ("Wall cabinet, Level 1", "12U, 600 mm deep, lockable, with a fan", "Enough for the one machine and its network equipment"),
            ]
        ),
        Spacer(1, 7),
        P("The machines people use", "h2"),
        *spec_table(
            [
                ("Administrator's workstation", "Any current desktop or laptop with 16 GB of memory, a solid-state disk and two screens, with its own small battery backup", "This is where the system is watched and the tapes are managed"),
                ("Officers in the district offices", "Any computer or laptop from the last five years, with a current web browser", "The portal runs in the browser; nothing is installed"),
                ("Schools and health facilities", "Any Android phone from the last five years, with a camera and space for a few hundred photographs", "The field app runs in the browser and keeps reports when there is no signal"),
            ],
            note=(
                "No special software is bought for any of these machines. The portal and the field "
                "app both run in an ordinary web browser."
            ),
        ),
    ]


# --------------------------------------------------------------------------- #
# Pages
# --------------------------------------------------------------------------- #
def cover():
    return [
        Spacer(1, 6 * mm),
        Paragraph(f'<font color="#ffffff">{TITLE}</font>', S["title"]),
        Spacer(1, 5),
        Paragraph(f'<font color="#dfe9e4">{SUBTITLE}</font>', S["subtitle"]),
        Spacer(1, 3),
        Paragraph(f'<font color="#dfe9e4">{VERSION}</font>', S["small"]),
        Spacer(1, 30 * mm),
        P(
            "This is a list of the equipment needed to run NWD Connect on the district's own "
            "machines, instead of renting space from a hosting company."
        ),
        P(
            "It is written at three levels. Each level is a complete, working system; each one "
            "adds to the one before it. Nothing bought at the minimum level is wasted when the "
            "district moves up a level."
        ),
        Spacer(1, 6),
        *table(
            [
                ["Level", "What it is for", "What keeps working when something fails"],
                ["Minimum", "A trial, or one sub-division", "A failed disk. Everything else stops the system."],
                ["Mid", "The whole district, in one building", "A failed server, a failed disk, a power cut."],
                ["Advanced", "The whole district, with a second building", "Everything above, and the loss of a whole building."],
            ],
            [0.16 * W, 0.34 * W, 0.5 * W],
            bold_first=True,
        ),
        Spacer(1, 8),
        P(
            "For every level there are two pages: a list of the equipment in plain words, and the "
            "specification to ask a supplier for - processor, memory, disks, network and power - "
            "with example models. The drawings show how the equipment sits in the cabinet, how it "
            "is joined together, how it is powered, and what the room needs.",
            "small",
        ),
    ]


def page_levels():
    return [
        P("The three levels", "h1"),
        *figure("fig1_tiers"),
        P(
            "The levels build on one another. The minimum level proves the system runs on our own "
            "equipment. The mid level is the one that can carry all 790 schools and health "
            "facilities. The advanced level adds a second building, so the district keeps working "
            "even if the first building is lost."
        ),
    ]


def page_level1():
    return [
        P("Level 1 - Minimum", "h1"),
        P(
            "One server doing everything, with a backup copy beside it. It fits in a wall cabinet "
            "in an existing office. Good for a trial or one sub-division."
        ),
        *figure("fig2_rack_tier1"),
        P("The equipment", "h2"),
        *hardware_table(
            LEVEL1,
            note=(
                "There is one of everything here, so there is nothing to take over when a part "
                "fails. That is why this level is for a trial and not for the whole district."
            ),
        ),
    ]


def page_level2():
    return [
        P("Level 2 - Mid", "h1"),
        P(
            "The level that can run the whole district. There are two of the parts that matter "
            "most, so the system keeps working when one of them fails. It needs a small room of "
            "its own."
        ),
        *figure("fig3_rack_tier2"),
        P("The equipment", "h2"),
        *hardware_table(
            LEVEL2,
            note=(
                "Disks are bought for about the first three years and more are added to the empty "
                "slots as the files grow. The storage server is chosen for the number of slots, "
                "not for the disks in it on the first day."
            ),
        ),
    ]


def page_level3():
    return [
        P("Level 3 - Advanced", "h1"),
        P(
            "Everything in the mid level, and a second building holding a working copy. If the "
            "first building is lost to fire, flood or a security incident, the second one carries "
            "the district. The two buildings should be far enough apart that one incident cannot "
            "reach both."
        ),
        *figure("fig4_rack_tier3"),
        P("The equipment, in addition to Level 2", "h2"),
        *hardware_table(LEVEL3),
    ]


def page_network():
    return [
        P("How it is joined together", "h1"),
        *figure("fig5_network"),
        P(
            "Two internet connections from two different companies are needed, so that a single "
            "cut cable does not stop reporting for the day. The firewall is the only device that "
            "faces the internet; the servers sit behind it on their own network."
        ),
    ]


def page_power():
    return [
        P("Power", "h1"),
        *figure("fig6_power"),
        P(
            "The battery backup covers minutes, not hours. Its job is to keep the equipment alive "
            "until the generator starts, and to shut it down safely if the generator does not. The "
            "generator is what carries a long power cut, so it needs fuel in its tank."
        ),
    ]


def page_room():
    return [
        P("The room", "h1"),
        *figure("fig7_room"),
        P(
            "A room of about four metres by three is enough for the mid level. It needs a solid "
            "floor, a lockable door, cooling that keeps running, and no water pipes overhead.",
        ),
    ]


def page_summary():
    rows = [["Item", "Minimum", "Mid", "Advanced"]]
    items = [
        ("Website server", "-", "2", "3"),
        ("Records server", "in the one server", "1", "2"),
        ("Files server", "in the one server", "1", "2"),
        ("All-in-one server", "1", "-", "-"),
        ("Hard disks, 20 TB", "4 x 8 TB inside", "8", "16"),
        ("Backup box (NAS)", "1", "1", "1"),
        ("Tape drive", "1 (or USB disks)", "1", "2"),
        ("Network switch", "1", "1", "2"),
        ("Firewall", "1", "1", "2"),
        ("Cabinet", "1 wall, 12U", "1 floor, 42U", "2 floor, 42U"),
        ("Battery backup (UPS)", "1 small", "1 large", "3 large"),
        ("Generator", "-", "1", "2"),
        ("Voltage stabiliser", "-", "1", "2"),
        ("Air conditioners", "1", "2", "4"),
        ("Solar with battery", "-", "-", "1 set"),
        ("Fire, cameras, door lock", "-", "1 set", "2 sets"),
        ("Internet connections", "1", "2", "2 per building"),
        ("Link between buildings", "-", "-", "1"),
        ("Spare parts", "1 set", "1 set", "2 sets"),
        ("Workstation for the administrator", "-", "1", "1"),
        ("Off-site cabinet for tapes", "-", "1", "1"),
    ]
    rows += [[a, b, c, d] for a, b, c, d in items]
    return [
        P("Everything in one list", "h1"),
        P("The same equipment, set out so the three levels can be compared line by line."),
        *table(rows, [0.34 * W, 0.22 * W, 0.2 * W, 0.24 * W], centre=(1, 2, 3), bold_first=True),
    ]


def main():
    OUT_DIR.mkdir(exist_ok=True)
    story = []
    story += cover()
    story.append(NextPageTemplate("body"))
    page_break(story)
    story += page_levels()
    page_break(story)
    story += page_sizing()
    page_break(story)
    story += page_level1()
    page_break(story)
    story += page_specs_level1()
    page_break(story)
    story += page_level2()
    page_break(story)
    story += page_specs_level2()
    page_break(story)
    story += page_level3()
    page_break(story)
    story += page_specs_level3()
    page_break(story)
    story += page_specs_other()
    page_break(story)
    story += page_network()
    page_break(story)
    story += page_power()
    page_break(story)
    story += page_room()
    page_break(story)
    story += page_summary()

    build_doc().build(story)

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import forms_docx

    blocks = forms_docx.build(TRACE, OUT_DOCX, TITLE, SUBTITLE, VERSION)
    print(f"Wrote {OUT.relative_to(ROOT)}")
    print(f"Wrote {OUT_DOCX.relative_to(ROOT)} ({blocks} blocks)")


if __name__ == "__main__":
    main()
