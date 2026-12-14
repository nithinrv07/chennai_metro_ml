"""
Build web/src/data/stationLayouts.json from CMRL's official station pages.

For each station: entrance gates and the landmarks/roads each one leads to,
step-free access per gate, platform numbers and the direction each serves,
and lifts/escalators by level. Source: https://chennaimetrorail.org/station-information/<slug>/

Run:  python build_station_layouts.py            (uses data/raw/cmrl_stations/*.html, downloads missing pages)
      python build_station_layouts.py --refresh  (downloads every page again)
"""
import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import date

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "data", "raw", "cmrl_stations")
NETWORK = os.path.join(BASE, "web", "src", "data", "network.json")
OUT = os.path.join(BASE, "web", "src", "data", "stationLayouts.json")      # gates, lifts (loaded on demand)
OUT_PLATFORMS = os.path.join(BASE, "web", "src", "data", "stationPlatforms.json")  # small, used on the Plan screen
URL = "https://chennaimetrorail.org/station-information/{}/"

# Our station id -> CMRL page slug(s). Interchanges have one page per line.
SLUGS = {
    "stop-wimco-nagar-depot": ["wimco-nagar-depot-metro"],
    "stop-wimco-nagar": ["wimco-nagar-metro"],
    "stop-tiruvottriyur": ["thiruvotriyur-metro"],
    "stop-tiruvottriyur-theradi": ["thiruvottriyur-theradi-metro"],
    "stop-kaladipet": ["kaladipet-metro"],
    "stop-tollgate": ["tollgate-metro"],
    "stop-new-washermanpet": ["new-washermenpet-metro"],
    "stop-tondiarpet": ["tondiarpet-metro"],
    "stop-sir-theagaraya": ["sir-thiyagaraya-college-metro"],
    "stop-washermanpet": ["washermenpet-metro"],
    "stop-mannadi": ["mannadi"],
    "stop-high-court": ["highcourt"],
    "stop-central": ["puratchi-thalaivar-dr-m-g-ramachandran-central-metro",
                     "puratchi-thalaivar-dr-m-g-ramachandran-central-metro-2"],
    "stop-govt-estate": ["government-estate"],
    "stop-lic": ["lic"],
    "stop-thousand-lights": ["thousand-lights"],
    "stop-ag-dms": ["ag-dms"],
    "stop-teynampet": ["teynampet"],
    "stop-nandanam": ["nandanam"],
    "stop-saidapet": ["saidapet-metro"],
    "stop-little-mount": ["little-mount"],
    "stop-guindy": ["guindy"],
    "stop-alandur": ["arignar-anna-alandur-metro", "arignar-anna-alandur-metro-2"],
    "stop-nanganallur-road": ["ota-nanganallur-road"],
    "stop-meenambakkam": ["meenambakkam"],
    "stop-airport": ["chennai-international-airport"],
    "stop-egmore": ["egmore-metro"],
    "stop-nehru-park": ["nehru-park"],
    "stop-kilpauk": ["kilpauk"],
    "stop-pachaiyappas": ["pachaiyappas-college"],
    "stop-shenoy-nagar": ["shenoy-nagar"],
    "stop-anna-nagar-east": ["anna-nagar-east"],
    "stop-annanagar": ["anna-nagar-tower"],
    "stop-thirumangalam": ["thirumangalam"],
    "stop-koyambedu": ["koyambedu"],
    "stop-cmbt": ["puratchi-thalaivi-dr-j-jayalalithaa-cmbt-metro"],
    "stop-arumbakkam": ["arumbakkam"],
    "stop-vadapalani": ["vadapalani"],
    "stop-ashok-nagar": ["ashok-nagar"],
    "stop-ekkattuthangal": ["ekkattuthangal"],
    "stop-st-thomas-mount": ["st-thomas-mount-metro"],
    # Yellow Line (Corridor 4)
    "stop-porur-junction": ["porur-junction-metro-station"],
    "stop-porur-bypass": ["porur-bypass-metro-station"],
    "stop-thelliyaragaram": ["thelliyaragaram-metro-station"],
    "stop-iyyapanthangal": ["iyyapanthangal-metro-station"],
    "stop-kattupakkam": ["kattupakkam"],
    "stop-kumananchavadi": ["kumananchavadi"],
    "stop-karayanchavadi": ["karayanchavadi-metro-station"],
    "stop-poonamallee-gh": ["poonamallee-government-hospital"],
    "stop-poonamallee-bus-stand": ["poonamallee-bus-stand-metro-station"],
    "stop-poonamallee-bypass": ["poonamallee-bypass-metro-station"],
}

ACCESS_ICONS = {"wheel-chair": "wheelchair", "lift": "lift", "escalator": "escalator", "staircase": "stairs", "parking": "parking"}


def fetch(slug: str, refresh: bool) -> str:
    path = os.path.join(CACHE, f"{slug}.html")
    if refresh or not os.path.exists(path) or os.path.getsize(path) == 0:
        req = urllib.request.Request(URL.format(slug), headers={"User-Agent": "Mozilla/5.0 (compatible; metro-planner-data/1.0)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read().decode("utf-8", errors="replace")
        os.makedirs(CACHE, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(data)
        time.sleep(1)
    with open(path, encoding="utf-8") as f:
        return f.read()


def text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def section(page: str, anchor_id: str) -> str:
    m = re.search(rf'id="{anchor_id}"(.*?)(?=<div class="[^"]*" id="|\Z)', page, re.S)
    return m.group(1) if m else ""


def parse(page: str) -> dict:
    gates = []
    entrances = section(page, "entrances")
    # Each gate starts with its badge; the next badge (or the end) closes it.
    for block in re.split(r'(?=<h4 class="badge">)', entrances)[1:]:
        badge = re.search(r'<h4 class="badge">\s*([^<]*?)\s*<span>\s*([^<]*?)\s*</span>', block)
        if not badge:
            continue
        access = {}
        for src, alt in re.findall(r'<img src="[^"]*/([a-z-]+)\.png" alt="([^"]*)"', block):
            if src in ACCESS_ICONS:
                access[ACCESS_ICONS[src]] = alt.strip().lower() == "yes"
        nearby = block.split('class="nearby"', 1)[-1].split("</ul>", 1)[0] if 'class="nearby"' in block else ""
        gates.append({
            "gate": (badge.group(1) + badge.group(2)).strip(),
            "landmarks": [text(li) for li in re.findall(r"<li>(.*?)</li>", nearby, re.S) if text(li)],
            "access": access,
        })

    platforms = []
    for h5, p in re.findall(r"<h5>(.*?)</h5>\s*<p>(.*?)</p>", section(page, "platforms"), re.S):
        num = re.search(r"\d+", text(h5))
        towards = re.sub(r"^Towards\s+", "", text(p), flags=re.I)
        towards = re.sub(r"\s+Metro$", "", towards)
        if num:
            platforms.append({"number": int(num.group()), "towards": towards})

    lifts = []
    for row in re.findall(r"<tr>(.*?)</tr>", section(page, "lift"), re.S):
        cells = [text(c) for c in re.findall(r"<td>(.*?)</td>", row, re.S)]
        if len(cells) >= 2 and cells[0]:
            lifts.append({"name": cells[0], "levels": cells[1], "location": "" if cells[2:3] in ([], ["-"]) else cells[2]})

    return {"gates": gates, "platforms": platforms, "liftsAndEscalators": lifts}


def main():
    refresh = "--refresh" in sys.argv
    stations = {s["id"]: s for s in json.load(open(NETWORK, encoding="utf-8"))["stations"]}
    missing = set(stations) - set(SLUGS)
    if missing:
        raise SystemExit(f"No CMRL page mapped for: {sorted(missing)}")

    layouts = {}
    for sid, slugs in SLUGS.items():
        merged = {"gates": [], "platforms": [], "liftsAndEscalators": [], "sources": []}
        for slug in slugs:
            part = parse(fetch(slug, refresh))
            # Interchange pages list every platform of both lines. Blue serves Wimco Nagar Depot and
            # (alone) the Airport; Green serves St. Thomas Mount and, at Alandur, Central; Yellow
            # serves Poonamallee and Light House (its trains now turn back at Vadapalani).
            lines = stations[sid]["lines"]
            for pl in part["platforms"]:
                t = pl["towards"].lower()
                if len(lines) == 1:
                    pl["line"] = lines[0]
                elif "poonamallee" in t or "light house" in t or "lighthouse" in t:
                    pl["line"] = "yellow"
                elif "blue" not in lines:
                    pl["line"] = "green"
                elif "wimco" in t:
                    pl["line"] = "blue"
                elif "thomas" in t or ("central" in t or "ramachandran" in t):
                    pl["line"] = "green"
                else:
                    pl["line"] = "blue"
            seen = {g["gate"] for g in merged["gates"]}
            merged["gates"] += [g for g in part["gates"] if g["gate"] not in seen]
            seen_p = {(p["number"], p["towards"]) for p in merged["platforms"]}
            merged["platforms"] += [p for p in part["platforms"] if (p["number"], p["towards"]) not in seen_p]
            seen_l = {(l["name"], l["levels"]) for l in merged["liftsAndEscalators"]}
            merged["liftsAndEscalators"] += [l for l in part["liftsAndEscalators"] if (l["name"], l["levels"]) not in seen_l]
            merged["sources"].append(URL.format(slug))
        merged["platforms"].sort(key=lambda p: p["number"])
        layouts[sid] = merged
        print(f"{stations[sid]['short']:<24} gates {len(merged['gates']):>2}  platforms {len(merged['platforms'])}  lifts/escalators {len(merged['liftsAndEscalators'])}")

    # Pages are cached; report when the oldest one was downloaded, not when this script ran.
    oldest = min(os.path.getmtime(os.path.join(CACHE, f"{slug}.html")) for slugs in SLUGS.values() for slug in slugs)
    meta = {"source": "Chennai Metro Rail Limited station information pages", "retrieved": date.fromtimestamp(oldest).isoformat()}
    platforms = {sid: [[p["number"], p["towards"], p["line"]] for p in v["platforms"]] for sid, v in layouts.items()}
    details = {sid: {k: v[k] for k in ("gates", "liftsAndEscalators", "sources")} for sid, v in layouts.items()}
    for path, stations_out in ((OUT, details), (OUT_PLATFORMS, platforms)):
        with open(path, "w", encoding="utf-8") as f:
            json.dump({**meta, "stations": stations_out}, f, ensure_ascii=False, separators=(",", ":"))
        print(f"Wrote {path} ({os.path.getsize(path) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
