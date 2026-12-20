"""Custom notification rules, daily summaries and the status value of the panel icon, as in Perun Weather for
Android 1.5.0 (Notifications.kt Notifier.onOverview / postRule / postEvent / postSummary, RuleForecast.kt).

A rule watches one quantity of a place (31 of them: weather, air, pollen and forecast phenomena). It notifies once
when the value crosses the threshold and re-arms only after the value moves back by 10 % of the threshold, at least
by the band of the quantity. A phenomenon rule fires when the weather code of the next 1, 3 or 6 hours shows it.
Shared by the GTK and the Qt front ends; they only show what this module decides.
"""
from __future__ import annotations

import hashlib
import json
import time
import urllib.parse
from datetime import datetime, timezone

from . import cap
from .config import CONFIG

STATE = CONFIG / "rules-state.json"

# key, kind, group, decimals, band (canonical units: °C, km/h, mm, cm, hPa, m, µg/m³, grains/m³)
SPECS = [
    ("temp", "temp", "weather", 0, 1.0), ("feels", "temp", "weather", 0, 1.0), ("precip", "rain", "weather", 1, 0.2),
    ("snow", "snow", "weather", 1, 0.2), ("prob", "percent", "weather", 0, 5.0), ("wind", "wind", "weather", 0, 2.0),
    ("gust", "wind", "weather", 0, 2.0), ("cloud", "percent", "weather", 0, 5.0), ("uv", "plain", "weather", 1, 0.5),
    ("humidity", "percent", "weather", 0, 5.0), ("dew", "temp", "weather", 0, 1.0), ("visibility", "km", "weather", 1, 500.0),
    ("pressure", "pressure", "weather", 0, 1.0), ("aqi", "plain", "air", 0, 5.0), ("pm2_5", "dust", "air", 1, 2.0),
    ("pm10", "dust", "air", 1, 3.0), ("nitrogen_dioxide", "gas", "air", 1, 5.0), ("ozone", "gas", "air", 1, 5.0),
    ("sulphur_dioxide", "gas", "air", 1, 5.0), ("carbon_monoxide", "gas", "air", 1, 100.0),
    ("alder_pollen", "pollen", "pollen", 0, 5.0), ("birch_pollen", "pollen", "pollen", 0, 5.0),
    ("grass_pollen", "pollen", "pollen", 0, 5.0), ("mugwort_pollen", "pollen", "pollen", 0, 5.0),
    ("ragweed_pollen", "pollen", "pollen", 0, 5.0), ("olive_pollen", "pollen", "pollen", 0, 5.0),
    ("ev_storm", "event", "events", 0, 0.0), ("ev_hail", "event", "events", 0, 0.0), ("ev_fog", "event", "events", 0, 0.0),
    ("ev_snow", "event", "events", 0, 0.0), ("ev_freezing", "event", "events", 0, 0.0), ("ev_heavy", "event", "events", 0, 0.0),
    # Android 1.6.0: fire danger with the phenomena, the Nearby events group (nearby.py).
    ("ev_fire_danger", "danger", "events", 0, 0.0), ("nb_quake", "nearby", "nearby", 1, 0.0),
    ("nb_lightning", "nearby", "nearby", 0, 0.0), ("nb_fire", "nearby", "nearby", 0, 0.0),
    # Android 1.7.0: disasters of GDACS (threshold level + 10 * cyclone category, extra km).
    ("nb_gdacs_vo", "nearby", "nearby", 0, 0.0), ("nb_gdacs_fl", "nearby", "nearby", 0, 0.0), ("nb_gdacs_tc", "nearby", "nearby", 0, 0.0),
]
SPEC = {s[0]: s for s in SPECS}
EVENT_CODES = {"ev_storm": {95, 96, 99}, "ev_hail": {96, 99}, "ev_fog": {45, 48}, "ev_snow": {71, 73, 75, 77, 85, 86},
               "ev_freezing": {56, 57, 66, 67}, "ev_heavy": {65, 82}}
WEATHER_HOURLY = {"temp": "temperature_2m", "feels": "apparent_temperature", "precip": "precipitation", "snow": "snowfall",
                  "prob": "precipitation_probability", "wind": "wind_speed_10m", "gust": "wind_gusts_10m", "cloud": "cloud_cover",
                  "uv": "uv_index", "humidity": "relative_humidity_2m", "dew": "dew_point_2m", "visibility": "visibility",
                  "pressure": "pressure_msl"}
STATUS_OPTIONS = ["temp", "feels", "precip", "snow", "prob", "wind", "gust", "cloud", "uv", "humidity", "dew", "pressure", "visibility",
                  "aqi", "pm2_5", "pm10", "nitrogen_dioxide", "ozone", "sulphur_dioxide", "carbon_monoxide", "alder_pollen",
                  "birch_pollen", "grass_pollen", "mugwort_pollen", "ragweed_pollen", "olive_pollen"]
DAILY_HOURS = [5, 6, 7, 8, 9]
TOMORROW_HOURS = [17, 18, 19, 20, 21]
HAZARD = {"temp": "Heat", "feels": "Heat", "dew": "Humidity", "precip": "Rain", "snow": "Snow", "prob": "Rain", "wind": "Wind",
          "gust": "Wind", "cloud": "Generic", "uv": "Heat", "humidity": "Rain", "visibility": "Fog", "pressure": "Generic",
          "ev_storm": "Storm", "ev_hail": "Hail", "ev_fog": "Fog", "ev_snow": "Snow", "ev_freezing": "Ice", "ev_heavy": "Rain"}

NAMES = {
    "sk": {"temp": "Teplota", "feels": "Pocitová teplota", "precip": "Zrážky", "snow": "Sneh", "prob": "Pravdepodobnosť zrážok",
           "wind": "Vietor", "gust": "Nárazy vetra", "cloud": "Oblačnosť", "uv": "UV index", "humidity": "Vlhkosť",
           "dew": "Rosný bod", "visibility": "Viditeľnosť", "pressure": "Tlak vzduchu", "aqi": "Index kvality ovzdušia",
           "pm2_5": "Prachové častice PM2.5", "pm10": "Prachové častice PM10", "nitrogen_dioxide": "Oxid dusičitý (NO₂)",
           "ozone": "Ozón (O₃)", "sulphur_dioxide": "Oxid siričitý (SO₂)", "carbon_monoxide": "Oxid uhoľnatý (CO)",
           "alder_pollen": "Jelša", "birch_pollen": "Breza", "grass_pollen": "Trávy", "mugwort_pollen": "Palina",
           "ragweed_pollen": "Ambrózia", "olive_pollen": "Oliva", "ev_storm": "Búrka", "ev_hail": "Búrka s krupobitím",
           "ev_fog": "Hmla", "ev_snow": "Sneženie", "ev_freezing": "Mrznúci dážď alebo mrholenie", "ev_heavy": "Silný dážď",
           "ev_fire_danger": "Požiarne nebezpečenstvo", "nb_quake": "Zemetrasenie", "nb_lightning": "Blesk", "nb_fire": "Požiar",
           "nb_gdacs_vo": "Sopka", "nb_gdacs_fl": "Povodeň", "nb_gdacs_tc": "Tropický cyklón"},
    "en": {"temp": "Temperature", "feels": "Feels like", "precip": "Precipitation", "snow": "Snow", "prob": "Precipitation probability",
           "wind": "Wind", "gust": "Wind gusts", "cloud": "Cloud cover", "uv": "UV index", "humidity": "Humidity",
           "dew": "Dew point", "visibility": "Visibility", "pressure": "Pressure", "aqi": "Air quality index",
           "pm2_5": "Particulate matter PM2.5", "pm10": "Particulate matter PM10", "nitrogen_dioxide": "Nitrogen dioxide (NO₂)",
           "ozone": "Ozone (O₃)", "sulphur_dioxide": "Sulphur dioxide (SO₂)", "carbon_monoxide": "Carbon monoxide (CO)",
           "alder_pollen": "Alder", "birch_pollen": "Birch", "grass_pollen": "Grass", "mugwort_pollen": "Mugwort",
           "ragweed_pollen": "Ragweed", "olive_pollen": "Olive", "ev_storm": "Thunderstorm", "ev_hail": "Thunderstorm with hail",
           "ev_fog": "Fog", "ev_snow": "Snowfall", "ev_freezing": "Freezing rain or drizzle", "ev_heavy": "Heavy rain",
           "ev_fire_danger": "Fire danger", "nb_quake": "Earthquake", "nb_lightning": "Lightning", "nb_fire": "Fire",
           "nb_gdacs_vo": "Volcano", "nb_gdacs_fl": "Flood", "nb_gdacs_tc": "Tropical cyclone"},
}
TEXT = {
    "sk": {"window": "predpoveď do %d h", "until": "Do %s", "model": "Podľa predpovede modelu, nejde o pozorovanie",
           "today": "Dnes · %s", "tomorrow": "Zajtra · %s", "sun": "Východ %s · Západ %s", "snowfall": "sneh %s",
           "gusts": "nárazy %s", "pollen": "zŕn/m³",
           "codes": {0: "Jasno", 1: "Polojasno", 3: "Zamračené", 45: "Hmla", 51: "Mrholenie", 61: "Dážď", 71: "Sneženie",
                     80: "Prehánky", 95: "Búrka", -1: "Stav nie je dostupný"},
           "days": ["po", "ut", "st", "št", "pi", "so", "ne"]},
    "en": {"window": "forecast within %d h", "until": "Until %s", "model": "According to the model forecast, not an observation",
           "today": "Today · %s", "tomorrow": "Tomorrow · %s", "sun": "Sunrise %s · Sunset %s", "snowfall": "snow %s",
           "gusts": "gusts %s", "pollen": "grains/m³",
           "codes": {0: "Clear", 1: "Partly cloudy", 3: "Overcast", 45: "Fog", 51: "Drizzle", 61: "Rain", 71: "Snowfall",
                     80: "Showers", 95: "Thunderstorm", -1: "Condition not available"},
           "days": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]},
}
# Conversion of µg/m³ to ppb at 25 °C and 1 atm (AirPreferences.kt).
MOLAR = {"nitrogen_dioxide": 46.0055, "ozone": 47.9982, "sulphur_dioxide": 64.066, "carbon_monoxide": 28.010}


# ---------- settings ----------
def normalize(raw: dict) -> dict:
    """The rule and summary part of the notification settings with Android's defaults (Notifier.read)."""
    raw = raw if isinstance(raw, dict) else {}
    rules = []
    src = raw.get("rules")
    if isinstance(src, str):
        try:
            src = json.loads(src)
        except ValueError:
            src = []
    for r in src if isinstance(src, list) else []:
        if not isinstance(r, dict):
            continue
        # The fire danger rule of an earlier Android build was in the Nearby events group (migratedRuleMetric).
        metric = "ev_fire_danger" if r.get("metric") == "nb_fire_danger" else r.get("metric")
        if metric not in SPEC:
            continue
        try:
            th = float(r.get("threshold"))
        except (TypeError, ValueError):
            continue
        try:
            extra = float(r.get("extra", 0.0))
        except (TypeError, ValueError):
            extra = 0.0
        # extra: earthquake km, lightning re-notify minutes, fire danger day (0 today, 1 tomorrow); 0 for the others.
        rules.append({"id": str(r.get("id") or hashlib.sha1(json.dumps(r, sort_keys=True).encode()).hexdigest()[:10]),
                      "metric": metric, "above": bool(r.get("above", True)), "threshold": th,
                      "loc": str(r.get("loc") or "active"), "extra": extra})
    hour = lambda k, d, opts: int(raw.get(k)) if isinstance(raw.get(k), (int, float)) and int(raw.get(k)) in opts else d
    return {"rules": rules, "daily": bool(raw.get("daily", False)), "dailyHour": hour("dailyHour", 7, DAILY_HOURS),
            "tomorrow": bool(raw.get("tomorrow", False)), "tomorrowHour": hour("tomorrowHour", 18, TOMORROW_HOURS),
            "status": bool(raw.get("status", False)),
            "statusParam": raw.get("statusParam") if raw.get("statusParam") in STATUS_OPTIONS else "temp",
            "statusLoc": str(raw.get("statusLoc") or "active"), "dailyLoc": str(raw.get("dailyLoc") or "active"),
            "tomorrowLoc": str(raw.get("tomorrowLoc") or "active"), "aurora": bool(raw.get("aurora", False))}


def _units(settings) -> dict:
    return {"t": settings.unit_temp or "c", "w": settings.unit_wind or "kmh", "p": settings.unit_pressure or "hpa",
            "r": settings.unit_precip or "mm", "gas": getattr(settings, "gas_unit", "") or "ugm3", "aqi": settings.aqi_scale or "eu"}


def _num(v: float, dec: int, lang: str) -> str:
    s = f"{v:.{dec}f}"
    if s.startswith("-") and float(s) == 0:
        s = s[1:]
    return s.replace(".", ",") if lang != "en" else s


def display(key: str, v: float, u: dict) -> tuple[float, str, int]:
    """Value in the chosen units, its unit and decimals (Notifier.display / unitOf / decimals)."""
    _k, kind, _g, dec, _b = SPEC[key]
    if kind == "temp":
        return (v * 1.8 + 32, "°F", 0) if u["t"] == "f" else (v, "°C", 0)
    if kind == "wind":
        f, sym = {"ms": (1 / 3.6, "m/s"), "mph": (0.621371, "mph"), "kn": (0.539957, "kn")}.get(u["w"], (1.0, "km/h"))
        return v * f, sym, 1 if u["w"] == "ms" else 0
    if kind == "rain":
        return (v / 25.4, "in/h", 2) if u["r"] == "in" else (v, "mm/h", 1)
    if kind == "snow":
        return (v / 2.54, "in/h", 2) if u["r"] == "in" else (v, "cm/h", 1)
    if kind == "pressure":
        if u["p"] == "inhg":
            return v * 0.0295300, "inHg", 2
        if u["p"] == "mmhg":
            return v * 0.750062, "mmHg", 0
        return v, "hPa", 0
    if kind == "percent":
        return v, "%", 0
    if kind == "km":
        return v / 1000.0, "km", 1
    if kind == "gas":
        if u["gas"] == "ppb":
            ppb = v * 24.45 / MOLAR[key]
            return (ppb / 1000.0, "ppm", 2) if key == "carbon_monoxide" else (ppb, "ppb", 1)
        return v, "µg/m³", dec
    if kind == "dust":
        return v, "µg/m³", dec
    if kind == "pollen":
        return v, "", dec
    return v, "", dec


def value_text(key: str, v: float, u: dict, lang: str, compact: bool = False) -> str:
    x, unit, dec = display(key, v, u)
    if SPEC[key][1] == "pollen":
        unit = TEXT[lang]["pollen"]
    if compact:
        dec = 0 if abs(x - round(x)) < 0.05 else max(dec, 1)
    return _num(x, dec, lang) + (" " + unit if unit else "")


def rule_label(r: dict, u: dict, lang: str) -> str:
    if SPEC[r["metric"]][1] in ("nearby", "danger"):
        from .nearby import rule_label as nearby_label
        return nearby_label(r, lang)
    name = NAMES[lang][r["metric"]]
    if SPEC[r["metric"]][1] == "event":
        return name + " · " + TEXT[lang]["window"] % max(1, min(6, int(r["threshold"])))
    return name + (" ≥ " if r["above"] else " ≤ ") + value_text(r["metric"], r["threshold"], u, lang, True)


# ---------- data ----------
def _epochs(times, off: int):
    out = []
    for t in times or []:
        if isinstance(t, (int, float)):
            out.append(int(t))
            continue
        try:
            out.append(int(datetime.fromisoformat(t).replace(tzinfo=timezone.utc).timestamp()) - off)
        except (TypeError, ValueError):
            out.append(None)
    return out


def series_of_payload(payload) -> dict | None:
    """The hourly weather and air series of a loaded forecast, with Unix times."""
    if not payload:
        return None
    off = int(payload.get("utc_offset_seconds") or 0)
    h = payload.get("hourly") or {}
    a = (payload.get("air") or {}).get("hourly") or {}
    return {"off": off, "tz": payload.get("timezone"), "w": {**h, "time": _epochs(h.get("time"), off)},
            "a": {**a, "time": _epochs(a.get("time"), off)} if a else None}


def fetch_series(loc, model: str, need_air: bool) -> dict | None:
    """Three days of the hourly series of a place that is not on screen (RuleForecast.kt loadRuleSeries)."""
    q = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto", "timeformat": "unixtime", "forecast_days": 3,
         "hourly": ",".join(list(WEATHER_HOURLY.values()) + ["weather_code", "wind_direction_10m"])}
    if model and model != "best_match":
        q["models"] = model
    try:
        w = json.loads(cap.fetch_bytes("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q)).decode())
    except Exception:  # noqa: BLE001
        if model and model != "best_match":
            return fetch_series(loc, "best_match", need_air)
        return None
    out = {"off": int(w.get("utc_offset_seconds") or 0), "tz": w.get("timezone"), "w": w.get("hourly") or {}, "a": None}
    if need_air:
        keys = ["european_aqi", "us_aqi"] + [s[0] for s in SPECS if s[2] in ("air", "pollen") and s[0] != "aqi"]
        aq = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto", "timeformat": "unixtime",
              "forecast_days": 3, "hourly": ",".join(keys)}
        try:
            out["a"] = json.loads(cap.fetch_bytes("https://air-quality-api.open-meteo.com/v1/air-quality?"
                                                  + urllib.parse.urlencode(aq)).decode()).get("hourly")
        except Exception:  # noqa: BLE001 - air rules are skipped for this round
            out["a"] = None
    return out


def _column(series, key: str, aqi: str):
    if key in WEATHER_HOURLY:
        part, name = series.get("w"), WEATHER_HOURLY[key]
    elif key.startswith("ev_"):
        part, name = series.get("w"), "weather_code"
    else:
        part, name = series.get("a"), (("us_aqi" if aqi == "us" else "european_aqi") if key == "aqi" else key)
    if not part:
        return [], []
    return part.get("time") or [], part.get(name) or []


def _index(times, now: float) -> int:
    best = -1
    for i, t in enumerate(times):
        if t is not None and t <= now:
            best = i
    return best


def value_now(series, key: str, aqi: str, now: float):
    times, vals = _column(series, key, aqi)
    i = _index(times, now)
    if i < 0 or i >= len(vals) or not isinstance(vals[i], (int, float)):
        return None
    return float(vals[i])


# ---------- rules ----------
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


def _clock(t: float, off: int, lang: str) -> str:
    d = datetime.fromtimestamp(t + off, timezone.utc)
    return f"{TEXT[lang]['days'][d.weekday()]} {d.day}. {d.month}. {d:%H:%M}"


def loc_match(sel: str, key: str, active: bool) -> bool:
    return any((p == "active" and active) or p == key for p in (sel or "active").split(";"))


def rule_nid(r: dict, key: str) -> str:
    return "rule-" + hashlib.sha256((r["id"] + "|" + key).encode()).hexdigest()[:16]


def evaluate_place(key: str, name: str, series, rules: list[dict], u: dict, lang: str, now: float, state: dict, loc=None):
    """Notifications of the rules of one place: (to_show, ids_to_withdraw)."""
    flags = state.setdefault("flags", {})
    shown = state.setdefault("shown", {})
    show, gone = [], []
    off = series.get("off", 0)
    danger = [r for r in rules if SPEC[r["metric"]][1] == "danger"]
    if danger and loc is not None:
        # Once a day per rule from 07:00 of the place; the day announced is kept so the next runs stay quiet.
        from .nearby import check_danger
        show += check_danger(key, loc, danger, series, lang, now, state, lambda r: rule_nid(r, key))
    for r in rules:
        if SPEC[r["metric"]][1] in ("danger", "nearby"):
            continue
        spec = SPEC[r["metric"]]
        flag = r["id"] + "|" + key
        nid = rule_nid(r, key)
        was = bool(flags.get(flag))
        until = None
        if spec[1] == "event":
            codes = EVENT_CODES[r["metric"]]
            h = max(1, min(6, int(r["threshold"])))
            times, vals = _column(series, r["metric"], u["aqi"])
            i = _index(times, now)
            window = [(times[j], vals[j]) for j in range(max(i, 0), min(len(vals), max(i, 0) + h + 1)) if j < len(times)]
            hit = any(isinstance(c, (int, float)) and int(c) in codes for _t, c in window)
            if hit:
                # the end of the phenomenon: the hour after the last hour of its run
                j = next((k for k in range(max(i, 0), len(vals)) if isinstance(vals[k], (int, float)) and int(vals[k]) in codes), None)
                while j is not None and j + 1 < len(vals) and isinstance(vals[j + 1], (int, float)) and int(vals[j + 1]) in codes:
                    j += 1
                if j is not None and j < len(times) and times[j]:
                    until = times[j] + 3600
            now_on = hit
            title = NAMES[lang][r["metric"]] + " · " + TEXT[lang]["window"] % h
            body = name + " · " + TEXT[lang]["model"]
        else:
            v = value_now(series, r["metric"], u["aqi"], now)
            if v is None:
                continue
            band = max(abs(r["threshold"]) * 0.1, spec[4])
            if r["above"]:
                now_on = v > r["threshold"] - band if was else v >= r["threshold"]
                holds = lambda x: x > r["threshold"] - band
            else:
                now_on = v < r["threshold"] + band if was else v <= r["threshold"]
                holds = lambda x: x < r["threshold"] + band
            if now_on:
                times, vals = _column(series, r["metric"], u["aqi"])
                for t, x in zip(times, vals):
                    if t is not None and t > now and isinstance(x, (int, float)) and not holds(float(x)):
                        until = t
                        break
            title = rule_label(r, u, lang)
            body = name + " · " + NAMES[lang][r["metric"]] + ": " + value_text(r["metric"], v, u, lang)
        if now_on != was:
            flags[flag] = now_on
        if now_on and not was:
            if until and until > now:
                body += "\n" + TEXT[lang]["until"] % _clock(until, off, lang)
            view = "air" if spec[2] in ("air", "pollen") else "forecast"
            show.append({"id": nid, "title": title, "body": body, "level": "neutral",
                         "hazard": HAZARD.get(r["metric"], "Air" if spec[2] in ("air", "pollen") else "Generic"),
                         "end": until or now + 6 * 3600, "ref": "", "place": key, "view": view})
            shown[nid] = until or now + 6 * 3600
        elif not now_on and nid in shown:
            shown.pop(nid, None)
            gone.append(nid)
    return show, gone


def check(settings, payload, lang: str, now: float | None = None, cache: dict | None = None):
    """Rules of every place they are set for. The active place uses the payload just loaded; the others are read
    here at most every 15 minutes. Returns (to_show, ids_to_withdraw)."""
    from .config import location_sources
    from .notify import place_key, settings_of
    now = time.time() if now is None else now
    raw = getattr(settings, "notifications", None) or {}
    if not settings_of(raw)["enabled"] or not settings.locations:
        return [], []
    n = normalize(raw)
    if not n["rules"]:
        return [], []
    u = _units(settings)
    active = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
    state = _load()
    shown, gone = [], []
    last = state.setdefault("scan", {})
    for loc in settings.locations:
        key = place_key(loc)
        # The Nearby events rules have their own check (nearby.py), not tied to the forecast.
        mine = [r for r in n["rules"] if loc_match(r["loc"], key, loc is active) and SPEC[r["metric"]][1] != "nearby"]
        if not mine:
            continue
        try:
            if loc is active and payload:
                series = series_of_payload(payload)
            else:
                if now - last.get(key, 0) < 15 * 60:
                    continue
                need_air = any(SPEC[r["metric"]][2] in ("air", "pollen") for r in mine)
                series = fetch_series(loc, location_sources(settings, loc)["weatherModel"], need_air)
            if not series:
                continue
            last[key] = now
            s, g = evaluate_place(key, loc.name, series, mine, u, lang, now, state, loc)
            shown += s
            gone += g
        except Exception as exc:  # noqa: BLE001 - one place never stops the others
            print(f"[Perun Weather] rules for {loc.name}: {exc}")
    # A removed rule takes its notification with it.
    ids = {rule_nid(r, place_key(l)) for r in n["rules"] for l in settings.locations}
    for nid in [i for i in state.get("shown", {}) if i not in ids]:
        state["shown"].pop(nid, None)
        gone.append(nid)
    for nid, end in list(state.get("shown", {}).items()):
        if end <= now:
            state["shown"].pop(nid, None)
            gone.append(nid)
    _save(state)
    return shown, gone


# ---------- status value ----------
def status_text(key: str, v, u: dict, lang: str) -> str:
    """Short value for the panel icon (Notifier.statusText)."""
    if v is None:
        return "–"
    kind = SPEC[key][1]
    x, _unit, _dec = display(key, v, u)
    if kind == "temp":
        return _num(x, 0, lang) + "°"
    if kind == "percent":
        return _num(x, 0, lang) + "%"
    if kind == "plain":
        return _num(x, 1 if key == "uv" and x < 10 else 0, lang)
    if kind in ("rain", "snow"):
        return _num(x, 1, lang)
    if kind == "km":
        return _num(x, 1 if v < 10000 else 0, lang)
    return _num(x, 0, lang)


ARROWS = "↑↗→↘↓↙←↖"


def wind_arrow(direction) -> str:
    """The arrow of the direction the wind blows to (the arrow of the app turns by direction + 180°)."""
    if not isinstance(direction, (int, float)):
        return ""
    return ARROWS[int(((direction + 180) % 360 + 22.5) // 45) % 8]


def direction_now(series, now: float):
    w = series.get("w") or {}
    times, vals = w.get("time") or [], w.get("wind_direction_10m") or []
    i = _index(times, now)
    if i < 0 or i >= len(vals) or not isinstance(vals[i], (int, float)):
        return None
    return float(vals[i])


def status(settings, payload, lang: str, now: float | None = None):
    """What the panel icon shows when the status value is on, otherwise None:
    {"label": icon text (number, unit, wind arrow), "short": the number for a small icon,
     "tooltip": place · name: value, "param": the quantity (its symbol replaces the app glyph)}."""
    from .notify import place_key, settings_of
    raw = getattr(settings, "notifications", None) or {}
    n = normalize(raw)
    if not (settings_of(raw)["enabled"] and n["status"]) or not settings.locations:
        return None
    now = time.time() if now is None else now
    u = _units(settings)
    active = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
    loc = next((l for l in settings.locations if n["statusLoc"] != "active" and place_key(l) == n["statusLoc"]), active)
    if loc is active and payload:
        series = series_of_payload(payload)
    else:
        hit = _STATUS_CACHE.get(place_key(loc))
        if hit and now - hit[0] < 15 * 60:
            series = hit[1]
        else:
            from .config import location_sources
            series = fetch_series(loc, location_sources(settings, loc)["weatherModel"], SPEC[n["statusParam"]][2] != "weather")
            _STATUS_CACHE[place_key(loc)] = (now, series)
    if not series:
        return None
    key = n["statusParam"]
    v = value_now(series, key, u["aqi"], now)
    text = value_text(key, v, u, lang) if v is not None else "–"
    if v is not None and key in ("wind", "gust"):
        arrow = wind_arrow(direction_now(series, now))
        text += (" " + arrow) if arrow else ""
    return {"label": text, "short": status_text(key, v, u, lang), "param": key,
            "tooltip": loc.name + " · " + NAMES[lang][key] + ": " + text}


_STATUS_CACHE: dict = {}


# ---------- daily summaries ----------
def _condition(code, lang: str) -> str:
    c = TEXT[lang]["codes"]
    if not isinstance(code, (int, float)):
        return c[-1]
    code = int(code)
    if code == 0:
        return c[0]
    if code <= 2:
        return c[1]
    if code == 3:
        return c[3]
    if code in (45, 48):
        return c[45]
    if code >= 95:
        return c[95]
    if code in (71, 73, 75, 77, 85, 86):
        return c[71]
    if code >= 80:
        return c[80]
    if code >= 61:
        return c[61]
    if code >= 51:
        return c[51]
    return c[-1]


def fetch_days(loc, model: str):
    q = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto", "timeformat": "unixtime", "forecast_days": 3,
         "daily": "weather_code,temperature_2m_max,temperature_2m_min,rain_sum,showers_sum,precipitation_sum,snowfall_sum,"
                  "precipitation_probability_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset"}
    if model and model != "best_match":
        q["models"] = model
    try:
        return json.loads(cap.fetch_bytes("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q)).decode())
    except Exception:  # noqa: BLE001
        if model and model != "best_match":
            return fetch_days(loc, "best_match")
        return None


def summary_message(kind: str, loc, data: dict, u: dict, lang: str) -> dict | None:
    """Today's or tomorrow's summary (Notifier.postSummary)."""
    d = (data or {}).get("daily") or {}
    i = 0 if kind == "daily" else 1
    g = lambda k: (d.get(k) or [None] * 3)[i] if len(d.get(k) or []) > i else None
    if g("temperature_2m_max") is None:
        return None
    off = int(data.get("utc_offset_seconds") or 0)
    temp = lambda v: _num(display("temp", v, u)[0], 0, lang) + "°"
    liquid = (g("rain_sum") or 0) + (g("showers_sum") or 0) if (g("rain_sum") is not None or g("showers_sum") is not None) else (g("precipitation_sum") or 0)
    x, unit, dec = display("precip", liquid, u)
    rain = (_num(x, dec, lang) if liquid > 0.05 else "0") + " " + unit.replace("/h", "")
    prob = g("precipitation_probability_max")
    parts = [rain + (" · " + _num(prob, 0, lang) + " %" if isinstance(prob, (int, float)) else "")]
    if isinstance(g("wind_gusts_10m_max"), (int, float)):
        parts.append(TEXT[lang]["gusts"] % value_text("gust", g("wind_gusts_10m_max"), u, lang))
    if isinstance(g("uv_index_max"), (int, float)):
        parts.append("UV " + _num(g("uv_index_max"), 0, lang))
    foot = []
    if kind == "daily" and g("sunrise") and g("sunset"):
        hm = lambda t: datetime.fromtimestamp(int(t) + off, timezone.utc).strftime("%H:%M")
        foot.append(TEXT[lang]["sun"] % (hm(g("sunrise")), hm(g("sunset"))))
    snow = g("snowfall_sum") or 0
    if snow > 0.1:
        sx, sunit, sdec = display("snow", snow, u)
        foot.append(TEXT[lang]["snowfall"] % (_num(sx, sdec, lang) + " " + sunit.replace("/h", "")))
    title = TEXT[lang]["today" if kind == "daily" else "tomorrow"] % loc.name
    body = _condition(g("weather_code"), lang) + " · " + temp(g("temperature_2m_min")) + " / " + temp(g("temperature_2m_max"))
    body += "\n" + " · ".join(parts) + ("\n" + " · ".join(foot) if foot else "")
    code = g("weather_code") or 0
    hz = "Storm" if code >= 95 else "Snow" if code in (71, 73, 75, 77, 85, 86) else "Rain" if code >= 51 else "Generic"
    from .notify import place_key
    return {"id": "summary-" + kind, "title": title, "body": body, "level": "neutral", "hazard": hz, "end": time.time() + 12 * 3600,
            "ref": "", "place": place_key(loc), "view": "forecast", "weather": int(code)}


def due_summaries(settings, lang: str, now: float | None = None) -> list[dict]:
    """Summaries whose hour has come today and that were not sent yet. A summary is sent within two hours after its
    hour, so a computer that wakes up later does not get the morning summary in the evening."""
    from .config import location_sources
    from .notify import place_key, settings_of
    raw = getattr(settings, "notifications", None) or {}
    if not settings_of(raw)["enabled"] or not settings.locations:
        return []
    n = normalize(raw)
    now = time.time() if now is None else now
    state = _load()
    sent = state.setdefault("summaries", {})
    out = []
    active = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
    for kind in ("daily", "tomorrow"):
        if not n[kind]:
            continue
        sel = n[kind + "Loc"]
        loc = next((l for l in settings.locations if sel != "active" and place_key(l) == sel), active)
        local = datetime.now().astimezone()
        hour = n[kind + "Hour"]
        stamp = local.strftime("%Y-%m-%d")
        if sent.get(kind) == stamp or not (hour <= local.hour < hour + 2):
            continue
        data = fetch_days(loc, location_sources(settings, loc)["weatherModel"])
        m = summary_message(kind, loc, data, _units(settings), lang) if data else None
        if m:
            out.append(m)
            sent[kind] = stamp
    _save(state)
    return out


def test_summary(settings, lang: str) -> dict | None:
    """A summary shown right away from the settings, for trying out the look."""
    from .config import location_sources
    if not settings.locations:
        return None
    loc = settings.locations[min(max(settings.selected, 0), len(settings.locations) - 1)]
    data = fetch_days(loc, location_sources(settings, loc)["weatherModel"])
    return summary_message("daily", loc, data, _units(settings), lang) if data else None
