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
import hashlib
import json
from datetime import datetime, timezone

from .config import REFRESH_CHOICES, UNIT_CHOICES, Location, Settings

BACKUP_VERSION = 1
SKIP_STORES = {"perun_widget_alerts", "perun_model_availability", "perun_current_location", "perun_widget_restore"}
SKIP_WORDS = ("apikey", "api_key", "token", "secret", "password")
SKIP_KEYS = {"perun_background": {"lastAttempt", "lastSuccess", "lastSkipReason"}, "perun_notifications": {"sentAlerts"}}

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

WEATHER_TILES = ["precipitation", "wind", "cloud", "uv", "humidity", "pressure", "visibility", "sun", "moon", "air", "pollen"]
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
            and not any(w in key.lower() for w in SKIP_WORDS))


# ---------- location key of perun_location_preferences (LocationSourcePreferences.kt) ----------
def _kotlin_double(x: float) -> str:
    """Double.toString of the JVM: shortest digits, plain between 10^-3 and 10^7 (17.0, 48.1486), else 1.0E-4."""
    from decimal import Decimal
    x = float(x)
    if x == 0.0:
        return "0.0"
    if 1e-3 <= abs(x) < 1e7:
        text = repr(x)
        if "e" in text or "E" in text:
            text = format(Decimal(text), "f")
        return text if "." in text else text + ".0"
    sign, digits, exponent = Decimal(repr(x)).normalize().as_tuple()
    d = "".join(map(str, digits))
    exp10 = len(d) - 1 + exponent
    mantissa = d[0] + "." + (d[1:] or "0")
    return ("-" if sign else "") + f"{mantissa}E{exp10}"


def location_key(latitude: float, longitude: float) -> str:
    lat = 0.0 if latitude == 0.0 else float(latitude)
    lon = 0.0 if longitude == 0.0 else float(longitude)
    raw = f"{_kotlin_double(lat)},{_kotlin_double(lon)}".encode("utf-8")
    return "location.v1." + hashlib.sha256(raw).hexdigest()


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
    stores = copy.deepcopy(extra.get("stores") or {})
    ui = settings.ui or {}

    def put(store, key, value):
        stores.setdefault(store, {})[key] = _typed(value)

    locations, selected = _locations(settings, extra)
    put("perun_locations", "locations", json.dumps(locations, ensure_ascii=False))
    put("perun_locations", "selected", selected)

    for key, (android_key, mapping) in UNIT_MAPS.items():
        put("perun_forecast", android_key, mapping.get(getattr(settings, key), next(iter(mapping.values()))))
    android_model = MODEL_TO_ANDROID.get(settings.model, "best_match")
    put("perun_forecast", "model", android_model)
    tiles = ui.get("tiles")
    old_tiles = _value(stores.get("perun_forecast", {}).get("visibleOverviewTiles2")) or ["alerts"]
    if isinstance(tiles, list):
        put("perun_forecast", "visibleOverviewTiles2", [t for t in tiles if t in WEATHER_TILES] + (["alerts"] if "alerts" in old_tiles else []))
    else:
        stores.get("perun_forecast", {}).pop("visibleOverviewTiles2", None)
    if isinstance(ui.get("marineTiles"), list):
        put("perun_forecast", "marineOverviewTiles", [t for t in ui["marineTiles"] if t in MARINE_TILES])
    else:
        stores.get("perun_forecast", {}).pop("marineOverviewTiles", None)
    if isinstance(ui.get("tileOrder"), list):
        put("perun_forecast", "overviewTileOrder", json.dumps(ui["tileOrder"]))
    else:
        stores.get("perun_forecast", {}).pop("overviewTileOrder", None)

    put("perun_marine", "enabled", bool(settings.marine_enabled))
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

    # One forecast model on the desktop, one per place on Android: the places get the desktop model only after it was
    # changed here, so the choices made on the phone survive a trip through the desktop.
    if settings.model != extra.get("_imported_model"):
        prefs = stores.setdefault("perun_location_preferences", {})
        default_alerts = _value(stores.get("perun_forecast", {}).get("alertSourceDefault")) or DEFAULT_ALERTS
        for loc in settings.locations:
            key = location_key(loc.latitude, loc.longitude)
            if key not in prefs and android_model == "best_match":
                continue  # Android uses its own defaults (best match, its alert sources) for a place without an entry
            try:
                entry = json.loads(_value(prefs.get(key)) or "{}")
            except ValueError:
                entry = {}
            if not isinstance(entry, dict):
                entry = {}
            entry.setdefault("version", 1)
            entry["weatherModel"] = android_model
            entry.setdefault("ensembleModel", "auto")
            entry.setdefault("alertSource", default_alerts)
            entry.setdefault("nowcastSource", "libre")
            prefs[key] = _typed(json.dumps(entry))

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

    # The model of the selected place (Android keeps one per place), otherwise the old global one.
    model = None
    if settings.locations:
        loc = settings.locations[settings.selected]
        try:
            entry = json.loads(get("perun_location_preferences", location_key(loc.latitude, loc.longitude)) or "{}")
            model = entry.get("weatherModel") if isinstance(entry, dict) else None
        except ValueError:
            model = None
    model = model or get("perun_forecast", "model")
    if isinstance(model, str) and model in MODEL_FROM_ANDROID:
        settings.model = MODEL_FROM_ANDROID[model]
    elif model:
        settings.model = "best_match"
    extra["_imported_model"] = settings.model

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
