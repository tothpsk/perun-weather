from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
import re
import threading
import time
from datetime import datetime
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("WebKit", "6.0")

from gi.repository import Adw, Gdk, Gio, GLib, Gtk, WebKit

from . import api, aurora, autostart, cap, nearby, notify, places, rules
from .config import REFRESH_CHOICES, UNIT_CHOICES, location_sources, set_location_sources, marine_on, Location, load, save, load_cache, save_cache
from . import __version__
from . import backup
from . import catalogue
from .normalize import prepare

ASSETS = Path(__file__).parent / "data"


def ui_entry() -> Path:
    """The front end of the app (data/app, version 6)."""
    return ASSETS / "app" / "index.html"
EUROPE_BOUNDS = {"min_lat": 34.0, "max_lat": 72.5, "min_lon": -25.5, "max_lon": 45.5}
EUROPE_ONLY_MODELS = {"icon_d2", "icon_eu", "arpege_europe", "knmi_arome_europe", "chmi_aladin_ce_2km", "chmi_aladin_cz_1km"}

_COORD_PATTERN = re.compile(
    r"^\s*"
    r"(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\.?\s*"
    r"[,;\s]+\s*"
    r"(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\.?\s*$",
    re.IGNORECASE,
)


def _parse_coordinates(query: str):
    m = _COORD_PATTERN.match(query.strip())
    if not m:
        return None

    a_val, a_hem, b_val, b_hem = m.groups()
    a_val, b_val = float(a_val), float(b_val)
    a_hem = (a_hem or "").upper()
    b_hem = (b_hem or "").upper()

    if a_hem in ("N", "S") or b_hem in ("E", "W"):
        lat, lat_hem, lon, lon_hem = a_val, a_hem, b_val, b_hem
    elif a_hem in ("E", "W") or b_hem in ("N", "S"):
        lon, lon_hem, lat, lat_hem = a_val, a_hem, b_val, b_hem
    else:
        lat, lat_hem, lon, lon_hem = a_val, "", b_val, ""

    if lat_hem == "S":
        lat = -abs(lat)
    elif lat_hem == "N":
        lat = abs(lat)
    if lon_hem == "W":
        lon = -abs(lon)
    elif lon_hem == "E":
        lon = abs(lon)

    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return round(lat, 4), round(lon, 4)


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id="io.github.tothpsk.PerunWeather")
        self.settings = load()
        self.web = None
        self.ready = False
        self.timer_id = None
        self.refresh_generation = 0
        self.refresh_pending = False
        self.tray = None
        self.held = False
        self.window = None
        self.hidden_start = autostart.started_in_background() and self.settings.background

    def do_startup(self):
        Adw.Application.do_startup(self)
        # A click on an alert notification opens the Alerts screen of its place.
        action = Gio.SimpleAction.new("open-alerts", GLib.VariantType.new("s"))
        action.connect("activate", self._on_open_alerts)
        self.add_action(action)
        GLib.timeout_add_seconds(300, self._tick)

    def _on_open_alerts(self, _action, param):
        key, _sep, view = (param.get_string() if param else "").partition("|")
        self.activate()
        for i, loc in enumerate(self.settings.locations):
            if key and notify.place_key(loc) == key and i != self.settings.selected:
                self.settings.selected = i
                save(self.settings)
                self.push_locations()
                self.redraw_from_cache()
                self.refresh()
                break
        self.call_js("openNotified(" + json.dumps(view) + ")")

    def _check_notifications(self, payload):
        """Announce new warnings (notify.py) and custom rules (rules.py) from the refresh thread; the notifications
        are sent on the main loop."""
        lang = "en" if self.settings.lang == "en" else "sk"
        self.last_check = time.time()
        show, gone = [], []
        for work in (lambda: notify.check_places(self.settings, payload, lang), lambda: rules.check(self.settings, payload, lang),
                     lambda: (rules.due_summaries(self.settings, lang), []), lambda: nearby.check(self.settings, lang),
                     lambda: aurora.check(self.settings, payload, lang)):
            try:
                s, g = work()
                show += s
                gone += g
            except Exception as exc:  # noqa: BLE001 - notifications never break a refresh
                print(f"[Perun Weather] notifications: {exc}")
        if show or gone:
            GLib.idle_add(self._send_notifications, show, gone)
        self._status_of(payload)
        self._push_places()

    def _status_of(self, payload):
        """The value shown at the panel icon (rules.status), worked out off the main loop."""
        try:
            self.status_value = rules.status(self.settings, payload, "en" if self.settings.lang == "en" else "sk")
        except Exception as exc:  # noqa: BLE001
            print(f"[Perun Weather] status: {exc}")
            self.status_value = None
        GLib.idle_add(self._update_tray, payload)

    def _tick(self):
        """Every five minutes: the summaries whose hour has come, and a refresh every 30 minutes for the
        notifications when the regular refresh is off (Android nt_bg_fallback)."""
        n = notify.settings_of(self.settings.notifications)
        if n["enabled"] and nearby.has_rules(self.settings):
            # Nearby events at most every 15 minutes per place, whatever the refresh interval (nearby.py).
            lang = "en" if self.settings.lang == "en" else "sk"

            def near():
                try:
                    s, g = nearby.check(self.settings, lang)
                except Exception as exc:  # noqa: BLE001
                    print(f"[Perun Weather] nearby: {exc}")
                    return
                if s or g:
                    GLib.idle_add(self._send_notifications, s, g)
            threading.Thread(target=near, daemon=True).start()
        if n["enabled"]:
            if self.settings.refresh_minutes <= 0 and time.time() - getattr(self, "last_check", 0) >= 30 * 60:
                self.refresh()
            elif n["daily"] or n["tomorrow"]:
                lang = "en" if self.settings.lang == "en" else "sk"

                def work():
                    try:
                        due = rules.due_summaries(self.settings, lang)
                    except Exception as exc:  # noqa: BLE001
                        print(f"[Perun Weather] summaries: {exc}")
                        return
                    if due:
                        GLib.idle_add(self._send_notifications, due, [])
                threading.Thread(target=work, daemon=True).start()
        return True

    def _push_places(self):
        """Current weather and warnings of every place for the list of locations (places.py), from a worker thread."""
        try:
            data = places.summaries(self.settings)
        except Exception as exc:  # noqa: BLE001 - the list only loses its marks
            print(f"[Perun Weather] places: {exc}")
            return
        GLib.idle_add(self.call_js, "setPlaceSummaries(" + json.dumps(data, ensure_ascii=False) + ")")

    def _send_notifications(self, show, gone):
        for i in gone:
            self.withdraw_notification(i)
        for m in show:
            n = Gio.Notification.new(m["title"])
            n.set_body(m["body"])
            try:
                n.set_icon(Gio.BytesIcon.new(GLib.Bytes.new(notify.message_svg(m))))
            except Exception:  # noqa: BLE001 - the app icon is used instead
                pass
            # A silent update (a storm or a fire that goes on) replaces the notification of the same ID at low priority.
            n.set_priority(Gio.NotificationPriority.LOW if m.get("silent") else
                           Gio.NotificationPriority.HIGH if m["level"] in ("orange", "red") else Gio.NotificationPriority.NORMAL)
            target = m.get("place", "") + ("|" + m["view"] if m.get("view") else "")
            n.set_default_action_and_target("app.open-alerts", GLib.Variant.new_string(target))
            self.send_notification(m["id"], n)
        return False

    # ---------- running in the panel ----------
    def _tray_texts(self):
        en = self.settings.lang == "en"
        return {"open": "Open Perun Weather" if en else "Otvoriť Perun Weather", "refresh": "Refresh" if en else "Obnoviť",
                "quit": "Quit" if en else "Ukončiť"}

    def apply_background(self):
        """Holds the app and shows the panel icon while running in the background is on."""
        on = bool(self.settings.background)
        if on and not self.held:
            self.hold()
            self.held = True
        elif not on and self.held:
            self.release()
            self.held = False
        if on and self.tray is None:
            from .tray_linux import LinuxTray
            self.tray = LinuxTray(self.show_window, self.refresh, self.quit_app, self._tray_texts())
            self.tray.on_change = self.push_locations
            if not self.tray.start():
                self.tray = None
            else:
                self._update_tray(getattr(self, "last_payload", None))
        elif not on and self.tray is not None:
            self.tray.stop()
            self.tray = None

    def _update_tray(self, payload):
        if not self.tray or not self.settings.locations:
            return
        place = self.settings.locations[self.settings.selected].name
        st = getattr(self, "status_value", None)
        if st:
            self.tray.set_symbol(st["param"])
            self.tray.set_label(st["label"], st["tooltip"])
            return False
        # Without the status value only the app glyph; the temperature stays in the tooltip.
        self.tray.set_symbol("")
        t = autostart.current_temperature(payload, self.settings.unit_temp or "c")
        self.tray.set_label("", place + (" · " + t if t else ""))
        return False

    def show_window(self):
        if self.window is None:
            self.hidden_start = False
            self.activate()
            return
        self.window.set_visible(True)
        self.window.present()

    def quit_app(self):
        if self.tray:
            self.tray.stop()
            self.tray = None
        if self.held:
            self.release()
            self.held = False
        self.quit()

    def _on_close_request(self, window):
        if self.settings.background:
            window.set_visible(False)
            return True
        return False

    def do_activate(self):
        self.apply_background()
        if self.hidden_start:
            # Started after login: only the panel icon; the data and notifications are refreshed without a window.
            self.hidden_start = False
            self.refresh_headless()
            return
        if self.window is not None:
            self.window.set_visible(True)
            self.window.present()
            return

        window = Adw.ApplicationWindow(application=self, title="Perun Weather")
        self.window = window
        window.set_default_size(1800, 940)
        window.connect("close-request", self._on_close_request)

        header = Adw.HeaderBar()

        scroll = Gtk.ScrolledWindow(hexpand=True, vexpand=True)
        scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)

        self.web = WebKit.WebView.new()
        self.web.set_hexpand(True)
        self.web.set_vexpand(True)
        self.web.set_background_color(Gdk.RGBA(0.118, 0.129, 0.161, 1.0))
        self.web.get_settings().set_enable_javascript(True)
        self.web.get_settings().set_enable_developer_extras(True)

        self.web.connect("decide-policy", self.on_decide_policy)
        self.web.connect("load-changed", self.on_loaded)

        scroll.set_child(self.web)

        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(header)
        box.append(scroll)

        window.set_content(box)
        window.present()
        self.load_ui()

    def load_ui(self):
        lang = "en" if self.settings.lang == "en" else "sk"
        if self.tray:
            self.tray.set_texts(self._tray_texts())
        self.ready = False
        self.web.load_uri(Gio.File.new_for_path(str(ui_entry())).get_uri() + "?lang=" + lang)

    def on_loaded(self, web, event):
        if event == WebKit.LoadEvent.FINISHED:
            self.ready = True
            self.push_locations()
            if getattr(self, "after_load", None):
                self.call_js(self.after_load)
                self.after_load = None
            self.redraw_from_cache()
            self.refresh()

    def call_js(self, script):
        if self.ready and self.web:
            self.web.evaluate_javascript(script, -1, None, None, None, None, None)

    def open_external(self, uri):
        """Open an http(s) link in the default browser (via the portal inside Flatpak)."""
        if not re.match(r"^https?://", uri or "", re.I):
            return
        try:
            Gio.AppInfo.launch_default_for_uri(uri, None)
        except GLib.Error as error:
            print(f"[LINK] cannot open {uri}: {error}")

    # ---------- backup (Android format, see backup.py) ----------
    def _json_filter(self):
        store = Gio.ListStore.new(Gtk.FileFilter)
        f = Gtk.FileFilter()
        f.set_name("JSON")
        f.add_pattern("*.json")
        f.add_mime_type("application/json")
        store.append(f)
        return store

    def backup_export(self):
        dialog = Gtk.FileDialog(modal=True)
        dialog.set_initial_name(f"perun-config-{datetime.now():%Y-%m-%d}.json")
        dialog.set_filters(self._json_filter())

        def done(dlg, result):
            try:
                file = dlg.save_finish(result)
            except GLib.Error:
                return
            try:
                with open(file.get_path(), "w", encoding="utf-8") as out:
                    out.write(backup.export(self.settings))
                self.call_js("backupResult('exported')")
            except Exception as exc:
                print(f"[BACKUP] export failed: {exc}")
                self.call_js("backupResult('failed')")

        dialog.save(self.window, None, done)

    def backup_open(self):
        dialog = Gtk.FileDialog(modal=True)
        dialog.set_filters(self._json_filter())

        def done(dlg, result):
            try:
                file = dlg.open_finish(result)
            except GLib.Error:
                return
            try:
                with open(file.get_path(), "r", encoding="utf-8") as src:
                    raw = src.read(5_000_000)
                self.pending_backup = backup.parse(raw)
                self.call_js("backupPreview(" + json.dumps(backup.preview(self.pending_backup), ensure_ascii=False) + ")")
            except Exception as exc:
                print(f"[BACKUP] invalid file: {exc}")
                self.pending_backup = None
                self.call_js("backupResult('invalid')")

        dialog.open(self.window, None, done)

    def backup_apply(self, replace):
        pending = getattr(self, "pending_backup", None)
        if not pending:
            return
        self.pending_backup = None
        backup.apply(self.settings, pending, replace)
        self.ensure_model_available()
        save(self.settings)
        self.after_load = "backupResult('restored')"
        self.load_ui()

    def on_decide_policy(self, webview, decision, decision_type):
        if decision_type == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
            self.open_external(decision.get_navigation_action().get_request().get_uri())
            decision.ignore()
            return True
        if decision_type != WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            return False
        uri = decision.get_navigation_action().get_request().get_uri()
        if re.match(r"^https?://", uri, re.I):
            # The interface is a local page; a web link must never replace it.
            self.open_external(uri)
            decision.ignore()
            return True
        if not uri.startswith("perunweather://"):
            return False

        decision.ignore()
        import urllib.parse
        parsed = urllib.parse.urlparse(uri)
        action = parsed.netloc or parsed.path.lstrip("/")
        message = {"action": action}
        for key, values in urllib.parse.parse_qs(parsed.query).items():
            message[key] = values[0]
        self.handle_message(message)
        return True

    def is_european_location(self, location):
        return (
            EUROPE_BOUNDS["min_lat"] <= location.latitude <= EUROPE_BOUNDS["max_lat"]
            and EUROPE_BOUNDS["min_lon"] <= location.longitude <= EUROPE_BOUNDS["max_lon"]
        )

    def ensure_model_available(self):
        """Version 6: each place has its own model, verified in the source editor as in Android."""
        return False

    def handle_message(self, message):
        try:
            action = message.get("action")
            refresh_needed = False

            if action == "open_url":
                self.open_external(message.get("url", ""))
                return

            if action == "quake_place":
                threading.Thread(target=self._quake_place_worker, args=(message.get("q", "{}"),), daemon=True).start()
                return

            if action == "sea_relevant":
                # What the last load of an automatic place found: a sea within 30 km or none (Android storeMarineRelevance).
                index = int(message.get("index", -1))
                if 0 <= index < len(self.settings.locations):
                    place = self.settings.locations[index]
                    self.settings.marine_relevance[catalogue.location_key(place.latitude, place.longitude)] = bool(message.get("value"))
                    save(self.settings)
                    self.push_locations()
                return

            if action == "sources":
                index = int(message.get("index", -1))
                if 0 <= index < len(self.settings.locations):
                    entry = json.loads(message.get("value") or "{}")
                    set_location_sources(self.settings, self.settings.locations[index], entry)
                    save(self.settings)
                    self.push_locations()
                    if index == self.settings.selected:
                        self.refresh()
                return

            if action == "backup_export":
                self.backup_export()
                return
            if action == "backup_open":
                self.backup_open()
                return
            if action == "backup_apply":
                self.backup_apply(message.get("mode") == "replace")
                return

            if action == "refresh":
                refresh_needed = True

            elif action == "notify_test":
                self._send_notifications([notify.test_message("en" if self.settings.lang == "en" else "sk")], [])

            elif action == "notify_summary_test":
                def work():
                    m = rules.test_summary(self.settings, "en" if self.settings.lang == "en" else "sk")
                    if m:
                        GLib.idle_add(self._send_notifications, [m], [])
                threading.Thread(target=work, daemon=True).start()

            elif action == "select":
                self.settings.selected = int(message["index"])
                self.settings.selected = max(0, min(self.settings.selected, len(self.settings.locations) - 1))
                self.ensure_model_available()
                save(self.settings)
                self.push_locations()
                self.redraw_from_cache()
                refresh_needed = True

            elif action == "delete":
                index = int(message["index"])
                if len(self.settings.locations) > 1 and 0 <= index < len(self.settings.locations):
                    self.settings.locations.pop(index)
                    self.settings.selected = min(self.settings.selected, len(self.settings.locations) - 1)
                    self.ensure_model_available()
                    save(self.settings)
                    self.push_locations()
                    self.redraw_from_cache()
                    refresh_needed = True

            elif action == "reorder":
                order = [int(i) for i in json.loads(message.get("order", "[]"))]
                old = self.settings.locations[:]
                if sorted(order) == list(range(len(old))):
                    selected_location = old[self.settings.selected]
                    self.settings.locations = [old[i] for i in order]
                    self.settings.selected = self.settings.locations.index(selected_location)
                    save(self.settings)
                    self.push_locations()

            elif action == "add":
                query = message.get("query", "").strip()
                if query:
                    threading.Thread(target=self._search_worker, args=(query,), daemon=True).start()

            elif action == "add_confirm":
                item = json.loads(message.get("location", "{}"))
                location = Location(
                    name=item["name"],
                    country=item.get("country", ""),
                    latitude=float(item["latitude"]),
                    longitude=float(item["longitude"]),
                    country_code=item.get("country_code", ""),
                    region=item.get("region", ""),
                )
                if not any(
                    abs(loc.latitude - location.latitude) < 0.001
                    and abs(loc.longitude - location.longitude) < 0.001
                    for loc in self.settings.locations
                ):
                    self.settings.locations.append(location)
                    if catalogue.location_key(location.latitude, location.longitude) not in self.settings.sources:
                        set_location_sources(self.settings, location, {"alertSource": catalogue.ALL_ALERT_SOURCES})
                    self.settings.selected = len(self.settings.locations) - 1
                    self.ensure_model_available()
                    save(self.settings)
                    self.push_locations()
                    self.redraw_from_cache()
                    refresh_needed = True

            elif action == "setting":
                key = message.get("key")
                value = message.get("value")
                if key == "auto":
                    self.settings.auto = value == "true"
                    self.settings.refresh_minutes = 360 if self.settings.auto else 0
                elif key == "units":
                    self.settings.units = value
                    refresh_needed = True
                elif key == "hours":
                    self.settings.hours = int(value)
                    refresh_needed = True
                elif key == "model":
                    if value in catalogue.WEATHER_IDS and self.settings.locations:
                        location = self.settings.locations[self.settings.selected]
                        current = location_sources(self.settings, location)
                        current["weatherModel"] = value
                        set_location_sources(self.settings, location, current)
                        refresh_needed = True
                elif key == "interval":
                    self.settings.interval = int(value)
                    self.redraw_from_cache()
                elif key == "smoothing":
                    self.settings.smoothing = int(value)
                    self.redraw_from_cache()
                elif key == "lang":
                    changed = self.settings.lang != value
                    self.settings.lang = value
                    if changed and ui_entry().parent.name == "app":
                        save(self.settings)
                        self.load_ui()
                        return
                elif key == "refresh_minutes":
                    minutes = int(value)
                    if minutes in REFRESH_CHOICES:
                        self.settings.refresh_minutes = minutes
                        self.settings.auto = minutes > 0
                elif key == "gas_unit":
                    self.settings.gas_unit = "ppb" if value == "ppb" else "ugm3"
                elif key == "envelope":
                    lo, hi = (int(x) for x in str(value).split(",", 1))
                    if 0 <= lo < hi <= 100:
                        self.settings.envelope_lower, self.settings.envelope_upper = lo, hi
                elif key == "aqi_scale":
                    self.settings.aqi_scale = "us" if value == "us" else "eu"
                elif key == "marine_enabled":
                    self.settings.marine_enabled = value == "true"
                    refresh_needed = True
                elif key == "radar_enabled":
                    self.settings.radar_enabled = value == "true"
                elif key in ("background", "autostart"):
                    on = value == "true"
                    setattr(self.settings, key, on)
                    if key == "background" and not on:
                        self.settings.autostart = False
                    error = autostart.set_enabled(self.settings.background and self.settings.autostart)
                    if error:
                        print(f"[Perun Weather] autostart: {error}")
                    self.apply_background()
                elif key == "notifications":
                    try:
                        raw = json.loads(value or "{}")
                    except ValueError:
                        raw = None
                    if isinstance(raw, dict):
                        self.settings.notifications = notify.settings_of(raw)
                        threading.Thread(target=self._status_of, args=(getattr(self, "last_payload", None),), daemon=True).start()
                elif key == "ui":
                    try:
                        ui = json.loads(value or "{}")
                    except ValueError:
                        ui = None
                    if isinstance(ui, dict) and len(value) <= 20000:
                        self.settings.ui = ui
                elif key in UNIT_CHOICES:
                    if value in UNIT_CHOICES[key]:
                        setattr(self.settings, key, value)
                    
                save(self.settings)
                self.push_locations()
                
                if key in ("auto", "refresh_minutes"):
                    self._arm_timer()

            if refresh_needed:
                self.refresh()

        except Exception as exc:
            print(f"Error handling message {message}: {exc}")

    def _quake_place_worker(self, query):
        """Place name of an earthquake for the Nearby events list (QuakePlaces.kt): Nominatim through api.quake_place
        (the app's User-Agent, at most one request per second); the UI caches the answer."""
        try:
            q = json.loads(query)
            lat, lon, lang, key = float(q["lat"]), float(q["lon"]), str(q.get("lang") or "sk"), str(q.get("key") or "")
        except (KeyError, TypeError, ValueError):
            return
        try:
            result = {"key": key, "lang": lang, "ok": True, "place": api.quake_place(lat, lon, lang)}
        except Exception as exc:
            print(f"Earthquake place failed: {exc}")
            result = {"key": key, "lang": lang, "ok": False, "place": None}
        GLib.idle_add(self.call_js, "setQuakePlace(" + json.dumps(result, ensure_ascii=False) + ")")

    def _search_worker(self, query):
        try:
            coords = _parse_coordinates(query)
            if coords is not None:
                lat, lon = coords
                place = api.reverse_geocode(lat, lon) or {}

                results = [{
                    "name": place.get("name") or f"{lat:.4f}, {lon:.4f}",
                    "country": place.get("country", ""),
                    "country_code": place.get("country_code", ""),
                    "region": place.get("region", ""),
                    "latitude": lat,
                    "longitude": lon,
                }]
            else:
                results = api.geocode(query)
        except Exception as exc:
            print(f"Search failed: {exc}")
            results = []
        GLib.idle_add(
            self.call_js,
            "renderSearchResults(" + json.dumps(results, ensure_ascii=False) + ")",
        )

    def current_sources(self):
        if not self.settings.locations:
            return catalogue.normalize_sources({})
        return location_sources(self.settings, self.settings.locations[self.settings.selected])

    def push_locations(self):
        selected_location = self.settings.locations[self.settings.selected] if self.settings.locations else None
        icon_available = bool(selected_location and self.is_european_location(selected_location))
        payload = {
            "locations": [
                {"name": loc.name, "country": loc.country, "latitude": loc.latitude, "longitude": loc.longitude}
                for loc in self.settings.locations
            ],
            "selected": self.settings.selected,
            "units": self.settings.units,
            "hours": self.settings.hours,
            "auto": self.settings.auto,
            "model": self.current_sources()["weatherModel"],
            "sources": [dict(location_sources(self.settings, loc), marineOn=marine_on(self.settings, loc),
                             marineRel=self.settings.marine_relevance.get(catalogue.location_key(loc.latitude, loc.longitude)))
                        for loc in self.settings.locations],
            "interval": self.settings.interval,
            "smoothing": self.settings.smoothing,
            "icon_models_available": icon_available,
            'lang': self.settings.lang,
            "marine_enabled": bool(selected_location and marine_on(self.settings, selected_location)),
            "aqi_scale": self.settings.aqi_scale,
            "radar_enabled": self.settings.radar_enabled,
            "unit_temp": self.settings.unit_temp,
            "unit_wind": self.settings.unit_wind,
            "unit_pressure": self.settings.unit_pressure,
            "unit_precip": self.settings.unit_precip,
            "ui": self.settings.ui,
            "version": __version__,
            "refresh_minutes": self.settings.refresh_minutes,
            "gas_unit": self.settings.gas_unit,
            "envelope_lower": self.settings.envelope_lower,
            "envelope_upper": self.settings.envelope_upper,
            "notifications": notify.settings_of(self.settings.notifications),
            "background": self.settings.background,
            "autostart": self.settings.autostart,
            "tray_available": bool(self.tray and self.tray.shown),
            "location_keys": [notify.place_key(loc) for loc in self.settings.locations],
        }
        self.call_js("setAppState(" + json.dumps(payload, ensure_ascii=False) + ")")

    def refresh_headless(self):
        """A refresh before the window exists (start in the background); call_js waits for the page."""
        self.refresh()
        self._arm_timer()

    def refresh(self):
        if not self.settings.locations:
            return
        self.refresh_generation += 1
        generation = self.refresh_generation
        location = self.settings.locations[self.settings.selected]
        # Version 6: data are always fetched in metric units; the front end converts them.
        units = "metric"
        hours = self.settings.hours
        model = location_sources(self.settings, location)["weatherModel"]
        marine_enabled = marine_on(self.settings, location)
        self.refresh_pending = True
        self.call_js("setRefreshing(true)")
        threading.Thread(
            target=self._refresh_worker,
            args=(location, units, hours, model, marine_enabled, generation),
            daemon=True,
        ).start()

    def redraw_from_cache(self):
        if not self.settings.locations:
            return
        location = self.settings.locations[self.settings.selected]
        cached = load_cache(location)
        if cached:
            self.call_js("renderForecast(" + json.dumps(cached, ensure_ascii=False) + ")")

    def _refresh_worker(self, location, units, hours, model, marine_enabled, generation):
        try:
            weather = api.fetch_weather(location, units, hours, model)

            hourly = weather.get("hourly", {})
            temperatures = hourly.get("temperature_2m") or []

            if not any(value is not None for value in temperatures):
                raise api.NoModelData(
                    f"{model.replace('_', ' ').upper()} returned no hourly "
                    f"temperature data for {location.name}. Choose another weather model."
                )
                
            times = hourly.get("time") or []
            original_uv = hourly.get("uv_index") or []
            uv_sources = [
                "selected" if i < len(original_uv) and original_uv[i] is not None else None
                for i in range(len(times))
            ]

            if model not in ("ncep_gfs_seamless", "ncep_gfs_global") and any(source is None for source in uv_sources):
                try:
                    uv_sources = merge_uv_fallback(
                        weather, api.fetch_gfs_uv(location, hours)
                    )
                except Exception as exc:
                    print(f"Optional GFS UV fallback unavailable: {exc}")

            weather["uv_sources"] = uv_sources
            try:
                api.fill_from_best_match(location, weather, model)
            except Exception as exc:  # noqa: BLE001 - the charts then show only the model's own data
                print(f"Optional Best match fill unavailable: {exc}")
            
            marine = None
            marine_error = None

            if marine_enabled:
                try:
                    marine = api.fetch_marine(location, hours)
                except Exception as exc:
                    marine_error = str(exc)
                    print(f"Optional marine forecast unavailable: {exc}")

            # Official warnings of the place from its own sources (Android 1.5.0), read alongside the air quality.
            alert_source = location_sources(self.settings, location)["alertSource"]
            with ThreadPoolExecutor(1) as pool:
                alerts_job = pool.submit(cap.fetch_unified, location, alert_source)
                air = api.fetch_air_quality(location, hours)
                official = alerts_job.result()
            payload = prepare(location, weather, air, units, official_alerts=[])
            payload["marine"] = marine
            payload["marine_error"] = marine_error
            payload["official"] = official
            save_cache(location, payload)
            GLib.idle_add(self._finish_refresh, payload, None, generation)
            self._check_notifications(payload)

        except api.NoModelData:
            if model != "best_match":
                GLib.idle_add(self._fallback_to_best_match, model, location, generation)
            else:
                cached = load_cache(location)
                GLib.idle_add(
                    self._finish_refresh,
                    cached,
                    api.msg(self.settings.lang, "no_data_final", place=location.name),
                    generation,
                )
        except api.ApiRequestError as exc:
            print(f"Weather request failed: {exc}")
            cached = load_cache(location)
            GLib.idle_add(
                self._finish_refresh,
                cached,
                api.msg(self.settings.lang, "request_failed"),
                generation,
            )
        except Exception as exc:
            cached = load_cache(location)
            GLib.idle_add(self._finish_refresh, cached, str(exc), generation)

    def _fallback_to_best_match(self, unavailable, place, generation):
        if generation != self.refresh_generation or not self.settings.locations:
            return False
        location = self.settings.locations[self.settings.selected]
        current = location_sources(self.settings, location)
        if current["weatherModel"] == unavailable:
            current["weatherModel"] = "best_match"
            set_location_sources(self.settings, location, current)
            save(self.settings)
            self.push_locations()
            message = api.msg(
                self.settings.lang,
                "no_data",
                model=catalogue.weather_label(unavailable),
                place=location.name,
            )
            self.call_js("showToast(" + json.dumps(message, ensure_ascii=False) + ")")
            self.refresh()
        return False

    def _finish_refresh(self, payload, error, generation):
        # Ignore late results from a location/model the user has already changed.
        if generation != self.refresh_generation:
            return
        self.refresh_pending = False
        self.call_js("setRefreshing(false)")

        if payload:
            self.last_payload = payload
            self._update_tray(payload)
            self.call_js("renderForecast(" + json.dumps(payload, ensure_ascii=False) + ")")
            if error:
                self.call_js("showToast(" + json.dumps(error) + ")")
        else:
            self.call_js("showToast('Unable to load forecast data.')")

        now = datetime.now().strftime("%H:%M")
        if self.settings.refresh_minutes > 0:
            next_time = datetime.fromtimestamp(datetime.now().timestamp() + self.settings.refresh_minutes * 60).strftime("%H:%M")
            status = f"Last updated: {now} · next auto-refresh: {next_time}"
        else:
            status = f"Last updated: {now} · auto-refresh disabled"
        self.call_js("setStatus(" + json.dumps(status, ensure_ascii=False) + ")")
        self._arm_timer()

    def _arm_timer(self):
        if self.timer_id:
            GLib.source_remove(self.timer_id)
            self.timer_id = None
        if self.settings.refresh_minutes > 0:
            self.timer_id = GLib.timeout_add_seconds(self.settings.refresh_minutes * 60, self._timer)

    def _timer(self):
        self.refresh()
        return False


def main():
    return App().run(None)
    
def merge_uv_fallback(weather: dict, gfs_uv: dict) -> list[str | None]:
    """Fill missing UV by local timestamp and return a source per hour."""
    primary = weather.get("hourly") or {}
    times = primary.get("time") or []
    original = primary.get("uv_index") or []

    secondary = gfs_uv.get("hourly") or {}
    gfs_by_time = dict(zip(
        secondary.get("time") or [],
        secondary.get("uv_index") or [],
    ))

    merged = []
    sources = []
    for i, timestamp in enumerate(times):
        selected_value = original[i] if i < len(original) else None
        fallback_value = gfs_by_time.get(timestamp)

        if selected_value is not None:
            merged.append(selected_value)
            sources.append("selected")
        elif fallback_value is not None:
            merged.append(fallback_value)
            sources.append("gfs")
        else:
            merged.append(None)
            sources.append(None)

    primary["uv_index"] = merged
    weather["hourly"] = primary
    return sources


if __name__ == "__main__":
    raise SystemExit(main())

