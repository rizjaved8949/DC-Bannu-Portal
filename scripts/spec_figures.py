"""
Draw the figures for the on-premise equipment specification.

Everything is drawn here rather than photographed: a photograph of one vendor's
server tells a reader nothing about what to buy, while a rack elevation drawn to
the same scale as the bill of materials can be counted against it. The drawings
use the same palette as the rest of the NWD Connect documents.

Each function returns a Pillow image, saved as PNG by build_equipment_spec.py and
embedded in both the PDF and the Word file.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SCALE = 3  # draw large, print small, so lines stay sharp

INK = (27, 27, 26)
MUTED = (95, 95, 92)
LINE = (150, 148, 142)
HAIR = (205, 203, 197)
BAND = (241, 239, 233)
ACCENT = (47, 93, 80)
ACCENT_SOFT = (222, 233, 228)
WARN = (158, 86, 30)
WARN_SOFT = (247, 233, 220)
PROBLEM = (150, 45, 45)
WHITE = (255, 255, 255)

FONT_CANDIDATES = [
    "C:/Windows/Fonts/segoeui.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
FONT_BOLD_CANDIDATES = [
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def _font(size, bold=False):
    for path in FONT_BOLD_CANDIDATES if bold else FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size * SCALE)
    return ImageFont.load_default()


def _canvas(width, height):
    img = Image.new("RGB", (width * SCALE, height * SCALE), WHITE)
    return img, ImageDraw.Draw(img)


def _box(d, xy, fill=WHITE, outline=LINE, width=1, radius=3):
    x1, y1, x2, y2 = (int(v * SCALE) for v in xy)
    d.rounded_rectangle(
        [x1, y1, x2, y2], radius=radius * SCALE, fill=fill, outline=outline, width=width * SCALE
    )


def _text(d, xy, text, size=9, bold=False, fill=INK, anchor="la"):
    x, y = (int(v * SCALE) for v in xy)
    d.text((x, y), text, font=_font(size, bold), fill=fill, anchor=anchor)


def _wrapped(d, xy, text, size=8, fill=MUTED, width_px=100, leading=11):
    """Very small word wrapper, so labels inside boxes do not run over the edge."""
    font = _font(size)
    words = text.split()
    lines, current = [], ""
    for word in words:
        trial = f"{current} {word}".strip()
        if d.textlength(trial, font=font) <= width_px * SCALE:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    x, y = xy
    for i, line in enumerate(lines):
        _text(d, (x, y + i * leading), line, size=size, fill=fill)
    return len(lines)


def _arrow(d, start, end, colour=LINE, width=1, head=4):
    x1, y1 = (int(v * SCALE) for v in start)
    x2, y2 = (int(v * SCALE) for v in end)
    d.line([x1, y1, x2, y2], fill=colour, width=width * SCALE)
    h = head * SCALE
    if x1 == x2:  # vertical
        direction = 1 if y2 > y1 else -1
        d.polygon(
            [(x2, y2), (x2 - h // 2, y2 - direction * h), (x2 + h // 2, y2 - direction * h)],
            fill=colour,
        )
    else:  # horizontal
        direction = 1 if x2 > x1 else -1
        d.polygon(
            [(x2, y2), (x2 - direction * h, y2 - h // 2), (x2 - direction * h, y2 + h // 2)],
            fill=colour,
        )


# --------------------------------------------------------------------------- #
# Figure 1 - the three tiers side by side
# --------------------------------------------------------------------------- #
def tiers_overview():
    W, H = 520, 250
    img, d = _canvas(W, H)
    tiers = [
        (
            "TIER 1 - MINIMUM",
            "Pilot or one sub-division",
            [
                "1 server (app + database + files)",
                "1 NAS for backup, 1 tape drive",
                "Small UPS, existing office power",
                "1 internet link",
            ],
            "Runs the system. Survives a disk failure.\nDoes not survive a site failure.",
            ACCENT_SOFT,
        ),
        (
            "TIER 2 - MID",
            "Whole district, one site",
            [
                "3 servers (app, database, storage)",
                "NAS + LTO-9 tape archive",
                "Online UPS + generator",
                "2 internet links, firewall",
            ],
            "Runs the district. Survives a server,\ndisk or power failure.",
            ACCENT_SOFT,
        ),
        (
            "TIER 3 - ADVANCED",
            "District + disaster recovery",
            [
                "6 servers over two sites",
                "Replicated storage + tape, off-site",
                "Redundant UPS, generator, solar",
                "2 links per site, two firewalls",
            ],
            "Survives the loss of a whole site.\nNearest thing to the cloud option.",
            ACCENT_SOFT,
        ),
    ]
    col_w = 160
    for i, (title, subtitle, items, note, fill) in enumerate(tiers):
        x = 12 + i * (col_w + 12)
        _box(d, (x, 14, x + col_w, 232), fill=WHITE, outline=LINE)
        _box(d, (x, 14, x + col_w, 44), fill=fill, outline=LINE)
        _text(d, (x + 10, 22), title, size=10, bold=True, fill=ACCENT)
        _text(d, (x + 10, 50), subtitle, size=8.5, bold=True)
        y = 70
        for item in items:
            d.ellipse(
                [
                    int((x + 11) * SCALE),
                    int((y + 4) * SCALE),
                    int((x + 15) * SCALE),
                    int((y + 8) * SCALE),
                ],
                fill=ACCENT,
            )
            lines = _wrapped(d, (x + 21, y), item, size=8, fill=INK, width_px=col_w - 30)
            y += lines * 11 + 4
        _box(d, (x + 8, 182, x + col_w - 8, 222), fill=BAND, outline=HAIR)
        for j, line in enumerate(note.split("\n")):
            _text(d, (x + 14, 190 + j * 12), line, size=7.5, fill=MUTED)
    _text(
        d,
        (12, 240),
        "Each tier is a complete, working system. Tier 2 is Tier 1 plus redundancy; Tier 3 is Tier 2 at two sites.",
        size=7.5,
        fill=MUTED,
    )
    return img


# --------------------------------------------------------------------------- #
# Rack elevations
# --------------------------------------------------------------------------- #
def _rack(d, x, y, units, label, filled, width=120, unit_h=7):
    """Draw a rack as a stack of labelled devices.

    The boxes are a fixed height rather than proportional to rack units, so a 1U
    switch still has room for its name; each label carries its own U size and the
    cabinet's total is printed underneath. Counting the labels gives the bill of
    materials, which is what this drawing is for.
    """
    row_h = 15
    gap = 2
    used = sum(h_u for _, h_u, _, _ in filled)
    top = y
    _box(d, (x, y - 4, x + width, y + len(filled) * (row_h + gap) + 4), fill=WHITE, outline=INK)
    for _start_u, h_u, text, colour in filled:
        _box(d, (x + 4, top + 2, x + width - 4, top + row_h), fill=colour, outline=LINE)
        _text(d, (x + 9, top + row_h / 2 + 1), f"{text}  ({h_u}U)", size=6.8, bold=True, anchor="lm")
        top += row_h + gap
    _text(d, (x, y - 18), label, size=9, bold=True, fill=ACCENT)
    _text(
        d,
        (x, top + 8),
        f"{used}U of equipment in a {units}U cabinet",
        size=7,
        fill=MUTED,
    )


def rack_tier1():
    W, H = 520, 210
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 2 - Tier 1 (Minimum): one 12U wall cabinet", size=10, bold=True)
    _rack(
        d,
        20,
        40,
        12,
        "Office server cabinet",
        [
            (10, 2, "Server: app + database + files", ACCENT_SOFT),
            (8, 1, "Shelf: spare drives", BAND),
            (6, 1, "NAS, 4-bay (backup copy)", ACCENT_SOFT),
            (4, 1, "Switch, 24-port managed", BAND),
            (3, 1, "Router / firewall", BAND),
            (0, 2, "UPS, 3 kVA online", WARN_SOFT),
        ],
    )
    notes = [
        ("What it runs", "The whole system for a pilot: one site, one server, nightly backup to the NAS and weekly to tape."),
        ("Single points of failure", "The server, the room, the power and the single internet link. Any one of them stops the service."),
        ("Where it fits", "A 12U wall-mounted cabinet in an existing office. No dedicated server room needed."),
        ("Upgrade path", "Everything here is re-used in Tier 2: the cabinet becomes the second rack, the NAS becomes the backup target."),
    ]
    y = 44
    for title, body in notes:
        _text(d, (170, y), title, size=8.5, bold=True)
        lines = _wrapped(d, (170, y + 12), body, size=8, width_px=330)
        y += 12 + lines * 11 + 10
    return img


def rack_tier2():
    W, H = 520, 265
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 3 - Tier 2 (Mid): one 30U rack, single site", size=10, bold=True)
    _rack(
        d,
        20,
        44,
        30,
        "Main rack",
        [
            (27, 2, "App server 1", ACCENT_SOFT),
            (25, 2, "App server 2", ACCENT_SOFT),
            (22, 2, "Database server", ACCENT_SOFT),
            (18, 3, "Storage server, 12-bay", ACCENT_SOFT),
            (16, 1, "NAS, backup target", BAND),
            (13, 2, "LTO-9 tape drive", WARN_SOFT),
            (11, 1, "Switch 24-port + 10G", BAND),
            (10, 1, "Firewall", BAND),
            (8, 1, "Patch panel", BAND),
            (3, 3, "UPS, 6-10 kVA online", WARN_SOFT),
            (0, 2, "Battery extension", WARN_SOFT),
        ],
    )
    notes = [
        ("What it runs", "The whole district: 790 institutions, every file kept, tape archive held locally and a copy off-site."),
        ("What it survives", "One server failing, one or two disks failing, a power cut of several hours, and a wrong deletion (tape is write-once)."),
        ("What it does not survive", "Fire, flood or a long security incident at the site. For that, Tier 3."),
        ("Outside the rack", "Generator with automatic changeover, two air conditioners, fire extinguisher, CCTV and door access on the room."),
    ]
    y = 44
    for title, body in notes:
        _text(d, (170, y), title, size=8.5, bold=True)
        lines = _wrapped(d, (170, y + 12), body, size=8, width_px=330)
        y += 12 + lines * 11 + 10
    return img


def rack_tier3():
    W, H = 520, 250
    img, d = _canvas(W, H)
    _text(
        d, (12, 10), "Figure 4 - Tier 3 (Advanced): two sites, each able to run alone", size=10, bold=True
    )
    _rack(
        d,
        20,
        48,
        26,
        "Site A - district headquarters",
        [
            (23, 2, "App server 1", ACCENT_SOFT),
            (21, 2, "App server 2", ACCENT_SOFT),
            (18, 2, "Database primary", ACCENT_SOFT),
            (14, 3, "Storage server, 24-bay", ACCENT_SOFT),
            (12, 2, "LTO-9 tape drive", WARN_SOFT),
            (10, 1, "Core switch", BAND),
            (9, 1, "Firewall (HA pair, 1 of 2)", BAND),
            (4, 3, "UPS A, 10 kVA online", WARN_SOFT),
            (0, 3, "UPS B, 10 kVA online", WARN_SOFT),
        ],
        width=130,
    )
    _rack(
        d,
        190,
        48,
        26,
        "Site B - second building",
        [
            (23, 2, "App server 3", ACCENT_SOFT),
            (20, 2, "Database replica", ACCENT_SOFT),
            (16, 3, "Storage replica, 24-bay", ACCENT_SOFT),
            (14, 2, "LTO-9 tape drive (2nd copy)", WARN_SOFT),
            (12, 1, "Switch", BAND),
            (11, 1, "Firewall (HA pair, 2 of 2)", BAND),
            (4, 3, "UPS, 10 kVA online", WARN_SOFT),
        ],
        width=130,
    )
    _arrow(d, (152, 152), (186, 152), colour=ACCENT, width=1)
    _arrow(d, (186, 164), (152, 164), colour=ACCENT, width=1)
    _text(d, (169, 136), "replication", size=7, bold=True, fill=ACCENT, anchor="ma")
    notes = [
        ("What it adds", "A second site that holds a live copy. If the first site is lost, the second carries the district."),
        ("Link between sites", "A dedicated fibre link, or a VPN over two separate internet providers."),
        ("Tape", "Two copies as before, but written at different sites, so one fire cannot reach both."),
        ("Honest caveat", "This is the most expensive option in the hosting strategy and still needs trained staff on duty."),
    ]
    y = 48
    for title, body in notes:
        _text(d, (336, y), title, size=8.5, bold=True)
        lines = _wrapped(d, (336, y + 12), body, size=8, width_px=172)
        y += 12 + lines * 11 + 8
    return img


# --------------------------------------------------------------------------- #
# Figure 5 - network
# --------------------------------------------------------------------------- #
def network_diagram():
    W, H = 520, 270
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 5 - How the network is put together", size=10, bold=True)

    _box(d, (14, 40, 110, 76), fill=BAND)
    _text(d, (22, 48), "Institutions", size=8.5, bold=True)
    _text(d, (22, 61), "phones on mobile data / SMS", size=7.2, fill=MUTED)

    _box(d, (14, 96, 110, 132), fill=BAND)
    _text(d, (22, 104), "District offices", size=8.5, bold=True)
    _text(d, (22, 117), "officers on the portal", size=7.2, fill=MUTED)

    _box(d, (140, 56, 230, 116), fill=WARN_SOFT)
    _text(d, (148, 64), "Two internet links", size=8.5, bold=True)
    _text(d, (148, 78), "Link 1: fibre, primary", size=7.2, fill=MUTED)
    _text(d, (148, 90), "Link 2: other provider", size=7.2, fill=MUTED)
    _text(d, (148, 102), "automatic failover", size=7.2, fill=MUTED)

    _box(d, (258, 68, 338, 104), fill=WHITE, outline=INK)
    _text(d, (266, 76), "Firewall", size=8.5, bold=True)
    _text(d, (266, 89), "only 443 open", size=7.2, fill=MUTED)

    _box(d, (366, 68, 446, 104), fill=WHITE, outline=INK)
    _text(d, (374, 76), "Core switch", size=8.5, bold=True)
    _text(d, (374, 89), "24-port + 10G", size=7.2, fill=MUTED)

    servers = [
        ("App servers", 150),
        ("Database + replica", 182),
        ("Storage server", 214),
        ("Tape drive", 246),
    ]
    for label, y in servers:
        _box(d, (366, y - 12, 480, y + 10), fill=ACCENT_SOFT)
        _text(d, (374, y - 5), label, size=8, bold=True)
        _arrow(d, (406, 106), (406, y - 14), colour=HAIR)

    _arrow(d, (112, 58), (138, 70))
    _arrow(d, (112, 114), (138, 102))
    _arrow(d, (232, 86), (256, 86))
    _arrow(d, (340, 86), (364, 86))

    _box(d, (14, 150, 230, 256), fill=BAND, outline=HAIR)
    _text(d, (24, 158), "Rules that keep it safe", size=8.5, bold=True)
    rules = [
        "Only the firewall faces the internet; servers sit on a private network.",
        "Administrators reach the servers over VPN, never directly.",
        "Separate network for CCTV and door access.",
        "Every switch port in the rack is labelled and patched to a panel.",
        "Spare switch on the shelf: a failed switch stops everything.",
    ]
    y = 174
    for rule in rules:
        lines = _wrapped(d, (24, y), rule, size=7.6, width_px=196)
        y += lines * 10 + 3
    return img


# --------------------------------------------------------------------------- #
# Figure 6 - power chain
# --------------------------------------------------------------------------- #
def power_chain():
    W, H = 520, 240
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 6 - The power chain, and where it breaks", size=10, bold=True)

    stages = [
        ("Grid supply", "WAPDA / TESCO feeder", BAND, 14),
        ("Voltage stabiliser", "protects against swings", BAND, 116),
        ("Automatic changeover", "grid or generator", WARN_SOFT, 218),
        ("Online UPS", "rides through the gap", WARN_SOFT, 320),
        ("The rack", "servers, storage, network", ACCENT_SOFT, 422),
    ]
    for title, sub, fill, x in stages:
        _box(d, (x, 44, x + 84, 94), fill=fill)
        _text(d, (x + 8, 54), title, size=8.2, bold=True)
        _wrapped(d, (x + 8, 68), sub, size=7.2, width_px=68)
    for x in (98, 200, 302, 404):
        _arrow(d, (x, 69), (x + 16, 69))

    _box(d, (218, 120, 302, 166), fill=WHITE, outline=INK)
    _text(d, (226, 128), "Generator", size=8.2, bold=True)
    _wrapped(d, (226, 142), "15-20 kVA diesel, starts on its own", size=7.2, width_px=68)
    _arrow(d, (260, 118), (260, 96))

    _box(d, (116, 120, 200, 166), fill=WHITE, outline=HAIR)
    _text(d, (124, 128), "Solar (optional)", size=8.2, bold=True)
    _wrapped(d, (124, 142), "cuts fuel and bills in daylight", size=7.2, width_px=68)
    _arrow(d, (158, 118), (158, 96))

    _box(d, (14, 182, 500, 230), fill=BAND, outline=HAIR)
    _text(d, (24, 190), "The honest part", size=8.5, bold=True)
    _wrapped(
        d,
        (24, 204),
        "The UPS covers minutes, not hours: it exists to keep the servers alive until the generator takes the load, and to shut them down cleanly if it does not. "
        "The generator is what actually carries a long load-shedding spell, and it needs fuel in the tank, a service every few hundred hours and somebody who notices when it fails to start. "
        "This chain, not the servers, is what most often takes a district system offline.",
        size=7.6,
        width_px=466,
    )
    return img


# --------------------------------------------------------------------------- #
# Figure 7 - server room
# --------------------------------------------------------------------------- #
def room_layout():
    W, H = 520, 250
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 7 - A server room that works (about 4 x 3 metres)", size=10, bold=True)

    _box(d, (30, 40, 330, 215), fill=WHITE, outline=INK, width=1)
    _text(d, (34, 222), "4.0 m", size=7.5, fill=MUTED)
    _text(d, (16, 120), "3.0 m", size=7.5, fill=MUTED)

    _box(d, (60, 70, 110, 150), fill=ACCENT_SOFT)
    _text(d, (66, 100), "Rack", size=8.5, bold=True)
    _text(d, (66, 114), "front", size=7, fill=MUTED)

    d.line([int(130 * SCALE), int(70 * SCALE), int(130 * SCALE), int(150 * SCALE)], fill=HAIR, width=SCALE)
    _text(d, (136, 104), "1.0 m working space", size=7.2, fill=MUTED)

    _box(d, (250, 60, 320, 84), fill=BAND)
    _text(d, (256, 68), "AC 1 (duty)", size=7.6, bold=True)
    _box(d, (250, 92, 320, 116), fill=BAND)
    _text(d, (256, 100), "AC 2 (standby)", size=7.6, bold=True)

    _box(d, (250, 140, 320, 166), fill=WARN_SOFT)
    _text(d, (256, 148), "UPS + batteries", size=7.6, bold=True)

    _box(d, (60, 170, 150, 196), fill=BAND)
    _text(d, (66, 178), "Workbench, spares", size=7.6, bold=True)

    d.line([int(30 * SCALE), int(190 * SCALE), int(30 * SCALE), int(215 * SCALE)], fill=WHITE, width=3 * SCALE)
    _text(d, (34, 196), "door (opens out)", size=7, fill=MUTED)

    checks = [
        "Concrete floor, no carpet, no window to the outside",
        "Door with a lock and an access record; no through traffic",
        "Two air conditioners, alternating weekly, each able to carry the load",
        "CO2 or clean-agent extinguisher at the door, serviced yearly",
        "Smoke detector and a temperature alarm that reaches a phone",
        "Separate earthing for the rack; no water pipe overhead",
        "Cable entry sealed; no storage of paper or fuel in the room",
    ]
    _text(d, (352, 40), "Room checklist", size=9, bold=True, fill=ACCENT)
    y = 58
    for check in checks:
        _box(d, (352, y + 1, 359, y + 8), fill=WHITE, outline=LINE, radius=1)
        lines = _wrapped(d, (364, y), check, size=7.6, width_px=140, fill=INK)
        y += lines * 10 + 7
    return img


# --------------------------------------------------------------------------- #
# Figure 8 - storage growth
# --------------------------------------------------------------------------- #
def storage_growth():
    W, H = 520, 230
    img, d = _canvas(W, H)
    _text(d, (12, 10), "Figure 8 - How much disk the district fills, by file size", size=10, bold=True)

    x0, y0, x1, y1 = 60, 44, 420, 180
    d.rectangle(
        [int(x0 * SCALE), int(y0 * SCALE), int(x1 * SCALE), int(y1 * SCALE)],
        outline=HAIR,
        width=1,
    )
    max_tb = 240
    for tb in range(0, max_tb + 1, 40):
        yy = y1 - (tb / max_tb) * (y1 - y0)
        d.line([int(x0 * SCALE), int(yy * SCALE), int(x1 * SCALE), int(yy * SCALE)], fill=HAIR)
        _text(d, (x0 - 8, yy - 4), f"{tb}", size=7, fill=MUTED, anchor="ra")
    _text(d, (18, y0 - 2), "TB stored", size=7.5, bold=True, fill=MUTED)

    series = [
        ("C: every file at the 2 MB cap", [19.4 * y for y in range(0, 11)], PROBLEM),
        ("B: typical 800 KB (planning case)", [7.8 * y for y in range(0, 11)], ACCENT),
        ("A: compressed to 300 KB", [2.9 * y for y in range(0, 11)], (120, 140, 160)),
    ]
    for label, values, colour in series:
        points = []
        for year, tb in enumerate(values):
            xx = x0 + (year / 10) * (x1 - x0)
            yy = y1 - min(tb, max_tb) / max_tb * (y1 - y0)
            points.append((int(xx * SCALE), int(yy * SCALE)))
        d.line(points, fill=colour, width=2 * SCALE, joint="curve")
        last = points[-1]
        _text(d, (last[0] / SCALE + 4, last[1] / SCALE - 5), label, size=7.4, bold=True, fill=colour)

    for year in range(0, 11, 2):
        xx = x0 + (year / 10) * (x1 - x0)
        _text(d, (xx, y1 + 6), f"yr {year}", size=7, fill=MUTED, anchor="ma")

    _box(d, (14, 196, 500, 224), fill=BAND, outline=HAIR)
    _wrapped(
        d,
        (24, 202),
        "Buy disks for the first three years, not for twenty: drives get larger and cheaper every year, and a disk bought today and left empty "
        "is money spent early for no benefit. The rack and the server bays are what must be sized for twenty years.",
        size=7.6,
        width_px=466,
    )
    return img


FIGURES = {
    "fig1_tiers": tiers_overview,
    "fig2_rack_tier1": rack_tier1,
    "fig3_rack_tier2": rack_tier2,
    "fig4_rack_tier3": rack_tier3,
    "fig5_network": network_diagram,
    "fig6_power": power_chain,
    "fig7_room": room_layout,
    "fig8_storage": storage_growth,
}


def render_all(out_dir):
    """Draw every figure and return {name: (path, width_pt, height_pt)}."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    made = {}
    for name, fn in FIGURES.items():
        img = fn()
        path = out_dir / f"{name}.png"
        img.save(path, "PNG")
        made[name] = (path, img.width / SCALE, img.height / SCALE)
    return made


if __name__ == "__main__":
    for name, (path, w, h) in render_all(Path(__file__).resolve().parent.parent / "build" / "figures").items():
        print(f"{name}: {path} ({w:.0f} x {h:.0f} pt)")
