"""Live check of the 6.1.0 notification rules (nearby.py, rules.py fire danger) with permissive thresholds.
Runs against the real services; state goes to a temporary directory. Prints what would notify.
Usage: python3 tools/check_notifications_live.py"""
import json, sys, tempfile, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from perun_weather import nearby, rules, cap
from perun_weather.config import Settings, Location

tmp = Path(tempfile.mkdtemp())
nearby.STATE = tmp / "nearby-state.json"
rules.STATE = tmp / "rules-state.json"

def place(name, lat, lon, tz):
    return Location(name=name, country="", latitude=lat, longitude=lon, timezone=tz)

def show(title, msgs):
    print(f"\n=== {title}: {len(msgs)} notification(s)")
    for m in msgs:
        print(f"- [{m['id']}] {'(silent) ' if m.get('silent') else ''}{m['title']}")
        for line in m["body"].split("\n"):
            print("    " + line)
        print(f"    click → place {m['place']} view {m['view']} · icon {m.get('icon', {}).get('color')} · ends {time.strftime('%d.%m. %H:%M', time.localtime(m['end']))}")

perm = [
    {"id": "q", "metric": "nb_quake", "above": True, "threshold": 2.0, "loc": "active", "extra": 1000},
    {"id": "l", "metric": "nb_lightning", "above": True, "threshold": 100, "loc": "active", "extra": 15},
    {"id": "f", "metric": "nb_fire", "above": True, "threshold": 100, "loc": "active", "extra": 0},
    {"id": "dh", "metric": "ev_fire_danger", "above": True, "threshold": 2, "loc": "active", "extra": 0},
    {"id": "dt", "metric": "nb_fire_danger", "above": True, "threshold": 2, "loc": "active", "extra": 1},  # legacy key, migrated
    {"id": "d0", "metric": "ev_fire_danger", "above": True, "threshold": 0, "loc": "active", "extra": 1},  # test only: from "low"
]

def run(loc, lang="sk"):
    s = Settings()
    s.locations = [loc]
    s.selected = 0
    s.lang = lang
    s.notifications = {"enabled": True, "alerts": False, "rules": perm}
    print(f"\n##### {loc.name} ({loc.latitude:.4f}, {loc.longitude:.4f}), {lang}")
    print("rules:", " | ".join(rules.rule_label(r, rules._units(s), lang) for r in rules.normalize(s.notifications)["rules"]))
    st = nearby._load()
    f = nearby.find(loc, [r for r in rules.normalize(s.notifications)["rules"] if nearby.is_nearby(r["metric"])], st, "x", time.time())
    print("loaded:", {k: f.get(k) for k in ("quake_count", "strike_count", "detection_count")}, "errors:", f["errors"])
    a, g = nearby.check(s, lang, force=True)
    show("nearby, first run", a)
    b, g2 = nearby.check(s, lang, force=True)
    show("nearby, second run right after (each once, nothing new)", b)
    for day in (0, 1):
        from datetime import date, timedelta
        d = (date.today() + timedelta(days=day)).isoformat()
        try:
            v = nearby.load_danger_day(loc.latitude, loc.longitude, d)
            print(f"FWI {d}: {v and round(v['fwi'], 1)} class {v and nearby.class_name(nearby.fwi_class(v['fwi']), lang)}")
        except Exception as exc:
            print("FWI", d, exc)
    c, _ = rules.check(s, None, lang)
    show("fire danger rules (rules.check; d0 is a test-only threshold 'low')", c)
    d2, _ = rules.check(s, None, lang, now=time.time() + 16 * 60)
    show("fire danger again 16 min later (once a day)", d2)

run(place("Bratislava", 48.1486, 17.1077, "Europe/Bratislava"))

# A place with lightning now and one with fires now, found from the services, so those paths run on live data too.
def first_strike():
    for lat, lon in ((0, 20), (-15, -55), (-20, 30), (10, 100), (-25, 135), (35, 15)):
        try:
            j = json.loads(cap.fetch_bytes(nearby.lightning_url(lat, lon, 2000, 30, 50)))
            st = nearby.parse_lightning(j)
            if st:
                return st[0]
        except Exception as exc:
            print("lightning probe", lat, lon, exc)
    return None

s0 = first_strike()
if s0:
    run(place("Lightning probe", round(s0["lat"] + 0.2, 4), round(s0["lon"] + 0.2, 4), "UTC"), "en")
else:
    print("\nNo strike anywhere probed in the last 30 min.")
for lat, lon, name in ((9.0, 18.0, "Fire probe (Chad / CAR)"), (8.5, 2.5, "Fire probe (Benin)")):
    j = json.loads(cap.fetch_bytes(nearby.fire_url(lat, lon, 300, nearby._hour_start(time.time(), 86400), True, 50)))
    d = nearby.parse_fires(j)
    if d:
        run(place(name, round(d[0]["lat"] + 0.15, 4), round(d[0]["lon"] + 0.15, 4), "Africa/Lagos"), "sk")
        break
else:
    print("\nNo fire detection in the probes.")
