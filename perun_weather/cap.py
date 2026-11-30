"""Official weather warnings as in Perun Weather for Android 1.5.0.

An independent port of the Android modules CapParser.kt, CapCache.kt, AlertModel.kt, AlertHazards.kt,
AlertIdentity.kt, MeteoAlarmAreas.kt, AlertSources.kt and OverviewAlerts.kt. Sources per place:
MeteoAlarm (Europe, matched by the position of the place in the warning areas), LibreWXR and the FOSS
Public Alert Server (KDE). Every warning is read from its whole CAP message where possible, and the same
warning from several sources is shown once with all its sources.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from .catalogue import alert_source_set
from .config import CACHE

USER_AGENT = "PerunWeather/6 (+https://github.com/tothpsk/perun-weather)"
ATOM_NS = "http://www.w3.org/2005/Atom"
CAP_NAMESPACES = ("urn:oasis:names:tc:emergency:cap:1.2", "urn:oasis:names:tc:emergency:cap:1.1")
CAP_NS = CAP_NAMESPACES[0]
KDE_AREA_URL = "https://alerts.kde.org/alert/area"
KDE_POINT_MARGIN = 0.005
CAP_LIMIT = 48

# Order of the kinds (AlertHazard in Android); also the order of the rows on the Alerts screen.
HAZARDS = ["Wind", "Snow", "Ice", "Storm", "Fog", "Heat", "Cold", "Coastal", "Fire", "Avalanche", "Rain", "Flood",
           "RainFlood", "Marine", "Drought", "Hail", "Dust", "Cyclone", "Tornado", "Earthquake", "Tsunami",
           "Landslide", "Volcano", "Air", "Generic"]
AWARENESS_TYPES = {1: "Wind", 2: "Snow", 3: "Storm", 4: "Fog", 5: "Heat", 6: "Cold", 7: "Coastal", 8: "Fire",
                   9: "Avalanche", 10: "Rain", 12: "Flood", 13: "RainFlood", 14: "Marine", 15: "Drought"}
LEVEL_RANK = {"neutral": 0, "green": 1, "yellow": 2, "orange": 3, "red": 4}
# Where the kind or the level comes from; lower is more certain (Basis in Android).
AWARENESS_CODE, EVENT_CODE, ENGLISH_EVENT, ORIGINAL_TEXT, SEVERITY, FALLBACK = range(6)

FEEDS = {
    "AD": "andorra", "AT": "austria", "BE": "belgium", "BA": "bosnia-herzegovina", "BG": "bulgaria",
    "HR": "croatia", "CY": "cyprus", "CZ": "czechia", "DK": "denmark", "EE": "estonia",
    "FI": "finland", "FR": "france", "DE": "germany", "GR": "greece", "HU": "hungary",
    "IS": "iceland", "IE": "ireland", "IL": "israel", "IT": "italy", "LV": "latvia",
    "LT": "lithuania", "LU": "luxembourg", "MT": "malta", "MD": "moldova", "ME": "montenegro",
    "NL": "netherlands", "MK": "republic-of-north-macedonia", "NO": "norway", "PL": "poland",
    "PT": "portugal", "RO": "romania", "RS": "serbia", "SK": "slovakia", "SI": "slovenia",
    "ES": "spain", "SE": "sweden", "CH": "switzerland", "UA": "ukraine", "GB": "united-kingdom",
}


def has_meteoalarm(country_code: str | None) -> bool:
    return (country_code or "").upper() in FEEDS


# ---------- network ----------
def fetch_bytes(url: str, timeout: float = 20) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def in_parallel(items, work):
    """Runs work for every item, four at a time, keeping the order of the items."""
    items = list(items)
    if len(items) <= 1:
        return [work(i) for i in items]
    with ThreadPoolExecutor(4) as pool:
        return list(pool.map(work, items))


# ---------- hazards (AlertHazards.kt) ----------
HAZARD_WORDS = [
    ('Tsunami', ['tsunami', 'цунами']),
    ('Earthquake', ['earthquake', 'seism', 'zemetras', 'zemetres', 'erdbeben', 'terremoto', 'sismo', 'gempa', 'землетряс', 'trzesien']),
    ('Volcano', ['volcan', 'vulkan', 'вулкан', 'wulkan', '=ash', 'ashfall']),
    ('Cyclone', ['hurrican', 'typhoon', 'cyclon', 'tropical storm', 'hurikan', 'tajfun', 'тайфун', 'циклон', 'huracan', 'furacao']),
    ('Tornado', ['tornado', 'waterspout', 'smrst', 'торнадо', 'смерч']),
    ('Avalanche', ['avalanch', 'lavin', 'lawin', 'лавин', 'valanga']),
    ('Landslide', ['landslid', 'mudflow', 'mudslide', 'debris flow', 'derrumbe', 'desliza', 'erdrutsch', 'bergsturz', 'felssturz', 'zosuv', 'sesuv', 'osuwisk', 'оползн', '=сель', 'longsor', '=frana']),
    ('Fire', ['=fire', 'bushfire', 'wildfire', 'grassfire', 'fire weather', 'fire danger', 'poziar', 'pozar', 'waldbrand', '=brand', 'incendi', 'пожар']),
    ('Drought', ['drought', '=sucho', 'durre', 'sequia', 'secheresse', 'засух', 'susza', 'kekeringan', 'siccita']),
    ('Coastal', ['coastal', 'storm surge', '=surge', 'high surf', '=surf', 'high tide', 'sturmflut', 'submersion', 'coster', 'pobrez', 'wave height', 'vagues', '=waves', 'rip current', 'прибрежн']),
    ('RainFlood', ['rain-flood', 'rain flood', 'flash flood', 'prival', 'sturzflut', 'inundacion urbana', 'crue soudaine']),
    ('Flood', ['flood', 'povod', 'zaplav', 'hochwasser', 'uberschwemm', 'inond', 'inundac', 'alluvion', 'паводок', 'наводнен', 'половод', 'powodz', 'banjir', '=crue', 'alluvione']),
    ('Marine', ['=gale', 'small craft', 'marine', '=seas', 'high seas', 'freezing spray', 'морск']),
    ('Hail', ['=hail', 'krupobit', 'kroupy', 'hagel', 'grele', 'granizo', '=град', '=grad']),
    ('Storm', ['thunder', 'burk', 'bourk', 'gewitter', 'orage', 'tormenta', 'tempestade', 'гроз', '=burza', '=burze', 'petir', 'convect', 'konvek', 'lightning', 'blesk']),
    ('Dust', ['=dust', 'raised dust', 'duststorm', '=sand', 'sandstorm', 'prach', 'staub', 'poussiere', 'polvo', 'пыл', 'pył', 'calima']),
    ('Ice', ['icing', '=icy', 'freezing rain', 'freezing drizzle', '=glaze', 'poladov', 'namraz', 'black ice', 'glatteis', 'verglas', 'hielo', 'oblodzen', 'гололед', 'изморо']),
    ('Snow', ['=snow', 'snowfall', 'snowstorm', 'blizzard', 'sneh', 'snez', '=snih', 'schnee', 'neige', 'nieve', 'nevad', 'nevic', 'снег', 'snieg', '=sneg', 'vanic', 'метел']),
    ('Ice', ['=ice']),
    ('Cold', ['=cold', 'frost', '=freeze', 'chlad', 'mraz', 'kalte', '=froid', '=gel', 'gelee', 'helada', 'мороз', 'холод', 'zimno', '=mroz', 'low temp', 'nizke tepl', 'wind chill']),
    ('Heat', ['=heat', 'heatwave', 'horuc', 'hitze', 'canicul', 'chaleur', '=calor', 'жар', 'upal', 'high temp', 'vysoke tepl', '=hot']),
    ('Fog', ['=fog', '=hmla', '=mlha', 'nebel', 'brouillard', 'niebla', 'туман', 'mgła', 'mgla', '=mist']),
    ('Rain', ['=rain', 'rainfall', 'rainstorm', '=rains', 'dazd', '=dest', 'destov', 'zrazk', 'srazk', 'regen', 'pluie', 'lluvia', 'chuva', 'дожд', 'ливн', 'deszcz', '=opady', 'hujan', 'precip', 'aguacero', 'pioggia', 'monsoon']),
    ('Wind', ['wind', 'gust', 'vietor', 'vetr', 'vitr', 'naraz', 'sturm', 'orkan', '=vent', '=vents', 'rafale', 'viento', 'vento', 'ветер', 'ветр', 'wiatr', 'angin', 'brisk', '=storm']),
    ('Air', ['air quality', 'smog', 'ozone', 'ovzdus', 'luftqual', 'pollution', 'smoke', '=dym', '=haze', 'aqi']),
]


def _plain(text: str) -> str:
    n = unicodedata.normalize("NFD", text or "")
    return "".join(c for c in n if unicodedata.category(c) != "Mn").lower()


def _words(t: str) -> list[str]:
    return [w for w in re.split(r"[\W_]+", t) if w]


def _matches(t: str, words: list[str], term: str) -> bool:
    if term.startswith("="):
        return term[1:] in words
    if " " in term or "-" in term:
        return term in t
    return any(w.startswith(term) for w in words)


def alert_hazard(text: str, awareness: str = "", headline: str = "") -> str:
    """The kind of a warning: the MeteoAlarm awareness_type when sent, otherwise the words of its name."""
    t = _plain(text)
    words = _words(t)
    code = leading_number(awareness)
    if code is None:
        m = re.search(r"awareness_type\s*=\s*(\d+)", t)
        code = int(m.group(1)) if m else None
    by_code = AWARENESS_TYPES.get(code) if code is not None else None

    def snow_or_ice(value: str):
        v = _plain(value)
        tokens = _words(v)
        has = lambda kind: any(k == kind and any(_matches(v, tokens, x) for x in terms) for k, terms in HAZARD_WORDS)
        if has("Snow"):
            return "Snow"
        if has("Ice"):
            return "Ice"
        return None

    if by_code == "Snow":
        return snow_or_ice(text) or snow_or_ice(headline) or "Snow"
    if by_code:
        return by_code
    for kind, terms in HAZARD_WORDS:
        if any(_matches(t, words, x) for x in terms):
            return kind
    return alert_hazard(headline) if headline.strip() else "Generic"


# ---------- levels and kinds (AlertModel.kt) ----------
def leading_number(value) -> int | None:
    if value is None:
        return None
    try:
        return int(str(value).split(";")[0].strip())
    except ValueError:
        return None


_COLOUR_WORD = re.compile(r"\b(red|orange|yellow)\b")


def classify_level(awareness_level, severity, sender: str, texts: list[str]):
    n = leading_number(awareness_level)
    if n in (1, 2, 3, 4):
        return ["green", "yellow", "orange", "red"][n - 1], AWARENESS_CODE
    m = _COLOUR_WORD.search(" ".join(t for t in texts if t).lower())
    if m:
        return m.group(1), ENGLISH_EVENT
    dwd = "dwd.de" in (sender or "").lower()
    level = {"Extreme": "red", "Severe": "red" if dwd else "orange", "Moderate": "orange" if dwd else "yellow",
             "Minor": "yellow"}.get((severity or "").strip())
    return (level, SEVERITY) if level else ("neutral", FALLBACK)


_DWD_GROUPS = {"THUNDERSTORM": "Storm", "WIND": "Wind", "TORNADO": "Tornado", "RAIN": "Rain", "HAIL": "Hail",
               "SNOWFALL": "Snow", "SNOWDRIFT": "Snow", "FOG": "Fog", "FROST": "Cold", "GLAZE": "Ice",
               "SLIPPERINESS": "Ice", "HEAT": "Heat"}
_METNO_TYPES = {"ice": "Ice", "snow": "Snow", "blowingsnow": "Snow", "rain": "Rain", "rainflood": "RainFlood",
                "flood": "Flood", "forestfire": "Fire", "wind": "Wind", "gale": "Wind", "stormsurge": "Coastal",
                "lightning": "Storm", "avalanches": "Avalanche"}


def _distinct(items):
    out = []
    for i in items:
        if i not in out:
            out.append(i)
    return out


def code_hazards(codes) -> list[str]:
    out = []
    for name, value in codes:
        if name == "GROUP":
            out.append(_DWD_GROUPS.get(value.strip().upper()))
        elif name == "eventType":
            out.append(_METNO_TYPES.get(value.strip().lower()))
    return _distinct(h for h in out if h)


_SNOW_ICE_GROUP = re.compile(r"snow[- /]?ice|neige[- ]verglas|neve[- ]ghiaccio", re.IGNORECASE)
_NAME_SEPARATORS = re.compile(r"\s*[,;/&+]\s*|\s+(?:and|und|et|es|a|i|oraz)\s+")
_EXTRA_NAME_TERMS = [("onos", "Ice"), ("hofuvas", "Snow"), ("havazas", "Snow"), ("hovihar", "Snow")]


def name_hazards(name: str) -> list[str]:
    """The hazards a warning name lists, in the order of the name."""
    cleaned = _plain(_SNOW_ICE_GROUP.sub(" ", name or ""))
    out = []
    for part in _NAME_SEPARATORS.split(cleaned):
        if not part.strip():
            continue
        extra = next((k for term, k in _EXTRA_NAME_TERMS if term in part), None)
        kind = extra or alert_hazard(part)
        if kind != "Generic":
            out.append(kind)
    return _distinct(out)


def classify_hazards(awareness_type, event_codes, english_event, original_event, headline):
    base = AWARENESS_TYPES.get(leading_number(awareness_type))
    from_codes = code_hazards(event_codes)
    if base and base != "Snow":
        return [base], AWARENESS_CODE
    if base == "Snow":
        si = ("Snow", "Ice")
        c = [h for h in from_codes if h in si]
        if c:
            return c, EVENT_CODE
        en = [h for h in name_hazards(english_event) if h in si]
        orig = [h for h in name_hazards(original_event) if h in si]
        if len(en) >= 2:
            return en, ENGLISH_EVENT
        if len(orig) >= 2:
            return orig, ORIGINAL_TEXT
        if en:
            return en, ENGLISH_EVENT
        if orig:
            return orig, ORIGINAL_TEXT
        return ["Snow"], AWARENESS_CODE
    if from_codes:
        return from_codes, EVENT_CODE
    for text, basis in ((english_event, ENGLISH_EVENT), (original_event, ORIGINAL_TEXT), (headline, ORIGINAL_TEXT)):
        h = name_hazards(text)
        if h:
            return h, basis
    return ["Generic"], FALLBACK


_DWD_SUFFIX = re.compile(r"\.[A-Z]{3}$")


def cap_key(sender, identifier):
    """Identity of a CAP message; DWD identifiers lose their language suffix (.DEU, .ENG, .MUL)."""
    s = (sender or "").strip().lower()
    i = (identifier or "").strip()
    if not s or not i:
        return None
    return (s, _DWD_SUFFIX.sub("", i) if ".DWD." in i else i)


# ---------- CAP messages (CapParser.kt) ----------
def cap_time(value) -> int | None:
    v = (value or "").strip()
    if not v:
        return None
    try:
        return int(datetime.fromisoformat(v.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


def parse_alert_timestamp(raw) -> int | None:
    """ISO time or Unix seconds or milliseconds (AlertPresentation.kt)."""
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    t = cap_time(s)
    if t is not None:
        return t
    try:
        n = float(s)
    except ValueError:
        return None
    return int(n if abs(n) < 100000000000 else n / 1000)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _ns(tag: str) -> str:
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def _kids(el, name):
    return [c for c in el if _ns(c.tag) in CAP_NAMESPACES and _local(c.tag) == name]


def _kid_text(el, name) -> str:
    k = _kids(el, name)
    return "".join(k[0].itertext()).strip() if k else ""


def _pairs(el, name):
    out = []
    for k in _kids(el, name):
        n, v = _kid_text(k, "valueName"), _kid_text(k, "value")
        if n:
            out.append((n, v))
    return out


def parse_cap(data: bytes):
    """A CAP 1.1 or 1.2 message as a dict, or None. Document type declarations are refused."""
    if b"<!DOCTYPE" in data[:4096].upper() or b"<!ENTITY" in data[:4096].upper():
        return None
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        return None
    if _ns(root.tag) not in CAP_NAMESPACES or _local(root.tag) != "alert":
        return None
    infos = []
    for info in _kids(root, "info"):
        infos.append({
            "language": _kid_text(info, "language"),
            "categories": ["".join(c.itertext()).strip() for c in _kids(info, "category")],
            "event": _kid_text(info, "event"), "headline": _kid_text(info, "headline"),
            "description": _kid_text(info, "description"), "instruction": _kid_text(info, "instruction"),
            "severity": _kid_text(info, "severity"), "senderName": _kid_text(info, "senderName"),
            "web": _kid_text(info, "web"),
            "effective": cap_time(_kid_text(info, "effective")), "onset": cap_time(_kid_text(info, "onset")),
            "expires": cap_time(_kid_text(info, "expires")),
            "eventCodes": _pairs(info, "eventCode"), "parameters": _pairs(info, "parameter"),
            "areas": [{
                "description": _kid_text(a, "areaDesc"), "geocodes": _pairs(a, "geocode"),
                "polygons": ["".join(p.itertext()).strip() for p in _kids(a, "polygon")],
                "circles": ["".join(p.itertext()).strip() for p in _kids(a, "circle")],
            } for a in _kids(info, "area")],
        })
    refs = []
    for triple in _kid_text(root, "references").split():
        parts = triple.split(",")
        if len(parts) >= 2:
            k = cap_key(parts[0], parts[1])
            if k:
                refs.append(k)
    return {"identifier": _kid_text(root, "identifier"), "sender": _kid_text(root, "sender"),
            "sent": cap_time(_kid_text(root, "sent")), "status": _kid_text(root, "status"),
            "msgType": _kid_text(root, "msgType"), "scope": _kid_text(root, "scope"),
            "references": refs, "infos": infos}


def _param(info, name):
    return next((v for k, v in info["parameters"] if k == name), None)


def _shape_hash(text: str) -> str:
    return hashlib.sha256(re.sub(r"\s+", " ", text).encode()).hexdigest()[:16]


def cap_area_keys(area) -> set[str]:
    """Keys of an area: its geocodes ("EMMA_ID=SK100"), otherwise a hash of its outline."""
    geo = {f"{k}={v}" for k, v in area["geocodes"] if v.strip()}
    if geo:
        return geo
    return {"polygon:" + _shape_hash(p) for p in area["polygons"]} | {"circle:" + _shape_hash(c) for c in area["circles"]}


def areas_like(message, pick):
    """The areas of the place recognised in every language block by their codes."""
    keys = set()
    for info in message["infos"]:
        for a in info["areas"]:
            if pick(a):
                keys |= cap_area_keys(a)

    def test(a):
        k = cap_area_keys(a)
        return pick(a) if not k else bool(k & keys)
    return test


def to_unified(message, source, area_matches=lambda a: True) -> list[dict]:
    """The meteorological warnings of a message for one place; language versions of one warning form one."""
    if message["status"] != "Actual" or message["scope"] != "Public" or message["msgType"] not in ("Alert", "Update", "Cancel"):
        return []
    key = cap_key(message["sender"], message["identifier"])
    if key is None:
        return []
    groups: dict[str, list] = {}
    for info in message["infos"]:
        if "Met" not in info["categories"]:
            continue
        matched = [a for a in info["areas"] if area_matches(a)]
        if not matched:
            continue
        start = info["onset"] or info["effective"] or message["sent"]
        expires = info["expires"]
        if start is None or expires is None:
            continue
        area_keys = sorted(k for a in matched for k in cap_area_keys(a))
        g = f"{start}|{expires}|" + ";".join(area_keys or ["desc:" + a["description"] for a in matched])
        groups.setdefault(g, []).append((info, matched, start, expires))
    out = []
    for versions in groups.values():
        english = next((v[0] for v in versions if v[0]["language"].lower().startswith("en")), None)
        original = next((v[0] for v in versions if not v[0]["language"].lower().startswith("en")), versions[0][0])
        first = versions[0]

        def any_param(name):
            return next((p for v in versions for p in [_param(v[0], name)] if p and p.strip()), None)
        level, level_basis = classify_level(any_param("awareness_level"), first[0]["severity"], message["sender"],
                                            [x for x in ((english or {}).get("event"), (english or {}).get("headline")) if x])
        if level == "green":
            continue
        hazards, hazard_basis = classify_hazards(
            any_param("awareness_type"), _distinct(c for v in versions for c in v[0]["eventCodes"]),
            (english or {}).get("event", ""), original["event"],
            ((english or {}).get("headline") or "").strip() or original["headline"])
        event_end = cap_time(any_param("eventEndingTime"))
        out.append({
            "key": key, "supersedes": set(message["references"]), "msgType": message["msgType"],
            "hazards": hazards, "hazardBasis": hazard_basis, "level": level, "levelBasis": level_basis,
            "start": first[2], "end": event_end if event_end and event_end > first[2] else first[3],
            "expires": first[3], "sent": message["sent"] or first[2],
            "areas": {k for a in first[1] for k in cap_area_keys(a)},
            "issuer": original["senderName"] or (english or {}).get("senderName", ""),
            "web": next((v[0]["web"] for v in versions if v[0]["web"].strip()), ""),
            "texts": [{"language": v[0]["language"], "event": v[0]["event"], "headline": v[0]["headline"],
                       "description": v[0]["description"], "instruction": v[0]["instruction"],
                       "area": ", ".join(a["description"] for a in v[1])} for v in versions],
            "sources": [source], "looseMatch": False,
        })
    return out


# ---------- store of CAP messages (CapCache.kt) ----------
class CapStore:
    """Whole CAP messages by URL, kept until their last expires plus one hour. File names hold no coordinates."""

    def __init__(self, directory: Path):
        self.dir = directory

    def _files(self, url):
        h = hashlib.sha256(url.encode()).hexdigest() + "-"
        try:
            return [f for f in self.dir.iterdir() if f.name.startswith(h) and not f.name.endswith(".tmp")]
        except OSError:
            return []

    @staticmethod
    def _until(f):
        try:
            return int(f.name.rsplit("-", 1)[1])
        except (IndexError, ValueError):
            return None

    def read(self, url):
        now = time.time()
        for f in self._files(url):
            keep = self._until(f)
            if keep is None or keep <= now:
                f.unlink(missing_ok=True)
                continue
            try:
                return f.read_bytes()
            except OSError:
                return None
        return None

    def write(self, url, data, expires):
        keep = int(expires) + 3600
        if keep <= time.time():
            return
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            for f in self._files(url):
                f.unlink(missing_ok=True)
            f = self.dir / (hashlib.sha256(url.encode()).hexdigest() + "-" + str(keep))
            tmp = f.with_name(f.name + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(f)
            self.purge()
        except OSError:
            pass

    def purge(self):
        now = time.time()
        try:
            for f in self.dir.iterdir():
                keep = self._until(f)
                if keep is None or keep <= now:
                    f.unlink(missing_ok=True)
        except OSError:
            pass


CAP_STORE = CapStore(CACHE / "cap")
OVER_BUDGET = "over-budget"


class CapBudget:
    """Downloads of new CAP messages allowed for one place in one refresh; stored messages are free."""

    def __init__(self, limit: int = CAP_LIMIT):
        import threading
        self.left = limit
        self.lock = threading.Lock()

    def take(self) -> bool:
        with self.lock:
            self.left -= 1
            return self.left >= 0


def fetch_cap(url: str, budget: CapBudget):
    """A parsed message, OVER_BUDGET, or None when it cannot be read."""
    stored = CAP_STORE.read(url)
    if stored:
        m = parse_cap(stored)
        if m:
            return m
    if not budget.take():
        return OVER_BUDGET
    try:
        data = fetch_bytes(url)
    except Exception:
        return None
    m = parse_cap(data)
    if m is None:
        return None
    ends = [i["expires"] for i in m["infos"] if i["expires"]]
    if ends:
        CAP_STORE.write(url, data, max(ends))
    return m


# ---------- one warning for all sources (AlertIdentity.kt) ----------
def areas_compatible(a: set, b: set) -> bool:
    if not a or not b:
        return True
    kinds = lambda s: {x.split("=", 1)[0] for x in s}
    common = kinds(a) & kinds(b)
    if not common:
        return True
    return any(x in b and x.split("=", 1)[0] in common for x in a)


def _source_names(a):
    return {s["source"] for s in a["sources"]}


def _first(h):
    return h[0] if h else None


def _loose_same(a, b):
    return (_first(a["hazards"]) == _first(b["hazards"]) and a["level"] == b["level"]
            and areas_compatible(a["areas"], b["areas"])
            and abs(a["start"] - b["start"]) <= 3600 and abs(a["end"] - b["end"]) <= 3600)


def _same_alert(a, keys, b):
    ka, kb = a["key"], b["key"]
    if ka is not None and kb is not None:
        if kb in keys and areas_compatible(a["areas"], b["areas"]):
            return True
        return (ka[0] == kb[0] and a["start"] == b["start"] and a["end"] == b["end"] and a["level"] == b["level"]
                and _first(a["hazards"]) == _first(b["hazards"]))
    if ka is None and kb is None and _source_names(a) == _source_names(b):
        return ({s["sourceId"] for s in a["sources"]} == {s["sourceId"] for s in b["sources"]}
                and a["start"] == b["start"] and a["end"] == b["end"] and a["level"] == b["level"])
    if _source_names(a) & _source_names(b):
        return False
    return _loose_same(a, b)


def _combine(a, b):
    base, other = (b, a) if a["key"] is None and b["key"] is not None else (a, b)
    out = dict(base)
    if other["hazardBasis"] < base["hazardBasis"]:
        out["hazards"], out["hazardBasis"] = other["hazards"], other["hazardBasis"]
    if other["levelBasis"] < base["levelBasis"]:
        out["level"], out["levelBasis"] = other["level"], other["levelBasis"]
    out["supersedes"] = base["supersedes"] | other["supersedes"]
    out["areas"] = base["areas"] | other["areas"]
    out["issuer"] = base["issuer"] or other["issuer"]
    out["web"] = base["web"] or other["web"]
    langs = {t["language"].lower() for t in base["texts"]}
    out["texts"] = base["texts"] + [t for t in other["texts"] if t["language"].lower() not in langs]
    seen, sources = set(), []
    for s in base["sources"] + other["sources"]:
        k = (s["source"], s["sourceId"])
        if k not in seen:
            seen.add(k)
            sources.append(s)
    out["sources"] = sources
    out["looseMatch"] = base["looseMatch"] or other["looseMatch"] or ((a["key"] is None) != (b["key"] is None))
    return out


def merge_unified(alerts: list[dict]) -> list[dict]:
    """Updates and cancels replace what they name; one CAP message (or one issuer's same warning) is one
    warning; a warning without its CAP message joins another source by hazard, level, area and time."""
    replaced = {k for a in alerts for k in a["supersedes"]}
    cancelled = {a["key"] for a in alerts if a["msgType"] == "Cancel" and a["key"]}
    live = [a for a in alerts if a["msgType"] != "Cancel" and (a["key"] is None or (a["key"] not in replaced and a["key"] not in cancelled))]
    out, keys = [], []
    for a in [x for x in live if x["key"] is not None] + [x for x in live if x["key"] is None]:
        i = next((j for j in range(len(out)) if _same_alert(out[j], keys[j], a)), None)
        if i is None:
            out.append(a)
            keys.append({a["key"]} if a["key"] else set())
        else:
            out[i] = _combine(out[i], a)
            if a["key"]:
                keys[i].add(a["key"])
    for a, k in zip(out, keys):
        a["joined"] = k
    return out


# ---------- MeteoAlarm (MeteoAlarmAreas.kt, OverviewAlerts.kt) ----------
_AREAS_DIR = Path(__file__).parent / "data" / "meteoalarm"
_AREAS: dict[str, list] = {}


def _load_areas(country: str):
    key = (country or "").upper()
    if key in _AREAS:
        return _AREAS[key]
    out = []
    if re.fullmatch(r"[A-Z]{2}", key):
        try:
            root = json.loads((_AREAS_DIR / f"{key}.json").read_text(encoding="utf-8"))
            for code, rings in root.items():
                good = [r for r in rings if len(r) >= 8 and len(r) % 2 == 0]
                if good:
                    xs = [v for r in good for v in r[0::2]]
                    ys = [v for r in good for v in r[1::2]]
                    out.append((code, good, min(xs), min(ys), max(xs), max(ys)))
        except (OSError, ValueError):
            pass   # a country without outlines is matched by name
    _AREAS[key] = out
    return out


def _inside(rings, lon, lat):
    odd = False
    for r in rings:
        n = len(r) // 2
        j = n - 1
        for i in range(n):
            xi, yi, xj, yj = r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]
            if (yi > lat) != (yj > lat) and lon < xi + (lat - yi) * (xj - xi) / (yj - yi):
                odd = not odd
            j = i
    return odd


def area_codes(country, lat, lon) -> set[str]:
    return {a[0] for a in _load_areas(country) if a[2] <= lon <= a[4] and a[3] <= lat <= a[5] and _inside(a[1], lon, lat)}


def area_known(country, code) -> bool:
    return any(a[0] == code for a in _load_areas(country))


_AREA_KIND = re.compile(r"\b(okres|district of|district|county|powiat|landkreis|kreis und stadt|kreis|stadt)\b")


def area_core(v: str) -> str:
    s = _plain(v)
    s = s.split(" - ", 1)[0]
    s = re.sub(r"^.*\bprovince\s+", "", s)
    s = _AREA_KIND.sub(" ", s)
    s = re.sub(r"[\W_]+", " ", s).strip()
    return re.sub(r"\s+[ivx]+$", "", s).strip()


def alert_area_names(loc) -> set[str]:
    districts = [x for x in (getattr(loc, "admin3", ""), getattr(loc, "admin", "")) if x and x.strip()]
    names = districts or [next((x for x in (loc.region, loc.name) if x and x.strip()), "")]
    return {c for c in (area_core(n) for n in names if n) if c}


def alert_region(loc):
    return next((x for x in (getattr(loc, "admin", ""), getattr(loc, "admin3", ""), loc.region, loc.name) if x and x.strip()), None)


_REGION_FROM_TITLE = re.compile(r"issued for [^-]+-\s*(.+)$", re.IGNORECASE)
_EMMA_IN_LINK = re.compile(r"EMMA_ID(?::|%3A)([A-Za-z0-9_]+)", re.IGNORECASE)


def _find_text(e, ns, name):
    x = e.find(f".//{{{ns}}}{name}")
    return "".join(x.itertext()).strip() if x is not None else None


def _child_named(e, name):
    for c in e:
        if _local(c.tag) == name:
            return "".join(c.itertext()).strip()
    return None


def _entry_emma(e):
    for g in e.iter(f"{{{CAP_NS}}}geocode"):
        v = _child_named(g, "value")
        if _child_named(g, "valueName") == "EMMA_ID" and v:
            return v
    for l in e.iter(f"{{{ATOM_NS}}}link"):
        m = _EMMA_IN_LINK.search(l.get("href", ""))
        if m:
            return m.group(1)
    return None


def _cap_link(e):
    for l in e.iter(f"{{{ATOM_NS}}}link"):
        if l.get("type") == "application/cap+xml":
            href = l.get("href", "")
            return href.split("?", 1)[0] if href.startswith("https://") else None
    return None


def _entry_index(i, name):
    m = re.search(rf"[?&]{name}=([0-9]+)", i)
    return int(m.group(1)) if m else None


def meteoalarm(loc, budget: CapBudget, stats: list | None = None):
    """The warnings of the MeteoAlarm areas the place lies in; names decide only when the position cannot."""
    country = (loc.country_code or "").upper()
    slug = FEEDS.get(country)
    if not slug:
        return [], False
    place_codes = area_codes(country, loc.latitude, loc.longitude)
    place_names = alert_area_names(loc)
    data = fetch_bytes(f"https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-{slug}")
    if b"<!DOCTYPE" in data[:4096].upper():
        raise ValueError("unexpected feed")
    root = ET.fromstring(data)
    matched = []
    for e in root.iter(f"{{{ATOM_NS}}}entry"):
        title = _find_text(e, ATOM_NS, "title")
        if not title or "no alert" in title.lower():
            continue
        if stats is not None:
            stats[0] += 1
        text = (title + " " + (_find_text(e, ATOM_NS, "summary") or "")).lower()
        if re.search(r"\bgreen\b", text):
            continue
        level = "red" if "red" in text else "orange" if "orange" in text else "yellow" if "yellow" in text else "neutral"
        m = _REGION_FROM_TITLE.search(title)
        region = m.group(1).strip() if m else None
        area = _find_text(e, CAP_NS, "areaDesc") or region
        code = _entry_emma(e)
        if place_codes and code and area_known(country, code):
            ok = code in place_codes
        else:
            ok = bool(area) and (lambda c: bool(c) and c in place_names)(area_core(area))
        if not ok:
            continue
        atom_id = _find_text(e, ATOM_NS, "id") or ""
        ident = _find_text(e, CAP_NS, "identifier") or (f"atom:{atom_id}" if atom_id else "")
        event = _find_text(e, CAP_NS, "event") or title
        kinds, kind_basis = classify_hazards(None, [], event, "", title)
        start = (cap_time(_find_text(e, CAP_NS, "onset") or _find_text(e, CAP_NS, "effective"))
                 or cap_time(_find_text(e, CAP_NS, "sent")) or int(time.time()))
        end = cap_time(_find_text(e, CAP_NS, "expires"))
        fallback = None
        if end:
            lang = _find_text(e, CAP_NS, "language") or e.get("{http://www.w3.org/XML/1998/namespace}lang") or "en"
            fallback = {
                "key": None, "supersedes": set(), "msgType": _find_text(e, CAP_NS, "message_type") or "Alert",
                "hazards": kinds, "hazardBasis": kind_basis, "level": level,
                "levelBasis": FALLBACK if level == "neutral" else ENGLISH_EVENT,
                "start": start, "end": end, "expires": end, "sent": start, "areas": set(), "issuer": "", "web": "",
                "texts": [{"language": lang, "event": event, "headline": title, "description": "", "instruction": "", "area": area or ""}],
                "sources": [{"source": "MeteoAlarm", "sourceId": ident, "capUri": _cap_link(e) or ""}], "looseMatch": False,
            }
        matched.append({"url": _cap_link(e), "ii": _entry_index(atom_id, "index_info"), "ai": _entry_index(atom_id, "index_area"),
                        "emma": code, "area": area, "fallback": fallback})
    by_message: dict[str, list] = {}
    for m in matched:
        if m["url"]:
            by_message.setdefault(m["url"], []).append(m)
    incomplete = False
    result = []
    for url, read in zip(by_message, in_parallel(list(by_message), lambda u: fetch_cap(u, budget))):
        group = by_message[url]
        message = read if isinstance(read, dict) else None
        if read == OVER_BUDGET:
            incomplete = True
        alerts = None
        if message:
            exact = []
            for g in group:
                if g["ii"] is not None and g["ai"] is not None:
                    try:
                        exact.append(message["infos"][g["ii"]]["areas"][g["ai"]])
                    except IndexError:
                        pass
            codes = {g["emma"] for g in group if g["emma"]}
            names = {g["area"] for g in group if g["area"]}
            if len(exact) == len(group):
                pick = lambda a: any(a is x for x in exact)
            else:
                pick = lambda a: any(k == "EMMA_ID" and v in codes for k, v in a["geocodes"]) or a["description"] in names
            alerts = to_unified(message, {"source": "MeteoAlarm", "sourceId": url, "capUri": url}, areas_like(message, pick))
        keep_feed = message is None or (message["msgType"] != "Cancel" and not any(leading_number(_param(i, "awareness_level")) == 1 for i in message["infos"]))
        if not alerts and keep_feed:
            result += [g["fallback"] for g in group if g["fallback"]]
        else:
            result += alerts or []
    result += [m["fallback"] for m in matched if not m["url"] and m["fallback"]]
    return result, incomplete


# ---------- FOSS Public Alert Server (KDE) ----------
def _point_in_polygon(lat, lon, text):
    try:
        p = []
        for pair in text.split():
            a = pair.split(",", 1)
            p.append((float(a[1]), float(a[0])))
    except (ValueError, IndexError):
        return False
    if len(p) < 3:
        return False
    inside = False
    for i in range(len(p)):
        x1, y1 = p[i - 1]
        x2, y2 = p[i]
        cross = (lon - x1) * (y2 - y1) - (lat - y1) * (x2 - x1)
        if (abs(cross) < 1e-10 and min(x1, x2) - 1e-10 <= lon <= max(x1, x2) + 1e-10
                and min(y1, y2) - 1e-10 <= lat <= max(y1, y2) + 1e-10):
            return True
        if (y1 > lat) != (y2 > lat) and lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def _point_in_circle(lat, lon, text):
    try:
        p = text.split()
        c = p[0].split(",")
        r = float(p[1])
        if len(p) != 2 or r < 0:
            return False
        a, b = math.radians(lat), math.radians(float(c[0]))
        dl, dt = math.radians(float(c[1]) - lon), b - a
        h = math.sin(dt / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(dl / 2) ** 2
        return 6371.0088 * 2 * math.atan2(math.sqrt(h), math.sqrt(max(0.0, 1 - h))) <= r
    except (ValueError, IndexError):
        return False


def kde_alerts(lat, lon, budget: CapBudget):
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return [], False
    m = KDE_POINT_MARGIN
    url = (f"{KDE_AREA_URL}?min_lat={max(-90.0, lat - m)}&max_lat={min(90.0, lat + m)}"
           f"&min_lon={max(-180.0, lon - m)}&max_lon={min(180.0, lon + m)}")
    ids = json.loads(fetch_bytes(url).decode("utf-8"))
    uuids = [i if isinstance(i, str) else None for i in ids]
    incomplete = any(u is None for u in uuids)
    now = time.time()
    in_place = lambda a: any(_point_in_polygon(lat, lon, p) for p in a["polygons"]) or any(_point_in_circle(lat, lon, c) for c in a["circles"])

    def one(uuid):
        detail = "https://alerts.kde.org/alert/" + urllib.parse.quote(uuid, safe="")
        read = fetch_cap(detail, budget)
        if not isinstance(read, dict):
            return None
        msg = dict(read)
        msg["infos"] = [i for i in read["infos"] if (i["effective"] or read["sent"]) is not None and i["expires"] is not None
                        and (i["effective"] or read["sent"]) <= now < i["expires"]]
        return to_unified(msg, {"source": "KDE", "sourceId": uuid, "capUri": detail}, areas_like(msg, in_place))
    results = in_parallel([u for u in uuids if u], one)
    if any(r is None for r in results):
        incomplete = True
    return [a for r in results if r for a in r], incomplete


# ---------- LibreWXR (AlertSources.kt) ----------
def _str(d, *keys):
    for k in keys:
        v = d.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return str(v)
    return None


def _libre_regions(p):
    return [r for r in (p.get("regions") or []) if isinstance(r, str) and r.strip()]


def libre_fallback(f):
    p = f.get("properties") or {}
    event = _str(p, "title")
    if not event:
        return None
    regions = _libre_regions(p)
    title = event + (f" ({', '.join(regions)})" if regions else "")
    sev = _str(p, "severity")
    sev = sev.lower().capitalize() if sev else None
    fid = _str(f, "id") or _str(p, "id")
    ident = _str(p, "cap_identifier", "capIdentifier", "identifier") or (f"libre:{fid}" if fid else "")
    end = parse_alert_timestamp(_str(p, "expires"))
    if end is None:
        return None
    start = parse_alert_timestamp(_str(p, "time")) or end
    level, level_basis = classify_level(_str(p, "awareness_level", "awarenessLevel"), sev, "", [title])
    if level == "green":
        return None
    hazards, hazard_basis = classify_hazards(None, [], "", event, "")
    uri = _str(p, "uri") or ""
    return {"key": None, "supersedes": set(), "msgType": "Alert", "hazards": hazards, "hazardBasis": hazard_basis,
            "level": level, "levelBasis": level_basis, "start": start, "end": end, "expires": end, "sent": start,
            "areas": set(), "issuer": "", "web": "",
            "texts": [{"language": _str(p, "language", "lang") or "", "event": event, "headline": title,
                       "description": _str(p, "description") or "", "instruction": "", "area": ", ".join(regions)}],
            "sources": [{"source": "LibreWXR", "sourceId": ident or uri, "capUri": uri}], "looseMatch": False}


def libre_alerts(lat, lon, budget: CapBudget):
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("invalid coordinates")
    root = json.loads(fetch_bytes(f"https://api.librewxr.net/v2/alerts?lat={lat:.6f}&lon={lon:.6f}&simplify=0").decode("utf-8"))
    if root.get("type") != "FeatureCollection":
        raise ValueError("unexpected response")
    feats = root.get("features") or []
    incomplete = any(not isinstance(f, dict) or not _str(f.get("properties") or {}, "title") for f in feats)
    valid = [f for f in feats if isinstance(f, dict) and _str(f.get("properties") or {}, "title")]

    def read(f):
        uri = _str(f["properties"], "uri")
        return fetch_cap(uri, budget) if uri and uri.startswith("https://") else None
    out = []
    for f, cap in zip(valid, in_parallel(valid, read)):
        if cap == OVER_BUDGET:
            incomplete = True
        msg = cap if isinstance(cap, dict) else None
        if msg is not None:
            uri = _str(f["properties"], "uri") or ""
            regions = set(_libre_regions(f["properties"]))
            named = any(a["description"] in regions for i in msg["infos"] for a in i["areas"])
            pick = areas_like(msg, lambda a: a["description"] in regions) if named else (lambda a: True)
            got = to_unified(msg, {"source": "LibreWXR", "sourceId": uri, "capUri": uri}, pick)
            out += got   # read, but green, cancelled or not meteorological: nothing
        else:
            fb = libre_fallback(f)
            if fb:
                out.append(fb)
    return out, incomplete


# ---------- all sources of a place ----------
def alert_refs(a) -> list[str]:
    """Stable references of a warning (AlertNames.kt alertRefs): every CAP key it was joined from, otherwise
    its name, level and source entry."""
    keys = set(a.get("joined") or set()) | ({a["key"]} if a["key"] else set())
    if keys:
        return sorted("|".join(k) for k in keys)
    event = a["texts"][0]["event"] if a["texts"] else ""
    return ["~" + event + "|" + a["level"] + "|" + (a["sources"][0]["sourceId"] if a["sources"] else "")]


def _public(a):
    refs = alert_refs(a)
    main = "|".join(a["key"]) if a["key"] else refs[0]
    return {"key": "|".join(a["key"]) if a["key"] else None, "refs": [main] + [r for r in refs if r != main],
            "supersedes": sorted("|".join(k) for k in a["supersedes"]),
            "legacy": sorted(k[1] for k in (set(a.get("joined") or set()) | ({a["key"]} if a["key"] else set()))),
            "hazards": a["hazards"], "hazardBasis": a["hazardBasis"], "level": a["level"], "levelBasis": a["levelBasis"],
            "start": a["start"], "end": a["end"], "sent": a["sent"], "issuer": a["issuer"], "web": a["web"],
            "texts": a["texts"], "sources": a["sources"], "looseMatch": a["looseMatch"]}


def fetch_unified(loc, alert_source: str) -> dict:
    """Official warnings of a place from its chosen sources, merged as on the Android Alerts screen.
    Each source reports its own error, so a failed source never looks like a day without warnings."""
    chosen = alert_source_set(alert_source)
    budget = CapBudget()
    reports, everything = [], []
    jobs = []
    if "meteo" in chosen and has_meteoalarm(loc.country_code):
        jobs.append(("MeteoAlarm", lambda: meteoalarm(loc, budget)))
    if "libre" in chosen:
        jobs.append(("LibreWXR", lambda: libre_alerts(loc.latitude, loc.longitude, budget)))
    if "kde" in chosen:
        jobs.append(("KDE", lambda: kde_alerts(loc.latitude, loc.longitude, budget)))

    def run(job):
        name, work = job
        try:
            items, incomplete = work()
            return name, items, None, incomplete
        except Exception as exc:  # noqa: BLE001 - every failure is shown as the error of its source
            msg = str(exc) or exc.__class__.__name__
            print(f"[Perun Weather] {name} alerts: {msg}")
            return name, [], msg[:160], False
    for name, items, error, incomplete in in_parallel(jobs, run):
        everything += items
        reports.append({"name": name, "error": error, "incomplete": incomplete})
    now = time.time()
    merged = [a for a in merge_unified(everything) if a["end"] > now]
    return {"alerts": [_public(a) for a in merged], "reports": reports, "sources": chosen,
            "meteoalarm": "meteo" in chosen and has_meteoalarm(loc.country_code), "fetched": int(now)}
