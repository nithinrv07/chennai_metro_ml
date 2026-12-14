"""
Build the single source of truth for the Chennai Metro network.

Reads the official CMRL documents in data/raw/ and writes:
  * web/src/data/network.json        - stations, line order, timetable rules, fare matrix
  * data/processed/od_fare_matrix.csv - every origin/destination token fare (51 x 51)

Phase I fares come from the text PDF data/raw/Fare-chart-for-all-stns.pdf. The Yellow Line
(Corridor 4) fares come from CMRL's October 2026 Fare-Table.pdf, which is an image; it is read
once with tesseract (`python build_network_data.py --ocr`, needs tesseract-ocr) into
data/raw/phase2/fare_table_ocr.csv, and that CSV is checked against every Phase I fare.

Both the Python ML service and the React app read network.json, so station
names, fares and train frequencies can never drift apart again.

Requires `pdftotext` (poppler-utils) only when re-extracting fares from the PDF.
"""
import json
import os
import re
import subprocess
import sys

import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FARE_PDF = os.path.join(BASE_DIR, "data", "raw", "Fare-chart-for-all-stns.pdf")
NETWORK_JSON = os.path.join(BASE_DIR, "web", "src", "data", "network.json")
OD_FARE_CSV = os.path.join(BASE_DIR, "data", "processed", "od_fare_matrix.csv")

# ---------------------------------------------------------------------------
# Stations. `kind` drives the demand profile used by generate_training_data.py:
#   cbd         offices / courts / commercial streets (evening outflow peak)
#   residential homes (morning outflow peak)
#   hub         rail / bus / air terminals and interchanges (busy all day)
#   leisure     malls, beach, temples (weekend and evening peaks)
# `size` is a relative footfall multiplier.
# ---------------------------------------------------------------------------
STATIONS = [
    # id, name, short, tamil, kind, size
    ("stop-wimco-nagar-depot", "Wimco Nagar Depot Station", "Wimco Nagar Depot", "விம்கோ நகர் பணிமனை", "residential", 0.55),
    ("stop-wimco-nagar", "Wimco Nagar Metro Station", "Wimco Nagar", "விம்கோ நகர்", "residential", 0.7),
    ("stop-tiruvottriyur", "Tiruvottriyur Metro Station", "Tiruvottriyur", "திருவொற்றியூர்", "residential", 0.8),
    ("stop-tiruvottriyur-theradi", "Tiruvottriyur Theradi Station", "Tiruvottriyur Theradi", "திருவொற்றியூர் தேரடி", "residential", 0.75),
    ("stop-kaladipet", "Kaladipet Metro Station", "Kaladipet", "காலடிப்பேட்டை", "residential", 0.7),
    ("stop-tollgate", "Tollgate Metro Station", "Tollgate", "சுங்கச்சாவடி", "residential", 0.75),
    ("stop-new-washermanpet", "New Washermanpet Station", "New Washermanpet", "புது வண்ணாரப்பேட்டை", "residential", 0.8),
    ("stop-tondiarpet", "Tondiarpet Metro Station", "Tondiarpet", "தண்டையார்பேட்டை", "residential", 0.8),
    ("stop-sir-theagaraya", "Sir Theagaraya College Station", "Sir Theagaraya College", "சர் தியாகராயா கல்லூரி", "residential", 0.8),
    ("stop-washermanpet", "Washermanpet Metro Station", "Washermanpet", "வண்ணாரப்பேட்டை", "residential", 1.0),
    ("stop-mannadi", "Mannadi Metro Station", "Mannadi", "மண்ணடி", "cbd", 0.85),
    ("stop-high-court", "High Court Metro Station", "High Court", "உயர் நீதிமன்றம்", "cbd", 1.1),
    ("stop-central", "Puratchi Thalaivar Dr. M.G.R Central", "Central", "டாக்டர் எம்.ஜி.ஆர் சென்ட்ரல்", "hub", 1.8),
    ("stop-govt-estate", "Government Estate Metro Station", "Government Estate", "அரசினர் தோட்டம்", "cbd", 0.95),
    ("stop-lic", "LIC Metro Station", "LIC", "எல்.ஐ.சி", "cbd", 1.0),
    ("stop-thousand-lights", "Thousand Lights Metro Station", "Thousand Lights", "ஆயிரம் விளக்கு", "leisure", 1.1),
    ("stop-ag-dms", "AG-DMS Metro Station", "AG-DMS", "ஏ.ஜி - டி.எம்.எஸ்", "cbd", 1.15),
    ("stop-teynampet", "Teynampet Metro Station", "Teynampet", "தேனாம்பேட்டை", "cbd", 1.05),
    ("stop-nandanam", "Nandanam Metro Station", "Nandanam", "நந்தனம்", "cbd", 0.9),
    ("stop-saidapet", "Saidapet Metro Station", "Saidapet", "சைதாப்பேட்டை", "residential", 1.1),
    ("stop-little-mount", "Little Mount Metro Station", "Little Mount", "சின்னமலை", "residential", 0.85),
    ("stop-guindy", "Guindy Metro Station", "Guindy", "கிண்டி", "hub", 1.4),
    ("stop-alandur", "Alandur Interchange Station", "Alandur", "ஆலந்தூர்", "hub", 1.5),
    ("stop-nanganallur-road", "Nanganallur Road Station", "Nanganallur Road", "நங்கநல்லூர் சாலை", "residential", 0.85),
    ("stop-meenambakkam", "Meenambakkam Metro Station", "Meenambakkam", "மீனம்பாக்கம்", "residential", 0.75),
    ("stop-airport", "Chennai International Airport (MAA)", "Airport", "சென்னை விமான நிலையம்", "hub", 1.2),
    ("stop-egmore", "Chennai Egmore Metro Station", "Egmore", "எழும்பூர்", "hub", 1.3),
    ("stop-nehru-park", "Nehru Park Metro Station", "Nehru Park", "நேரு பூங்கா", "residential", 0.8),
    ("stop-kilpauk", "Kilpauk Medical College Station", "Kilpauk", "கீழ்ப்பாக்கம்", "residential", 0.9),
    ("stop-pachaiyappas", "Pachaiyappa's College Station", "Pachaiyappa's College", "பச்சையப்பன் கல்லூரி", "residential", 0.85),
    ("stop-shenoy-nagar", "Shenoy Nagar Metro Station", "Shenoy Nagar", "ஷெனாய் நகர்", "residential", 0.85),
    ("stop-anna-nagar-east", "Anna Nagar East Metro Station", "Anna Nagar East", "அண்ணா நகர் கிழக்கு", "residential", 1.0),
    ("stop-annanagar", "Anna Nagar Tower Station", "Anna Nagar Tower", "அண்ணா நகர் கோபுரம்", "leisure", 1.05),
    ("stop-thirumangalam", "Thirumangalam Metro Station", "Thirumangalam", "திருமங்கலம்", "residential", 1.0),
    ("stop-koyambedu", "Koyambedu Metro Station", "Koyambedu", "கோயம்பேடு", "hub", 1.2),
    ("stop-cmbt", "CMBT Metro Station", "CMBT", "சி.எம்.பி.டி", "hub", 1.3),
    ("stop-arumbakkam", "Arumbakkam Metro Station", "Arumbakkam", "அரும்பாக்கம்", "residential", 0.85),
    ("stop-vadapalani", "Vadapalani Metro Station", "Vadapalani", "வடபழனி", "leisure", 1.2),
    ("stop-ashok-nagar", "Ashok Nagar Metro Station", "Ashok Nagar", "அசோக் நகர்", "residential", 0.95),
    ("stop-ekkattuthangal", "Ekkattuthangal Metro Station", "Ekkattuthangal", "ஈக்காட்டுத்தாங்கல்", "cbd", 1.0),
    ("stop-st-thomas-mount", "St. Thomas Mount Metro Station", "St. Thomas Mount", "பரங்கிமலை", "hub", 1.1),
    # Yellow Line (Corridor 4), Poonamallee Bypass - Vadapalani, opened 11 October 2026.
    # Names from CMRL's station pages, Tamil from CMRL's fare table. kind/size are modelling
    # assumptions for the synthetic demand profile, like the rest of this list.
    ("stop-porur-junction", "Porur Junction Metro Station", "Porur Junction", "போரூர் சந்திப்பு", "hub", 0.9),
    ("stop-porur-bypass", "Porur Bypass Metro Station", "Porur Bypass", "போரூர் புறவழிச்சாலை", "residential", 0.6),
    ("stop-thelliyaragaram", "Thelliyaragaram Metro Station", "Thelliyaragaram", "தெள்ளியாரகரம்", "residential", 0.5),
    ("stop-iyyapanthangal", "Iyyapanthangal Metro Station", "Iyyapanthangal", "ஐயப்பன் தாங்கல்", "residential", 0.65),
    ("stop-kattupakkam", "Kattupakkam Metro Station", "Kattupakkam", "காட்டுப்பாக்கம்", "residential", 0.55),
    ("stop-kumananchavadi", "Kumananchavadi Metro Station", "Kumananchavadi", "குமணன்சாவடி", "residential", 0.6),
    ("stop-karayanchavadi", "Karayanchavadi Metro Station", "Karayanchavadi", "கரையான்சாவடி", "residential", 0.55),
    ("stop-poonamallee-gh", "Poonamallee Government Hospital Metro Station", "Poonamallee Govt Hospital", "பூவிருந்தவல்லி அரசு மருத்துவமனை", "residential", 0.55),
    ("stop-poonamallee-bus-stand", "Poonamallee Bus Stand Metro Station", "Poonamallee Bus Stand", "பூவிருந்தவல்லி பேருந்து நிலையம்", "hub", 0.75),
    ("stop-poonamallee-bypass", "Poonamallee Bypass Metro Station", "Poonamallee Bypass", "பூவிருந்தவல்லி புறவழிச்சாலை", "residential", 0.6),
]

BLUE = [
    "stop-wimco-nagar-depot", "stop-wimco-nagar", "stop-tiruvottriyur", "stop-tiruvottriyur-theradi",
    "stop-kaladipet", "stop-tollgate", "stop-new-washermanpet", "stop-tondiarpet", "stop-sir-theagaraya",
    "stop-washermanpet", "stop-mannadi", "stop-high-court", "stop-central", "stop-govt-estate", "stop-lic",
    "stop-thousand-lights", "stop-ag-dms", "stop-teynampet", "stop-nandanam", "stop-saidapet",
    "stop-little-mount", "stop-guindy", "stop-alandur", "stop-nanganallur-road", "stop-meenambakkam",
    "stop-airport",
]
GREEN = [
    "stop-central", "stop-egmore", "stop-nehru-park", "stop-kilpauk", "stop-pachaiyappas",
    "stop-shenoy-nagar", "stop-anna-nagar-east", "stop-annanagar", "stop-thirumangalam", "stop-koyambedu",
    "stop-cmbt", "stop-arumbakkam", "stop-vadapalani", "stop-ashok-nagar", "stop-ekkattuthangal",
    "stop-alandur", "stop-st-thomas-mount",
]
# Yellow Line as operated (timetable: "POONAMALLEE BYPASS <-> VADAPALANI via KUMANANCHAVADI,
# IYYAPANTHANGAL, PORUR JUNCTION"). The six stations between Porur Junction and Vadapalani are
# not open, so trains run non-stop over that stretch.
YELLOW = [
    "stop-poonamallee-bypass", "stop-poonamallee-bus-stand", "stop-poonamallee-gh", "stop-karayanchavadi",
    "stop-kumananchavadi", "stop-kattupakkam", "stop-iyyapanthangal", "stop-thelliyaragaram",
    "stop-porur-bypass", "stop-porur-junction", "stop-vadapalani",
]
# Inter-corridor service: Central -> (Green line) -> Alandur -> (Blue line) -> Airport
INTER_CORRIDOR = GREEN[: GREEN.index("stop-alandur") + 1] + BLUE[BLUE.index("stop-alandur") + 1:]
SHORT_LOOP = BLUE[BLUE.index("stop-washermanpet"): BLUE.index("stop-alandur") + 1]

# Column / row order of the official fare chart PDF.
FARE_PDF_ORDER = [
    "stop-airport", "stop-meenambakkam", "stop-nanganallur-road", "stop-alandur", "stop-guindy",
    "stop-little-mount", "stop-saidapet", "stop-nandanam", "stop-teynampet", "stop-ag-dms",
    "stop-thousand-lights", "stop-lic", "stop-govt-estate", "stop-central", "stop-high-court",
    "stop-mannadi", "stop-washermanpet", "stop-sir-theagaraya", "stop-tondiarpet", "stop-new-washermanpet",
    "stop-tollgate", "stop-kaladipet", "stop-tiruvottriyur-theradi", "stop-tiruvottriyur", "stop-wimco-nagar",
    "stop-wimco-nagar-depot", "stop-ekkattuthangal", "stop-ashok-nagar", "stop-vadapalani", "stop-arumbakkam",
    "stop-cmbt", "stop-koyambedu", "stop-thirumangalam", "stop-annanagar", "stop-anna-nagar-east",
    "stop-shenoy-nagar", "stop-pachaiyappas", "stop-kilpauk", "stop-nehru-park", "stop-egmore",
    "stop-st-thomas-mount",
]
# Row / column order of the October 2026 Fare-Table.pdf: as the old chart, except that
# St. Thomas Mount comes straight after the Blue Line, then the Yellow Line from Porur Junction.
FARE_TABLE_2026_ORDER = FARE_PDF_ORDER[:26] + ["stop-st-thomas-mount"] + FARE_PDF_ORDER[26:40] + [
    "stop-porur-junction", "stop-porur-bypass", "stop-thelliyaragaram", "stop-iyyapanthangal",
    "stop-kattupakkam", "stop-kumananchavadi", "stop-karayanchavadi", "stop-poonamallee-gh",
    "stop-poonamallee-bus-stand", "stop-poonamallee-bypass",
]
FARE_TABLE_2026 = os.path.join(BASE_DIR, "data", "raw", "phase2", "Fare-Table.pdf")
FARE_TABLE_2026_OCR = os.path.join(BASE_DIR, "data", "raw", "phase2", "fare_table_ocr.csv")


def hm(s: str) -> int:
    h, m = s.split(":")
    return int(h) * 60 + int(m)


# ---------------------------------------------------------------------------
# Timetable rules transcribed from
# data/raw/first-and-last-train-timings_terminal_..._SUN1_1.pdf
# Headway windows are [start_minute, end_minute, headway_minutes].
# ---------------------------------------------------------------------------
BLUE_WEEKDAY_HEADWAYS = [[hm("05:00"), hm("08:00"), 7], [hm("08:00"), hm("11:00"), 6], [hm("11:00"), hm("17:00"), 7],
                         [hm("17:00"), hm("20:00"), 6], [hm("20:00"), hm("22:00"), 7], [hm("22:00"), hm("23:30"), 15]]
BLUE_SUNDAY_HEADWAYS = [[hm("05:00"), hm("12:00"), 10], [hm("12:00"), hm("20:00"), 7], [hm("20:00"), hm("22:00"), 10],
                        [hm("22:00"), hm("23:30"), 15]]
GREEN_WEEKDAY_HEADWAYS = [[hm("05:00"), hm("08:00"), 14], [hm("08:00"), hm("11:00"), 12], [hm("11:00"), hm("17:00"), 14],
                          [hm("17:00"), hm("20:00"), 12], [hm("20:00"), hm("22:00"), 14], [hm("22:00"), hm("23:30"), 30]]
# Yellow Line, data/raw/phase2/First-and-last-train-timings_terminal_w.e.f.-24.11.2026.pdf
YELLOW_WEEKDAY_HEADWAYS = [[hm("07:00"), hm("08:00"), 15], [hm("08:00"), hm("11:00"), 10], [hm("11:00"), hm("17:00"), 15],
                           [hm("17:00"), hm("20:00"), 10], [hm("20:00"), hm("21:30"), 15]]
YELLOW_SUNDAY_HEADWAYS = [[hm("07:00"), hm("21:30"), 15]]
GREEN_SUNDAY_HEADWAYS = [[hm("05:00"), hm("12:00"), 20], [hm("12:00"), hm("20:00"), 14], [hm("20:00"), hm("22:00"), 20],
                         [hm("22:00"), hm("23:30"), 30]]

SERVICES = [
    {
        "id": "BL", "label": "Blue Line", "line": "blue", "stops": BLUE,
        "dayTypes": {
            "weekday": {"first": [hm("04:56"), hm("04:51")], "last": [hm("23:00"), hm("23:00")], "headways": BLUE_WEEKDAY_HEADWAYS},
            "saturday": {"first": [hm("04:56"), hm("04:51")], "last": [hm("23:00"), hm("23:00")], "headways": BLUE_WEEKDAY_HEADWAYS},
            "sunday": {"first": [hm("05:03"), hm("05:02")], "last": [hm("23:00"), hm("23:00")], "headways": BLUE_SUNDAY_HEADWAYS},
        },
    },
    {
        # Weekday peak short-loop trains between Washermanpet and Alandur, offset by 3 min
        # so that section gets a train every 3 minutes.
        "id": "BL-SL", "label": "Blue Line short loop", "line": "blue", "stops": SHORT_LOOP,
        "dayTypes": {
            "weekday": {"windows": [[hm("08:00") + 3, hm("11:00")], [hm("17:00") + 3, hm("20:00")]], "headway": 6},
        },
    },
    {
        "id": "GL", "label": "Green Line", "line": "green", "stops": GREEN,
        "dayTypes": {
            "weekday": {"first": [hm("05:02"), hm("05:01")], "last": [hm("23:00"), hm("23:00")], "headways": GREEN_WEEKDAY_HEADWAYS},
            "saturday": {"first": [hm("05:02"), hm("05:01")], "last": [hm("23:00"), hm("23:00")], "headways": GREEN_WEEKDAY_HEADWAYS},
            "sunday": {"first": [hm("04:51"), hm("04:51")], "last": [hm("23:17"), hm("23:07")], "headways": GREEN_SUNDAY_HEADWAYS},
        },
    },
    {
        "id": "YL", "label": "Yellow Line", "line": "yellow", "stops": YELLOW,
        "dayTypes": {
            "weekday": {"first": [hm("07:00"), hm("07:00")], "last": [hm("21:00"), hm("21:00")], "headways": YELLOW_WEEKDAY_HEADWAYS},
            "saturday": {"first": [hm("07:00"), hm("07:00")], "last": [hm("21:00"), hm("21:00")], "headways": YELLOW_WEEKDAY_HEADWAYS},
            "sunday": {"first": [hm("07:00"), hm("07:00")], "last": [hm("21:00"), hm("21:00")], "headways": YELLOW_SUNDAY_HEADWAYS},
        },
    },
    {
        "id": "IC", "label": "Inter-corridor (Central to Airport via CMBT)", "line": "green", "stops": INTER_CORRIDOR,
        "dayTypes": {
            "weekday": {"first": [hm("04:55"), hm("05:02")], "last": [hm("23:17"), hm("23:08")], "headways": GREEN_WEEKDAY_HEADWAYS},
            "saturday": {"first": [hm("04:55"), hm("05:02")], "last": [hm("23:17"), hm("23:08")], "headways": GREEN_WEEKDAY_HEADWAYS},
            "sunday": {"first": [hm("05:01"), hm("04:55")], "last": [hm("23:07"), hm("23:08")], "headways": GREEN_SUNDAY_HEADWAYS},
        },
    },
]


def extract_fare_matrix():
    text = subprocess.run(["pdftotext", "-layout", FARE_PDF, "-"], capture_output=True, text=True, check=True).stdout
    rows = []
    for line in text.splitlines():
        nums = re.findall(r"(?<![\w.])\d{1,2}(?![\w.])", line)
        if len(nums) >= 41:
            rows.append([int(x) for x in nums[-41:]])
    if len(rows) != 41:
        raise RuntimeError(f"Expected 41 fare rows in the PDF, found {len(rows)}")
    for i, row in enumerate(rows):
        if row[i] != 0:
            raise RuntimeError("Fare chart diagonal is not zero; column order changed?")
        for j in range(41):
            if row[j] != rows[j][i]:
                raise RuntimeError("Fare chart is not symmetric; parsing error")
    # Re-index into our canonical station order
    ids = [s[0] for s in STATIONS if s[0] in FARE_PDF_ORDER]
    pos = {sid: FARE_PDF_ORDER.index(sid) for sid in ids}
    return [[rows[pos[a]][pos[b]] for b in ids] for a in ids]


def ocr_fare_table_2026():
    """Read every cell of the image-only 2026 fare table with tesseract; writes FARE_TABLE_2026_OCR."""
    import numpy as np
    from PIL import Image
    from concurrent.futures import ThreadPoolExecutor
    import tempfile

    tmp = tempfile.mkdtemp()
    subprocess.run(["pdftoppm", "-r", "500", "-png", FARE_TABLE_2026, os.path.join(tmp, "page")], check=True)
    img = Image.open(os.path.join(tmp, "page-1.png")).convert("L")
    im = np.array(img)
    dark = im < 128

    def grid(profile):
        out = []
        for i in np.where(profile > 0.5)[0]:
            if out and i - out[-1][-1] <= 2:
                out[-1].append(i)
            else:
                out.append([i])
        return [int(np.mean(g)) for g in out]

    vx, hy = grid(dark.mean(0)), grid(dark.mean(1))
    n = len(FARE_TABLE_2026_ORDER)
    if len(vx) != n + 2 or len(hy) != n + 3:
        raise RuntimeError(f"Unexpected fare table grid {len(vx)}x{len(hy)}")
    jobs = []
    for i in range(n):
        for j in range(n):
            y0, y1, x0, x1 = hy[i + 2] + 6, hy[i + 3] - 6, vx[j + 1] + 6, vx[j + 2] - 6
            ys, xs = np.where(im[y0:y1, x0:x1] < 140)
            path = os.path.join(tmp, f"{i}_{j}.png")
            img.crop((x0 + xs.min() - 25, y0 + ys.min() - 25, x0 + xs.max() + 25, y0 + ys.max() + 25)).save(path)
            jobs.append((i, j, path))

    def read(job):
        i, j, path = job
        out = subprocess.run(["tesseract", path, "-", "--psm", "7", "-c", "tessedit_char_whitelist=0123456789"],
                             capture_output=True, text=True, env={**os.environ, "OMP_THREAD_LIMIT": "1"}).stdout.strip()
        return i, j, int(out)

    matrix = [[0] * n for _ in range(n)]
    with ThreadPoolExecutor(8) as ex:
        for i, j, v in ex.map(read, jobs):
            matrix[i][j] = v
    pd.DataFrame(matrix, index=FARE_TABLE_2026_ORDER, columns=FARE_TABLE_2026_ORDER).to_csv(FARE_TABLE_2026_OCR)
    print(f"Wrote {FARE_TABLE_2026_OCR}")


def fare_matrix(phase1):
    """Phase I fares from the text PDF plus Yellow Line fares from the OCR of the 2026 table.

    The OCR is only trusted because all 1,640 Phase I fares in it match the text PDF exactly and the
    table is symmetric; any difference stops the build."""
    ocr = pd.read_csv(FARE_TABLE_2026_OCR, index_col=0)
    ids = [s[0] for s in STATIONS]
    p1 = [s for s in ids if s in FARE_PDF_ORDER]
    for a in ids:
        for b in ids:
            if a != b and ocr.at[a, b] != ocr.at[b, a]:
                raise RuntimeError(f"2026 fare table OCR is not symmetric at {a}/{b}")
            if a != b and a in p1 and b in p1 and int(ocr.at[a, b]) != phase1[p1.index(a)][p1.index(b)]:
                raise RuntimeError(f"2026 fare table OCR disagrees with the Phase I chart at {a}/{b}")
    return [[0 if a == b else int(ocr.at[a, b]) for b in ids] for a in ids]


def main():
    if "--ocr" in sys.argv:
        ocr_fare_table_2026()
    ids = [s[0] for s in STATIONS]
    assert set(ids) == set(FARE_TABLE_2026_ORDER) == set(BLUE) | set(GREEN) | set(YELLOW)

    fares = fare_matrix(extract_fare_matrix())

    network = {
        "source": {
            "fares": "data/raw/Fare-chart-for-all-stns.pdf and data/raw/phase2/Fare-Table.pdf (CMRL, Single Journey Token, Oct 2026)",
            "timetable": "data/raw/first-and-last-train-timings_terminal_NP7P6_SL_WK_EP-NP7P6_SAT1-NP10P7_SUN1_1.pdf and data/raw/phase2/First-and-last-train-timings_terminal_w.e.f.-24.11.2026.pdf (CMRL)",
            "runTimes": "Approximate: average minutes between consecutive stations incl. dwell. Yellow Line set so Poonamallee Bypass - Vadapalani takes about 31 min, as reported in the press (CMRL publishes no station-to-station times)",
            "interchangeWalk": "Approximate walking time between platforms of the two lines",
        },
        "stations": [
            {
                "id": sid, "name": name, "short": short, "tamil": tamil, "kind": kind, "size": size,
                "lines": [ln for ln, seq in (("blue", BLUE), ("green", GREEN), ("yellow", YELLOW)) if sid in seq],
            }
            for sid, name, short, tamil, kind, size in STATIONS
        ],
        "lines": {"blue": BLUE, "green": GREEN, "yellow": YELLOW},
        "interchanges": ["stop-central", "stop-alandur", "stop-vadapalani"],
        "interchangeWalkMinutes": {"stop-central": 6, "stop-alandur": 4, "stop-vadapalani": 8},
        "runMinutesPerHop": {"blue": 2.2, "green": 2.4, "yellow": 2.2},
        # Hops that differ from the line average: the non-stop run past the six unopened stations
        "hopMinutes": {"stop-porur-junction|stop-vadapalani": 11},
        "peakWindows": {
            "weekday": [[hm("08:00"), hm("11:00")], [hm("17:00"), hm("20:00")]],
            "saturday": [[hm("08:00"), hm("11:00")], [hm("17:00"), hm("20:00")]],
            "sunday": [[hm("12:00"), hm("20:00")]],
        },
        "serviceHours": {"open": hm("05:00"), "close": hm("23:00")},
        "cardDiscountPct": 20,
        "services": SERVICES,
        "fareMatrix": fares,
    }

    os.makedirs(os.path.dirname(NETWORK_JSON), exist_ok=True)
    with open(NETWORK_JSON, "w", encoding="utf-8") as f:
        json.dump(network, f, ensure_ascii=False, separators=(",", ":"))

    names = {s[0]: s[1] for s in STATIONS}
    od = [
        {"Origin_Station": names[a], "Destination_Station": names[b], "Token_Fare_INR": fares[i][j]}
        for i, a in enumerate(ids) for j, b in enumerate(ids) if a != b
    ]
    pd.DataFrame(od).to_csv(OD_FARE_CSV, index=False)

    print(f"Wrote {NETWORK_JSON} ({len(ids)} stations, {len(SERVICES)} services)")
    print(f"Wrote {OD_FARE_CSV} ({len(od)} origin/destination fares)")


if __name__ == "__main__":
    main()
