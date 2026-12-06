from __future__ import annotations
import json
import threading
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

USER_AGENT = "PerunWeather/4.0 (+https://github.com/tothpsk/perun-weather)"
FORECAST = "https://api.open-meteo.com/v1/forecast"
ECMWF = "https://api.open-meteo.com/v1/ecmwf"
AIR = "https://air-quality-api.open-meteo.com/v1/air-quality"
MARINE = "https://marine-api.open-meteo.com/v1/marine"
GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"

WEATHER_MAX_DAYS = 16
AIR_MAX_DAYS = 7

WEATHER_VARS = "temperature_2m,apparent_temperature,uv_index,precipitation,rain,showers,snowfall,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,pressure_msl,relative_humidity_2m,dew_point_2m,visibility,is_day"
# The dedicated /v1/ecmwf endpoint does not derive uv_index (no native or
# derived UV field is documented for IFS/AIFS); requesting it there returns
# an all-null series rather than an error, so it is omitted for that
# endpoint specifically and the UV chart/chip simply shows "not available".
ECMWF_VARS = "temperature_2m,apparent_temperature,precipitation,rain,showers,snowfall,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,pressure_msl,relative_humidity_2m,dew_point_2m"
AIR_VARS = "european_aqi,us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ammonia,dust,aerosol_optical_depth,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen,european_aqi_pm2_5,european_aqi_pm10,european_aqi_nitrogen_dioxide,european_aqi_ozone,european_aqi_sulphur_dioxide,us_aqi_pm2_5,us_aqi_pm10,us_aqi_nitrogen_dioxide,us_aqi_ozone,us_aqi_sulphur_dioxide,us_aqi_carbon_monoxide"

# Models routed through the generic /v1/forecast endpoint's `models=` param.
GENERIC_MODEL_MAP = {
    "best_match": None,
    "icon_d2": "icon_d2",
    "icon_eu": "icon_eu",
    "gfs": "gfs_seamless",
    "harmonie": "dmi_seamless",
    "cma_grapes": "cma_grapes_global",
    "aigfs": "ncep_aigfs025",
    "jma_gsm": "jma_gsm",
    "icon_global": "dwd_icon_global",
    "gem_global": "cmc_gem_gdps",
    "arpege_world": "meteofrance_arpege_world",
    "ukmo_global": "ukmo_global_deterministic_10km",
    "arpege_europe": "meteofrance_arpege_europe",
    "knmi_arome_europe": "knmi_harmonie_arome_europe",
    "chmi_aladin_seamless": "chmi_aladin_seamless",
    "chmi_aladin_ce_2km": "chmi_aladin_central_europe_2km",
    "chmi_aladin_cz_1km": "chmi_aladin_cz_1km",
    "icon_seamless": "dwd_icon_seamless",
}

# Models that must be routed through the dedicated /v1/ecmwf endpoint
# instead of the generic multi-model /v1/forecast endpoint. Open-Meteo's
# generic endpoint does not correctly resolve these model IDs (it silently
# returns an all-null hourly series instead of an error), while the
# dedicated ECMWF endpoint natively supports them and auto-interpolates
# their native 3-/6-hourly data to a consistent 1-hourly series.
ECMWF_MODEL_MAP = {
    "ecmwf_ifs_hres": None,   # HRES uses models=ecmwf_ifs on /v1/forecast
    "ecmwf_ifs": "ecmwf_ifs025",
    "ecmwf_aifs": "ecmwf_aifs025_single",
}

MODEL_LABELS = {
    "best_match": "Best match (auto-blend)",
    "icon_d2": "ICON D2 (DWD, 2 km, Europe)",
    "icon_eu": "ICON EU (DWD, 7 km, Europe)",
    "ecmwf_ifs_hres": "ECMWF IFS HRES (9 km, global)",
    "ecmwf_ifs": "ECMWF IFS 0.25° (global, 3-6h native)",
    "ecmwf_aifs": "ECMWF AIFS (AI model, global, 6h native)",
    "gfs": "GFS (NOAA, global)",
    "harmonie": "DMI Seamless (HARMONIE → ECMWF, Europe)",
    "cma_grapes": "CMA GRAPES (global)",
    "aigfs": "NCEP AIGFS (AI model, global)",
    "jma_gsm": "JMA GSM (global)",
    "icon_global": "ICON Global (DWD, global)",
    "gem_global": "GEM Global (Canada, global)",
    "arpege_world": "ARPEGE World (Météo-France, global)",
    "ukmo_global": "UK Met Office Global (10 km, global)",
    "arpege_europe": "ARPEGE Europe (Météo-France, Europe)",
    "knmi_arome_europe": "HARMONIE AROME Europe (KNMI, Europe)",
    "chmi_aladin_seamless": "CHMI ALADIN Seamless (ALADIN → ECMWF, Central Europe)",
    "chmi_aladin_ce_2km": "CHMI ALADIN Central Europe (2 km)",
    "chmi_aladin_cz_1km": "CHMI ALADIN CZ (1 km, Czechia)",
    "icon_seamless": "ICON Seamless (DWD, Global + EU + D2)",
}

# UV index is not available at all via the dedicated ECMWF endpoint.
ECMWF_MODELS = set(ECMWF_MODEL_MAP.keys())


class NoModelData(RuntimeError):
    """Raised when a weather model returns no usable data for a location."""


class ApiRequestError(RuntimeError):
    """HTTP or network failure while calling an API."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


MESSAGES = {
    "en": {
        "europe_only": "{model} is only available in Europe. Switched to Best match.",
        "no_data": "{model} has no data for {place}. Switched to Best match.",
        "no_data_final": "No forecast data is available for {place}.",
        "request_failed": "Could not load data from Open-Meteo. Check your connection and try again.",
    },
    "sk": {
        "europe_only": "Model {model} je dostupný len v Európe. Prepnuté na Best match.",
        "no_data": "Model {model} nemá dáta pre lokalitu {place}. Prepnuté na Best match.",
        "no_data_final": "Pre lokalitu {place} nie sú dostupné dáta predpovede.",
        "request_failed": "Nepodarilo sa načítať dáta z Open-Meteo. Skontroluj pripojenie a skús to znova.",
    },
}


def msg(lang: str, key: str, **values) -> str:
    table = MESSAGES.get(lang) or MESSAGES["en"]
    return table[key].format(**values)


def request(url: str, parameters: dict) -> dict:
    req = Request(url + "?" + urlencode(parameters), headers={"User-Agent": USER_AGENT})
    try:
        with urlopen(req, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as e:
        raise ApiRequestError(f"API request failed: {e}", e.code)
    except Exception as e:
        raise ApiRequestError(f"API request failed: {e}")


def geocode(query: str) -> list[dict]:
    """Search for locations."""
    data = request(GEOCODE, {"name": query, "count": 8, "language": "en", "format": "json"})
    return data.get("results", [])

REVERSE_GEOCODE = "https://nominatim.openstreetmap.org/reverse"

# Nominatim usage policy: at most one request per second for the whole app, with the app's User-Agent
# (QuakePlaces.kt NominatimGate). The search of a place and the names of earthquakes share the gate.
_NOMINATIM_LOCK = threading.Lock()
_nominatim_last = 0.0


def _nominatim_wait() -> None:
    global _nominatim_last
    with _NOMINATIM_LOCK:
        wait = _nominatim_last + 1.1 - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _nominatim_last = time.monotonic()


def quake_place(lat: float, lon: float, language: str) -> dict | None:
    """Place of an earthquake (QuakePlaces.kt parsePlace): locality (empty when there is none), region from the state
    down to the county and country, in the app language; None when Nominatim has no place (open sea). Raises on a
    network or server error, so the caller does not cache it."""
    _nominatim_wait()
    data = request(REVERSE_GEOCODE, {"lat": f"{lat:.4f}", "lon": f"{lon:.4f}", "format": "jsonv2", "zoom": 10,
                                     "addressdetails": 1, "accept-language": "en" if language == "en" else "sk"})
    if data.get("error"):
        return None
    a = data.get("address") or {}
    if not isinstance(a, dict):
        return None
    text = lambda k: str(a.get(k) or "").strip()
    name = next((text(k) for k in ("city", "town", "village", "municipality", "hamlet") if text(k)), "")
    region = next((text(k) for k in ("state", "state_district", "county", "region") if text(k)), "")
    country = text("country")
    if not (name or region or country):
        return None
    return {"name": name, "region": region, "country": country}


def reverse_geocode(lat: float, lon: float) -> dict | None:
    """Return location metadata for coordinates, or None if lookup fails."""
    try:
        _nominatim_wait()
        data = request(REVERSE_GEOCODE, {
            "lat": lat,
            "lon": lon,
            "format": "jsonv2",
            "zoom": 10,
            "addressdetails": 1,
            "accept-language": "en",
        })
    except Exception as exc:
        print(f"Reverse geocoding failed: {exc}")
        return None

    if data.get("error"):
        return None

    addr = data.get("address") or {}
    name = (
        addr.get("city")
        or addr.get("town")
        or addr.get("village")
        or addr.get("municipality")
        or addr.get("hamlet")
        or data.get("name")
    )
    region = (
        addr.get("county")
        or addr.get("state_district")
        or addr.get("state")
        or ""
    )

    return {
        "name": name or f"{lat:.4f}, {lon:.4f}",
        "country": addr.get("country") or "",
        "country_code": (addr.get("country_code") or "").upper(),
        "region": region,
    }


def _days_from_hours(hours: int, max_days: int) -> int:
    days = max(1, int(hours / 24) + 1)
    return min(days, max_days)



# OPTIONAL PRECIPITATION PROBABILITY
def _request_weather_probability(endpoint: str, params: dict) -> dict:
    extra = dict(params)
    extra["hourly"] = params["hourly"] + ",precipitation_probability"
    try:
        return request(endpoint, extra)
    except ApiRequestError as exc:
        if exc.status is not None and 400 <= exc.status < 500 and exc.status != 429:
            return request(endpoint, params)
        raise


def fetch_weather(location, units: str, hours: int, model: str = "best_match") -> dict:
    """Forecast of one place with a model of the Android catalogue (catalogue.py), as ForecastScreen.kt asks for it:
    /v1/forecast with models=<id>, nothing for Best match. Data are always metric; the front end converts them."""
    params = {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "hourly": WEATHER_VARS,
        "daily": "sunrise,sunset",
        "forecast_days": WEATHER_MAX_DAYS,
        "past_days": 1,
        "timezone": location.timezone,
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
    }
    if location.elevation is not None:
        params["elevation"] = location.elevation
    if model and model != "best_match":
        params["models"] = model
    try:
        return _request_weather_probability(FORECAST, params)
    except ApiRequestError as exc:
        if model != "best_match" and exc.status is not None and 400 <= exc.status < 500 and exc.status != 429:
            raise NoModelData(str(exc)) from exc
        raise

# Quantities of the Charts screen that are completed from Best match when the chosen model leaves them empty.
FILL_VARS = [v for v in WEATHER_VARS.split(",") if v != "is_day"] + ["precipitation_probability"]


def fill_from_best_match(location, weather: dict, model: str) -> None:
    """LongForecastScreen.kt longLoad: the hours up to the last temperature that the chosen model leaves empty are
    taken from best_match. They are kept apart in weather["fill"] (only the filled hours), so that the Charts screen
    uses them and the other screens keep the model's own data."""
    if not model or model == "best_match":
        return
    h = weather.get("hourly") or {}
    times = h.get("time") or []
    temps = h.get("temperature_2m") or []
    last = max((i for i, v in enumerate(temps) if v is not None), default=-1)
    if last < 0:
        return

    def missing(key):
        col = h.get(key) or []
        return [i for i in range(last + 1) if i >= len(col) or col[i] is None]

    gaps = {k: missing(k) for k in FILL_VARS}
    gaps = {k: v for k, v in gaps.items() if v}
    if not gaps:
        return
    params = {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "hourly": ",".join(gaps),
        "forecast_days": WEATHER_MAX_DAYS,
        "past_days": 1,
        "timezone": location.timezone,
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
    }
    if location.elevation is not None:
        params["elevation"] = location.elevation
    best = request(FORECAST, params).get("hourly") or {}
    index = {t: j for j, t in enumerate(best.get("time") or [])}
    out = {}
    for key, hours in gaps.items():
        col = best.get(key) or []
        filled = [None] * len(times)
        n = 0
        for i in hours:
            j = index.get(times[i])
            if j is not None and j < len(col) and col[j] is not None:
                filled[i] = col[j]
                n += 1
        if n:
            out[key] = filled
    if out:
        weather["fill"] = {"model": "best_match", "hourly": {"time": times, **out}}


def fetch_gfs_uv(location, hours: int) -> dict:
    """Fetch only UV index from GFS Seamless for an optional fallback."""
    return request(FORECAST, {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "hourly": "uv_index",
        "forecast_days": WEATHER_MAX_DAYS,
        "past_days": 1,
        "timezone": location.timezone,
        "models": "gfs_seamless",
    })

def fetch_air_quality(location, hours: int) -> dict:
    """Fetch air quality. Matches main.py signature.

    The air-quality API caps forecast_days at 7 and does not support the
    `models` parameter used by the weather forecast endpoint.
    """
    params = {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "hourly": AIR_VARS,
        "forecast_days": AIR_MAX_DAYS,
        "past_days": 1,
        "timezone": location.timezone,
    }
    return request(AIR, params)
    
def fetch_marine(location, hours: int) -> dict:
    """Fetch optional marine series; do not mix them into weather data."""
    return request(MARINE, {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "hourly": (
            "sea_surface_temperature,sea_level_height_msl,"
            "wave_height,wave_period,wave_direction"
        ),
        "forecast_days": WEATHER_MAX_DAYS,
        "past_days": 1,
        "timezone": location.timezone,
        "cell_selection": "sea",
    })
