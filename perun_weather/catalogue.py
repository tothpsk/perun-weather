"""Model catalogue of the Android app 1.5.0 (LocationModelCatalogue.kt, LongEnsembleData.kt).

Presence here does not establish geographic or API availability; the source editor verifies a model for a place."""
from __future__ import annotations

import hashlib

AUTOMATIC_ENSEMBLE = "auto"
WEATHER = [["best_match","Best match"],["ecmwf_ifs","ECMWF IFS HRES"],["ecmwf_ifs025","ECMWF IFS 0.25°"],["ecmwf_aifs025_single","ECMWF AIFS Single"],["cma_grapes_global","CMA GRAPES Global"],["bom_access_global","BOM ACCESS Global"],["ncep_gfs_seamless","NCEP GFS Seamless"],["ncep_gfs_global","NCEP GFS Global"],["ncep_hrrr_conus","NCEP HRRR CONUS"],["ncep_nbm_conus","NCEP NBM CONUS"],["ncep_aigfs025","NCEP AIGFS"],["ncep_nam_conus","NCEP NAM CONUS"],["ncep_hgefs025_ensemble_mean","NCEP HGEFS Ensemble Mean"],["jma_seamless","JMA Seamless"],["jma_msm","JMA MSM"],["jma_gsm","JMA GSM"],["kma_seamless","KMA Seamless"],["kma_ldps","KMA LDPS"],["kma_gdps","KMA GDPS"],["dwd_icon_seamless","DWD ICON Seamless"],["dwd_icon_global","DWD ICON Global"],["dwd_icon_global_native","DWD ICON Global Native"],["dwd_aicon_global_native","DWD AICON Global Native"],["dwd_icon_eu","DWD ICON EU"],["dwd_icon_eu_native","DWD ICON EU Native"],["dwd_icon_d2","DWD ICON D2"],["dwd_icon_d2_native","DWD ICON D2 Native"],["dwd_icon_d2_ruc_native","DWD ICON D2 RUC Native"],["cmc_gem_seamless","CMC GEM Seamless"],["cmc_gem_gdps","CMC GEM GDPS"],["cmc_gem_rdps","CMC GEM RDPS"],["cmc_gem_hrdps","CMC GEM HRDPS"],["cmc_gem_hrdps_west","CMC GEM HRDPS West"],["meteofrance_seamless","Météo-France Seamless"],["meteofrance_arpege_world","Météo-France ARPEGE World"],["meteofrance_arpege_europe","Météo-France ARPEGE Europe"],["meteofrance_arome_france","Météo-France AROME France"],["meteofrance_arome_france_hd","Météo-France AROME France HD"],["italia_meteo_arpae_icon_2i","ItaliaMeteo ARPAE ICON 2I"],["metno_seamless","MET Norway Seamless"],["metno_nordic","MET Norway Nordic"],["knmi_harmonie_arome_europe","KNMI HARMONIE AROME Europe"],["knmi_seamless","KNMI Seamless"],["knmi_harmonie_arome_netherlands","KNMI HARMONIE AROME Netherlands"],["dmi_seamless","DMI Seamless"],["dmi_harmonie_arome_europe","DMI HARMONIE AROME Europe"],["ukmo_global_deterministic_10km","UK Met Office Global 10 km"],["ukmo_uk_deterministic_2km","UK Met Office UK 2 km"],["ukmo_seamless","UK Met Office Seamless"],["meteoswiss_icon_seamless","MeteoSwiss ICON Seamless"],["meteoswiss_icon_ch2","MeteoSwiss ICON CH2"],["meteoswiss_icon_ch1","MeteoSwiss ICON CH1"],["geosphere_seamless","GeoSphere Seamless"],["geosphere_arome_austria","GeoSphere AROME Austria"],["chmi_aladin_seamless","ČHMÚ ALADIN Seamless"],["chmi_aladin_central_europe_2km","ČHMÚ ALADIN Central Europe 2 km"],["chmi_aladin_cz_1km","ČHMÚ ALADIN CZ 1 km"]]
ENSEMBLE = [["auto","Automaticky podľa predpovedného modelu"],["dwd_icon_seamless_eps","DWD ICON Seamless EPS"],["dwd_icon_global_eps","DWD ICON Global EPS"],["dwd_icon_global_eps_native","DWD ICON Global EPS Native"],["dwd_icon_eu_eps","DWD ICON EU EPS"],["dwd_icon_eu_eps_native","DWD ICON EU EPS Native"],["dwd_icon_d2_eps","DWD ICON D2 EPS"],["dwd_icon_d2_eps_native","DWD ICON D2 EPS Native"],["ncep_gefs_seamless","NCEP GEFS Seamless"],["ncep_gefs025","NCEP GEFS 0.25°"],["ncep_gefs05","NCEP GEFS 0.5°"],["ncep_aigefs025","NCEP AIGEFS"],["ecmwf_ifs025_ensemble","ECMWF IFS Ensemble"],["ecmwf_aifs025_ensemble","ECMWF AIFS Ensemble"],["ecmwf_ifs_europe_ensemble","ECMWF IFS Europe Ensemble"],["ecmwf_aifs_europe_ensemble","ECMWF AIFS Europe Ensemble"],["ukmo_global_ensemble_20km","UK Met Office Global Ensemble 20 km"],["ukmo_uk_ensemble_2km","UK Met Office UK Ensemble 2 km"],["gem_global_ensemble","GEM Global Ensemble"],["meteoswiss_icon_ch1_ensemble","MeteoSwiss ICON CH1 Ensemble"],["meteoswiss_icon_ch2_ensemble","MeteoSwiss ICON CH2 Ensemble"],["google_weathernext2_ensemble","Google WeatherNext 2 Ensemble"]]
WEATHER_IDS = {m[0] for m in WEATHER}
ENSEMBLE_IDS = {m[0] for m in ENSEMBLE}
ALERT_SOURCE_IDS = ["local", "meteo", "libre", "kde"]
ALL_ALERT_SOURCES = "v2:local,meteo,libre,kde"
LEGACY_ALERT_SOURCES = "v2:local,meteo,kde"
NOWCAST_SOURCES = ("libre", "openmeteo")
# Android 1.7.0: the aurora and the sea data are chosen for each place: "auto" (on where the aurora can be seen, on until a load finds no sea
# within 30 km), "on" or "off".
SWITCH_VALUES = ("auto", "on", "off")


def weather_label(model_id: str) -> str:
    return next((label for i, label in WEATHER if i == model_id), model_id)


def alert_source_set(value: str) -> list[str]:
    """"v2:" plus ids; older values ("kde", "libre") meant local estimates, MeteoAlarm and that one source."""
    value = value or LEGACY_ALERT_SOURCES
    if value.startswith("v2:"):
        ids = set(value[3:].split(","))
    else:
        ids = {"local", "meteo", "libre" if value == "libre" else "kde"}
    return [i for i in ALERT_SOURCE_IDS if i in ids]


def normalize_alert_source(value: str | None) -> str:
    return "v2:" + ",".join(alert_source_set(value or LEGACY_ALERT_SOURCES))


def resolve_ensemble(weather_model: str, selection: str) -> str:
    if selection != AUTOMATIC_ENSEMBLE and selection in ENSEMBLE_IDS:
        return selection
    m = weather_model
    if m.startswith("ncep_") or m == "gfs_seamless":
        return "ncep_gefs_seamless"
    if m.startswith("dwd_icon_d2"):
        return "dwd_icon_d2_eps"
    if m.startswith("dwd_icon_eu"):
        return "dwd_icon_eu_eps"
    if m.startswith("dwd_") or m == "icon_seamless":
        return "dwd_icon_seamless_eps"
    if m.startswith("ecmwf_aifs"):
        return "ecmwf_aifs025_ensemble"
    if m.startswith("cmc_"):
        return "gem_global_ensemble"
    if m.startswith("ukmo_uk_"):
        return "ukmo_uk_ensemble_2km"
    if m.startswith("ukmo_"):
        return "ukmo_global_ensemble_20km"
    if m == "meteoswiss_icon_ch1":
        return "meteoswiss_icon_ch1_ensemble"
    if m.startswith("meteoswiss_"):
        return "meteoswiss_icon_ch2_ensemble"
    return "ecmwf_ifs025_ensemble"


def normalize_sources(raw) -> dict:
    """One entry of perun_location_preferences (LocationSourcePreferences.kt) with checked values."""
    o = raw if isinstance(raw, dict) else {}
    weather = o.get("weatherModel")
    ensemble = o.get("ensembleModel")
    nowcast = o.get("nowcastSource")
    return {
        "version": 1,
        "weatherModel": weather if weather in WEATHER_IDS else "best_match",
        "ensembleModel": ensemble if ensemble in ENSEMBLE_IDS else AUTOMATIC_ENSEMBLE,
        "alertSource": normalize_alert_source(o.get("alertSource") if isinstance(o.get("alertSource"), str) else None),
        "nowcastSource": nowcast if nowcast in NOWCAST_SOURCES else "libre",
        "aurora": o.get("aurora") if o.get("aurora") in SWITCH_VALUES else "auto",
        "marine": o.get("marine") if o.get("marine") in SWITCH_VALUES else "auto",
    }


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
