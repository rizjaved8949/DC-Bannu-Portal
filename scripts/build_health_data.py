"""
Build src/data/health-source.ts from the DHO North Waziristan files in "New Data/".

Every value is copied from a source file; nothing is estimated. A field the files
do not give is written as null.

Register (HEALTH_SOURCE), from
"NWTD HEALTH FACILITY LIST FUNCATIONAL AND NON-FUNCTIONAL AND SUB DIVIATION.xlsx":

  "SUB Division Miran shah " / "SUB Division  Mir ALi " / "Sub Division Razmak"
      the master list: every facility with its sub-division, tehsil, union
      council and functional status. Non-functional rows are marked in the last
      filled column; the Miranshah sheet puts "NON-Functional" in the Reason
      column and the reason one column further right, the other two sheets do
      not, so both shapes are handled.
  "1. Functional"
      adds sanctioned/filled posts (doctors, paramedics, support staff) and
      service availability (OPD, emergency, labour room, laboratory, EPI).
  "2. NonFunc-Security"
      adds, for the facilities closed by security, the year since closure, the
      nature of the issue, staff status and building status.
  "Summary"
      is read only to check the totals this script produces against the DHO's.

Staff (HEALTH_STAFF_SOURCE), from the three sub-division HR files. Each lists a
facility name on one row and its staff on the rows below; the facility row
sometimes carries the first staff member too. The three files use different
column orders, so each has its own column map. Staff are attached to the
register by matching the facility name within the same sub-division; a name
that matches nothing keeps its own text in facilityName with facilityCode null,
so no row is dropped.

Run:  python -I scripts/build_health_data.py && npx prettier --write src/data/health-source.ts
"""

import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "New Data"
OUT = ROOT / "src" / "data" / "health-source.ts"

REGISTER_FILE = (
    "NWTD HEALTH FACILITY LIST FUNCATIONAL AND NON-FUNCTIONAL AND SUB DIVIATION.xlsx"
)
SUB_DIVISION_SHEETS = {
    "SUB Division Miran shah ": "Miranshah",
    "SUB Division  Mir ALi ": "Mirali",
    "Sub Division Razmak": "Razmak",
}
# HR file -> (sub-division, column map). Columns are 0-based.
HR_FILES = {
    "Sub Division Miranshah (Miranshah-Ghulam Khan- Datta Khel HR Data).xlsx": (
        "Miranshah",
        {
            "facility": 1,
            "tehsil": 2,
            "name": 3,
            "designation": 4,
            "contact": 5,
            "reportsTo": 6,
            "jurisdiction": 7,
            "job": 8,
        },
    ),
    "Sub-Division Mirali Helath Facility Wise.xlsx": (
        "Mirali",
        {
            "facility": 1,
            "tehsil": 2,
            "name": 3,
            "designation": 4,
            "reportsTo": 5,
            "contact": 6,
            "jurisdiction": 7,
            "job": 8,
        },
    ),
    "Sub-division Razmak (Tehsil Razmak, Garuim, and Dossali) (1).xlsx": (
        "Razmak",
        {"facility": 1, "tehsil": 2, "name": 3, "designation": 4},
    ),
}

TEHSIL_LABEL = {
    "MIRALI": "Mirali",
    "MIRAN ALI": "Mirali",
    "MIRANSHAH": "Miranshah",
    "MIRAN SHAH": "Miranshah",
    "DATTA KHEL": "Datta Khel",
    "DATTAKHEL": "Datta Khel",
    "DATA KHEL": "Datta Khel",
    "DOSSALI": "Dossali",
    "SPINWAM": "Spinwam",
    "SHEWA": "Shewa",
    "SHAWAL": "Shawal",
    "SHEWAL": "Shawal",
    "RAZMAK": "Razmak",
    "GHULAM KHAN": "Ghulam Khan",
    "GARYUM": "Garyum",
    "GARIUM": "Garyum",
    "GHARYOUM": "Garyum",
}

# Facility type, read from the start of the facility name. The workbook's own
# "Category / Type" column is wrong on a few rows (it holds the first word of
# the name, e.g. "HAZRAT"), so the name decides and that column is the fallback.
TYPE_PATTERNS = [
    ("DHQ", r"^dhq\b"),
    ("THQ", r"^thq\b"),
    ("Type D", r"^type\s*-?\s*d\b"),
    ("CH", r"^(civil\s+hospital|ch)\b"),
    ("RHC", r"^rhc\b"),
    ("BHU", r"^bhu\b"),
    ("CHC", r"^chc\b"),
    ("MCH", r"^mch\b"),
    ("CD", r"^(civil\s+dispensary|cd)\b"),
    ("L/S", r"^(labour\s*(suit|room)|l\s*/\s*s)\b"),
]
TYPE_FROM_COLUMN = {
    "DHQ": "DHQ",
    "THQ": "THQ",
    "TYPE D": "Type D",
    "CH": "CH",
    "RHC": "RHC",
    "BHU": "BHU",
    "CHC": "CHC",
    "MCH": "MCH",
    "CD": "CD",
    "L/S": "L/S",
    "LABOUR": "L/S",
}
# Which tehsils each sub-division covers, as the three sub-division sheets and the
# three HR files assign them. Used to fill the sub-division of a facility that
# appears only in "1. Functional".
SUB_DIVISION_OF_TEHSIL = {
    "Miranshah": "Miranshah",
    "Ghulam Khan": "Miranshah",
    "Datta Khel": "Miranshah",
    "Shawal": "Miranshah",
    "Mirali": "Mirali",
    "Spinwam": "Mirali",
    "Shewa": "Mirali",
    "Razmak": "Razmak",
    "Dossali": "Razmak",
    "Garyum": "Razmak",
}
YES_NO = {"YES": True, "Y": True, "NO": False, "N": False}

# Words that carry no identity when matching an HR facility name to the register.
NOISE = {
    "kot",
    "village",
    "vill",
    "villaeg",
    "tehsil",
    "teh",
    "at",
    "in",
    "the",
    "and",
    "s",
    "o",
    "so",
    "adp",
    "scheme",
    "schem",
    "com",
    "cam",
    "area",
    "wazir",
    "new",
    "old",
}
# Facility-type words, dropped from the identity tokens because the type is
# compared separately.
TYPE_WORDS = {
    "dhq",
    "thq",
    "type",
    "d",
    "ch",
    "civil",
    "hospital",
    "dispensary",
    "rhc",
    "bhu",
    "chc",
    "mch",
    "cd",
    "labour",
    "suit",
    "room",
    "l",
    "s",
    "centre",
    "center",
    "hf",
}


def clean(v):
    if v is None:
        return None
    s = str(v).replace("�", "-")
    s = re.sub(r"\s+", " ", s).strip()
    s = s.strip(",").strip()
    return s or None


def as_int(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    s = clean(v)
    if s and re.fullmatch(r"\d+", s):
        return int(s)
    return None


def as_yes_no(v):
    s = clean(v)
    if not s:
        return None
    return YES_NO.get(s.upper())


def serial_of(v):
    """The S# cell, which the files write as 1, "1" or 1.0."""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return int(v) if float(v).is_integer() else None
    s = clean(v)
    if s and re.fullmatch(r"\d+(\.0)?", s):
        return int(float(s))
    return None


def tehsil_of(v, where):
    s = clean(v)
    if not s:
        return None
    key = s.rstrip(".").upper()
    if key not in TEHSIL_LABEL:
        sys.exit(f"{where}: unknown tehsil {s!r}")
    return TEHSIL_LABEL[key]


def split_code(raw):
    """'806003 BHU Raghzi Kala' -> ('806003', 'BHU Raghzi Kala'); 'Not Given.CD X' -> (None, 'CD X')."""
    name = clean(raw) or ""
    m = re.match(r"^(\d{6})\s*\.?\s*(.*)$", name)
    if m:
        return m.group(1), clean(m.group(2)) or name
    m = re.match(r"^not\s*given\s*\.?\s*(.*)$", name, re.I)
    if m:
        return None, clean(m.group(1)) or name
    return None, name


def type_of(name, column):
    """Facility type, or null where neither the name nor the column states one.

    A few rows (806121, 806124, 806125) are registered under a person's name with
    no category, so their type stays null rather than being guessed.
    """
    low = (name or "").lower()
    for label, pattern in TYPE_PATTERNS:
        if re.match(pattern, low):
            return label
    key = (clean(column) or "").rstrip(".").upper()
    return TYPE_FROM_COLUMN.get(key)


def match_tokens(name):
    """Identity tokens of a facility name, for matching HR rows to the register."""
    low = re.sub(r"\(.*?\)", " ", (name or "").lower())
    low = re.sub(r"[^a-z0-9]+", " ", low)
    return {w for w in low.split() if w not in TYPE_WORDS and w not in NOISE and len(w) > 1}


def register_key(code, name):
    """Identity of a register row: its six-digit code, or its name when the files
    give none ("Not Given.CD ...")."""
    return code or f"name:{name.lower()}"


# ---------- register ----------
def read_register(wb):
    """Master list from the three sub-division sheets, keyed by code or name."""
    records = {}
    order = []
    for sheet, sub_division in SUB_DIVISION_SHEETS.items():
        if sheet not in wb.sheetnames:
            sys.exit(f"{REGISTER_FILE}: missing sheet {sheet!r}")
        ws = wb[sheet]
        for i, row in enumerate(ws.iter_rows(min_row=3, values_only=True), 3):
            where = f"{sheet}!{i}"
            if serial_of(row[0]) is None or clean(row[1]) is None:
                continue
            code, name = split_code(row[1])
            cells = [clean(c) for c in row[:8]]
            non_functional = any(
                c and c.upper() == "NON-FUNCTIONAL" for c in cells[5:8]
            )
            if cells[5] and cells[5].upper() == "NON-FUNCTIONAL":
                reason, remarks = cells[6], cells[7]  # Miranshah sheet shape
            else:
                reason, remarks = cells[5], cells[6]
            if reason and reason.lower() == "functional":
                reason = None
            if remarks and remarks.lower() in {"functional", "non-functional"}:
                remarks = None
            key = register_key(code, name)
            if key in records:
                continue  # the same facility listed twice in one sheet
            records[key] = {
                "code": code,
                "name": name,
                "type": type_of(name, row[2]),
                "typeText": clean(row[2]),
                "subDivision": sub_division,
                "tehsil": tehsil_of(row[3], where),
                "unionCouncil": clean(row[4]),
                "status": "Non-functional" if non_functional else "Functional",
                "closureCause": "Other" if non_functional else None,
                "reason": reason,
                "remarks": remarks,
                "serial": serial_of(row[0]),
                "doctorsSanctioned": None,
                "doctorsFilled": None,
                "paramedicsSanctioned": None,
                "paramedicsFilled": None,
                "supportSanctioned": None,
                "supportFilled": None,
                "opd": None,
                "emergency": None,
                "labourRoom": None,
                "laboratory": None,
                "epi": None,
                "functionalRemarks": None,
                "closedSince": None,
                "securityIssue": None,
                "staffStatus": None,
                "buildingStatus": None,
            }
            order.append(key)
    return records, order


def read_functional(wb, records, order):
    """Posts and services for the functional facilities."""
    ws = wb["1. Functional"]
    added = updated = 0
    for i, row in enumerate(ws.iter_rows(min_row=6, values_only=True), 6):
        where = f"1. Functional!{i}"
        if serial_of(row[0]) is None or clean(row[1]) is None:
            continue
        code, name = split_code(row[1])
        key = register_key(code, name)
        rec = records.get(key)
        if rec is None:
            rec = {
                "code": code,
                "name": name,
                "type": type_of(name, None),
                "typeText": None,
                "subDivision": None,
                "tehsil": tehsil_of(row[2], where),
                "unionCouncil": clean(row[3]),
                "status": "Functional",
                "closureCause": None,
                "reason": None,
                "remarks": None,
                "serial": serial_of(row[0]),
                "closedSince": None,
                "securityIssue": None,
                "staffStatus": None,
                "buildingStatus": None,
            }
            records[key] = rec
            order.append(key)
            added += 1
        else:
            updated += 1
            if rec["unionCouncil"] is None:
                rec["unionCouncil"] = clean(row[3])
        rec.update(
            {
                "doctorsSanctioned": as_int(row[4]),
                "doctorsFilled": as_int(row[5]),
                "paramedicsSanctioned": as_int(row[6]),
                "paramedicsFilled": as_int(row[7]),
                "supportSanctioned": as_int(row[8]),
                "supportFilled": as_int(row[9]),
                "opd": as_yes_no(row[10]),
                "emergency": as_yes_no(row[11]),
                "labourRoom": as_yes_no(row[12]),
                "laboratory": as_yes_no(row[13]),
                "epi": as_yes_no(row[14]),
                "functionalRemarks": clean(row[15]) if len(row) > 15 else None,
            }
        )
        # This sheet is the authority on which facilities are working.
        rec["status"] = "Functional"
        rec["closureCause"] = None
    return added, updated


def read_security(wb, records, order):
    """The facilities closed by security, with their closure details."""
    ws = wb["2. NonFunc-Security"]
    added = 0
    for i, row in enumerate(ws.iter_rows(min_row=6, values_only=True), 6):
        where = f"2. NonFunc-Security!{i}"
        if serial_of(row[0]) is None or clean(row[1]) is None:
            continue
        code, name = split_code(row[1])
        key = register_key(code, name)
        rec = records.get(key)
        if rec is None:
            rec = {
                "code": code,
                "name": name,
                "type": type_of(name, row[2]),
                "typeText": clean(row[2]),
                "subDivision": "Miranshah",
                "tehsil": tehsil_of(row[3], where),
                "unionCouncil": clean(row[4]),
                "reason": None,
                "serial": serial_of(row[0]),
                "doctorsSanctioned": None,
                "doctorsFilled": None,
                "paramedicsSanctioned": None,
                "paramedicsFilled": None,
                "supportSanctioned": None,
                "supportFilled": None,
                "opd": None,
                "emergency": None,
                "labourRoom": None,
                "laboratory": None,
                "epi": None,
                "functionalRemarks": None,
            }
            records[key] = rec
            order.append(key)
            added += 1
        since = clean(row[5])
        rec.update(
            {
                "status": "Non-functional",
                "closureCause": "Security",
                "closedSince": since.split(".")[0] if since else None,
                "securityIssue": clean(row[6]),
                "staffStatus": clean(row[7]),
                "buildingStatus": clean(row[8]),
                "remarks": clean(row[9]) or rec.get("remarks"),
            }
        )
    return added


def read_summary(wb):
    """The DHO's own totals, kept so the build can be checked against them."""
    ws = wb["Summary"]
    by_type, by_sub = [], []
    for row in ws.iter_rows(min_row=6, max_row=13, values_only=True):
        label = clean(row[0])
        if label:
            by_type.append((label, as_int(row[1]), as_int(row[2]), as_int(row[3])))
    for row in ws.iter_rows(min_row=18, max_row=20, values_only=True):
        label = clean(row[0])
        if label:
            name = re.sub(r"^sub\s*divi?ati?on\s*", "", label, flags=re.I).strip()
            by_sub.append((name, as_int(row[1]), as_int(row[2]), as_int(row[3])))
    return by_type, by_sub


# ---------- staff ----------
def read_staff(records, order):
    """Staff rows from the three HR files, attached to register facilities by name."""
    index = {}
    for key in order:
        rec = records[key]
        index.setdefault(rec["subDivision"], []).append(
            (key, match_tokens(rec["name"]), rec["type"])
        )

    staff = []
    unmatched = Counter()
    matched_rows = 0
    for file_name, (sub_division, col) in HR_FILES.items():
        path = SRC / file_name
        if not path.exists():
            sys.exit(f"missing HR file: {file_name}")
        wb = openpyxl.load_workbook(path, data_only=True)
        ws = wb.worksheets[0]
        facility_name = None
        facility_key = None
        facility_tehsil = None
        for row in ws.iter_rows(values_only=True):
            get = lambda f: clean(row[col[f]]) if f in col and col[f] < len(row) else None  # noqa: E731
            heading = get("facility")
            if heading:
                if re.fullmatch(
                    r"(s\.?\s*#|s\.?\s*no\.?|sr\s*no\.?|name\s+of\s+hf|tehsil(\s+\w+)?)",
                    heading,
                    re.I,
                ):
                    continue  # the sheet's own header and title rows
                facility_name = heading
                facility_tehsil = (
                    tehsil_of(row[col["tehsil"]], file_name) if "tehsil" in col else None
                )
                facility_key = best_match(facility_name, index.get(sub_division, []))
                if facility_key is None:
                    unmatched[facility_name] += 1
            name = get("name")
            if not name or re.fullmatch(r"name(\s+of.*)?|staff|officail/officer", name, re.I):
                continue
            if facility_name is None:
                continue
            staff.append(
                {
                    "subDivision": sub_division,
                    "facilityCode": records[facility_key]["code"] if facility_key else None,
                    "facilitySerial": (
                        records[facility_key]["serial"] if facility_key else None
                    ),
                    "facilityName": records[facility_key]["name"] if facility_key else facility_name,
                    "sourceFacilityName": facility_name,
                    "tehsil": facility_tehsil
                    or (records[facility_key]["tehsil"] if facility_key else None),
                    "name": name,
                    "designation": get("designation"),
                    "contact": get("contact"),
                    "reportsTo": get("reportsTo"),
                    "jurisdiction": get("jurisdiction"),
                    "jobDescription": get("job"),
                }
            )
            if facility_key:
                matched_rows += 1
    return staff, matched_rows, unmatched


def token_ratio(a, b):
    return SequenceMatcher(None, a, b).ratio()


def soft_overlap(want, have):
    """How well two sets of name words agree, allowing for spelling differences.

    Each word is scored against its closest word in the other name, so
    "Raghzai Kala" scores far higher against "Raghzi Kala Hamzoni" than against
    "Anghar Kala", which a letter-by-letter comparison of the whole name does
    not separate. Returns the mean score and the best single word pair.
    """
    best_pair = 0.0
    total = 0.0
    for w in want:
        r = max(token_ratio(w, h) for h in have)
        best_pair = max(best_pair, r)
        total += r
    for h in have:
        total += max(token_ratio(h, w) for w in want)
    return total / (len(want) + len(have)), best_pair


def best_match(name, candidates):
    """The register facility an HR facility name refers to, or None.

    The HR files spell names differently from the register ("CD Koh e pari" for
    "CD Kohapari", "BHU Raghzai Kala" for "BHU Raghzi Kala Hamzoni"), so names
    are compared word by word allowing for spelling differences, and a facility
    of a different stated type is never accepted.
    """
    want = match_tokens(name)
    want_type = type_of(name, None)
    if not want:
        return None
    scored = []
    for key, have, have_type in candidates:
        if not have:
            continue
        if want_type and have_type and want_type != have_type:
            continue
        score, best_pair = soft_overlap(want, have)
        if best_pair < 0.82:
            continue  # nothing in common beyond a shared village or tehsil word
        scored.append((score, key))
    if not scored:
        return None
    scored.sort(reverse=True)
    best_score, best = scored[0]
    runner_up = scored[1][0] if len(scored) > 1 else 0.0
    if best_score < 0.70 or best_score - runner_up < 0.05:
        return None  # two register entries fit equally well: do not pick one
    return best


def main():
    wb = openpyxl.load_workbook(SRC / REGISTER_FILE, data_only=True)
    records, order = read_register(wb)
    from_subdivisions = len(order)
    functional_added, functional_updated = read_functional(wb, records, order)
    security_added = read_security(wb, records, order)
    by_type, by_sub = read_summary(wb)

    facilities = [records[k] for k in order]
    for i, rec in enumerate(facilities, 1):
        rec["serial"] = i
        if rec["subDivision"] is None and rec["tehsil"]:
            rec["subDivision"] = SUB_DIVISION_OF_TEHSIL[rec["tehsil"]]
    for rec in facilities:
        expected = SUB_DIVISION_OF_TEHSIL.get(rec["tehsil"])
        if expected and rec["subDivision"] != expected:
            sys.exit(
                f"{rec['name']}: tehsil {rec['tehsil']} is in sub-division "
                f"{expected}, but the sheet lists it under {rec['subDivision']}"
            )
    staff, _matched, unmatched = read_staff(records, order)

    codes = [r["code"] for r in facilities if r["code"]]
    dupes = sorted({c for c in codes if codes.count(c) > 1})
    if dupes:
        sys.exit(f"Duplicate facility codes: {dupes}")

    fields = [
        "serial", "code", "name", "type", "typeText", "subDivision", "tehsil", "unionCouncil",
        "status", "closureCause", "reason", "remarks",
        "doctorsSanctioned", "doctorsFilled", "paramedicsSanctioned", "paramedicsFilled",
        "supportSanctioned", "supportFilled",
        "opd", "emergency", "labourRoom", "laboratory", "epi", "functionalRemarks",
        "closedSince", "securityIssue", "staffStatus", "buildingStatus",
    ]
    facilities = [{f: r.get(f) for f in fields} for r in facilities]
    staff_out = [dict(s, serial=i) for i, s in enumerate(staff, 1)]
    attached = sum(1 for s in staff_out if s["facilitySerial"] is not None)

    def chunked(name, type_name, rows, size=250):
        """Emit rows as several array literals joined with spreads.

        TypeScript reports "union type too complex to represent" for one array
        literal of this many objects, so each chunk is annotated separately.
        """
        parts = [rows[i : i + size] for i in range(0, len(rows), size)] or [[]]
        out = []
        for n, part in enumerate(parts, 1):
            body = json.dumps(part, ensure_ascii=False, indent=1)
            out.append(f"const {name}_{n}: {type_name}[] = {body};\n\n")
        joined = ", ".join(f"...{name}_{n}" for n in range(1, len(parts) + 1))
        out.append(f"export const {name}: {type_name}[] = [{joined}];\n")
        return "".join(out)

    header = [
        "/**",
        ' * North Waziristan health register and staff roster, copied from the DHO files',
        ' * in "New Data/".',
        " * Built by scripts/build_health_data.py (then prettier). Re-run it instead of",
        " * editing by hand.",
        " *",
        f" * - {REGISTER_FILE}",
        " *   (sub-division sheets: the master list; 1. Functional: posts and services;",
        " *    2. NonFunc-Security: closure details)",
    ]
    header += [f" * - {name}" for name in HR_FILES]
    header += [
        " *   (named staff per facility)",
        " *",
        " * null means the source files do not give that value. A staff row whose facility",
        " * name matches no register entry keeps facilityCode null and its own facilityName;",
        " * sourceFacilityName always holds the name its HR return gives, so every row can be",
        " * traced back. The HR files spell facility names differently from the register, so a",
        " * facility whose name is nearly identical to another's may hold its namesake's roster.",
        " */",
        'import type { HealthSourceRecord, HealthStaffRecord } from "./health-types";',
        "",
        "",
    ]
    OUT.write_text(
        "\n".join(header)
        + chunked("HEALTH_SOURCE", "HealthSourceRecord", facilities)
        + "\n"
        + chunked("HEALTH_STAFF_SOURCE", "HealthStaffRecord", staff_out),
        encoding="utf8",
        newline="\n",
    )

    status = Counter(r["status"] for r in facilities)
    cause = Counter(r["closureCause"] for r in facilities if r["closureCause"])
    print(
        f"{len(facilities)} health facilities written "
        f"({from_subdivisions} from the sub-division sheets, "
        f"+{functional_added} only in '1. Functional', +{security_added} only in '2. NonFunc-Security'); "
        f"functional {status['Functional']}, non-functional {status['Non-functional']} "
        f"(security {cause['Security']}, other {cause['Other']})"
    )
    print("  DHO summary, by type:      ", by_type)
    print("  DHO summary, by sub-division:", by_sub)
    print(f"  posts/services filled in for {functional_updated + functional_added} facilities")
    print(f"  per sub-division: {Counter(r['subDivision'] for r in facilities)}")
    print(f"  per tehsil: {dict(sorted(Counter(r['tehsil'] for r in facilities).items()))}")
    print(f"  per type: {dict(sorted(Counter(r['type'] or 'not stated' for r in facilities).items()))}")
    print(
        f"{len(staff_out)} staff rows written; {attached} attached to a register facility, "
        f"{len(staff_out) - attached} kept with no register facility"
    )
    if unmatched:
        print(f"  HR facility names with no register match ({len(unmatched)}):")
        for name, _ in unmatched.most_common():
            print(f"    - {name}")


if __name__ == "__main__":
    main()
