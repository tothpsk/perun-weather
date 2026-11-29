"""Current weather and official warnings of every saved place for the list of locations, as in Android
(LocationsSheet.kt: the symbol and the temperature of each place, LocationAlertMark.kt: its official warnings,
without the local estimates). Results are kept for ten minutes so the list does not load the network on
every refresh."""
from __future__ import annotations

import json
import time
import urllib.parse

from . import cap
from .catalogue import alert_source_set

KEEP = 10 * 60
_CACHE: dict[str, tuple[float, dict]] = {}


def place_key(loc) -> str:
    return "%.4f,%.4f" % (loc.latitude, loc.longitude)


def _current(loc, model: str):
    q = {"latitude": loc.latitude, "longitude": loc.longitude, "timezone": "auto",
         "current": "temperature_2m,weather_code,is_day"}
    if model and model != "best_match":
        q["models"] = model
    try:
        j = json.loads(cap.fetch_bytes("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q), 15).decode())
        c = j.get("current") or {}
        if c.get("temperature_2m") is None:
            raise ValueError("no data")
        return {"t": c.get("temperature_2m"), "code": c.get("weather_code"), "day": c.get("is_day") == 1}
    except Exception:  # noqa: BLE001 - a model without data falls back to best_match
        if model and model != "best_match":
            return _current(loc, "best_match")
        return None


def _alerts(loc, alert_source: str):
    ids = set(alert_source_set(alert_source)) - {"local"}
    if not ids:
        return []
    try:
        data = cap.fetch_unified(loc, "v2:" + ",".join(sorted(ids)))
    except Exception:  # noqa: BLE001 - a failed source gives no mark, as on the Now screen
        return []
    return [{"hazards": a["hazards"], "level": a["level"], "start": a["start"], "end": a["end"], "refs": a["refs"]}
            for a in data.get("alerts", [])]


def summaries(settings, force: bool = False) -> list[dict]:
    from .config import location_sources
    now = time.time()
    out = []
    for loc in settings.locations:
        key = place_key(loc)
        src = location_sources(settings, loc)
        sig = key + "|" + src["weatherModel"] + "|" + src["alertSource"]
        hit = _CACHE.get(sig)
        if hit and not force and now - hit[0] < KEEP:
            out.append(hit[1])
            continue
        item = {"key": key, "current": _current(loc, src["weatherModel"]), "alerts": _alerts(loc, src["alertSource"])}
        _CACHE[sig] = (now, item)
        out.append(item)
    return out
