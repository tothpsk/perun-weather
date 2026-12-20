from __future__ import annotations
import json
import shutil
from dataclasses import asdict, dataclass, field
from pathlib import Path

APP_DIR = "perun-weather"
CONFIG = Path.home() / ".config" / APP_DIR
CACHE = Path.home() / ".cache" / APP_DIR

_LEGACY_CONFIG = Path.home() / ".config" / "meteogram"


def _migrate_legacy_config() -> None:
    """One-time move of settings from the former 'meteogram' directory."""
    old_file = _LEGACY_CONFIG / "settings.json"
    new_file = CONFIG / "settings.json"
    if old_file.exists() and not new_file.exists():
        try:
            CONFIG.mkdir(parents=True, exist_ok=True)
            shutil.copy2(old_file, new_file)
        except OSError:
            pass

@dataclass
class Location:
    name: str
    country: str
    latitude: float
    longitude: float
    elevation: float | None = None
    timezone: str = "auto"
    country_code: str = ""
    region: str = ""
    admin: str = ""

@dataclass
class Settings:
    locations: list[Location] = field(default_factory=lambda: [
        Location(
            name="Prešov",
            country="Slovakia",
            latitude=48.9987,
            longitude=21.2339,
            elevation=250.0,
            timezone="Europe/Bratislava",
            country_code="SK",
            region="Prešov Region",
        )
    ])
    selected: int = 0
    model: str = "best_match"
    interval: int = 3
    days: int = 5
    hours: int = 72
    units: str = "metric"
    smoothing: int = 0
    auto: bool = True
    lang: str = "en"
    marine_enabled: bool = False
    aqi_scale: str = "eu"
    radar_enabled: bool = False
    # Version 6: separate display units as in the Android app (data are always fetched in metric units).
    unit_temp: str = ""
    unit_wind: str = ""
    unit_pressure: str = ""
    unit_precip: str = ""
    # Version 6: screen choices of the front end (charts shown, custom charts, sea charts).
    ui: dict = field(default_factory=dict)
    # Version 6, settings as in the Android app.
    refresh_minutes: int = -1          # 0 = never; -1 = derive from the old `auto` switch once
    gas_unit: str = "ugm3"             # "ugm3" or "ppb" (CO in ppm)
    envelope_lower: int = 10           # ensemble envelope percentiles
    envelope_upper: int = 90
    # Version 6: notifications as in the Android app (Notifier prefs names), see notify.py.
    notifications: dict = field(default_factory=dict)
    # Version 6: keep running in the panel after the window is closed, and start after login.
    background: bool = False
    autostart: bool = False
    # Stores and keys of an Android backup that the desktop does not use; written back on export (backup.py).
    android: dict = field(default_factory=dict)
    # Sources of each place as in Android (perun_location_preferences): key location.v1.<sha256> -> entry.
    sources: dict = field(default_factory=dict)
    sources_migrated: bool = False
    # Android 1.7.0: the sea data are a choice of each place; the one switch of earlier versions moves into the places once. The last load of an
    # automatic place found a sea within 30 km (True) or none (False): location key -> bool.
    marine_migrated: bool = False
    marine_relevance: dict = field(default_factory=dict)


REFRESH_CHOICES = (0, 15, 30, 60, 120, 180, 360, 720, 1440)

UNIT_CHOICES = {
    "unit_temp": ("c", "f"),
    "unit_wind": ("kmh", "ms", "mph", "kn"),
    "unit_pressure": ("hpa", "mmhg", "inhg"),
    "unit_precip": ("mm", "in"),
}
_LEGACY_UNITS = {
    "metric": ("c", "kmh", "hpa", "mm"),
    "imperial": ("f", "mph", "inhg", "in"),
    "ms": ("c", "ms", "hpa", "mm"),
    "knots": ("c", "kn", "hpa", "mm"),
}


def _fill_units(settings: "Settings") -> None:
    """Derive the v6 display units from the old single `units` setting once."""
    legacy = _LEGACY_UNITS.get(settings.units, _LEGACY_UNITS["metric"])
    for (key, choices), default in zip(UNIT_CHOICES.items(), legacy):
        if getattr(settings, key) not in choices:
            setattr(settings, key, default)

def _fill_v6(settings: "Settings") -> None:
    """Defaults and range checks of the v6 settings (Android app 1.5.0 values)."""
    if settings.refresh_minutes not in REFRESH_CHOICES:
        settings.refresh_minutes = 360 if settings.auto else 0
    if settings.gas_unit not in ("ugm3", "ppb"):
        settings.gas_unit = "ugm3"
    if settings.aqi_scale not in ("eu", "us"):
        settings.aqi_scale = "eu"
    lo, hi = settings.envelope_lower, settings.envelope_upper
    if not (isinstance(lo, int) and isinstance(hi, int) and 0 <= lo < hi <= 100):
        settings.envelope_lower, settings.envelope_upper = 10, 90


def location_sources(settings: "Settings", location: "Location") -> dict:
    from .catalogue import location_key, normalize_sources
    return normalize_sources(settings.sources.get(location_key(location.latitude, location.longitude)))


def set_location_sources(settings: "Settings", location: "Location", entry: dict) -> None:
    from .catalogue import location_key, normalize_sources
    settings.sources[location_key(location.latitude, location.longitude)] = normalize_sources(entry)


def _migrate_sources(settings: "Settings") -> None:
    """Version 6: the one forecast model of 5.x becomes the model of every saved place."""
    if settings.sources_migrated:
        return
    from .backup import MODEL_TO_ANDROID
    from .catalogue import ALL_ALERT_SOURCES
    model = MODEL_TO_ANDROID.get(settings.model, "best_match")
    from .catalogue import location_key
    for location in settings.locations:
        known = location_key(location.latitude, location.longitude) in settings.sources
        current = location_sources(settings, location)
        if not known:
            current["weatherModel"] = model
            current["alertSource"] = ALL_ALERT_SOURCES
        set_location_sources(settings, location, current)
    settings.sources_migrated = True


def marine_on(settings: "Settings", location: "Location") -> bool:
    """The sea data of a place (marineEnabled): on, off, or automatic: on until a load finds no sea near the place."""
    from .catalogue import location_key
    mode = location_sources(settings, location).get("marine", "auto")
    if mode != "auto":
        return mode == "on"
    return settings.marine_relevance.get(location_key(location.latitude, location.longitude)) is not False


def _migrate_marine(settings: "Settings") -> None:
    """Version 6.2: the sea switch of earlier versions was one for all places; the places saved then keep it off when it was off."""
    if settings.marine_migrated:
        return
    if not settings.marine_enabled:
        for location in settings.locations:
            current = location_sources(settings, location)
            current["marine"] = "off"
            set_location_sources(settings, location, current)
    settings.marine_migrated = True


def load() -> Settings:
    _migrate_legacy_config()
    CONFIG.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    try:
        raw = json.loads((CONFIG / "settings.json").read_text(encoding="utf-8"))
        raw["locations"] = [Location(**x) for x in raw["locations"]]
        known = Settings.__dataclass_fields__
        out = Settings(**{k: v for k, v in raw.items() if k in known})
        out.selected = max(0, min(out.selected, len(out.locations) - 1))
        _fill_units(out)
        _fill_v6(out)
        _migrate_sources(out)
        _migrate_marine(out)
        return out
    except Exception:
        out = Settings()
        _fill_units(out)
        _fill_v6(out)
        _migrate_sources(out)
        _migrate_marine(out)
        return out

def save(settings: Settings) -> None:
    CONFIG.mkdir(parents=True, exist_ok=True)
    (CONFIG / "settings.json").write_text(json.dumps(asdict(settings), ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        (CONFIG / "settings.json").chmod(0o600)
    except OSError:
        pass

def cache_file(location: Location) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    return CACHE / f"forecast_{location.latitude:.4f}_{location.longitude:.4f}.json"

def load_cache(location: Location) -> dict | None:
    try:
        return json.loads(cache_file(location).read_text(encoding="utf-8"))
    except Exception:
        return None

def save_cache(location: Location, data: dict) -> None:
    cache_file(location).write_text(json.dumps(data), encoding="utf-8")
