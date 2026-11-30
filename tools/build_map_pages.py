"""Builds the localized map pages of the desktop app from the Android map page (assets/map/librewxr_map.html)
and the Android string resources, as MapStrings.kt localizedMapPage() does at run time on the phone.

Usage: python3 tools/build_map_pages.py /path/to/perun-weather-android
"""
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "perun_weather" / "data" / "app" / "map"
TEMPLATE = (ANDROID / "app/src/main/assets/map/librewxr_map.html").read_text(encoding="utf-8")
KEYS = re.findall(r'"([a-z0-9_]+)" to R\.string\.', (ANDROID / "app/src/main/java/sk/perun/weather/ui/MapStrings.kt").read_text(encoding="utf-8"))

# The desktop shell sends the place with postMessage, because the page lives in an iframe of the main window.
DESKTOP = """<script>
window.addEventListener('message',e=>{const d=e.data;if(!d||d.type!=='perun-map'||!window.PerunMap)return;window.PerunMap.init(d.place)});
window.addEventListener('load',()=>{try{parent.postMessage({type:'perun-map-ready'},'*')}catch(e){}});
</script>
"""


def android_text(raw: str) -> str:
    s = raw.strip()
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        s = s[1:-1]
    return s.replace("\\'", "'").replace('\\"', '"').replace("\\n", "\n").replace("\\@", "@").replace("\\?", "?")


def strings(folder: str) -> dict:
    out = {}
    for f in (ANDROID / "app/src/main/res" / folder).glob("*.xml"):
        try:
            root = ET.parse(f).getroot()
        except ET.ParseError:
            continue
        for e in root.iter("string"):
            out[e.get("name")] = android_text("".join(e.itertext()))
    return out


base = strings("values")
for lang, folder in (("sk", None), ("en", "values-en")):
    s = dict(base)
    if folder:
        s.update(strings(folder))
    pick = {k: s[k] for k in KEYS}
    page = re.sub(r"\{\{pw:([a-z0-9_]+)\}\}", lambda m: html.escape(pick[m.group(1)], quote=True), TEMPLATE)
    js = json.dumps(pick, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    page = page.replace("__PERUN_I18N_JSON__", js).replace('<html lang="sk">', f'<html lang="{lang}">')
    page = page.replace("</body>", DESKTOP + "</body>")
    (OUT / f"map_{lang}.html").write_text(page, encoding="utf-8")
    print(lang, len(pick), "strings")
