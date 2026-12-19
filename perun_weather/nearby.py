"""Notification rules of the group Nearby events and the fire danger rule, as in Perun Weather for Android 1.6.0
(NearbyNotify.kt, Notifications.kt Notifier.checkNearby / postDanger).

Earthquake: magnitude at least threshold within extra km, each earthquake once. Lightning: a strike within threshold
km, again with a sound at the earliest after extra minutes and only for a newer strike; in between, newer strikes
update the same notification silently. Fire: a detection within threshold km, one notification per fire. Fire danger
(a rule of the forecast phenomena group): class at least threshold (ordinal) for today (extra 0) or tomorrow (extra 1),
once a day per place and rule, not before 7:00 of the place.

The data are those of the Alerts screen (nearby.js, lightning.js, fires.js, firedanger.js), read here in Python from
the background refresh of both front ends; they only show what this module decides.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import threading
import time
import urllib.parse
from datetime import date, datetime, timedelta, timezone

from . import cap
from .config import CONFIG

STATE = CONFIG / "nearby-state.json"

QUAKE, LIGHTNING, FIRE, DANGER = "nb_quake", "nb_lightning", "nb_fire", "ev_fire_danger"
LEGACY_DANGER = "nb_fire_danger"
GDACS_VO, GDACS_FL, GDACS_TC = "nb_gdacs_vo", "nb_gdacs_fl", "nb_gdacs_tc"
GDACS_METRICS = (GDACS_VO, GDACS_FL, GDACS_TC)
NEARBY = (QUAKE, LIGHTNING, FIRE) + GDACS_METRICS

MAGNITUDES = [2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0]
QUAKE_KM = [50, 100, 300, 500, 1000]
LIGHTNING_KM = [10, 25, 50, 100]
RENOTIFY_MINUTES = [15, 30, 60, 120]
FIRE_KM = [10, 25, 50, 100]
DANGER_CLASSES = [2, 3, 4]  # high, very high, extreme (extreme includes very extreme)

QUAKE_WINDOW_HOURS = 24
LIGHTNING_WINDOW_MINUTES = 30
MAX_QUAKES_PER_RUN = 3
LIGHTNING_KEEP_MINUTES = 60
QUAKE_KEEP_HOURS = 24
KEEP_NOTIFIED_DAYS = 7
KEEP_NOTIFIED = 300
FIRE_WINDOW_HOURS = 24
FIRE_RENOTIFY_HOURS = 12
MAX_FIRES_PER_RUN = 3
FIRE_KEEP_HOURS = 12
KEEP_FIRE_IDS = 3000
DANGER_FROM_HOUR = 7
# Disasters (Android 1.7.0 NearbyRules.Gdacs*): the rule threshold is level (1 orange, 2 red) + 10 * cyclone category (0 off), extra the km.
GDACS_KM = [300, 500, 1000, 2000]
GDACS_WINDOW_HOURS = 48
MAX_GDACS_PER_RUN = 3
GDACS_KEEP_HOURS = 24
GDACS_QUERY_DAYS = 30
GDACS_BASE = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
GDACS_TYPE_OF = {GDACS_VO: "VO", GDACS_FL: "FL", GDACS_TC: "TC"}
GDACS_LEVEL_COLORS = ["#66BB6A", "#FFA726", "#EF5350"]
# PerunGlyphs.kt VolcanoGlyphD, FloodGlyphD, CycloneGlyphD (as in gdacs.js).
GDACS_GLYPHS = {
    "VO": "M 2.9,19.6 L 8.1,10.6 L 10.1,12.4 L 13.9,12.4 L 15.9,10.6 L 21.1,19.6 M 12,9.4 C 9.9,7.7 14.1,6.1 12,3.9",
    "FL": ("M 2.9,6.7 C 4.54,5 5.81,5 7.45,6.7 C 9.09,8.4 10.36,8.4 12,6.7 C 13.64,5 14.91,5 16.55,6.7 C 18.19,8.4 19.46,8.4 21.1,6.7 "
           "M 2.9,12 C 4.54,10.3 5.81,10.3 7.45,12 C 9.09,13.7 10.36,13.7 12,12 C 13.64,10.3 14.91,10.3 16.55,12 C 18.19,13.7 19.46,13.7 21.1,12 "
           "M 2.9,17.3 C 4.54,15.6 5.81,15.6 7.45,17.3 C 9.09,19 10.36,19 12,17.3 C 13.64,15.6 14.91,15.6 16.55,17.3 C 18.19,19 19.46,19 21.1,17.3"),
    "TC": ("M 9.46,11.13 C 9.25,10.8 9.19,10.31 9.38,9.82 C 9.57,9.33 10.01,8.85 10.64,8.62 C 11.27,8.39 12.08,8.41 12.81,8.78 C 13.54,9.15 14.18,9.87 14.47,10.8 "
           "C 14.76,11.73 14.68,12.85 14.15,13.84 C 13.62,14.83 12.64,15.66 11.42,16.03 C 10.2,16.4 8.76,16.29 7.49,15.63 C 6.23,14.96 5.18,13.74 4.7,12.23 "
           "C 4.22,10.73 4.33,8.96 5.11,7.41 C 5.89,5.86 7.33,4.56 9.12,3.95 C 10.9,3.33 13,3.42 14.85,4.29 C 16.69,5.15 18.26,6.8 19.03,8.85 "
           "C 19.81,10.9 19.78,13.34 18.85,15.49 C 17.92,17.65 16.09,19.49 13.79,20.46"),
}
GDACS_TEXT = {
    "sk": {"gdacs_VO": "Sopka", "gdacs_FL": "Povodeň", "gdacs_TC": "Tropický cyklón", "gdacs_levels": ["Zelená", "Oranžová", "Červená"],
           "gdacs_or_category": "alebo Kat. %d", "gdacs_category": "Kat. %d", "gdacs_orange": "od oranžovej", "gdacs_red": "od červenej",
           "gdacs_level_line": "Úroveň GDACS: %s", "gdacs_raised": "Úroveň alebo kategória sa zvýšila",
           "gdacs_source": "GDACS (OSN a Európska komisia), orientačné údaje, nie výstraha"},
    "en": {"gdacs_VO": "Volcano", "gdacs_FL": "Flood", "gdacs_TC": "Tropical cyclone", "gdacs_levels": ["Green", "Orange", "Red"],
           "gdacs_or_category": "or Cat. %d", "gdacs_category": "Cat. %d", "gdacs_orange": "from orange", "gdacs_red": "from red",
           "gdacs_level_line": "GDACS level: %s", "gdacs_raised": "The level or the category has risen",
           "gdacs_source": "GDACS (United Nations and European Commission), indicative data, not a warning"},
}
# The background refresh of Android runs at most every 15 minutes; the nearby checks of a place keep that pace.
CHECK_EVERY_S = 15 * 60

LIGHTNING_RADIUS_LIMIT = 5000
FIRE_LIMIT = 5000
STORM_LINK_KM = 15
FIRE_LINK_KM, FIRE_LINK_MODIS_KM = 3, 5

GWIS = "https://maps.effis.emergency.copernicus.eu/gwis"
LIBREWXR = "https://api.librewxr.net/v2/lightning"

# Danger classes of the FWI (EFFIS): lower bounds and colours (FireDanger.kt FireDangerClass).
FWI_CLASSES = [(-math.inf, "#9CFFC0"), (11.2, "#CDE24E"), (21.3, "#E6AC00"), (38.0, "#D97010"), (50.0, "#AD060E"), (70.0, "#3A0015")]

# Glyphs of the notifications (PerunGlyphs.kt SetQuake, Bolt, Fire), as in nearby.js, lightning.js and firedanger.js.
QUAKE_GLYPH = "M 2.88,12 L 6.9,12 L 8.6,7.2 L 11,17.6 L 13.4,4.4 L 15.5,15.4 L 17.1,12 L 21.12,12"
BOLT_GLYPH = "M 13.6,2.5 L 5.8,13.4 L 11.4,13.4 L 10.4,21.5 L 18.2,10.6 L 12.6,10.6 Z"
FIRE_GLYPH = ("M 12,21.5 C 8.4,21.5 5.8,18.9 5.8,15.4 C 5.8,11.6 8.7,9.6 9.6,5.2 C 11.6,6.8 12.6,8.5 12.8,10.6 "
              "C 13.9,9.7 14.5,8.4 14.6,7 C 17,8.9 18.2,12 18.2,15.4 C 18.2,18.9 15.6,21.5 12,21.5 Z")

TEXT = {
    "sk": {**GDACS_TEXT["sk"], "quake": "Zemetrasenie", "lightning": "Blesk", "fire": "Požiar", "danger": "Požiarne nebezpečenstvo",
           "within_km": "do %d km", "renotify_short": "znova najskôr o %d min", "from_class": "od triedy %s",
           "today": "dnes", "tomorrow": "zajtra", "lightning_notify": "Blesky", "fire_notify": "Požiar",
           "depth": "hĺbka %s", "last_strike": "Posledný blesk %s", "strikes_in": "%s za %d min",
           "delay": "Údaje môžu meškať až %d min", "fire_delay": "Satelitná detekcia, meškanie asi 3 h",
           "fire_max": "najvyššia %s MW", "danger_today": "Požiarne nebezpečenstvo dnes: %s",
           "danger_tomorrow": "Požiarne nebezpečenstvo zajtra: %s", "danger_source": "Predpoveď EFFIS (Copernicus, ECMWF), nie výstraha",
           "day_today": "Dnes", "days": ["Po", "Ut", "St", "Št", "Pi", "So", "Ne"], "storm": "Búrka", "quakes": "Zemetrasenia",
           "classes": ["nízke", "stredné", "vysoké", "veľmi vysoké", "extrémne", "mimoriadne extrémne"],
           "cardinal": ["S", "SV", "V", "JV", "J", "JZ", "Z", "SZ"],
           "mag_class": ["Mikro až slabé zemetrasenie – väčšinou ho nebolo cítiť", "Slabé zemetrasenie – mohli ho pocítiť niektorí ľudia",
                         "Mierne zemetrasenie – pocítili ho mnohí ľudia", "Stredne silné zemetrasenie", "Silné zemetrasenie",
                         "Veľmi silné zemetrasenie", "Ničivé zemetrasenie"]},
    "en": {**GDACS_TEXT["en"], "quake": "Earthquake", "lightning": "Lightning", "fire": "Fire", "danger": "Fire danger",
           "within_km": "within %d km", "renotify_short": "again after %d min at the earliest", "from_class": "from %s",
           "today": "today", "tomorrow": "tomorrow", "lightning_notify": "Lightning", "fire_notify": "Fire",
           "depth": "depth %s", "last_strike": "Last strike %s", "strikes_in": "%s in %d min",
           "delay": "Data may be up to %d min behind", "fire_delay": "Satellite detection, about 3 h behind",
           "fire_max": "max %s MW", "danger_today": "Fire danger today: %s", "danger_tomorrow": "Fire danger tomorrow: %s",
           "danger_source": "EFFIS forecast (Copernicus, ECMWF), not a warning",
           "day_today": "Today", "days": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], "storm": "Storm", "quakes": "Earthquakes",
           "classes": ["low", "moderate", "high", "very high", "extreme", "very extreme"],
           "cardinal": ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
           "mag_class": ["Micro to minor earthquake – usually not felt", "Minor earthquake – some people may have felt it",
                         "Light earthquake – felt by many people", "Moderate earthquake", "Strong earthquake", "Major earthquake",
                         "Great earthquake"]},
}
MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def is_nearby(metric: str) -> bool:
    return metric in NEARBY


# ---------- texts ----------
def _num(v: float, dec: int, lang: str) -> str:
    s = f"{v:.{dec}f}"
    return s if lang == "en" else s.replace(".", ",")


def _km(d: float) -> str:
    return f"{round(d)} km"


def cardinal(deg: float, lang: str) -> str:
    return TEXT[lang]["cardinal"][round(((deg % 360) + 360) % 360 / 45) % 8]


def shown_mag(m) -> float:
    return math.nan if m is None else round(m * 10) / 10.0


def mag_text(m, lang: str) -> str:
    return "?" if m is None else _num(m, 1, lang)


def mag_class(m, lang: str) -> str | None:
    if m is None:
        return None
    x = shown_mag(m)
    i = 0 if x < 3 else 1 if x < 4 else 2 if x < 5 else 3 if x < 6 else 4 if x < 7 else 5 if x < 8 else 6
    return TEXT[lang]["mag_class"][i]


def mag_color(m) -> str:
    x = 0.0 if m is None else shown_mag(m)
    return "#9CCC65" if x < 2 else "#D4E157" if x < 3 else "#FFB74D" if x < 4 else "#FF7043" if x < 5 else "#E53935" if x < 6 else "#AD1457"


def strike_age(t: float, now: float) -> str:
    s = now - t
    return "#FF5252" if s < 900 else "#FFD54F" if s < 1800 else "#9AA6B7"


def fire_age(t: float, now: float) -> str:
    m = (now - t) / 60
    return "#FF6D00" if m < 360 else "#FFA000" if m < 1440 else "#9AA6B7"


def fwi_class(fwi: float) -> int:
    return max(i for i, (lo, _c) in enumerate(FWI_CLASSES) if fwi >= lo)


def class_name(ordinal: int, lang: str) -> str:
    return TEXT[lang]["classes"][max(0, min(5, ordinal))]


def rule_label(r: dict, lang: str) -> str:
    """nearbyRuleLabel: "Zemetrasenie · M ≥ 3,0 · do 300 km" and the like."""
    t = TEXT[lang]
    if r["metric"] == QUAKE:
        return t["quake"] + " · M ≥ " + mag_text(r["threshold"], lang) + " · " + t["within_km"] % round(r.get("extra", 0))
    if r["metric"] == FIRE:
        return t["fire"] + " · " + t["within_km"] % round(r["threshold"])
    if r["metric"] in GDACS_METRICS:
        return gdacs_rule_label(r, lang)
    if r["metric"] == DANGER:
        return (t["danger"] + " · " + t["from_class"] % class_name(round(r["threshold"]), lang) + " · "
                + (t["tomorrow"] if r.get("extra", 0) >= 0.5 else t["today"]))
    return t["lightning"] + " · " + t["within_km"] % round(r["threshold"]) + " · " + t["renotify_short"] % round(r.get("extra", 0))


def _zoned(t: float, zone) -> datetime:
    return datetime.fromtimestamp(t, zone) if zone is not None else datetime.fromtimestamp(t).astimezone()


def _day_time(t: float, zone, lang: str) -> str:
    d = _zoned(t, zone)
    return f"{d.day} {MONTHS_EN[d.month - 1]} {d:%H:%M}" if lang == "en" else f"{d.day}. {d.month}. {d:%H:%M}"


def _plural(n: int, lang: str, en: tuple, sk: tuple) -> str:
    if lang == "en":
        return f"{n} {en[0] if n == 1 else en[1]}"
    return f"{n} {sk[0] if n == 1 else sk[1] if 2 <= n <= 4 else sk[2]}"


# Place titles (QuakePlaces.kt, nearby.js quakeTitle / quakeCountry / popupCountry, lightning.js stormTitle, fires.js fireTitle).
def _usgs_place(s: str) -> str:
    return re.sub(r"^\d+(\.\d+)?\s*km\s+[NSEW]{1,3}\s+of\s+", "", str(s or "").strip())


def _split_place(raw: str):
    s = _usgs_place(raw).strip()
    i = s.rfind(", ")
    if i <= 0 or i >= len(s) - 2:
        return s, None
    return s[:i].strip(), s[i + 2:].strip()


def _without_country(n: str, c: str | None) -> str:
    return n[: -(len(c) + 2)].strip() if c and n.endswith(", " + c) else n


def quake_title(e: dict, p: dict | None, lang: str) -> str:
    if p and (p.get("name") or "").strip():
        return _without_country(p["name"], p.get("country"))
    return _split_place(e.get("title") or "")[0] or TEXT[lang]["quakes"]


def quake_country(e: dict, p: dict | None, lang: str) -> str | None:
    if p and (p.get("country") or "").strip():
        return p["country"]
    c = _split_place(e.get("title") or "")[1]
    if c is not None:
        return c
    title = e.get("title") or ""
    return title if title.strip() and title != quake_title(e, p, lang) else None


def popup_country(t: str, c: str | None) -> str:
    return "" if not c or c == t or t.endswith(c) else c


def event_place(title: str, country: str | None) -> str:
    c = popup_country(title, country)
    return title if not c else f"{title}, {c}"


def area_title(p: dict | None) -> str | None:
    """stormTitle / fireTitle without the fallback: locality, region or country."""
    if not p:
        return None
    for x in (_without_country(p["name"], p.get("country")) if p.get("name") else None, p.get("region"), p.get("country")):
        if x and x.strip():
            return x
    return None


# ---------- geometry ----------
def dist_km(a, b, c, d) -> float:
    r = math.radians
    x = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
    return 6371 * 2 * math.atan2(math.sqrt(x), math.sqrt(1 - x))


def bearing_deg(a, b, c, d) -> float:
    p1, p2, dl = math.radians(a), math.radians(c), math.radians(d - b)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def _xyz(lat, lon):
    p, l = math.radians(lat), math.radians(lon)
    return 6371 * math.cos(p) * math.cos(l), 6371 * math.cos(p) * math.sin(l), 6371 * math.sin(p)


def single_linkage(pts: list, link: float, link_km=None) -> list[list[int]]:
    """Groups of indices joined within link km (grid buckets and union-find, as lightning.js singleLinkage)."""
    n = len(pts)
    if not n:
        return []
    v = [_xyz(p["lat"], p["lon"]) for p in pts]
    parent = list(range(n))

    def find(i):
        r = i
        while parent[r] != r:
            r = parent[r]
        while parent[i] != r:
            parent[i], i = r, parent[i]
        return r

    grid: dict = {}
    for i in range(n):
        cx, cy, cz = (math.floor(x / link) for x in v[i])
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j in grid.get((cx + dx, cy + dy, cz + dz), ()):
                        ri, rj = find(i), find(j)
                        if ri == rj:
                            continue
                        a, b = v[i], v[j]
                        d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
                        lim = min(link, link_km(i, j)) if link_km else link
                        if d <= lim * lim:
                            if ri < rj:
                                parent[rj] = ri
                            else:
                                parent[ri] = rj
        grid.setdefault((cx, cy, cz), []).append(i)
    groups: dict = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


# ---------- data ----------
def _fin(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def _iso(s) -> float | None:
    if not s or not isinstance(s, str):
        return None
    t = s.strip()
    if not re.search(r"Z$|[+-]\d\d:?\d\d$", t):
        t += "Z"
    try:
        return datetime.fromisoformat(t.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def in_europe(lat, lon) -> bool:
    return 27 <= lat <= 72 and -25 <= lon <= 45


def _hour_start(now: float, seconds: float) -> float:
    return math.floor((now - seconds) / 3600) * 3600


def quake_url(lat, lon, km: int, min_mag: float, now: float) -> str:
    """nearby.js quakeUrl with one day of earthquakes: EMSC in Europe, otherwise USGS."""
    start = datetime.fromtimestamp(_hour_start(now, 86400), timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
    la, lo, mag = f"{lat:.4f}", f"{lon:.4f}", f"{min_mag:.1f}"
    if in_europe(lat, lon):
        return (f"https://www.seismicportal.eu/fdsnws/event/1/query?format=json&lat={la}&lon={lo}&maxradius={km / 111.2:.3f}"
                f"&minmag={mag}&starttime={start}&limit=200")
    return (f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude={la}&longitude={lo}&maxradiuskm={km}"
            f"&minmagnitude={mag}&starttime={start}&orderby=time&limit=200")


def _quake(o: dict, lat, lon) -> dict:
    o["dist"] = dist_km(lat, lon, o["lat"], o["lon"])
    o["bearing"] = bearing_deg(lat, lon, o["lat"], o["lon"])
    return o


def _region_name(s) -> str:
    def word(m):
        w = m.group(0)
        return w if w in ("of", "and", "the") else "Region" if w == "rg" else w[0].upper() + w[1:]
    return re.sub(r"[^\W\d_]+", word, str(s or "").strip().lower())


def parse_emsc(j, lat, lon) -> list[dict]:
    out = []
    for f in (j or {}).get("features") or []:
        p = (f or {}).get("properties") or {}
        if p.get("evtype") not in ("ke", "se"):
            continue
        c = ((f.get("geometry") or {}).get("coordinates")) or []
        la = _fin(p.get("lat")) if _fin(p.get("lat")) is not None else (_fin(c[1]) if len(c) > 1 else None)
        lo = _fin(p.get("lon")) if _fin(p.get("lon")) is not None else (_fin(c[0]) if c else None)
        t = _iso(p.get("time"))
        qid = str(p.get("unid") or f.get("id") or "")
        if la is None or lo is None or t is None or not qid:
            continue
        dep = _fin(p.get("depth"))
        if dep is None and len(c) > 2 and _fin(c[2]) is not None:
            dep = abs(c[2])
        out.append(_quake({"id": qid, "time": t, "lat": la, "lon": lo, "title": _region_name(p.get("flynn_region")),
                           "mag": _fin(p.get("mag")), "depth": dep, "updated": _iso(p.get("lastupdate"))}, lat, lon))
    return out


def parse_usgs(j, lat, lon) -> list[dict]:
    out = []
    for f in (j or {}).get("features") or []:
        p = (f or {}).get("properties") or {}
        if p.get("type") != "earthquake":
            continue
        c = ((f.get("geometry") or {}).get("coordinates")) or []
        lo, la = (_fin(c[0]) if c else None), (_fin(c[1]) if len(c) > 1 else None)
        if la is None or lo is None or _fin(p.get("time")) is None or not f.get("id"):
            continue
        out.append(_quake({"id": str(f["id"]), "time": p["time"] / 1000, "lat": la, "lon": lo, "title": _usgs_place(p.get("place")),
                           "mag": _fin(p.get("mag")), "depth": _fin(c[2]) if len(c) > 2 else None,
                           "updated": p["updated"] / 1000 if _fin(p.get("updated")) is not None else None}, lat, lon))
    return out


def strike_id(t: float, lat: float, lon: float) -> str:
    return f"L:{round(t * 1000)}:{lat:.4f},{lon:.4f}"


def lightning_url(lat, lon, km: int, minutes: int, limit: int) -> str:
    return (f"{LIBREWXR}?lat={lat:.4f}&lon={lon:.4f}&radius_km={max(1, min(2000, km))}&minutes={max(1, min(120, minutes))}"
            f"&limit={limit}")


def parse_lightning(j) -> list[dict]:
    out = []
    for f in (j or {}).get("features") or []:
        c = ((f or {}).get("geometry") or {}).get("coordinates")
        if not isinstance(c, list) or len(c) < 2:
            continue
        lon, lat = _fin(c[0]), _fin(c[1])
        if lon is None or lat is None or not (-180 <= lon <= 180 and -90 <= lat <= 90):
            continue
        t = _iso((f.get("properties") or {}).get("utc"))
        if t is None:
            continue
        out.append({"id": strike_id(t, lat, lon), "time": t, "lat": lat, "lon": lon})
    return out


def _fire_box(lat, lon, km):
    d_lat = km / 111.2
    d_lon = min(180, km / (111.2 * max(0.01, math.cos(math.radians(lat)))))
    return max(-90, lat - d_lat), max(-180, lon - d_lon), min(90, lat + d_lat), min(180, lon + d_lon)


def fire_url(lat, lon, km: int, start: float, hide_low: bool, limit: int = FIRE_LIMIT) -> str:
    """fires.js fireUrl: GWIS GetFeature of the box since start, without low confidence when asked."""
    b = _fire_box(lat, lon, km)
    acq = datetime.fromtimestamp(start, timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    low = ("<fes:PropertyIsNotEqualTo><fes:ValueReference>confidence</fes:ValueReference><fes:Literal>Low</fes:Literal>"
           "</fes:PropertyIsNotEqualTo>") if hide_low else ""
    filt = ('<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2"><fes:And>'
            '<fes:BBOX><fes:ValueReference>msGeometry</fes:ValueReference><gml:Envelope srsName="urn:ogc:def:crs:EPSG::4326">'
            f"<gml:lowerCorner>{b[0]:.4f} {b[1]:.4f}</gml:lowerCorner><gml:upperCorner>{b[2]:.4f} {b[3]:.4f}</gml:upperCorner></gml:Envelope></fes:BBOX>"
            "<fes:PropertyIsGreaterThanOrEqualTo><fes:ValueReference>acq_at</fes:ValueReference><fes:Literal>" + acq
            + "</fes:Literal></fes:PropertyIsGreaterThanOrEqualTo>" + low + "</fes:And></fes:Filter>")
    return (f"{GWIS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:all.hs.query&count={limit}&outputFormat=geojson"
            "&propertyName=id,acq_at,frp,confidence,satellite&sortBy=acq_at%20DESC&filter=" + urllib.parse.quote(filt, safe="~()*!.'-_"))


def parse_fires(j) -> list[dict]:
    out = []
    for f in (j or {}).get("features") or []:
        c = ((f or {}).get("geometry") or {}).get("coordinates")
        if not isinstance(c, list) or len(c) < 2:
            continue
        lon, lat = _fin(c[0]), _fin(c[1])
        if lon is None or lat is None or not (-180 <= lon <= 180 and -90 <= lat <= 90):
            continue
        p = f.get("properties")
        if not p:
            continue
        did = str(p.get("id") if p.get("id") is not None else "").strip()
        m = re.match(r"^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$", str(p.get("acq_at") or "").strip())
        if not did or not m:
            continue
        t = datetime(*map(int, m.groups()), tzinfo=timezone.utc).timestamp()
        try:
            frp = float(str(p.get("frp") if p.get("frp") is not None else "").strip())
            frp = frp if math.isfinite(frp) and frp >= 0 else None
        except ValueError:
            frp = None
        out.append({"id": "D:" + did, "time": t, "lat": lat, "lon": lon, "frp": frp,
                    "confidence": str(p.get("confidence") or "").strip(), "satellite": str(p.get("satellite") or "").strip()})
    return out


def is_low_confidence(d: dict) -> bool:
    return bool(re.match(r"^(low|l)$", d.get("confidence") or "", re.I))


def fires_of(dets: list[dict], lat, lon) -> list[dict]:
    """fires.js firesOf: single linkage at 3 km (5 km when one of the pair is MODIS), the most recent fire first."""
    by: dict = {}
    for d in dets:
        by.setdefault(d["id"], d)
    pts = sorted(by.values(), key=lambda d: (d["time"], d["id"]))
    modis = [bool(re.search("MODIS", d["satellite"], re.I)) for d in pts]
    fires = []
    for g in single_linkage(pts, FIRE_LINK_MODIS_KM, lambda i, j: FIRE_LINK_MODIS_KM if modis[i] or modis[j] else FIRE_LINK_KM):
        group = [pts[i] for i in g]
        xs = [_xyz(d["lat"], d["lon"]) for d in group]
        x, y, z = (sum(p[k] for p in xs) for k in range(3))
        clat, clon = math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x))
        near, nd = None, math.inf
        for d in group:
            k = dist_km(lat, lon, d["lat"], d["lon"])
            if k < nd or (k == nd and d["id"] < near["id"]):
                nd, near = k, d
        frps = [d["frp"] for d in group if d["frp"] is not None]
        fires.append({"id": "F:" + group[0]["id"][2:], "detections": group, "lat": clat, "lon": clon,
                      "last": max(d["time"] for d in group), "count": len(group), "nearestKm": nd, "nearest": near,
                      "nearestBearing": bearing_deg(lat, lon, near["lat"], near["lon"]), "maxFrp": max(frps) if frps else None})
    return sorted(fires, key=lambda f: (-f["last"], f["id"]))


def fwi_url(lat, lon, day: str) -> str:
    """firedanger.js fwiUrl: GetFeatureInfo of a 3x3 image of 0.1° around the place (rounded to 0.01°)."""
    la, lo = round(lat * 100) / 100, round(lon * 100) / 100
    return (f"{GWIS}?service=WMS&version=1.1.1&request=GetFeatureInfo&layers=ecmwf.query&query_layers=ecmwf.query&styles=&srs=EPSG:4326"
            f"&bbox={lo - .05:.2f},{la - .05:.2f},{lo + .05:.2f},{la + .05:.2f}&width=3&height=3&x=1&y=1&info_format=text/html"
            f"&time={day}&feature_count=1")


def parse_fwi(html: str) -> dict | None:
    v = {}
    for k, x in re.findall(r"<td>\s*([^<]*?)\s*</td>\s*<td>\s*([^<]*?)\s*</td>", html or "", re.I):
        m = re.search(r"\(([A-Z]+)\)", k)
        try:
            n = float(x)
        except ValueError:
            n = math.nan
        v[m.group(1) if m else k] = n if math.isfinite(n) and n > -9000 else None
    if v.get("FWI") is None:
        return None
    return {"fwi": max(0.0, v["FWI"]), "isi": v.get("ISI"), "bui": v.get("BUI")}


def _json(url: str, timeout: float = 25):
    """A GeoJSON answer; an empty one (EMSC 204) has no features. EMSC answers 502 now and then: two more tries after
    a short pause, as nbFetch in nearby.js (desktop addition)."""
    import urllib.error
    for attempt in range(3):
        try:
            body = cap.fetch_bytes(url, timeout).decode("utf-8", "replace")
            break
        except urllib.error.HTTPError as exc:
            if exc.code < 500 or attempt == 2:
                raise
            time.sleep(2)
    return json.loads(body) if body.strip() else {"features": []}


def load_danger_day(lat, lon, day: str) -> dict | None:
    return parse_fwi(cap.fetch_bytes(fwi_url(lat, lon, day), 20).decode("utf-8", "replace"))


# ---------- the rules (NearbyNotify.kt) ----------
def quakes_to_notify(events: list[dict], rules: list[dict], notified: set, now: float) -> list[tuple[dict, dict]]:
    """Recent earthquakes (24 h) not announced before, each once, newest first, at most three, with the first rule matched."""
    start = now - QUAKE_WINDOW_HOURS * 3600
    quake_rules = [r for r in rules if r["metric"] == QUAKE]
    by: dict = {}
    for e in events:
        by.setdefault(e["id"], e)
    out = []
    for e in sorted((e for e in by.values() if e["id"] not in notified and start <= e["time"] <= now + 600), key=lambda e: -e["time"]):
        m = shown_mag(e.get("mag"))
        rule = next((r for r in quake_rules if math.isfinite(m) and m >= r["threshold"] - 1e-9 and e["dist"] <= r.get("extra", 0)), None)
        if rule:
            out.append((e, rule))
    return out[:MAX_QUAKES_PER_RUN]


def lightning_check(strikes: list[dict], r: dict, lat, lon, state: tuple | None, now: float) -> dict | None:
    """The lightning of a rule, or None without a strike newer than the one shown last time; loud the first time,
    after extra minutes and when the last one has gone (an hour after its last strike), otherwise a silent update."""
    start = now - LIGHTNING_WINDOW_MINUTES * 60
    inside = [(s, dist_km(lat, lon, s["lat"], s["lon"])) for s in strikes if start <= s["time"] <= now + 600]
    inside = [x for x in inside if x[1] <= r["threshold"]]
    if not inside:
        return None
    last = max(s["time"] for s, _d in inside)
    if state is not None and not last > state[1]:
        return None
    loud = state is None or now >= state[0] + r.get("extra", 0) * 60 or now >= state[1] + LIGHTNING_KEEP_MINUTES * 60
    nearest = min(inside, key=lambda x: (x[1], -x[0]["time"]))[0]
    notified = now if loud or state is None else state[0]
    return {"nearest": nearest, "last": last, "count": len(inside), "loud": loud, "state": f"{int(notified)},{int(last)}"}


def decode_lightning_state(s) -> tuple | None:
    try:
        a, b = str(s).split(",")
        return int(a), int(b)
    except (TypeError, ValueError):
        return None


def trim_notified(entries, now: float, keep: int = KEEP_NOTIFIED) -> list[str]:
    """Entries "place|id|epoch": a week, at most the newest keep."""
    start = now - KEEP_NOTIFIED_DAYS * 86400
    pairs = []
    for e in entries:
        try:
            pairs.append((e, int(e.rsplit("|", 1)[1])))
        except (IndexError, ValueError):
            continue
    return [e for e, t in sorted((p for p in pairs if p[1] >= start), key=lambda p: -p[1])[:keep]]


def notified_ids(entries, key: str) -> set:
    return {e[len(key) + 1:].rsplit("|", 1)[0] for e in entries if e.startswith(key + "|")}


def announced_detections(entries, key: str) -> dict:
    out: dict = {}
    for e in entries:
        if not e.startswith(key + "|"):
            continue
        rest = e[len(key) + 1:]
        try:
            did, at = rest.rsplit("|", 1)
            at = int(at)
        except ValueError:
            continue
        out[did] = max(out.get(did, at), at)
    return out


def fires_to_notify(dets: list[dict], rules: list[dict], lat, lon, announced: dict, now: float) -> list[dict]:
    """Fires of the last 24 h with the nearest detection within a rule's km and a detection not announced before;
    loud when none was announced or the last loud notification is at least 12 h old, otherwise a silent update."""
    fire_rules = sorted((r for r in rules if r["metric"] == FIRE), key=lambda r: r["threshold"])
    if not fire_rules:
        return []
    start = now - FIRE_WINDOW_HOURS * 3600
    out = []
    for f in fires_of([d for d in dets if start <= d["time"] <= now + 3600], lat, lon):
        rule = next((r for r in fire_rules if f["nearestKm"] <= r["threshold"]), None)
        if rule is None:
            continue
        ids = [d["id"] for d in f["detections"]]
        fresh = [i for i in ids if i not in announced]
        if not fresh:
            continue
        known = [(i, announced[i]) for i in ids if i in announced]
        last = max((t for _i, t in known), default=None)
        loud = last is None or now >= last + FIRE_RENOTIFY_HOURS * 3600
        anchor = min(known, key=lambda p: (p[1], p[0]))[0] if known else ids[0]
        out.append({"fire": f, "rule": rule, "loud": loud, "anchor": anchor, "fresh": fresh, "stamp": int(now if loud else last)})
    return sorted(out, key=lambda x: (-x["fire"]["last"], x["anchor"]))[:MAX_FIRES_PER_RUN]


def danger_date(r: dict, today: date) -> date:
    return today + timedelta(days=1 if r.get("extra", 0) >= 0.5 else 0)


def danger_check(r: dict, days: dict, today: date, hour: int, last_date: str | None) -> dict | None:
    """The class of the rule's day at least its threshold, from 7:00 of the place, once for that day."""
    if hour < DANGER_FROM_HOUR:
        return None
    d = danger_date(r, today)
    if last_date == d.isoformat():
        return None
    v = days.get(d)
    if v is None or fwi_class(v["fwi"]) < round(r["threshold"]):
        return None
    return {"rule": r, "date": d, "values": v}


# ---------- notices ----------
def quake_notice(e: dict, place: dict | None, zone, lang: str) -> tuple[str, str]:
    t = TEXT[lang]
    title = t["quake"] + " M " + mag_text(e.get("mag"), lang) + " · " + event_place(quake_title(e, place, lang), quake_country(e, place, lang))
    facts = [_day_time(e["time"], zone, lang), _km(e["dist"]) + " " + cardinal(e["bearing"], lang)]
    if e.get("depth") is not None and math.isfinite(e["depth"]):
        facts.append(t["depth"] % _km(e["depth"]))
    lines = [" · ".join(facts)]
    if mag_class(e.get("mag"), lang):
        lines.append(mag_class(e.get("mag"), lang))
    return title, "\n".join(lines)


def lightning_notice(f: dict, lat, lon, place: dict | None, zone, lang: str) -> tuple[str, str]:
    t, s = TEXT[lang], f["nearest"]
    head = t["lightning_notify"] + " " + _km(dist_km(lat, lon, s["lat"], s["lon"])) + " " + cardinal(bearing_deg(lat, lon, s["lat"], s["lon"]), lang)
    where = area_title(place) if place else None
    title = " · ".join(x for x in (head, where) if x)
    count = _plural(f["count"], lang, ("strike", "strikes"), ("blesk", "blesky", "bleskov"))
    facts = t["last_strike"] % _zoned(f["last"], zone).strftime("%H:%M") + " · " + t["strikes_in"] % (count, LIGHTNING_WINDOW_MINUTES)
    return title, facts + "\n" + t["delay"] % LIGHTNING_WINDOW_MINUTES


def fire_notice(f: dict, place: dict | None, zone, lang: str) -> tuple[str, str]:
    t = TEXT[lang]
    parts = [t["fire_notify"] + " " + _km(f["nearestKm"]) + " " + cardinal(f["nearestBearing"], lang)]
    where = area_title(place) if place else None
    if where:
        parts.append(where)
    parts.append(_zoned(f["last"], zone).strftime("%H:%M"))
    facts = [_plural(f["count"], lang, ("detection", "detections"), ("detekcia", "detekcie", "detekcií"))]
    if f["maxFrp"] is not None:
        facts.append(t["fire_max"] % _num(f["maxFrp"], 1, lang))
    return " · ".join(parts), " · ".join(facts) + "\n" + t["fire_delay"]


# ---------- disasters of GDACS (Gdacs.kt, NearbyNotify.kt gdacs*) ----------
def gdacs_url(kind: str, now: float) -> str:
    """The list of one type, all alert levels, the last 30 days in whole days (UTC)."""
    day = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")
    return f"{GDACS_BASE}?eventlist={kind}&alertlevel=green;orange;red&fromdate={day(now - GDACS_QUERY_DAYS * 86400)}&todate={day(now)}"


def _gnum(v):
    try:
        x = float(str(v).strip())
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def parse_gdacs(j, lat, lon) -> list[dict]:
    """gdacs.js parseGdacs: volcanoes, floods and cyclones with an ID, a known level, a position and a start; the latest episode of each."""
    out: dict = {}
    for f in (j or {}).get("features") or []:
        p = (f or {}).get("properties") or {}
        kind = str(p.get("eventtype") or "").strip().upper()
        level = ["green", "orange", "red"].index(str(p.get("alertlevel") or "").strip().lower()) if str(p.get("alertlevel") or "").strip().lower() in ("green", "orange", "red") else -1
        eid = _gnum(p.get("eventid"))
        c = ((f or {}).get("geometry") or {}).get("coordinates")
        if kind not in GDACS_TYPE_OF.values() or level < 0 or eid is None or eid != int(eid) or eid < 0 or not isinstance(c, list) or len(c) < 2:
            continue
        lo, la = _gnum(c[0]), _gnum(c[1])
        start = _iso(str(p.get("fromdate") or "").strip())
        if lo is None or la is None or not (-180 <= lo <= 180 and -90 <= la <= 90) or start is None:
            continue
        end = _iso(str(p.get("todate") or "").strip())
        end = start if end is None or end < start else end
        sd = p.get("severitydata") or {}
        sv = _gnum(sd.get("severity"))
        country = str(p.get("country") or "").strip()
        if not country:
            names = []
            for a in p.get("affectedcountries") or []:
                nm = str((a or {}).get("countryname") or "").strip()
                if nm and nm not in names:
                    names.append(nm)
            country = ", ".join(names)
        e = {"type": kind, "id": f"{kind}:{int(eid)}", "episode": int(_gnum(p.get("episodeid")) or 0), "level": level,
             "name": str(p.get("eventname") or "").strip(), "country": country, "lat": la, "lon": lo, "from": start, "to": end,
             "sev_value": sv if sv is not None and sv > 0 else None, "sev_unit": (str(sd.get("severityunit") or "").strip() or None) if sd else None,
             "dist": dist_km(lat, lon, la, lo), "bearing": bearing_deg(lat, lon, la, lo)}
        old = out.get(e["id"])
        if old is None or e["episode"] >= old["episode"]:
            out[e["id"]] = e
    return list(out.values())


def gdacs_category(e: dict) -> int:
    """The category of a cyclone (Saffir-Simpson from km/h), 0 below the first one or without the wind."""
    k = e.get("sev_value")
    if e["type"] != "TC" or k is None or (e.get("sev_unit") or "").lower() != "km/h":
        return 0
    return 0 if k < 119 else 1 if k < 154 else 2 if k < 178 else 3 if k < 209 else 4 if k < 252 else 5


def gdacs_rule_level(r: dict) -> int:
    return min(2, max(1, round(r["threshold"]) % 10))


def gdacs_rule_category(r: dict) -> int:
    return min(5, max(0, round(r["threshold"]) // 10))


def gdacs_matches(e: dict, r: dict) -> bool:
    """The type of the rule, within extra km, the level at least the minimum, OR (a cyclone) the category at least the one of the rule."""
    if GDACS_TYPE_OF.get(r["metric"]) != e["type"] or e["dist"] > r.get("extra", 0):
        return False
    if e["level"] >= gdacs_rule_level(r):
        return True
    cat = gdacs_rule_category(r)
    return e["type"] == "TC" and cat > 0 and gdacs_category(e) >= cat


def gdacs_to_notify(events: list[dict], rules: list[dict], announced: dict, now: float) -> list[dict]:
    """Events lasting into the last 48 hours that match a rule and are new or have a higher level or category than announced before."""
    gr = [r for r in rules if r["metric"] in GDACS_METRICS]
    if not gr:
        return []
    start = now - GDACS_WINDOW_HOURS * 3600
    out = []
    for e in {x["id"]: x for x in reversed(events)}.values():
        if e["to"] < start:
            continue
        rule = next((r for r in gr if gdacs_matches(e, r)), None)
        if rule is None:
            continue
        cat, prev = gdacs_category(e), announced.get(e["id"])
        if prev is not None and e["level"] <= prev[0] and cat <= prev[1]:
            continue
        out.append({"event": e, "rule": rule, "level": e["level"], "category": cat, "raised": prev is not None})
    return sorted(out, key=lambda g: -g["event"]["from"])[:MAX_GDACS_PER_RUN]


def gdacs_announced(entries, key: str) -> dict:
    """Entries "place|TC:123|level|category|epoch": the highest announced level and category per event."""
    out: dict = {}
    for s in notified_ids(entries, key):
        p = s.split("|")
        try:
            lv, ct = int(p[-2]), int(p[-1])
        except (IndexError, ValueError):
            continue
        eid = "|".join(p[:-2])
        a = out.get(eid, (0, 0))
        out[eid] = (max(a[0], lv), max(a[1], ct))
    return out


def gdacs_entry(key: str, g: dict, previous, now: float) -> str:
    pl, pc = previous or (0, 0)
    return f"{key}|{g['event']['id']}|{max(g['level'], pl)}|{max(g['category'], pc)}|{int(now)}"


def gdacs_rule_label(r: dict, lang: str) -> str:
    """"Tropický cyklón · od oranžovej alebo Kat. 3 · do 1000 km"."""
    t = TEXT[lang]
    kind = GDACS_TYPE_OF[r["metric"]]
    cat = gdacs_rule_category(r)
    extra = " " + t["gdacs_or_category"] % cat if kind == "TC" and cat > 0 else ""
    return t["gdacs_" + kind] + " · " + t["gdacs_red" if gdacs_rule_level(r) >= 2 else "gdacs_orange"] + extra + " · " + t["within_km"] % round(r.get("extra", 0))


def gdacs_title(e: dict, place: dict | None, lang: str) -> str:
    loc = _without_country(place["name"], place.get("country")) if e["type"] != "TC" and place and (place.get("name") or "").strip() else None
    kind = TEXT[lang]["gdacs_" + e["type"]]
    return (loc or e["name"] or e["country"].strip() or kind) if e["type"] == "FL" else (e["name"] or loc or e["country"].strip() or kind)


def gdacs_country(e: dict, place: dict | None, lang: str) -> str | None:
    c = (place.get("country") if e["type"] != "TC" and place and (place.get("country") or "").strip() else None) or e["country"]
    return c if c and c.strip() and c != gdacs_title(e, place, lang) else None


def gdacs_notice(g: dict, place: dict | None, zone, lang: str) -> tuple[str, str]:
    """"Tropický cyklón Kat. 1 · KAANI-26"; expanded "1082 km JZ · Úroveň GDACS: Oranžová · 8. 12. 06:00", raised, the source."""
    t, e = TEXT[lang], g["event"]
    head = t["gdacs_" + e["type"]] + (" " + t["gdacs_category"] % g["category"] if e["type"] == "TC" and g["category"] > 0 else "")
    title = head + " · " + event_place(gdacs_title(e, place, lang), gdacs_country(e, place, lang))
    facts = " · ".join([_km(e["dist"]) + " " + cardinal(e["bearing"], lang), t["gdacs_level_line"] % t["gdacs_levels"][e["level"]], _day_time(e["from"], zone, lang)])
    lines = [facts] + ([t["gdacs_raised"]] if g["raised"] else []) + [t["gdacs_source"]]
    return title, "\n".join(lines)


def danger_day_label(d: date, today: date, lang: str) -> str:
    return TEXT[lang]["day_today"] if d == today else TEXT[lang]["days"][d.weekday()]


def danger_notice(f: dict, place_name: str, today: date, lang: str) -> tuple[str, str]:
    t = TEXT[lang]
    cls = class_name(fwi_class(f["values"]["fwi"]), lang)
    head = (t["danger_today"] if f["date"] == today else t["danger_tomorrow"]) % cls
    title = " · ".join(x for x in (head, place_name) if x.strip())
    d = f["date"]
    day = f"{d.day} {MONTHS_EN[d.month - 1]}" if lang == "en" else f"{d.day}. {d.month}."
    facts = "FWI " + _num(f["values"]["fwi"], 1, lang) + " · " + danger_day_label(d, today, lang) + " " + day
    return title, facts + "\n" + t["danger_source"]


# ---------- state ----------
def _load() -> dict:
    try:
        s = json.loads(STATE.read_text(encoding="utf-8"))
        return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(s: dict) -> None:
    try:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps(s), encoding="utf-8")
        tmp.replace(STATE)
    except OSError:
        pass


def nearby_id(key: str, ref: str) -> str:
    return "nearby-" + hashlib.sha256((key + "|" + ref).encode()).hexdigest()[:16]


_PLACES: dict = {}
_LOCK = threading.Lock()


def _place(lat, lon, lang: str):
    """The place of an event (api.quake_place, Nominatim), cached per 0.01° and language for the run of the app."""
    from . import api
    k = (round(lat, 2), round(lon, 2), lang)
    if k not in _PLACES:
        try:
            _PLACES[k] = api.quake_place(lat, lon, lang)
        except Exception:  # noqa: BLE001 - the title goes without the place, the next run asks again
            return None
    return _PLACES[k]


def _zone_of(loc, payload_tz: str | None = None):
    from zoneinfo import ZoneInfo
    for z in (getattr(loc, "timezone", None), payload_tz):
        if z and z != "auto":
            try:
                return ZoneInfo(z)
            except Exception:  # noqa: BLE001
                continue
    return None


def find(loc, rules: list[dict], state: dict, key: str, now: float, hide_low: bool = True, fetch=_json) -> dict:
    """loadNearbyFindings: the earthquakes, lightning and fires to show now for one place (each source on its own)."""
    lat, lon = loc.latitude, loc.longitude
    quake_rules = [r for r in rules if r["metric"] == QUAKE]
    light_rules = [r for r in rules if r["metric"] == LIGHTNING]
    fire_rules = [r for r in rules if r["metric"] == FIRE]
    found = {"quakes": [], "strikes": [], "fires": [], "gdacs": [], "errors": []}
    if quake_rules:
        try:
            km = max(1, max(round(r.get("extra", 0)) for r in quake_rules))
            j = fetch(quake_url(lat, lon, km, min(r["threshold"] for r in quake_rules), now))
            events = parse_emsc(j, lat, lon) if in_europe(lat, lon) else parse_usgs(j, lat, lon)
            found["quakes"] = quakes_to_notify(events, quake_rules, notified_ids(state.get("quakes", []), key), now)
            found["quake_count"] = len(events)
        except Exception as exc:  # noqa: BLE001
            found["errors"].append(f"earthquakes: {exc}")
    if light_rules:
        try:
            km = max(1, max(round(r["threshold"]) for r in light_rules))
            strikes = parse_lightning(fetch(lightning_url(lat, lon, km, LIGHTNING_WINDOW_MINUTES, LIGHTNING_RADIUS_LIMIT)))
            found["strike_count"] = len(strikes)
            states = state.get("lightning", {})
            for r in light_rules:
                f = lightning_check(strikes, r, lat, lon, decode_lightning_state(states.get(r["id"] + "|" + key)), now)
                if f:
                    found["strikes"].append((r, f))
        except Exception as exc:  # noqa: BLE001
            found["errors"].append(f"lightning: {exc}")
    if fire_rules:
        try:
            km = max(1, max(round(r["threshold"]) for r in fire_rules)) + 5
            dets = [d for d in parse_fires(fetch(fire_url(lat, lon, km, _hour_start(now, FIRE_WINDOW_HOURS * 3600), hide_low)))
                    if not (hide_low and is_low_confidence(d))]
            found["detection_count"] = len(dets)
            found["fires"] = fires_to_notify(dets, fire_rules, lat, lon, announced_detections(state.get("fires", []), key), now)
        except Exception as exc:  # noqa: BLE001
            found["errors"].append(f"fires: {exc}")
    gdacs_rules = [r for r in rules if r["metric"] in GDACS_METRICS]
    if gdacs_rules:
        events: list[dict] = []
        for kind in sorted({GDACS_TYPE_OF[r["metric"]] for r in gdacs_rules}):
            try:
                events += parse_gdacs(fetch(gdacs_url(kind, now)), lat, lon)
            except Exception as exc:  # noqa: BLE001 - the other types still count
                found["errors"].append(f"GDACS {kind}: {exc}")
        found["gdacs"] = gdacs_to_notify(events, gdacs_rules, gdacs_announced(state.get("gdacs", []), key), now)
    return found


def _icon(d: str, color: str, fill: bool) -> dict:
    return {"d": d, "color": color, "fill": fill}


def check(settings, lang: str, now: float | None = None, force: bool = False):
    """The nearby rules of every place they are set for, at most every 15 minutes per place.
    Returns (to_show, ids_to_withdraw); a shown item with "silent" updates its notification without a sound."""
    with _LOCK:  # the refresh thread and the five-minute tick never run it at once
        return _check(settings, lang, now, force)


def has_rules(settings) -> bool:
    from .notify import settings_of
    from .rules import normalize
    raw = getattr(settings, "notifications", None) or {}
    return settings_of(raw)["enabled"] and any(is_nearby(r["metric"]) for r in normalize(raw)["rules"])


def _check(settings, lang: str, now: float | None, force: bool):
    from .notify import place_key, settings_of
    from .rules import loc_match, normalize
    now = time.time() if now is None else now
    raw = getattr(settings, "notifications", None) or {}
    if not settings_of(raw)["enabled"] or not settings.locations:
        return [], []
    rules = [r for r in normalize(raw)["rules"] if is_nearby(r["metric"])]
    state = _load()
    shown = state.setdefault("shown", {})
    out, gone = [], []
    if rules:
        active = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
        scan = state.setdefault("scan", {})
        hide_low = ((getattr(settings, "ui", None) or {}).get("events") or {}).get("fireHideLow") is not False
        for loc in settings.locations:
            key = place_key(loc)
            mine = [r for r in rules if loc_match(r["loc"], key, loc is active)]
            if not mine or (not force and now - scan.get(key, 0) < CHECK_EVERY_S - 30):
                continue
            scan[key] = now
            try:
                out += _post(loc, key, mine, state, now, lang, hide_low)
            except Exception as exc:  # noqa: BLE001 - one place never stops the others
                print(f"[Perun Weather] nearby for {loc.name}: {exc}")
        keys = {place_key(l) for l in settings.locations}
        state["scan"] = {k: v for k, v in scan.items() if k in keys}
    # A notification goes away at its end; one of a removed rule or place with it.
    live = {r["id"] + "|" + place_key(l) for r in rules for l in settings.locations}
    for nid, info in list(shown.items()):
        if info.get("end", 0) <= now or info.get("rule") not in live:
            shown.pop(nid, None)
            gone.append(nid)
    _save(state)
    return out, gone


def _post(loc, key: str, rules: list[dict], state: dict, now: float, lang: str, hide_low: bool) -> list[dict]:
    found = find(loc, rules, state, key, now, hide_low)
    for e in found["errors"]:
        print(f"[Perun Weather] nearby {loc.name}: {e}")
    zone = _zone_of(loc)
    shown = state.setdefault("shown", {})
    out = []
    for e, r in found["quakes"]:
        title, body = quake_notice(e, _place(e["lat"], e["lon"], lang), zone, lang)
        nid = nearby_id(key, e["id"])
        end = max(now + 60, e["time"] + QUAKE_KEEP_HOURS * 3600)
        out.append({"id": nid, "title": title, "body": body, "level": "neutral", "hazard": "Earthquake", "icon": _icon(QUAKE_GLYPH, mag_color(e.get("mag")), False),
                    "end": end, "ref": "", "place": key, "view": "nearby:" + e["id"], "silent": False, "subtitle": loc.name})
        shown[nid] = {"end": end, "rule": r["id"] + "|" + key}
    if found["quakes"]:
        state["quakes"] = trim_notified(state.get("quakes", []) + [f"{key}|{e['id']}|{int(now)}" for e, _r in found["quakes"]], now)
    lstates = state.setdefault("lightning", {})
    for r, f in found["strikes"]:
        nid = nearby_id(key, "L|" + r["id"])
        # A storm that goes on updates its notification without a sound; one that has gone comes back only as a new event.
        if f["loud"] or nid in shown:
            s = f["nearest"]
            title, body = lightning_notice(f, loc.latitude, loc.longitude, _place(s["lat"], s["lon"], lang), zone, lang)
            end = max(now + 60, f["last"] + LIGHTNING_KEEP_MINUTES * 60)
            out.append({"id": nid, "title": title, "body": body, "level": "neutral", "hazard": "Storm", "icon": _icon(BOLT_GLYPH, strike_age(f["last"], now), True),
                        "end": end, "ref": "", "place": key, "view": "nearby:" + s["id"], "silent": not f["loud"], "subtitle": loc.name})
            shown[nid] = {"end": end, "rule": r["id"] + "|" + key}
        lstates[r["id"] + "|" + key] = f["state"]
    if found["fires"]:
        for x in found["fires"]:
            f = x["fire"]
            nid = nearby_id(key, "F|" + x["anchor"])
            if x["loud"] or nid in shown:
                title, body = fire_notice(f, _place(f["lat"], f["lon"], lang), zone, lang)
                near = min(f["detections"], key=lambda d: dist_km(loc.latitude, loc.longitude, d["lat"], d["lon"]))
                end = max(now + 60, f["last"] + FIRE_KEEP_HOURS * 3600)
                out.append({"id": nid, "title": title, "body": body, "level": "neutral", "hazard": "Fire", "icon": _icon(FIRE_GLYPH, fire_age(f["last"], now), True),
                            "end": end, "ref": "", "place": key, "view": "nearby:" + near["id"], "silent": not x["loud"], "subtitle": loc.name})
                shown[nid] = {"end": end, "rule": x["rule"]["id"] + "|" + key}
        state["fires"] = trim_notified(state.get("fires", []) + [f"{key}|{i}|{x['stamp']}" for x in found["fires"] for i in x["fresh"]],
                                       now, KEEP_FIRE_IDS)
    for g in found.get("gdacs", []):
        e = g["event"]
        nid = nearby_id(key, "G|" + e["id"])
        # A cyclone is mostly over the sea and has its name; the locality of a flood or a volcano comes from its position.
        place = None if e["type"] == "TC" else _place(e["lat"], e["lon"], lang)
        title, body = gdacs_notice(g, place, zone, lang)
        end = max(now + 60, max(e["to"], now) + GDACS_KEEP_HOURS * 3600)
        out.append({"id": nid, "title": title, "body": body, "level": "neutral", "hazard": "Generic", "icon": _icon(GDACS_GLYPHS[e["type"]], GDACS_LEVEL_COLORS[g["level"]], False),
                    "end": end, "ref": "", "place": key, "view": "nearby:" + e["id"], "silent": False, "subtitle": loc.name})
        shown[nid] = {"end": end, "rule": g["rule"]["id"] + "|" + key}
    if found.get("gdacs"):
        prev = gdacs_announced(state.get("gdacs", []), key)
        state["gdacs"] = trim_notified(state.get("gdacs", []) + [gdacs_entry(key, g, prev.get(g["event"]["id"]), now) for g in found["gdacs"]], now)
    return out


def check_danger(key: str, loc, rules: list[dict], series, lang: str, now: float, state: dict, nid_of):
    """The fire danger rules of one place (Notifier.onOverview K_DANGER, postDanger); state is the rules state,
    nid_of gives the notification ID of a rule. Returns the notifications to show."""
    zone = _zone_of(loc, (series or {}).get("tz"))
    if zone is not None:
        local = datetime.fromtimestamp(now, zone)
    else:
        local = datetime.fromtimestamp(now + int((series or {}).get("off", 0)), timezone.utc)
    today = local.date()
    days = state.setdefault("danger", {})
    shown = state.setdefault("shown", {})
    out = []
    for r in rules:
        last = days.get(r["id"] + "|" + key)
        d = danger_date(r, today)
        if local.hour < DANGER_FROM_HOUR or last == d.isoformat():
            continue
        try:
            v = load_danger_day(loc.latitude, loc.longitude, d.isoformat())
        except Exception as exc:  # noqa: BLE001
            print(f"[Perun Weather] fire danger for {loc.name}: {exc}")
            continue
        f = danger_check(r, {d: v}, today, local.hour, last)
        if not f:
            continue
        title, body = danger_notice(f, loc.name, today, lang)
        # Until the end of its day in the place's time.
        end_local = datetime(d.year, d.month, d.day, tzinfo=local.tzinfo) + timedelta(days=1)
        end = max(now + 60, end_local.timestamp())
        nid = nid_of(r)
        out.append({"id": nid, "title": title, "body": body, "level": "neutral", "hazard": "Fire",
                    "icon": _icon(FIRE_GLYPH, FWI_CLASSES[fwi_class(v["fwi"])][1], True), "end": end, "ref": "", "place": key,
                    "view": "danger:" + d.isoformat(), "silent": False})
        days[r["id"] + "|" + key] = d.isoformat()
        shown[nid] = end
    return out
