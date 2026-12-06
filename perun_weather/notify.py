"""Alert notifications as in Perun Weather for Android 1.5.0 (Notifications.kt, AlertView.kt shouldAnnounce).

Shared by the GTK and the Qt front ends; they only show what this module decides. A warning is announced once
for each place, whatever the number of sources it comes from; an update of an announced warning only when its
level rises. The chosen minimum level and the places (active, all, own choice) are those of the Android settings.
"""
from __future__ import annotations

import hashlib
import json
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import cap
from .catalogue import alert_source_set
from .config import CONFIG

LEVELS = ["yellow", "orange", "red"]
RANK = {"neutral": 0, "green": 1, "yellow": 2, "orange": 3, "red": 4}
SCOPES = ("active", "all", "custom")
DEFAULTS = {"enabled": False, "alerts": True, "alertLevel": "yellow", "alertScope": "active", "alertLocations": []}
STATE = CONFIG / "notifications-state.json"

HAZARD_NAMES = {
    "sk": {"Wind": "Vietor", "Snow": "Sneženie", "Ice": "Poľadovica", "Storm": "Búrky", "Fog": "Hmla", "Heat": "Vysoká teplota",
           "Cold": "Nízka teplota", "Coastal": "Pobrežné javy", "Fire": "Lesné požiare", "Avalanche": "Lavíny", "Rain": "Dážď",
           "Flood": "Povodne", "RainFlood": "Prívalové povodne", "Marine": "Nebezpečenstvo na mori", "Drought": "Sucho",
           "Hail": "Krupobitie", "Dust": "Prach a piesok", "Cyclone": "Tropická cyklóna", "Tornado": "Tornádo",
           "Earthquake": "Zemetrasenie", "Tsunami": "Cunami", "Landslide": "Zosuvy pôdy", "Volcano": "Sopečná činnosť",
           "Air": "Kvalita ovzdušia", "Generic": "Iná výstraha"},
    "en": {"Wind": "Wind", "Snow": "Snow", "Ice": "Ice", "Storm": "Thunderstorms", "Fog": "Fog", "Heat": "High temperature",
           "Cold": "Low temperature", "Coastal": "Coastal event", "Fire": "Forest fire", "Avalanche": "Avalanches", "Rain": "Rain",
           "Flood": "Flooding", "RainFlood": "Rain and flooding", "Marine": "Marine hazard", "Drought": "Drought", "Hail": "Hail",
           "Dust": "Dust and sand", "Cyclone": "Tropical cyclone", "Tornado": "Tornado", "Earthquake": "Earthquake",
           "Tsunami": "Tsunami", "Landslide": "Landslides", "Volcano": "Volcanic activity", "Air": "Air quality",
           "Generic": "Other warning"},
}
LEVEL_NAMES = {"sk": {"yellow": "Žltá", "orange": "Oranžová", "red": "Červená", "neutral": "Neutrálna"},
               "en": {"yellow": "Yellow", "orange": "Orange", "red": "Red", "neutral": "Neutral"}}
ESTIMATE = {"sk": " · odhad", "en": " · estimate"}
ALERT_COLORS = {"red": "#E53935", "orange": "#FB8C00", "yellow": "#F2B600", "neutral": "#8294AD"}

# Local estimates (OverviewData.kt LOCAL_ALERT_RULES): event, level, window in hours, hourly variable, test, kind.
LOCAL_RULES = [
    ("Thunderstorm risk", "red", 6, "weather_code", lambda v: int(v) in (95, 96, 99), "Storm"),
    ("Strong wind gusts", "orange", 12, "wind_gusts_10m", lambda v: v >= 60.0, "Wind"),
    ("Heavy precipitation", "orange", 6, "precipitation", lambda v: v >= 10.0, "Rain"),
    ("Extreme heat", "yellow", 24, "temperature_2m", lambda v: v >= 35.0, "Heat"),
    ("Extreme cold", "yellow", 24, "temperature_2m", lambda v: v <= -15.0, "Cold"),
]
LOCAL_NAMES = {"sk": {"Thunderstorm risk": "Riziko búrok", "Strong wind gusts": "Silné nárazy vetra",
                      "Heavy precipitation": "Silné zrážky", "Extreme heat": "Extrémne teplo", "Extreme cold": "Extrémny chlad"},
               "en": {}}
PLACEHOLDERS = {"ziadne dalsie informacie nie su dostupne", "no detailed description available",
                "no further information available", "no further information", "keine weiteren informationen verfugbar"}


def place_key(loc) -> str:
    """Key of a place in the notification settings, the same as in Android (BackgroundRefresh.locationKey)."""
    return f"{loc.latitude:.4f},{loc.longitude:.4f}"


def settings_of(raw) -> dict:
    """The notification settings with defaults; unknown values fall back as in Notifier.read."""
    s = dict(DEFAULTS)
    if isinstance(raw, dict):
        s.update({k: raw[k] for k in DEFAULTS if k in raw})
    s["enabled"] = bool(s["enabled"])
    s["alerts"] = bool(s["alerts"])
    if s["alertLevel"] not in LEVELS:
        s["alertLevel"] = "yellow"
    if s["alertScope"] not in SCOPES:
        s["alertScope"] = "active"
    s["alertLocations"] = [str(x) for x in s["alertLocations"] if isinstance(x, str)] if isinstance(s["alertLocations"], list) else []
    from .rules import normalize
    s.update(normalize(raw))
    return s


def places_to_check(settings_raw, locations, selected: int) -> list[int]:
    """Indexes of the places whose warnings are announced."""
    s = settings_of(settings_raw)
    if not (s["enabled"] and s["alerts"]) or not locations:
        return []
    if s["alertScope"] == "all":
        return list(range(len(locations)))
    if s["alertScope"] == "custom":
        keys = set(s["alertLocations"])
        return [i for i, l in enumerate(locations) if place_key(l) in keys]
    return [min(max(selected, 0), len(locations) - 1)]


# ---------- local estimates ----------
def payload_hourly(payload) -> dict | None:
    """The hourly series of a forecast payload with Unix times (the payload keeps local ISO times)."""
    h = (payload or {}).get("hourly") or {}
    times = h.get("time") or []
    off = int((payload or {}).get("utc_offset_seconds") or 0)
    try:
        epoch = [int(datetime.fromisoformat(t).replace(tzinfo=timezone.utc).timestamp()) - off for t in times]
    except (TypeError, ValueError):
        return None
    return {"time": epoch, **{k: h.get(k) or [] for k in ("weather_code", "wind_gusts_10m", "precipitation", "temperature_2m")}}


def fetch_hourly(loc, model: str):
    """The four series of the local estimates for a place that is not on screen (AlertsScreen.kt loadHourly),
    and the UTC offset of the place."""
    q = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto", "timeformat": "unixtime", "forecast_days": 5,
         "hourly": "temperature_2m,weather_code,precipitation,wind_gusts_10m"}
    if model and model != "best_match":
        q["models"] = model
    try:
        j = json.loads(cap.fetch_bytes("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q)).decode())
        return j["hourly"], int(j.get("utc_offset_seconds") or 0)
    except Exception:  # noqa: BLE001 - a model without data falls back to best_match
        if model == "best_match" or not model:
            return None, 0
        return fetch_hourly(loc, "best_match")


def local_alerts(hourly, now: float) -> list[dict]:
    """The first hour that meets a rule and whose window has not passed yet."""
    out = []
    if not hourly:
        return out
    times = hourly.get("time") or []
    for event, level, hours, key, test, kind in LOCAL_RULES:
        values = hourly.get(key) or []
        for i, t in enumerate(times):
            v = values[i] if i < len(values) else None
            if v is None or not isinstance(v, (int, float)) or v != v:
                continue
            if test(v) and t + hours * 3600 > now:
                out.append({"refs": ["~" + event + "|" + level], "legacy": [], "supersedes": [], "level": level,
                            "hazards": [kind], "start": t, "end": t + hours * 3600, "texts": [], "local": True, "event": event})
                break
    return out


# ---------- texts ----------
def _fold(t: str) -> str:
    import unicodedata
    n = unicodedata.normalize("NFD", t or "")
    return "".join(c for c in n if unicodedata.category(c) != "Mn").lower().strip().rstrip(".!").strip()


def _informative(text: str, *shown: str) -> bool:
    t = _fold(text)
    return bool(t) and t not in PLACEHOLDERS and all(_fold(s) != t for s in shown)


def _rank(language: str, preferred: str) -> int:
    k = (language or "").strip().replace("_", "-").lower()
    w = preferred.lower()
    if k == w:
        return 0
    if k and k.split("-")[0] == w.split("-")[0]:
        return 1
    if k.split("-")[0] == "en":
        return 2
    return 4 if not k or k == "und" else 3


def alert_name(a: dict, lang: str) -> str:
    if a.get("local"):
        return LOCAL_NAMES.get(lang, {}).get(a["event"], a["event"])
    hazards = a.get("hazards") or ["Generic"]
    names = HAZARD_NAMES.get(lang, HAZARD_NAMES["en"])
    if all(h == "Generic" for h in hazards):
        texts = sorted(a.get("texts") or [], key=lambda t: _rank(t.get("language", ""), lang))
        if texts and texts[0].get("event", "").strip():
            return texts[0]["event"].strip()
    return " · ".join(names.get(h, names["Generic"]) for h in hazards)


def _clock(t: int, off: int, lang: str) -> str:
    d = datetime.fromtimestamp(t, timezone.utc) + timedelta(seconds=off)
    wd = (["po", "ut", "st", "št", "pi", "so", "ne"] if lang == "sk" else ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])[d.weekday()]
    return f"{wd} {d.day}. {d.month}. {d:%H:%M}" if lang == "sk" else f"{wd} {d.day} {d:%b} {d:%H:%M}"


def message(a: dict, place: str, lang: str, off: int) -> dict:
    """Title: the short name, the level and the place. Body: the validity and the description (Notifier.postAlert)."""
    name = alert_name(a, lang)
    level = LEVEL_NAMES[lang].get(a["level"], a["level"]) + (ESTIMATE[lang] if a.get("local") else "")
    texts = sorted(a.get("texts") or [], key=lambda t: _rank(t.get("language", ""), lang))
    t = texts[0] if texts else {}
    about = next((x.strip() for x in (t.get("description"), t.get("headline"), None if a.get("local") else t.get("event"))
                  if x and _informative(x, name)), "")
    if len(about) > 400:
        about = about[:397].rstrip() + "…"
    period = _clock(a["start"], off, lang) + " – " + _clock(a["end"], off, lang)
    return {"title": f"{name} · {level} · {place}", "body": period + ("\n" + about if about else ""),
            "level": a["level"], "hazard": (a.get("hazards") or ["Generic"])[0], "end": a["end"], "ref": a["refs"][0]}


# ---------- what to announce ----------
def _load_state() -> dict:
    try:
        s = json.loads(STATE.read_text(encoding="utf-8"))
        return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(s: dict) -> None:
    try:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps(s), encoding="utf-8")
        tmp.replace(STATE)
    except OSError:
        pass


def should_announce(refs, legacy, updates, rank: int, known: dict) -> bool:
    """Not when any reference was announced already; an update of announced warnings only with a higher level."""
    if any(r in known for r in refs) or any(r in known for r in legacy):
        return False
    before = [known[u] for u in updates if u in known]
    return not before or max(before) < rank


def evaluate(place_key: str, place_name: str, alerts: list[dict], settings_raw, lang: str, off: int, now: float | None = None):
    """New notifications of a place and the ids of its shown notifications whose warning has ended.
    Returns (to_show, to_withdraw); every item of to_show has an "id"."""
    s = settings_of(settings_raw)
    now = time.time() if now is None else now
    state = _load_state()
    sent = list(state.get("sent") or [])
    shown = dict(state.get("shown") or {})
    known = {}
    for e in sent:
        ref, _, r = e.rpartition("#")
        known[ref or e] = int(r) if r.isdigit() else 99
    minimum = LEVELS.index(s["alertLevel"])
    out = []
    changed = False
    for a in alerts:
        if a["level"] not in LEVELS or LEVELS.index(a["level"]) < minimum or a["end"] <= now:
            continue
        rank = RANK[a["level"]]
        refs = [place_key + "|" + r for r in a["refs"]]
        legacy = [place_key + "|" + x for x in a.get("legacy") or []]
        updates = [place_key + "|" + u for u in a.get("supersedes") or []]
        announce = should_announce(refs, legacy, updates, rank, known)
        for r in refs:
            if r not in known:
                known[r] = rank
                sent.append(f"{r}#{rank}")
                changed = True
        if announce:
            m = message(a, place_name, lang, off)
            m["id"] = "alert-" + hashlib.sha256((place_key + "|" + a["refs"][0]).encode()).hexdigest()[:16]
            shown[m["id"]] = a["end"]
            out.append(m)
    gone = [i for i, end in shown.items() if end <= now]
    for i in gone:
        shown.pop(i, None)
    if changed or out or gone:
        _save_state({"sent": sent[-500:], "shown": shown})
    return out, gone


def place_alerts(official: dict | None, hourly: dict | None, alert_source: str, now: float | None = None) -> list[dict]:
    """Official warnings of a place and its local estimates when they are chosen for it."""
    now = time.time() if now is None else now
    out = list((official or {}).get("alerts") or [])
    if "local" in alert_source_set(alert_source):
        out += local_alerts(hourly, now)
    return out


def hazard_svg(kind: str, level: str, size: int = 64) -> bytes:
    """The warning icon of the app (AlertHazards.kt) in the colour of the level, for the notification."""
    path = cap_path(kind)
    color = ALERT_COLORS.get(level, ALERT_COLORS["neutral"])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 24 24">'
            f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>').encode()


def message_svg(m: dict, size: int = 64) -> bytes:
    """The icon of a notification: its own glyph (nearby.py: seismogram, bolt, flame in the colour of the event) or
    the warning icon of its hazard."""
    ic = m.get("icon")
    if isinstance(ic, dict) and ic.get("d"):
        paint = (f'fill="{ic["color"]}" stroke="none"' if ic.get("fill") else
                 f'fill="none" stroke="{ic["color"]}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"')
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 24 24">'
                f'<path d="{ic["d"]}" {paint}/></svg>').encode()
    return hazard_svg(m.get("hazard", "Generic"), m.get("level", "neutral"), size)


_PATHS: dict | None = None


def cap_path(kind: str) -> str:
    """The outline of a kind, read once from glyphs.js (the same drawings as on the Alerts screen)."""
    global _PATHS
    if _PATHS is None:
        _PATHS = {}
        try:
            src = (Path(__file__).parent / "data" / "app" / "glyphs.js").read_text(encoding="utf-8")
            start = src.index("const HZ=") + len("const HZ=")
            end = src.index("};", start) + 1
            _PATHS = json.loads(src[start:end])
        except (OSError, ValueError):
            pass
    return _PATHS.get(kind) or _PATHS.get("Generic") or "M 12,6.09 L 18.95,17.91 L 5.05,17.91 Z M 12,10.96 l 0,2.78 M 12,15.82 l 0,0.01"


_LAST_SCAN: dict[str, float] = {}
OTHER_PLACES_EVERY = 15 * 60


def check_places(settings, payload, lang: str, now: float | None = None):
    """Warnings to announce for every place chosen in the notification settings. The active place uses the
    payload just loaded; the others are read here, at most every 15 minutes. Returns (to_show, to_withdraw)."""
    from .config import location_sources
    now = time.time() if now is None else now
    raw = getattr(settings, "notifications", None)
    locations = settings.locations
    if not locations:
        return [], []
    active = locations[min(max(settings.selected, 0), len(locations) - 1)]
    show, gone = [], []
    for i in places_to_check(raw, locations, settings.selected):
        loc = locations[i]
        key = place_key(loc)
        src = location_sources(settings, loc)
        try:
            if loc is active and payload:
                official = payload.get("official")
                hourly = payload_hourly(payload)
                off = int(payload.get("utc_offset_seconds") or 0)
            else:
                if now - _LAST_SCAN.get(key, 0) < OTHER_PLACES_EVERY:
                    continue
                official = cap.fetch_unified(loc, src["alertSource"])
                hourly, off = fetch_hourly(loc, src["weatherModel"])
            _LAST_SCAN[key] = now
            s, g = evaluate(key, loc.name, place_alerts(official, hourly, src["alertSource"], now), raw, lang, off, now)
            for m in s:
                m["place"] = key
            show += s
            gone += g
        except Exception as exc:  # noqa: BLE001 - one place never stops the others
            print(f"[Perun Weather] notifications for {loc.name}: {exc}")
    return show, gone


def test_message(lang: str) -> dict:
    sk = lang != "en"
    return {"id": "test", "title": ("Skúšobné upozornenie · Perun Weather" if sk else "Test notification · Perun Weather"),
            "body": ("Takto bude vyzerať upozornenie na výstrahu." if sk else "This is how an alert notification will look."),
            "level": "yellow", "hazard": "Generic", "end": time.time() + 60, "ref": "", "place": ""}
