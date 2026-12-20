"""Backup and restore in the format of the Perun Weather Android app (1.5.0).

The Android app exports its preference stores as
    {"app": "perun-weather", "version": 1, "exported": ISO, "stores": {store: {key: {"t": type, "v": value}}}, "widgets": [...]}
with the types b (bool), i (int), l (long), f (float), s (string) and ss (string set).

The desktop app reads the keys that have a meaning on a PC and keeps every other store and key unchanged, so that a
file can go from Android to the desktop and back without losing anything. Its own settings without an Android
counterpart (language, refresh interval, radar switch) are written to the store "perun_desktop", which the Android
app restores as an unused store and exports again.
"""
from __future__ import annotations

import copy
import json
from datetime import datetime, timezone

from .catalogue import location_key, normalize_sources
from .config import REFRESH_CHOICES, UNIT_CHOICES, Location, Settings

BACKUP_VERSION = 1
SKIP_STORES = {"perun_widget_alerts", "perun_model_availability", "perun_current_location", "perun_widget_restore",
               # The cache of earthquake place names (QuakePlaces.kt), not a setting.
               "perun_quake_places"}
SKIP_WORDS = ("apikey", "api_key", "token", "secret", "password")
# What the notifications already announced (warnings, earthquakes, fires) and per rule and place "rule_<id>_<place>" (a rule
# holds now), "rule_<id>_nbl_<place>" (storm announced), "rule_<id>_nbd_<place>" (day of fire danger announced) is bookkeeping
# of one device: restored on another it would keep quiet what was never shown there (Android 1.6.1).
SKIP_KEYS = {"perun_background": {"lastAttempt", "lastSuccess", "lastSkipReason"},
             "perun_notifications": {"sentAlerts", "nearbyQuakes", "nearbyFires"}}
SKIP_PREFIXES = {"perun_notifications": ("rule_",)}

# Desktop model ids and the ids of the Android model catalogue (LocationModelCatalogue.kt).
MODEL_TO_ANDROID = {
    "best_match": "best_match",
    "ecmwf_ifs_hres": "ecmwf_ifs",
    "ecmwf_ifs": "ecmwf_ifs025",
    "ecmwf_aifs": "ecmwf_aifs025_single",
    "gfs": "ncep_gfs_seamless",
    "aigfs": "ncep_aigfs025",
    "jma_gsm": "jma_gsm",
    "icon_seamless": "dwd_icon_seamless",
    "icon_global": "dwd_icon_global",
    "gem_global": "cmc_gem_gdps",
    "arpege_world": "meteofrance_arpege_world",
    "ukmo_global": "ukmo_global_deterministic_10km",
    "cma_grapes": "cma_grapes_global",
    "icon_eu": "dwd_icon_eu",
    "icon_d2": "dwd_icon_d2",
    "arpege_europe": "meteofrance_arpege_europe",
    "knmi_arome_europe": "knmi_harmonie_arome_europe",
    "harmonie": "dmi_seamless",
    "chmi_aladin_seamless": "chmi_aladin_seamless",
    "chmi_aladin_ce_2km": "chmi_aladin_central_europe_2km",
    "chmi_aladin_cz_1km": "chmi_aladin_cz_1km",
}
MODEL_FROM_ANDROID = {v: k for k, v in MODEL_TO_ANDROID.items()}
MODEL_FROM_ANDROID.update({"gfs_seamless": "gfs", "icon_seamless": "icon_seamless"})

TEMP = {"c": "Celsius", "f": "Fahrenheit"}
WIND = {"kmh": "KilometresPerHour", "ms": "MetresPerSecond", "mph": "MilesPerHour", "kn": "Knots"}
PRESSURE = {"hpa": "Hectopascals", "mmhg": "MillimetresMercury", "inhg": "InchesMercury"}
PRECIP = {"mm": "Metric", "in": "Imperial"}
UNIT_MAPS = {"unit_temp": ("temperatureUnit", TEMP), "unit_wind": ("windUnit", WIND),
             "unit_pressure": ("pressureUnit", PRESSURE), "unit_precip": ("precipitationUnit", PRECIP)}

# Android EventsPrefs: Radii, MinMagnitudes, PeriodsDays.
EVENT_RADII = (100, 300, 500, 1000, 2000)
EVENT_MAGNITUDES = (2.0, 2.5, 3.0, 3.5, 4.0, 5.0)
EVENT_DAYS = (1, 3, 7)
EVENT_LIGHTNING_MINUTES = (15, 30, 60, 120)
EVENT_FIRE_DAYS = (1, 3, 7)
EVENT_TYPE_KEYS = ("showEarthquakes", "showLightning", "showFires", "showDisasters")
EVENT_SORTS = ("newest", "nearest", "strength", "az")
EVENT_ORDER_FLAGS = ("eventsGroup", "eventsReversed")
# GDACS disasters (Android 1.7.0 GdacsSettings): the period, the types, the minimum levels, the cyclone category, ongoing floods, the track.
GDACS_DAYS = (3, 7, 14)
GDACS_BOOLS = ("gdacsVolcano", "gdacsFlood", "gdacsCyclone", "gdacsFloodCurrent", "gdacsCycloneTrack")
GDACS_INTS = (("gdacsVolcanoLevel", 2), ("gdacsFloodLevel", 2), ("gdacsCycloneLevel", 2), ("gdacsCycloneCategory", 5))
WEATHER_TILES = ["precipitation", "wind", "cloud", "uv", "humidity", "pressure", "visibility", "sun", "moon", "air", "pollen", "fire_danger", "aurora"]
MARINE_TILES = ["sea_surface_temperature", "sea_level_height_msl", "wave_height", "wave_period"]
CHARTS = ["Temp", "Rain", "Wind", "Cloud", "Uv", "Humidity", "Visibility", "Pressure"]
SEA_METRICS = ["Temperature", "Level", "Waves", "Period"]
DEFAULT_ALERTS = "v2:local,meteo,kde"


class BackupError(ValueError):
    pass


# ---------- typed values ----------
def _typed(value):
    if isinstance(value, bool):
        return {"t": "b", "v": value}
    if isinstance(value, int):
        return {"t": "i", "v": value}
    if isinstance(value, float):
        return {"t": "f", "v": value}
    if isinstance(value, str):
        return {"t": "s", "v": value}
    if isinstance(value, (set, list, tuple)):
        return {"t": "ss", "v": sorted(str(x) for x in value)}
    raise TypeError(value)


def _value(entry):
    if not isinstance(entry, dict):
        return None
    t, v = entry.get("t"), entry.get("v")
    if t == "b" and isinstance(v, bool):
        return v
    if t in ("i", "l") and isinstance(v, int) and not isinstance(v, bool):
        return v
    if t == "f" and isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    if t == "s" and isinstance(v, str):
        return v
    if t == "ss" and isinstance(v, list):
        return [str(x) for x in v]
    return None


def _keeps(store: str, key: str) -> bool:
    return (store.startswith("perun_") and store not in SKIP_STORES and key not in SKIP_KEYS.get(store, ())
            and not key.startswith(SKIP_PREFIXES.get(store, ())) and not any(w in key.lower() for w in SKIP_WORDS))


# ---------- reading a file ----------
def parse(raw: str) -> dict:
    try:
        root = json.loads(raw)
    except ValueError as exc:
        raise BackupError("not JSON") from exc
    if not isinstance(root, dict) or root.get("app") != "perun-weather":
        raise BackupError("not a Perun Weather backup")
    version = root.get("version")
    if not isinstance(version, int) or not 1 <= version <= BACKUP_VERSION:
        raise BackupError("unsupported backup version")
    stores = root.get("stores")
    if not isinstance(stores, dict):
        raise BackupError("no stores")
    clean = {}
    for name, keys in stores.items():
        if not isinstance(name, str) or not name.startswith("perun_") or name in SKIP_STORES or not isinstance(keys, dict):
            continue
        clean[name] = {k: copy.deepcopy(e) for k, e in keys.items() if isinstance(k, str) and _keeps(name, k) and _value(e) is not None}
    widgets = root.get("widgets") if isinstance(root.get("widgets"), list) else []
    return {"exported": str(root.get("exported") or ""), "stores": clean, "widgets": widgets}


def preview(backup: dict) -> dict:
    return {"exported": backup["exported"], "stores": {k: len(v) for k, v in backup["stores"].items()},
            "widgets": len(backup["widgets"])}


# ---------- export ----------
def _locations(settings: Settings, extra: dict) -> tuple[list, int]:
    out = []
    for loc in settings.locations:
        o = {"name": loc.name, "country": loc.country, "latitude": loc.latitude, "longitude": loc.longitude}
        if loc.elevation is not None:
            o["elevation"] = loc.elevation
        o.update({"timezone": loc.timezone or "auto", "countryCode": loc.country_code, "region": loc.region,
                  "admin": loc.admin, "admin3": ""})
        out.append(o)
    selected = settings.selected
    # The Current location of Android has no counterpart on a PC; it is kept at its place in the list.
    current = extra.get("_current_location")
    if isinstance(current, dict) and isinstance(current.get("entry"), dict):
        at = max(0, min(int(current.get("index", 0)), len(out)))
        out.insert(at, current["entry"])
        if selected >= at:
            selected += 1
    return out, selected


def export(settings: Settings) -> str:
    extra = settings.android or {}
    stores = {s: {k: e for k, e in keys.items() if _keeps(s, k)}
              for s, keys in copy.deepcopy(extra.get("stores") or {}).items() if isinstance(keys, dict)}
    ui = settings.ui or {}

    def put(store, key, value):
        stores.setdefault(store, {})[key] = _typed(value)

    locations, selected = _locations(settings, extra)
    put("perun_locations", "locations", json.dumps(locations, ensure_ascii=False))
    put("perun_locations", "selected", selected)

    for key, (android_key, mapping) in UNIT_MAPS.items():
        put("perun_forecast", android_key, mapping.get(getattr(settings, key), next(iter(mapping.values()))))
    selected_sources = (normalize_sources(settings.sources.get(location_key(settings.locations[settings.selected].latitude,
                        settings.locations[settings.selected].longitude))) if settings.locations else normalize_sources({}))
    put("perun_forecast", "model", selected_sources["weatherModel"])
    tiles = ui.get("tiles")
    old_tiles = _value(stores.get("perun_forecast", {}).get("visibleOverviewTiles2")) or ["alerts"]
    if isinstance(tiles, list):
        put("perun_forecast", "visibleOverviewTiles2", [t for t in tiles if t in WEATHER_TILES] + (["alerts"] if "alerts" in old_tiles else []))
    else:
        stores.get("perun_forecast", {}).pop("visibleOverviewTiles2", None)
    # Android TilesMigratedKey: set once the fire danger tile was added to a chosen tile list.
    if ui.get("overviewTilesFireDanger"):
        put("perun_forecast", "overviewTilesFireDanger", True)
    if isinstance(ui.get("marineTiles"), list):
        put("perun_forecast", "marineOverviewTiles", [t for t in ui["marineTiles"] if t in MARINE_TILES])
    else:
        stores.get("perun_forecast", {}).pop("marineOverviewTiles", None)
    if isinstance(ui.get("tileOrder"), list):
        put("perun_forecast", "overviewTileOrder", json.dumps(ui["tileOrder"]))
    else:
        stores.get("perun_forecast", {}).pop("overviewTileOrder", None)

    put("perun_marine", "enabled", bool(settings.marine_enabled))
    # Android 1.7.0: the sea data are a choice of each place (perun_location_preferences, "marine").
    put("perun_marine", "perLocationV1", True)
    if isinstance(ui.get("sea"), list):
        put("perun_marine", "visibleMetrics", [m for m in ui["sea"] if m in SEA_METRICS])
    if isinstance(ui.get("seaCustom"), list):
        put("perun_marine", "customGraphsV1", json.dumps(ui["seaCustom"], ensure_ascii=False))

    put("perun_long_forecast", "envelopeLower", settings.envelope_lower)
    put("perun_long_forecast", "envelopeUpper", settings.envelope_upper)
    if isinstance(ui.get("charts"), list):
        put("perun_long_forecast", "enabledModes", [c for c in ui["charts"] if c in CHARTS])
    if isinstance(ui.get("custom"), list):
        put("perun_long_forecast", "customGraphsV1", json.dumps(ui["custom"], ensure_ascii=False))

    put("perun_air_detail", "scale", "UnitedStates" if settings.aqi_scale == "us" else "European")
    put("perun_air_detail", "gasUnit", "Ppb" if settings.gas_unit == "ppb" else "Micrograms")

    # Nearby events (Android EventsPrefs, store perun_events): area, earthquake filter and the remembered Alerts tab.
    events = ui.get("events") if isinstance(ui.get("events"), dict) else {}
    if events.get("radius_km") in EVENT_RADII:
        put("perun_events", "radius_km", int(events["radius_km"]))
    if isinstance(events.get("min_magnitude"), (int, float)) and not isinstance(events.get("min_magnitude"), bool) \
            and any(abs(events["min_magnitude"] - m) < 1e-6 for m in EVENT_MAGNITUDES):
        put("perun_events", "min_magnitude", float(events["min_magnitude"]))
    if events.get("days") in EVENT_DAYS:
        put("perun_events", "days", int(events["days"]))
    if events.get("alertsTab") in (0, 1):
        put("perun_events", "alertsTab", int(events["alertsTab"]))
    # Order of the Nearby events list (Android 1.6.1 EventSort.kt: eventsSort, eventsGroup, eventsReversed).
    if events.get("eventsSort") in EVENT_SORTS:
        put("perun_events", "eventsSort", events["eventsSort"])
    for key in EVENT_ORDER_FLAGS:
        if isinstance(events.get(key), bool):
            put("perun_events", key, events[key])
    if events.get("gdacsDays") in GDACS_DAYS and not isinstance(events.get("gdacsDays"), bool):
        put("perun_events", "gdacsDays", int(events["gdacsDays"]))
    for key in GDACS_BOOLS:
        if isinstance(events.get(key), bool):
            put("perun_events", key, events[key])
    for key, top in GDACS_INTS:
        if isinstance(events.get(key), int) and not isinstance(events.get(key), bool) and 0 <= events[key] <= top:
            put("perun_events", key, int(events[key]))
    # Lightning period and the types shown on the Nearby events tab (Lightning.kt: lightningMinutes, show*).
    if events.get("lightningMinutes") in EVENT_LIGHTNING_MINUTES and not isinstance(events.get("lightningMinutes"), bool):
        put("perun_events", "lightningMinutes", int(events["lightningMinutes"]))
    for key in EVENT_TYPE_KEYS:
        if isinstance(events.get(key), bool):
            put("perun_events", key, events[key])
    # Fire period and the low-confidence filter (Fires.kt: fireDays, fireHideLow).
    if events.get("fireDays") in EVENT_FIRE_DAYS and not isinstance(events.get("fireDays"), bool):
        put("perun_events", "fireDays", int(events["fireDays"]))
    if isinstance(events.get("fireHideLow"), bool):
        put("perun_events", "fireHideLow", events["fireHideLow"])

    # Sources of each place (perun_location_preferences): the same entries as in Android, kept 1:1. Entries of places
    # that are not on the desktop (the Current location of the phone) stay as they came.
    prefs = stores.setdefault("perun_location_preferences", {})
    for key, entry in (settings.sources or {}).items():
        if isinstance(key, str) and key.startswith("location."):
            prefs[key] = _typed(json.dumps(normalize_sources(entry), separators=(",", ":")))

    # Notifications: the alert, rule, summary and status bar keys of Notifier prefs; the others (the ongoing current
    # weather) stay as they came.
    if settings.notifications:
        from .notify import settings_of
        n = settings_of(settings.notifications)
        for k in ("enabled", "alerts", "alertLevel", "alertScope"):
            put("perun_notifications", k, n[k])
        put("perun_notifications", "alertLocations", n["alertLocations"])
        put("perun_notifications", "rules", json.dumps(n["rules"], separators=(",", ":")))
        for k in ("daily", "dailyHour", "tomorrow", "tomorrowHour", "status", "statusParam", "statusLoc", "dailyLoc", "tomorrowLoc", "aurora"):
            put("perun_notifications", k, n[k])

    put("perun_desktop", "lang", settings.lang)
    put("perun_desktop", "refreshMinutes", settings.refresh_minutes if settings.refresh_minutes in REFRESH_CHOICES else 360)
    put("perun_desktop", "radarEnabled", bool(settings.radar_enabled))
    if isinstance(ui.get("seaHide"), list):
        put("perun_desktop", "seaHide", ui["seaHide"])

    root = {"app": "perun-weather", "version": BACKUP_VERSION,
            "exported": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
            "stores": {k: v for k, v in sorted(stores.items()) if v}, "widgets": extra.get("widgets") or []}
    return json.dumps(root, ensure_ascii=False, indent=2)


# ---------- import ----------
def _json_list(text):
    try:
        value = json.loads(text) if isinstance(text, str) else None
    except ValueError:
        return None
    return value if isinstance(value, list) else None


def apply(settings: Settings, backup: dict, replace: bool) -> None:
    """Applies a parsed backup. Replace: the backup wins and what it lacks returns to the defaults; merge: only the
    keys present in the backup change."""
    stores = backup["stores"]
    old = settings.android or {}
    kept = copy.deepcopy(old.get("stores") or {}) if not replace else {}
    for name, keys in stores.items():
        if replace:
            kept[name] = copy.deepcopy(keys)
        else:
            kept.setdefault(name, {}).update(copy.deepcopy(keys))
    if replace:
        fresh = Settings()
        for field in ("unit_temp", "unit_wind", "unit_pressure", "unit_precip", "aqi_scale", "gas_unit",
                      "envelope_lower", "envelope_upper", "marine_enabled", "model"):
            setattr(settings, field, getattr(fresh, field))
        settings.ui = {}

    def get(store, key):
        return _value(stores.get(store, {}).get(key))

    extra = {"stores": kept, "widgets": backup["widgets"] or (old.get("widgets") if not replace else []) or []}

    raw = get("perun_locations", "locations")
    entries = _json_list(raw)
    if entries is not None:
        locations, current, selected_android = [], None, get("perun_locations", "selected") or 0
        for index, o in enumerate(entries):
            if not isinstance(o, dict):
                continue
            if o.get("current"):
                current = {"index": index, "entry": o}
                continue
            try:
                lat, lon = float(o["latitude"]), float(o["longitude"])
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    continue
                locations.append(Location(
                    name=str(o.get("name") or "")[:120] or f"{lat:.4f}, {lon:.4f}", country=str(o.get("country") or ""),
                    latitude=lat, longitude=lon,
                    elevation=float(o["elevation"]) if isinstance(o.get("elevation"), (int, float)) else None,
                    timezone=str(o.get("timezone") or "auto"), country_code=str(o.get("countryCode") or ""),
                    region=str(o.get("region") or ""), admin=str(o.get("admin") or "")))
            except (KeyError, TypeError, ValueError):
                continue
        if locations:
            settings.locations = locations
            shift = 1 if current and current["index"] < selected_android else 0
            settings.selected = max(0, min(int(selected_android) - shift, len(locations) - 1))
        if current:
            extra["_current_location"] = current

    for key, (android_key, mapping) in UNIT_MAPS.items():
        value = get("perun_forecast", android_key)
        reverse = {v: k for k, v in mapping.items()}
        if value in reverse and reverse[value] in UNIT_CHOICES[key]:
            setattr(settings, key, reverse[value])

    ui = dict(settings.ui or {})
    tiles = get("perun_forecast", "visibleOverviewTiles2")
    if tiles is not None:
        ui["tiles"] = [t for t in WEATHER_TILES if t in tiles]
        # Without the flag (a backup from before 1.6.0) the UI adds the fire danger tile once, as Android does.
        ui["overviewTilesFireDanger"] = get("perun_forecast", "overviewTilesFireDanger") is True
    marine_tiles = get("perun_forecast", "marineOverviewTiles")
    if marine_tiles is not None:
        ui["marineTiles"] = [t for t in MARINE_TILES if t in marine_tiles]
    order = _json_list(get("perun_forecast", "overviewTileOrder"))
    if order is not None:
        ui["tileOrder"] = [str(x) for x in order][:40]

    enabled = get("perun_marine", "enabled")
    if isinstance(enabled, bool):
        settings.marine_enabled = enabled
    metrics = get("perun_marine", "visibleMetrics")
    if metrics is not None:
        ui["sea"] = [m for m in SEA_METRICS if m in metrics]
    sea_custom = _json_list(get("perun_marine", "customGraphsV1"))
    if sea_custom is not None:
        ui["seaCustom"] = sea_custom[:3]

    lo, hi = get("perun_long_forecast", "envelopeLower"), get("perun_long_forecast", "envelopeUpper")
    if isinstance(lo, int) and isinstance(hi, int) and 0 <= lo < hi <= 100:
        settings.envelope_lower, settings.envelope_upper = lo, hi
    modes = get("perun_long_forecast", "enabledModes")
    if modes is not None:
        ui["charts"] = [c for c in CHARTS if c in modes]
    custom = _json_list(get("perun_long_forecast", "customGraphsV1"))
    if custom is not None:
        ui["custom"] = custom[:3]

    scale = get("perun_air_detail", "scale")
    if scale in ("European", "UnitedStates"):
        settings.aqi_scale = "us" if scale == "UnitedStates" else "eu"
    gas = get("perun_air_detail", "gasUnit")
    if gas in ("Micrograms", "Ppb"):
        settings.gas_unit = "ppb" if gas == "Ppb" else "ugm3"

    events = dict(ui.get("events") or {}) if isinstance(ui.get("events"), dict) else {}
    radius, magnitude, days, tab = (get("perun_events", k) for k in ("radius_km", "min_magnitude", "days", "alertsTab"))
    if isinstance(radius, int) and not isinstance(radius, bool) and radius in EVENT_RADII:
        events["radius_km"] = radius
    if isinstance(magnitude, (int, float)) and not isinstance(magnitude, bool):
        near = [m for m in EVENT_MAGNITUDES if abs(m - magnitude) < 1e-6]
        if near:
            events["min_magnitude"] = near[0]
    if isinstance(days, int) and not isinstance(days, bool) and days in EVENT_DAYS:
        events["days"] = days
    if tab in (0, 1) and not isinstance(tab, bool):
        events["alertsTab"] = tab
    minutes = get("perun_events", "lightningMinutes")
    if isinstance(minutes, int) and not isinstance(minutes, bool) and minutes in EVENT_LIGHTNING_MINUTES:
        events["lightningMinutes"] = minutes
    for key in EVENT_TYPE_KEYS:
        if isinstance(get("perun_events", key), bool):
            events[key] = get("perun_events", key)
    fire_days = get("perun_events", "fireDays")
    if isinstance(fire_days, int) and not isinstance(fire_days, bool) and fire_days in EVENT_FIRE_DAYS:
        events["fireDays"] = fire_days
    if isinstance(get("perun_events", "fireHideLow"), bool):
        events["fireHideLow"] = get("perun_events", "fireHideLow")
    if get("perun_events", "eventsSort") in EVENT_SORTS:
        events["eventsSort"] = get("perun_events", "eventsSort")
    for key in EVENT_ORDER_FLAGS:
        if isinstance(get("perun_events", key), bool):
            events[key] = get("perun_events", key)
    gdays = get("perun_events", "gdacsDays")
    if isinstance(gdays, int) and not isinstance(gdays, bool) and gdays in GDACS_DAYS:
        events["gdacsDays"] = gdays
    for key in GDACS_BOOLS:
        if isinstance(get("perun_events", key), bool):
            events[key] = get("perun_events", key)
    for key, top in GDACS_INTS:
        value = get("perun_events", key)
        if isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= top:
            events[key] = value
    if events:
        ui["events"] = events

    # Sources of each place, 1:1 with Android.
    if replace:
        settings.sources = {}
    for key, entry in stores.get("perun_location_preferences", {}).items():
        raw_entry = _value(entry)
        if not key.startswith("location.v1.") or not isinstance(raw_entry, str):
            continue
        try:
            settings.sources[key] = normalize_sources(json.loads(raw_entry))
        except ValueError:
            continue
    legacy = get("perun_forecast", "model")
    for loc in settings.locations:
        key = location_key(loc.latitude, loc.longitude)
        if key not in settings.sources:
            settings.sources[key] = normalize_sources({"weatherModel": legacy,
                                                       "alertSource": get("perun_forecast", "alertSourceDefault")})
    # Android 1.7.0 (LocationSourceStore): a backup from before the sea data were chosen for each place keeps them off in its places when its
    # one switch was off; one with the flag has the choice in the entries of the places.
    if stores.get("perun_marine") is not None and get("perun_marine", "perLocationV1") is not True \
            and get("perun_marine", "enabled") is not True:
        for loc in settings.locations:
            key = location_key(loc.latitude, loc.longitude)
            entry = normalize_sources(settings.sources.get(key))
            entry["marine"] = "off"
            settings.sources[key] = entry
    settings.marine_migrated = True
    settings.sources_migrated = True

    note = {k: get("perun_notifications", k) for k in ("enabled", "alerts", "alertLevel", "alertScope", "alertLocations", "rules",
                                                      "daily", "dailyHour", "tomorrow", "tomorrowHour", "status",
                                                      "statusParam", "statusLoc", "dailyLoc", "tomorrowLoc", "aurora")}
    note = {k: v for k, v in note.items() if v is not None}
    if note or replace:
        from .notify import settings_of
        settings.notifications = settings_of({**({} if replace else (settings.notifications or {})), **note})

    lang = get("perun_desktop", "lang")
    if lang in ("sk", "en"):
        settings.lang = lang
    minutes = get("perun_desktop", "refreshMinutes")
    if minutes in REFRESH_CHOICES:
        settings.refresh_minutes = minutes
        settings.auto = minutes > 0
    radar = get("perun_desktop", "radarEnabled")
    if isinstance(radar, bool):
        settings.radar_enabled = radar
    sea_hide = get("perun_desktop", "seaHide")
    if sea_hide is not None:
        ui["seaHide"] = [x for x in sea_hide if x in ("max", "min")]

    settings.ui = ui
    settings.android = extra
