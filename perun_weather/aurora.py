"""Aurora notification as in Perun Weather for Android 1.7.0 (AuroraNotify.kt, Aurora.kt).

One notification for the next night with a chance to see the aurora, at most once a night and place, for every place whose aurora source is on,
when the notification is on. A chance is an hour of the next 24 with the Kp of NOAA SWPC at or above what the place needs, the Sun at least 6
degrees below the horizon and the sky not overcast (75 % cloud or more). The Kp is the planetary K index forecast of NOAA in 3-hour blocks.
It is a rough estimate, not a warning.
"""
from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import datetime, timedelta, timezone

from . import cap
from .config import CACHE, CONFIG, location_sources

KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json"
KP_FRESH_SECONDS = 15 * 60
KP_STALE_SECONDS = 6 * 3600
POLE_LAT, POLE_LON = 80.8, -72.7
STATE = CONFIG / "aurora-state.json"
CACHE_FILE = CACHE / "aurora-kp.json"
OTHER_PLACES_EVERY = 15 * 60
COLOR = "#5CF2A0"


def _glyph_path() -> str:
    """The aurora glyph of the app (Aurora.kt AuroraGlyph) as one outline: a wavy ribbon with rays rising from it."""
    y = lambda x: 17 - 2.2 * math.sin(((x - 3) / 18) * 1.6 * math.pi)
    pts = [3 + 0.5 * i for i in range(37)]
    d = "M3," + f"{y(3):.2f}" + "".join(f" L{x:g},{y(x):.2f}" for x in pts[1:])
    for x, ln in ((4.4, 9), (7.6, 7), (10.8, 10), (13.9, 6), (17, 8), (19.9, 5)):
        d += f" M{x:g},{y(x) - 0.875:.2f} L{x:g},{y(x) - ln:.2f}"
    return d


GLYPH = _glyph_path()


# ---------- the Kp list ----------
def parse_kp(data) -> list[tuple[float, float, bool]]:
    """(UTC time, Kp 0 to 9, measured) of NOAA's objects with time_tag, kp and observed, sorted by time."""
    out = []
    for o in data if isinstance(data, list) else []:
        if not isinstance(o, dict):
            continue
        try:
            kp = float(o.get("kp"))
            t = datetime.fromisoformat(str(o.get("time_tag", "")).strip().replace(" ", "T")).replace(tzinfo=timezone.utc).timestamp()
        except (TypeError, ValueError):
            continue
        if kp != kp:
            continue
        out.append((t, min(9.0, max(0.0, kp)), o.get("observed") != "predicted"))
    return sorted(out)


def kp_at(points, t: float):
    """The Kp of the block that contains the moment, or None when the list does not reach it."""
    p = None
    for x in points:
        if x[0] <= t:
            p = x
        else:
            break
    return p[1] if p and t - p[0] < 3 * 3600 else None


def load_kp(now: float | None = None):
    """The Kp list: 15 minutes from the cache, otherwise from NOAA; when NOAA fails, a list up to 6 hours old."""
    now = time.time() if now is None else now
    cached = None
    try:
        cached = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    if cached and now - cached.get("t", 0) < KP_FRESH_SECONDS:
        pts = parse_kp(cached.get("data"))
        if pts:
            return pts
    try:
        data = json.loads(cap.fetch_bytes(KP_URL).decode("utf-8"))
        pts = parse_kp(data)
        if pts:
            try:
                CACHE.mkdir(parents=True, exist_ok=True)
                CACHE_FILE.write_text(json.dumps({"t": now, "data": data}), encoding="utf-8")
            except OSError:
                pass
            return pts
    except Exception:  # noqa: BLE001 - a list up to 6 hours old
        pass
    if cached and now - cached.get("t", 0) < KP_STALE_SECONDS:
        return parse_kp(cached.get("data")) or None
    return None


# ---------- what the place needs ----------
def geomagnetic_latitude(lat: float, lon: float) -> float:
    r = math.radians
    s = math.sin(r(lat)) * math.sin(r(POLE_LAT)) + math.cos(r(lat)) * math.cos(r(POLE_LAT)) * math.cos(r(lon - POLE_LON))
    return math.degrees(math.asin(max(-1.0, min(1.0, s))))


def needed_kp(lat: float, lon: float) -> int:
    """The Kp at which the aurora can be seen over the horizon of the place: about (66 - geomagnetic latitude) / 2; 10 means practically never."""
    return max(0, min(10, int(math.floor((66.0 - abs(geomagnetic_latitude(lat, lon))) / 2.0 + 0.5))))


def kp_int(kp: float) -> int:
    return max(0, min(9, int(math.floor(kp + 0.5))))


def sun_altitude(t: float, lat: float, lon: float) -> float:
    """Altitude of the Sun in degrees: the same low-precision calculation as the app (SunMoonMath.kt, AS.sunAlt)."""
    r = math.radians
    norm = lambda v: v % 360.0
    jd = t / 86400 + 2440587.5
    c = (jd - 2451545) / 36525
    eps = r(23.439281)
    mean = r(norm(357.52911 + 35999.05029 * c))
    sl = r(norm(280.46646 + 36000.76983 * c + (1.914602 - 0.004817 * c) * math.sin(mean) + 0.019993 * math.sin(2 * mean)))
    ra = norm(math.degrees(math.atan2(math.cos(eps) * math.sin(sl), math.cos(sl))))
    dec = math.degrees(math.asin(math.sin(eps) * math.sin(sl)))
    sid = norm(280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * c * c - c ** 3 / 38710000 + lon)
    h = norm(sid - ra)
    hour = r(h - 360 if h > 180 else h)
    s = math.sin(r(lat)) * math.sin(r(dec)) + math.cos(r(lat)) * math.cos(r(dec)) * math.cos(hour)
    return math.degrees(math.asin(max(-1.0, min(1.0, s))))


def block(kp: int, needed: int, sun: float, cloud) -> str | None:
    """What keeps the aurora out of sight; None when it can be seen."""
    if kp < needed:
        return "weak"
    if sun > -6.0:
        return "day"
    if isinstance(cloud, (int, float)) and cloud == cloud and cloud >= 75.0:
        return "clouds"
    return None


def enabled_for(settings, loc) -> bool:
    """The aurora source of a place: on, off, or automatic (on where the needed Kp is 6 or less)."""
    mode = location_sources(settings, loc).get("aurora", "auto")
    if mode != "auto":
        return mode == "on"
    return needed_kp(loc.latitude, loc.longitude) <= 6


# ---------- the cloud cover of a place ----------
def cloud_of_payload(payload):
    h = (payload or {}).get("hourly") or {}
    times, cloud = h.get("time") or [], h.get("cloud_cover") or []
    off = int((payload or {}).get("utc_offset_seconds") or 0)
    try:
        epoch = [int(datetime.fromisoformat(t).replace(tzinfo=timezone.utc).timestamp()) - off for t in times]
    except (TypeError, ValueError):
        return None
    return epoch, cloud, off


def fetch_cloud(loc, model: str):
    import urllib.parse
    q = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto", "timeformat": "unixtime", "forecast_days": 3, "hourly": "cloud_cover"}
    if model and model != "best_match":
        q["models"] = model
    try:
        j = json.loads(cap.fetch_bytes("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q)).decode())
        return j["hourly"]["time"], j["hourly"]["cloud_cover"], int(j.get("utc_offset_seconds") or 0)
    except Exception:  # noqa: BLE001 - a model without data falls back to best_match
        if model == "best_match" or not model:
            return None
        return fetch_cloud(loc, "best_match")


def chance_hours(points, series, lat: float, lon: float, now: float) -> dict[int, int]:
    """The hours of the next 24 with a chance to see the aurora and their Kp (auroraChanceHours)."""
    times, cloud, _off = series
    need = needed_kp(lat, lon)
    end = now + 24 * 3600
    out = {}
    for i, t in enumerate(times):
        if t + 3600 <= now or t >= end:
            continue
        k = kp_at(points, t)
        if k is None:
            continue
        ki = kp_int(k)
        if block(ki, need, sun_altitude(t, lat, lon), cloud[i] if i < len(cloud) else None) is None:
            out[int(t)] = ki
    return out


# ---------- the notification ----------
TEXT = {"sk": "Polárna žiara môže byť viditeľná {times} (Kp {kp})", "en": "Aurora may be visible {times} (Kp {kp})"}


def windows_text(hours: list[int], off: int) -> str:
    """"21:00–24:00, 03:00–06:00": consecutive hours are one window, at most three, the rest as +N."""
    w: list[list[int]] = []
    for t in sorted(hours):
        if w and w[-1][1] == t:
            w[-1][1] = t + 3600
        else:
            w.append([t, t + 3600])

    def clock(t, end):
        s = (datetime.fromtimestamp(t, timezone.utc) + timedelta(seconds=off)).strftime("%H:%M")
        return "24:00" if end and s == "00:00" else s

    text = ", ".join(clock(a, False) + "–" + clock(b, True) for a, b in w[:3])
    return text + (f" +{len(w) - 3}" if len(w) > 3 else "")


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


def notice(loc, key: str, hours: dict[int, int], off: int, lang: str, now: float, state: dict):
    """The notification of the next night with a chance, or None when this night of this place was announced."""
    first = min(hours)
    night = (datetime.fromtimestamp(first, timezone.utc) + timedelta(seconds=off) - timedelta(hours=12)).date().isoformat()
    if state.setdefault("nights", {}).get(key) == night:
        return None

    def night_of(t):
        return (datetime.fromtimestamp(t, timezone.utc) + timedelta(seconds=off) - timedelta(hours=12)).date().isoformat()

    mine = {t: k for t, k in hours.items() if night_of(t) == night}
    text = TEXT["en" if lang == "en" else "sk"].format(times=windows_text(list(mine), off), kp=max(mine.values()))
    nid = "aurora-" + hashlib.sha256(key.encode()).hexdigest()[:16]
    end = max(max(mine) + 3600, now + 60)
    state["nights"][key] = night
    state.setdefault("shown", {})[nid] = end
    return {"id": nid, "title": loc.name, "body": text, "level": "neutral", "hazard": "Generic",
            "icon": {"d": GLYPH, "color": COLOR, "fill": False}, "end": end, "ref": "", "place": key, "view": "aurora", "silent": False}


def check(settings, payload, lang: str, now: float | None = None):
    """The notification of every place with the aurora source on, when the aurora notification is on. The active place uses the payload just
    loaded; the others are read here, at most every 15 minutes. Returns (to_show, ids_to_withdraw)."""
    from .notify import place_key, settings_of
    now = time.time() if now is None else now
    n = settings_of(getattr(settings, "notifications", None) or {})
    state = _load()
    gone = [i for i, end in list(state.get("shown", {}).items()) if end <= now]
    for i in gone:
        state["shown"].pop(i, None)
    if not (n["enabled"] and n.get("aurora")) or not settings.locations:
        if gone:
            _save(state)
        return [], gone
    points = load_kp(now)
    show = []
    if points:
        active = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
        scan = state.setdefault("scan", {})
        for loc in settings.locations:
            if not enabled_for(settings, loc):
                continue
            key = place_key(loc)
            try:
                if loc is active and payload:
                    series = cloud_of_payload(payload)
                else:
                    if now - scan.get(key, 0) < OTHER_PLACES_EVERY:
                        continue
                    series = fetch_cloud(loc, location_sources(settings, loc)["weatherModel"])
                if not series:
                    continue
                scan[key] = now
                hours = chance_hours(points, series, loc.latitude, loc.longitude, now)
                if hours:
                    m = notice(loc, key, hours, series[2], lang, now, state)
                    if m:
                        show.append(m)
            except Exception as exc:  # noqa: BLE001 - one place never stops the others
                print(f"[Perun Weather] aurora for {loc.name}: {exc}")
    if show or gone or points:
        _save(state)
    return show, gone
