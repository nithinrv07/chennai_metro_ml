"""
Build web/src/data/busConnections.json: buses and other transport at metro stations,
from CMRL's official pages.

  - Metro Connect feeder minibuses (https://chennaimetrorail.org/feeder-service/):
    route, the metro station it starts from, the stops on the way, the end point, number of buses,
    and departure times from the metro station parsed from each route's "tentative" timetable PDF.
  - Multimodal connections (https://chennaimetrorail.org/multimodal-integration/):
    bus terminals/depots, suburban rail and the airport next to a station, with walking distance.

Run:  python build_bus_connections.py            (uses data/raw/cmrl_pages/ cache, downloads what is missing)
      python build_bus_connections.py --refresh  (downloads everything again)
Needs `pdftotext` (poppler-utils) for the timetables; without it the routes are kept and times are left out.
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from datetime import date

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "data", "raw", "cmrl_pages")
NETWORK = os.path.join(BASE, "web", "src", "data", "network.json")
OUT = os.path.join(BASE, "web", "src", "data", "busConnections.json")
SITE = "https://chennaimetrorail.org"
FEEDER_URL = f"{SITE}/feeder-service/"
MULTIMODAL_URL = f"{SITE}/multimodal-integration/"
UA = "Mozilla/5.0 (compatible; metro-planner-data/1.0)"

# Words CMRL uses for a station (on its pages and in the timetable PDFs) -> our station id.
STATION_WORDS = [
    (r"cmbt|jayalalithaa", "stop-cmbt"),
    (r"koyambedu", "stop-koyambedu"),
    (r"t[h]?irumangalam", "stop-thirumangalam"),
    (r"alandur", "stop-alandur"),
    (r"airport", "stop-airport"),
    (r"wimco", "stop-wimco-nagar"),
    (r"guindy", "stop-guindy"),
    (r"little mount", "stop-little-mount"),
    (r"meenambakkam", "stop-meenambakkam"),
    (r"saidapet", "stop-saidapet"),
    (r"central", "stop-central"),
    (r"high court", "stop-high-court"),
    (r"washermen?pet", "stop-washermanpet"),
    (r"toll ?gate", "stop-tollgate"),
    (r"thiruvott?riyur|tiruvott?riyur", "stop-tiruvottriyur"),
    (r"egmore", "stop-egmore"),
    (r"thomas mount", "stop-st-thomas-mount"),
]


def station_id(name: str):
    n = name.lower()
    for pattern, sid in STATION_WORDS:
        if re.search(pattern, n):
            return sid
    return None


def fetch(url: str, path: str, refresh: bool, binary=False):
    if refresh or not os.path.exists(path) or os.path.getsize(path) == 0:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
        time.sleep(1)
    with open(path, "rb") as f:
        data = f.read()
    return data if binary else data.decode("utf-8", errors="replace")


def text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<br\s*/?>", ", ", re.sub(r"<(?!br)[^>]+>", " ", fragment)))).strip(" ,")


def first_table(page: str) -> str:
    i = page.find("<table")
    return page[i:page.find("</table>", i)] if i >= 0 else ""


def to_minutes(t: str) -> int:
    h, m = t.split(".")
    return int(h) * 60 + int(m)


def header_stops(lines):
    """The stop list printed above the timetable ("Guindy Metro- Chellamal College- ... - Velachery Bus Stand")."""
    head = []
    for line in lines[1:]:
        if re.search(r"\bORGIN\b|\bORIGIN\b|ARRIVAL|DEPARTURE", line, re.I):
            break
        head.append(line.strip())
    joined = re.sub(r"Bus Tentative Timing", "", " ".join(head), flags=re.I).strip()
    # A short "(Origin - Destination)" title before the real list is dropped; a list wrapped in brackets is kept.
    joined = re.sub(r"^\([^)]*\)\s*(?=\S)", "", joined).strip(" ()")
    stops = [re.sub(r"\s+", " ", x).strip(" .()") for x in re.split(r"\s*-\s*", joined)]
    return [x for x in stops if len(x) > 2]


def parse_timetable(pdf_path: str, sid: str):
    """(departure minutes from the metro station, detailed stop list, problem) for one route PDF."""
    if not shutil.which("pdftotext"):
        return None, [], "pdftotext not installed"
    out = subprocess.run(["pdftotext", "-layout", pdf_path, "-"], capture_output=True, text=True, check=False).stdout
    lines = [line for line in out.splitlines() if line.strip()]
    stops = header_stops(lines)
    rows = [line for line in lines if re.search(r"\b\d{1,2}\.\d{2}\s*$", line)]
    if not rows:
        return None, stops, "no times found"
    # Every row must start at this route's metro station; otherwise the PDF is out of date.
    if not all(station_id(line) == sid for line in rows):
        return None, [], "timetable starts elsewhere (older than the route list)"
    times = sorted({to_minutes(re.findall(r"\b(\d{1,2}\.\d{2})\b", line)[-1]) for line in rows})
    return times, stops, None


def feeder_routes(refresh: bool):
    page = fetch(FEEDER_URL, os.path.join(CACHE, "feeder-service.html"), refresh)
    updated = re.search(r"Last Updated On\s*:?\s*([A-Za-z]+ \d{1,2}, \d{4})", text(page))
    routes = []
    for row in re.findall(r"<tr class=\"row-\d+\">(.*?)</tr>", first_table(page), re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if len(cells) < 5:
            continue
        href = re.search(r'href="([^"]+\.pdf)"', cells[0], re.I)
        route, origin, via, dest, buses = (text(c) for c in cells[:5])
        sid = station_id(origin)
        if not sid:
            print(f"  skip {route}: unknown station '{origin}'")
            continue
        entry = {
            "route": route,
            "stationId": sid,
            "via": [v.strip() for v in re.split(r",", via) if v.strip()],
            "to": dest,
            "buses": int(buses) if buses.isdigit() else None,
            "departures": None,
            "stops": [],
            "timetableUrl": None,
        }
        if href:
            url = href.group(1) if href.group(1).startswith("http") else SITE + href.group(1)
            pdf = os.path.join(CACHE, "feeder_pdfs", os.path.basename(url))
            try:
                fetch(url, pdf, refresh, binary=True)
                entry["departures"], entry["stops"], problem = parse_timetable(pdf, sid)
                entry["timetableUrl"] = url
                if problem:
                    print(f"  {route}: times left out ({problem})")
            except Exception as exc:  # network or PDF problem: keep the route without times
                print(f"  {route}: timetable unavailable ({exc})")
        routes.append(entry)
        n = len(entry["departures"] or [])
        print(f"{route:<5} {sid:<22} -> {dest:<28} buses {entry['buses']}  departures {n}")
    return routes, (updated.group(1) if updated else None)


def multimodal(refresh: bool):
    page = fetch(MULTIMODAL_URL, os.path.join(CACHE, "multimodal-integration.html"), refresh)
    out, current, how = {}, None, ""
    for row in re.findall(r"<tr class=\"row-\d+\">(.*?)</tr>", first_table(page), re.S):
        places = {m.group(1): m.group(2) for m in re.finditer(r'<td[^>]*class="column-(\d)"[^>]*>(.*?)</td>', row, re.S)}
        cells = {k: text(v) for k, v in places.items()}
        if "2" in cells:
            current = station_id(cells["2"])
        if "4" in cells:
            how = cells["4"]
        raw = places.get("3")
        if not current or not raw:
            continue
        # One cell can hold two places separated by <br> (Washermanpet: rail station and bus terminus)
        for place in [text(p) for p in re.split(r"<br\s*/?>", raw) if text(p)]:
            dist = re.search(r"Distance\s*(\d+)\s*m", place, re.I)
            name = re.sub(r"\s*\(Distance[^)]*\)", "", place).strip()
            kind = "airport" if "airport terminal" in name.lower() else "bus" if re.search(r"\bbus\b", name, re.I) else "rail"
            out.setdefault(current, []).append({"name": name, "kind": kind, "distanceM": int(dist.group(1)) if dist else None, "how": how})
    for sid, items in out.items():
        print(f"{sid:<22} " + "; ".join(f"{i['kind']}: {i['name']} ({i['distanceM']} m)" for i in items))
    return out


def main():
    refresh = "--refresh" in sys.argv
    known = {s["id"] for s in json.load(open(NETWORK, encoding="utf-8"))["stations"]}
    routes, updated = feeder_routes(refresh)
    connections = multimodal(refresh)
    bad = {r["stationId"] for r in routes} | set(connections)
    if bad - known:
        raise SystemExit(f"Unknown station ids: {sorted(bad - known)}")
    out = {
        "source": "Chennai Metro Rail Limited: Metro Connect (feeder service) and Multimodal Integration pages",
        "feederPage": FEEDER_URL,
        "multimodalPage": MULTIMODAL_URL,
        "feederUpdated": updated,
        "timetableNote": "Departure times are CMRL's tentative minibus timetables",
        "retrieved": date.today().isoformat(),
        "feeder": routes,
        "connections": connections,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {OUT} ({os.path.getsize(OUT) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
