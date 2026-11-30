"""
Build src/data/schools-source.ts from the DEO(M) North Waziristan workbook in
"New Data/", with supplementary files from "Schools data/".

Every value in the output is copied from a source file. The only changes are
whitespace trimming, title-casing tehsil and level labels, and splitting the
"Non-Functional - <reason>" / "Closed due to <reason>" status cells into a
status and a reason. Nothing is estimated: a field the files do not give is
written as null.

Sheets read from "Pattern for Schools Data-DEO(M)-NW-28.11.2026-FNL.xlsx":

  MALE SCHOOLs - FUNCTIONAL / - NON FUNCTIONAL / - CLOSED
  FEMALE SCHOOLs - FUNCTIONAL / - NON FUNCTIONAL / - CLOSED

Both sets share columns 0-8 (Ser, name, EMIS, level, tehsil, village, latitude,
longitude, status). After that the two sets differ, as the file was filled in
differently for each:

  male   -> 9 present status, 10 reason of NF, 11 students, 12 teachers, 13 principal
  female -> 9 students, 10 teachers, 11 principal

The female sheets also carry a second latitude/longitude pair in columns 12-13.
It is ignored: 376 of its 478 values repeat *another* row's columns 6-7 and only
2 match their own row, so that block is a misaligned paste, not this school's
coordinates.

Run:  python -I scripts/build_schools_data.py && npx prettier --write src/data/schools-source.ts
"""

import json
import re
import sys
import zipfile
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
NEW = ROOT / "New Data"
OLD = ROOT / "Schools data"
OUT = ROOT / "src" / "data" / "schools-source.ts"

SCHOOL_FILE = "Pattern for Schools Data-DEO(M)-NW-28.11.2026-FNL.xlsx"
COORD_FILE = "Coordinates File From IMU (1).xlsx"
PPTX_FILE = "Non Func School.pptx"

# sheet name -> (source, gender, status)
SHEETS = {
    "MALE SCHOOLs - FUNCTIONAL": ("male", "Boys", "Functional"),
    "MALE SCHOOLs - NON FUNCTIONAL ": ("male", "Boys", "Non-functional"),
    "MALE SCHOOLs - CLOSED": ("male", "Boys", "Closed"),
    "FEMALE SCHOOLs - FUNCTIONAL": ("female", "Girls", "Functional"),
    "FEMALE SCHOOLs - NON FUNCTIONAL": ("female", "Girls", "Non-functional"),
    "FEMALE SCHOOLs - CLOSED": ("female", "Girls", "Closed"),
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
LEVEL_LABEL = {
    "PRIMARY": "Primary",
    "MIDDLE": "Middle",
    "HIGH": "High",
    "HIGHER SECONDARY": "Higher Secondary",
}


def clean(v):
    if v is None:
        return None
    s = str(v).replace("�", "-")
    s = re.sub(r"\s+", " ", s).strip()
    s = s.rstrip(",").strip()
    return s or None


def emis_of(v):
    s = clean(v)
    if s is None:
        return None
    if re.fullmatch(r"\d+(\.0)?", s):
        return s.split(".")[0]
    return s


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


def as_coord(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return round(float(v), 6)
    s = clean(v)
    if s and re.fullmatch(r"-?\d+(\.\d+)?", s):
        return round(float(s), 6)
    return None


def is_data_row(row):
    return as_int(row[0]) is not None and clean(row[1]) is not None


def split_status(text, declared):
    """("Non-Functional - Dispute", "Non-functional") -> ("Non-functional", "Dispute")."""
    if not text:
        return declared, None
    m = re.match(r"^non-?\s*functional\s*(?:due\s*to|[-–—:])\s*(.+)$", text, re.I)
    if m:
        return "Non-functional", clean(m.group(1))
    m = re.match(r"^closed\s*(?:due\s*to|[-–—:])\s*(.+)$", text, re.I)
    if m:
        return "Closed", clean(m.group(1))
    if re.fullmatch(r"non-?\s*functional", text, re.I):
        return "Non-functional", None
    if re.fullmatch(r"closed", text, re.I):
        return "Closed", None
    if re.fullmatch(r"functional", text, re.I):
        return "Functional", None
    return declared, text


def load_coords():
    """EMIS -> (lat, lng) from the IMU coordinates file, used only as a fallback."""
    out = {}
    wb = openpyxl.load_workbook(OLD / COORD_FILE, data_only=True)
    for r in wb.worksheets[0].iter_rows(min_row=3, values_only=True):
        e = emis_of(r[0])
        lat, lng = as_coord(r[2]), as_coord(r[3])
        if e and lat is not None and lng is not None:
            out[e] = (lat, lng)
    return out


def load_remarks():
    """EMIS -> remark text from the DEO's non-functional schools review slides."""
    z = zipfile.ZipFile(OLD / PPTX_FILE)
    names = sorted(
        (n for n in z.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
        key=lambda n: int(re.search(r"(\d+)", n).group(1)),
    )
    out = {}
    for n in names:
        xml = z.read(n).decode("utf8")
        for tr in re.findall(r"<a:tr\b.*?</a:tr>", xml, re.S):
            cells = [
                "".join(re.findall(r"<a:t>([^<]*)</a:t>", c))
                for c in re.findall(r"<a:tc\b[^>]*>(.*?)</a:tc>", tr, re.S)
            ]
            cells = [clean(c.replace("&amp;", "&")) for c in cells]
            idx = next(
                (i for i, c in enumerate(cells[:3]) if c and re.fullmatch(r"\d{5}", c)),
                None,
            )
            if idx is None:
                continue
            remark = cells[-1] if len(cells) > idx + 2 else None
            if remark:
                remark = re.sub(r"\s+([.,])", r"\1", remark).strip()
            if not remark or remark in {"-", "."}:
                continue
            out[cells[idx]] = remark
    return out


def main():
    coords = load_coords()
    remarks = load_remarks()
    wb = openpyxl.load_workbook(NEW / SCHOOL_FILE, data_only=True)
    records = []
    serial = {"male": 0, "female": 0}
    coord_from_file = 0

    for sheet, (source, gender, declared) in SHEETS.items():
        if sheet not in wb.sheetnames:
            sys.exit(f"{SCHOOL_FILE}: missing sheet {sheet!r}")
        for row in wb[sheet].iter_rows(min_row=3, values_only=True):
            if not is_data_row(row):
                continue  # banner rows ("DETAILs - ... (TEHSIL)") and the NIL marker
            emis = emis_of(row[2])
            tehsil_raw = clean(row[4])
            level_raw = clean(row[3])
            if not tehsil_raw or tehsil_raw.upper() not in TEHSIL_LABEL:
                sys.exit(f"{sheet}: unknown tehsil {tehsil_raw!r}")
            if not level_raw or level_raw.upper() not in LEVEL_LABEL:
                sys.exit(f"{sheet}: unknown level {level_raw!r}")
            status_text = clean(row[8])
            status, reason = split_status(status_text, declared)
            if source == "male":
                students, teachers, principal = as_int(row[11]), as_int(row[12]), clean(row[13])
                reason = reason or clean(row[10])
            else:
                students, teachers, principal = as_int(row[9]), as_int(row[10]), clean(row[11])
            lat, lng = as_coord(row[6]), as_coord(row[7])
            if lat is None or lng is None:
                lat, lng = coords.get(emis, (None, None))
            else:
                coord_from_file += 1
            serial[source] += 1
            records.append(
                {
                    "source": source,
                    "serial": serial[source],
                    "emis": emis,
                    "name": clean(row[1]),
                    "level": LEVEL_LABEL[level_raw.upper()],
                    "gender": gender,
                    "tehsil": TEHSIL_LABEL[tehsil_raw.upper()],
                    "tehsilStated": True,
                    "village": clean(row[5]),
                    "status": status,
                    "statusText": status_text or status,
                    "reason": reason,
                    "students": students,
                    "teachers": teachers,
                    "principal": principal,
                    "lat": lat,
                    "lng": lng,
                    "deoRemark": remarks.get(emis) if emis else None,
                }
            )

    ids = [r["emis"] for r in records if r["emis"]]
    dupes = sorted({e for e in ids if ids.count(e) > 1})
    if dupes:
        sys.exit(f"Duplicate EMIS codes: {dupes}")

    body = json.dumps(records, ensure_ascii=False, indent=1)
    OUT.write_text(
        "/**\n"
        ' * North Waziristan school register, copied from the DEO(M) workbook in "New Data/".\n'
        " * Built by scripts/build_schools_data.py (then prettier). Re-run it instead of editing by hand.\n"
        " *\n"
        f" * - {SCHOOL_FILE}\n"
        " *   (male and female schools, functional / non-functional / closed, with coordinates)\n"
        f" * - {COORD_FILE} (coordinate fallback by EMIS)\n"
        f" * - {PPTX_FILE} (DEO review remarks by EMIS)\n"
        " *\n"
        " * null means the source files do not give that value.\n"
        " */\n"
        'import type { SchoolSourceRecord } from "./school-types";\n\n'
        f"export const SCHOOL_SOURCE: SchoolSourceRecord[] = {body};\n",
        encoding="utf8",
        newline="\n",
    )
    by = lambda **kw: sum(  # noqa: E731
        all(r[k] == v for k, v in kw.items()) for r in records
    )
    print(
        f"{len(records)} schools written "
        f"({by(source='male')} male, {by(source='female')} female); "
        f"functional {by(status='Functional')}, "
        f"non-functional {by(status='Non-functional')}, closed {by(status='Closed')}; "
        f"coordinates {sum(r['lat'] is not None for r in records)} "
        f"({coord_from_file} from the DEO workbook, rest from {COORD_FILE}); "
        f"DEO remarks {sum(r['deoRemark'] is not None for r in records)}"
    )


if __name__ == "__main__":
    main()
