from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
import re
import threading
import time
from datetime import datetime
from pathlib import Path

from PySide6.QtCore import QByteArray, QEvent, QObject, QTimer, QUrl, Signal, Slot
from PySide6.QtGui import QColor, QDesktopServices, QIcon, QPixmap
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import QWebEngineSettings
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMenu, QSystemTrayIcon

from . import aurora, autostart, cap, nearby, notify, places, qt_scheme, rules
from . import api
from .config import REFRESH_CHOICES, UNIT_CHOICES, location_sources, set_location_sources, Location, load, load_cache, save, save_cache
from . import __version__
from . import backup
from . import catalogue
from .normalize import prepare


ASSETS = Path(__file__).parent / "data"

# Must happen before the QApplication exists.
qt_scheme.register_scheme()


def ui_entry() -> Path:
    """The front end of the app (data/app, version 6)."""
    return ASSETS / "app" / "index.html"
EUROPE_BOUNDS = {
    "min_lat": 34.0,
    "max_lat": 72.5,
    "min_lon": -25.5,
    "max_lon": 45.5,
}
EUROPE_ONLY_MODELS = {"icon_d2", "icon_eu", "arpege_europe", "knmi_arome_europe", "chmi_aladin_ce_2km", "chmi_aladin_cz_1km"}

COORD_PATTERN = re.compile(
    r"^\s*"
    r"(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\.?\s*"
    r"[,;\s]+\s*"
    r"(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\.?\s*$",
    re.IGNORECASE,
)


def _parse_coordinates(query: str):
    """Return (latitude, longitude) for a decimal coordinate pair, or None."""
    m = COORD_PATTERN.match(query.strip())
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


class Bridge(QObject):
    """Methods available to the front end through Qt QWebChannel."""

    def __init__(self, app):
        super().__init__()
        self.app = app

    @Slot()
    def refresh(self):
        print("[BRIDGE] refresh received")
        self.app.handle_action({"action": "refresh"})

    @Slot(int)
    def select(self, index):
        self.app.handle_action({"action": "select", "index": index})

    @Slot(int)
    def delete(self, index):
        self.app.handle_action({"action": "delete", "index": index})

    @Slot(str)
    def reorder(self, order_json):
        self.app.handle_action({"action": "reorder", "order": order_json})

    @Slot(str)
    def add(self, query):
        print(f"[BRIDGE] add received: {query!r}")
        self.app.handle_action({"action": "add", "query": query})

    @Slot(str)
    def add_confirm(self, location_json):
        print(f"[BRIDGE] add_confirm received: {location_json!r}")
        self.app.handle_action(
            {"action": "add_confirm", "location": location_json}
        )

    @Slot()
    def backup_export(self):
        self.app.handle_action({"action": "backup_export"})

    @Slot()
    def backup_open(self):
        self.app.handle_action({"action": "backup_open"})

    @Slot(str)
    def backup_apply(self, mode):
        self.app.handle_action({"action": "backup_apply", "mode": mode})

    @Slot(str)
    def open_url(self, url):
        self.app.handle_action({"action": "open_url", "url": url})

    @Slot(int, str)
    def sources(self, index, value):
        self.app.handle_action({"action": "sources", "index": index, "value": value})

    @Slot(str)
    def quake_place(self, query_json):
        self.app.handle_action({"action": "quake_place", "q": query_json})

    @Slot()
    def notify_test(self):
        self.app.handle_action({"action": "notify_test"})

    @Slot(int, bool)
    def sea_relevant(self, index, value):
        self.app.handle_action({"action": "sea_relevant", "index": index, "value": value})

    @Slot(str, str)
    def setting(self, key, value):
        self.app.handle_action(
            {"action": "setting", "key": key, "value": value}
        )


class App(QObject):
    """Windows desktop application shell implemented with Qt WebEngine."""

    search_results_ready = Signal(str)
    refresh_finished = Signal(object, object, int)
    notifications_ready = Signal(object, object)
    status_ready = Signal()
    places_ready = Signal(str)
    model_fallback = Signal(str, str, int)

    def __init__(self):
        super().__init__()

        self.settings = load()

        self.qt_app = QApplication.instance() or QApplication([])
        self.window = QMainWindow()
        self.window.setWindowTitle("Perun Weather")
        self.window.resize(1800, 940)

        # Serve the front end ourselves, see qt_scheme.py.
        self.asset_handler = qt_scheme.install(ASSETS)
        self.web = QWebEngineView()
        # PERUN WINDOWS REMOTE MAP RESOURCES V1
        self.web.settings().setAttribute(
            QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls,
            True,
        )
        self.web.page().setBackgroundColor(QColor("#1e2129"))
        self.window.setCentralWidget(self.web)

        self.bridge = Bridge(self)
        self.channel = QWebChannel(self.web.page())
        self.channel.registerObject("bridge", self.bridge)
        self.web.page().setWebChannel(self.channel)

        self.ready = False
        self.timer = QTimer(self.window)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.refresh)

        self.refresh_generation = 0
        self.refresh_pending = False

        self.web.loadFinished.connect(self.on_loaded)
        self.search_results_ready.connect(self._render_search_results)
        self.refresh_finished.connect(self._finish_refresh)
        self.model_fallback.connect(self._fallback_to_best_match)
        self.notifications_ready.connect(self._send_notifications)
        self.status_ready.connect(lambda: self._update_tray(self.last_payload))
        self.tick = QTimer(self.window)
        self.tick.timeout.connect(self._tick)
        self.tick.start(5 * 60 * 1000)
        self.places_ready.connect(lambda js: self.call_js(js))
        self.tray = None
        self.last_notified_place = ""
        self.last_payload = None
        icon_file = Path(__file__).resolve().parent / "data" / "io.github.tothpsk.PerunWeather.svg"
        self.app_icon = QIcon(str(icon_file)) if icon_file.exists() else QIcon()
        if not self.app_icon.isNull():
            self.qt_app.setWindowIcon(self.app_icon)
            self.window.setWindowIcon(self.app_icon)
        # Closing the window keeps the app in the notification area while running in the background is on.
        self.window.installEventFilter(self)
        self.apply_background()

    def _check_notifications(self, payload):
        """Announce new warnings (notify.py) and custom rules (rules.py) from the refresh thread; they are shown on
        the Qt thread."""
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
        if show:
            self.notifications_ready.emit(show, gone)
        self._status_of(payload)
        try:
            data = places.summaries(self.settings)
            self.places_ready.emit("setPlaceSummaries(" + json.dumps(data, ensure_ascii=False) + ")")
        except Exception as exc:  # noqa: BLE001 - the list only loses its marks
            print(f"[Perun Weather] places: {exc}")

    def _status_of(self, payload):
        """The value written into the tray icon and its tooltip (rules.status), worked out off the Qt thread."""
        try:
            self.status_value = rules.status(self.settings, payload, "en" if self.settings.lang == "en" else "sk")
        except Exception as exc:  # noqa: BLE001
            print(f"[Perun Weather] status: {exc}")
            self.status_value = None
        self.status_ready.emit()

    def _tick(self):
        """Every five minutes: due summaries, and a refresh every 30 minutes for the notifications when the
        regular refresh is off (Android nt_bg_fallback)."""
        if self.tray is not None:
            was = getattr(self, "tray_light", None)
            icon = self._tray_icon()
            if was != self.tray_light:
                self.tray.setIcon(icon)
        n = notify.settings_of(self.settings.notifications)
        if not n["enabled"]:
            return
        if nearby.has_rules(self.settings):
            # Nearby events at most every 15 minutes per place, whatever the refresh interval (nearby.py).
            lang = "en" if self.settings.lang == "en" else "sk"

            def near():
                try:
                    s, _g = nearby.check(self.settings, lang)
                except Exception as exc:  # noqa: BLE001
                    print(f"[Perun Weather] nearby: {exc}")
                    return
                if s:
                    self.notifications_ready.emit(s, [])
            threading.Thread(target=near, daemon=True).start()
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
                    self.notifications_ready.emit(due, [])
            threading.Thread(target=work, daemon=True).start()

    def eventFilter(self, obj, event):
        if obj is self.window and event.type() == QEvent.Type.Close and self.settings.background:
            event.ignore()
            self.window.hide()
            return True
        return super().eventFilter(obj, event)

    def _tray_texts(self):
        en = self.settings.lang == "en"
        return ("Open Perun Weather" if en else "Otvoriť Perun Weather", "Refresh" if en else "Obnoviť", "Quit" if en else "Ukončiť")

    def apply_background(self):
        on = bool(self.settings.background)
        self.qt_app.setQuitOnLastWindowClosed(not on)
        if on:
            self._ensure_tray()
        elif self.tray is not None and not self.notifications_on():
            self.tray.hide()
            self.tray = None
        if self.tray is not None:
            o, r, q = self._tray_texts()
            menu = QMenu(self.window)
            menu.addAction(o, self.show_window)
            menu.addAction(r, self.refresh)
            menu.addSeparator()
            menu.addAction(q, self.quit_app)
            self.tray.setContextMenu(menu)
            self.tray_menu = menu
            self._update_tray(self.last_payload)

    def notifications_on(self):
        n = notify.settings_of(self.settings.notifications)
        return n["enabled"] and n["alerts"]

    def _update_tray(self, payload):
        if self.tray is None or not self.settings.locations:
            return
        place = self.settings.locations[self.settings.selected].name
        st = getattr(self, "status_value", None)
        text = st["short"] if st else ""
        if text != getattr(self, "tray_text", ""):
            self.tray_text = text
            self.tray.setIcon(self._tray_icon())
        if st:
            self.tray.setToolTip("Perun Weather · " + st["tooltip"])
            return
        t = autostart.current_temperature(payload, self.settings.unit_temp or "c")
        self.tray.setToolTip("Perun Weather · " + place + (" · " + t if t else ""))

    def show_window(self):
        self.window.showNormal()
        self.window.activateWindow()
        self.window.raise_()

    def quit_app(self):
        if self.tray is not None:
            self.tray.hide()
        self.qt_app.quit()

    def _tray_icon(self):
        """The app glyph in white for a dark taskbar and dark for a light one (SystemUsesLightTheme)."""
        light = False
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as k:
                light = winreg.QueryValueEx(k, "SystemUsesLightTheme")[0] == 1
        except (ImportError, OSError):
            pass
        from .tray_svg import TRAY_SVG, TRAY_COLORS
        self.tray_light = light
        text = getattr(self, "tray_text", "")
        if text:
            return self._text_icon(text, TRAY_COLORS["light" if light else "dark"])
        pix = QPixmap()
        pix.loadFromData(QByteArray(TRAY_SVG.format(c=TRAY_COLORS["light" if light else "dark"]).replace(
            'width="16" height="16"', 'width="64" height="64"').encode()), "SVG")
        return QIcon(pix) if not pix.isNull() else self.app_icon

    def _text_icon(self, text: str, color: str) -> QIcon:
        """The status value written into the tray icon (the small icon of the Android status bar, textIcon)."""
        from PySide6.QtCore import Qt
        from PySide6.QtGui import QFont, QFontMetricsF, QPainter
        size = 64
        pix = QPixmap(size, size)
        pix.fill(Qt.GlobalColor.transparent)
        p = QPainter(pix)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setRenderHint(QPainter.RenderHint.TextAntialiasing)
        font = QFont("Segoe UI")
        font.setBold(True)
        px = 48
        while px > 14:
            font.setPixelSize(px)
            if QFontMetricsF(font).horizontalAdvance(text) <= size - 2:
                break
            px -= 2
        p.setFont(font)
        p.setPen(QColor(color))
        p.drawText(pix.rect(), int(Qt.AlignmentFlag.AlignCenter), text)
        p.end()
        return QIcon(pix)

    def _ensure_tray(self):
        """The icon in the notification area: the background mode and the notifications go through it."""
        if self.tray is None and QSystemTrayIcon.isSystemTrayAvailable():
            self.tray = QSystemTrayIcon(self._tray_icon(), self.window)
            self.tray.setToolTip("Perun Weather")
            self.tray.messageClicked.connect(self._open_notified_alerts)
            self.tray.activated.connect(self._tray_activated)
            self.tray.show()
        return self.tray

    def _tray_activated(self, reason):
        if reason in (QSystemTrayIcon.ActivationReason.Trigger, QSystemTrayIcon.ActivationReason.DoubleClick):
            self.show_window()

    def _send_notifications(self, show, gone):
        tray = self._ensure_tray()
        if tray is None:
            return
        for m in show:
            # A tray balloon cannot be updated in place: the silent updates of a storm or a fire are not shown again.
            if m.get("silent"):
                continue
            pix = QPixmap()
            pix.loadFromData(QByteArray(notify.message_svg(m, 96)), "SVG")
            icon = QIcon(pix) if not pix.isNull() else QSystemTrayIcon.MessageIcon.Information
            self.last_notified_place = m.get("place", "")
            self.last_notified_view = m.get("view", "")
            tray.showMessage(m["title"], m["body"], icon, 15000)

    def _open_notified_alerts(self):
        self.window.showNormal()
        self.window.activateWindow()
        key = self.last_notified_place
        for i, loc in enumerate(self.settings.locations):
            if key and notify.place_key(loc) == key and i != self.settings.selected:
                self.handle_action({"action": "select", "index": i})
                break
        self.call_js("openNotified(" + json.dumps(getattr(self, "last_notified_view", "")) + ")")

    def start(self):
        if not (autostart.started_in_background() and self.settings.background):
            self.window.show()
        self.load_ui()
        return self.qt_app.exec()

    def load_ui(self):
        if self.tray is not None:
            self.apply_background()
        url = qt_scheme.url_for(ui_entry().relative_to(ASSETS).as_posix())
        url.setQuery("lang=" + ("en" if self.settings.lang == "en" else "sk"))
        self.ready = False
        self.web.load(url)

    def on_loaded(self, ok):
        if not ok:
            print("Unable to load the front end")
            return

        self.ready = True
        self.push_locations()
        if getattr(self, "after_load", None):
            self.call_js(self.after_load)
            self.after_load = None
        self.redraw_from_cache()
        self.refresh()

    # ---------- backup (Android format, see backup.py) ----------
    def backup_export(self):
        name = f"perun-config-{datetime.now():%Y-%m-%d}.json"
        path, _ = QFileDialog.getSaveFileName(self.window, "Perun Weather", str(Path.home() / name), "JSON (*.json)")
        if not path:
            return
        try:
            Path(path).write_text(backup.export(self.settings), encoding="utf-8")
            self.call_js("backupResult('exported')")
        except Exception as exc:
            print(f"[BACKUP] export failed: {exc}")
            self.call_js("backupResult('failed')")

    def backup_open(self):
        path, _ = QFileDialog.getOpenFileName(self.window, "Perun Weather", str(Path.home()), "JSON (*.json);;*")
        if not path:
            return
        try:
            with open(path, "r", encoding="utf-8") as src:
                raw = src.read(5_000_000)
            self.pending_backup = backup.parse(raw)
            self.call_js("backupPreview(" + json.dumps(backup.preview(self.pending_backup), ensure_ascii=False) + ")")
        except Exception as exc:
            print(f"[BACKUP] invalid file: {exc}")
            self.pending_backup = None
            self.call_js("backupResult('invalid')")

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

    def call_js(self, script):
        if self.ready:
            self.web.page().runJavaScript(script)

    def is_european_location(self, location):
        return (
            EUROPE_BOUNDS["min_lat"] <= location.latitude <= EUROPE_BOUNDS["max_lat"]
            and EUROPE_BOUNDS["min_lon"] <= location.longitude <= EUROPE_BOUNDS["max_lon"]
        )

    def ensure_model_available(self):
        """Version 6: each place has its own model, verified in the source editor as in Android."""
        return False

    def handle_action(self, message):
        try:
            action = message.get("action")
            refresh_needed = False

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

            if action == "sea_relevant":
                # What the last load of an automatic place found: a sea within 30 km or none (Android storeMarineRelevance).
                index = int(message.get("index", -1))
                if 0 <= index < len(self.settings.locations):
                    place = self.settings.locations[index]
                    self.settings.marine_relevance[catalogue.location_key(place.latitude, place.longitude)] = bool(message.get("value"))
                    save(self.settings)
                    self.push_locations()
                return

            if action == "quake_place":
                threading.Thread(target=self._quake_place_worker, args=(message.get("q", "{}"),), daemon=True).start()
                return

            if action == "open_url":
                url = str(message.get("url", ""))
                if re.match(r"^https?://", url, re.I):
                    QDesktopServices.openUrl(QUrl(url))
                return

            if action == "refresh":
                refresh_needed = True

            elif action == "notify_test":
                self._send_notifications([notify.test_message("en" if self.settings.lang == "en" else "sk")], [])

            elif action == "notify_summary_test":
                def work():
                    m = rules.test_summary(self.settings, "en" if self.settings.lang == "en" else "sk")
                    if m:
                        self.notifications_ready.emit([m], [])
                threading.Thread(target=work, daemon=True).start()

            elif action == "select":
                self.settings.selected = int(message["index"])
                self.settings.selected = max(
                    0,
                    min(
                        self.settings.selected,
                        len(self.settings.locations) - 1,
                    ),
                )
                self.ensure_model_available()
                save(self.settings)
                self.push_locations()
                self.redraw_from_cache()
                refresh_needed = True

            elif action == "delete":
                index = int(message["index"])

                if (
                    len(self.settings.locations) > 1
                    and 0 <= index < len(self.settings.locations)
                ):
                    self.settings.locations.pop(index)
                    self.settings.selected = min(
                        self.settings.selected,
                        len(self.settings.locations) - 1,
                    )
                    self.ensure_model_available()
                    save(self.settings)
                    self.push_locations()
                    self.redraw_from_cache()
                    refresh_needed = True

            elif action == "reorder":
                order = [
                    int(item)
                    for item in json.loads(message.get("order", "[]"))
                ]
                old = self.settings.locations[:]

                if sorted(order) == list(range(len(old))):
                    selected_location = old[self.settings.selected]
                    self.settings.locations = [old[index] for index in order]
                    self.settings.selected = self.settings.locations.index(
                        selected_location
                    )
                    save(self.settings)
                    self.push_locations()

            elif action == "add":
                query = message.get("query", "").strip()

                if query:
                    threading.Thread(
                        target=self._search_worker,
                        args=(query,),
                        daemon=True,
                    ).start()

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

                duplicate = any(
                    abs(existing.latitude - location.latitude) < 0.001
                    and abs(existing.longitude - location.longitude) < 0.001
                    for existing in self.settings.locations
                )

                if not duplicate:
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
            print(f"Error handling action {message}: {exc}")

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
        self.places_ready.emit("setQuakePlace(" + json.dumps(result, ensure_ascii=False) + ")")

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

        self.search_results_ready.emit(json.dumps(results, ensure_ascii=False))

    def _render_search_results(self, results_json):
        self.call_js("renderSearchResults(" + results_json + ")")

    def current_sources(self):
        if not self.settings.locations:
            return catalogue.normalize_sources({})
        return location_sources(self.settings, self.settings.locations[self.settings.selected])

    def push_locations(self):
        selected_location = (
            self.settings.locations[self.settings.selected]
            if self.settings.locations
            else None
        )

        icon_available = bool(
            selected_location
            and self.is_european_location(selected_location)
        )

        payload = {
            "locations": [
                {
                    "name": location.name,
                    "country": location.country,
                    "latitude": location.latitude,
                    "longitude": location.longitude,
                }
                for location in self.settings.locations
            ],
            "selected": self.settings.selected,
            "units": self.settings.units,
            "hours": self.settings.hours,
            "auto": self.settings.auto,
            "model": self.current_sources()["weatherModel"],
            "sources": [location_sources(self.settings, loc) for loc in self.settings.locations],
            "interval": self.settings.interval,
            "smoothing": self.settings.smoothing,
            "icon_models_available": icon_available,
            "lang": self.settings.lang,
            "marine_enabled": self.settings.marine_enabled,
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
            "tray_available": QSystemTrayIcon.isSystemTrayAvailable(),
            "location_keys": [notify.place_key(loc) for loc in self.settings.locations],
        }

        self.call_js(
            "setAppState(" + json.dumps(payload, ensure_ascii=False) + ")"
        )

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
        marine_enabled = self.settings.marine_enabled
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
            self.call_js(
                "renderForecast("
                + json.dumps(cached, ensure_ascii=False)
                + ")"
            )

    def _refresh_worker(self, location, units, hours, model, marine_enabled, generation):
        try:
            weather = api.fetch_weather(location, units, hours, model)

            hourly = weather.get("hourly", {})
            temperatures = hourly.get("temperature_2m") or []

            if not any(value is not None for value in temperatures):
                raise api.NoModelData(
                    f"{model.replace('_', ' ').upper()} returned no hourly "
                    f"temperature data for {location.name}. "
                    "Choose another weather model."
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
            payload = prepare(
                location,
                weather,
                air,
                units,
                official_alerts=[],
            )
            payload["marine"] = marine
            payload["marine_error"] = marine_error
            payload["official"] = official

            save_cache(location, payload)
            self.refresh_finished.emit(payload, None, generation)
            self._check_notifications(payload)

        except api.NoModelData:
            if model != "best_match":
                self.model_fallback.emit(model, location.name, generation)
            else:
                cached = load_cache(location)
                self.refresh_finished.emit(
                    cached,
                    api.msg(self.settings.lang, "no_data_final", place=location.name),
                    generation,
                )
        except api.ApiRequestError as exc:
            print(f"Weather request failed: {exc}")
            cached = load_cache(location)
            self.refresh_finished.emit(
                cached,
                api.msg(self.settings.lang, "request_failed"),
                generation,
            )
        except Exception as exc:
            cached = load_cache(location)
            self.refresh_finished.emit(cached, str(exc), generation)

    def _fallback_to_best_match(self, unavailable, place, generation):
        if generation != self.refresh_generation or not self.settings.locations:
            return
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
        return

    def _finish_refresh(self, payload, error, generation):
        if generation != self.refresh_generation:
            return

        self.refresh_pending = False
        self.call_js("setRefreshing(false)")

        if payload:
            self.last_payload = payload
            self._update_tray(payload)
            self.call_js(
                "renderForecast("
                + json.dumps(payload, ensure_ascii=False)
                + ")"
            )

            if error:
                self.call_js("showToast(" + json.dumps(error) + ")")
        else:
            self.call_js("showToast('Unable to load forecast data.')")

        now = datetime.now().strftime("%H:%M")

        if self.settings.refresh_minutes > 0:
            next_time = datetime.fromtimestamp(
                datetime.now().timestamp() + self.settings.refresh_minutes * 60
            ).strftime("%H:%M")
            status = (
                f"Last updated: {now} · next auto-refresh: {next_time}"
            )
        else:
            status = f"Last updated: {now} · auto-refresh disabled"

        self.call_js(
            "setStatus(" + json.dumps(status, ensure_ascii=False) + ")"
        )
        self._arm_timer()

    def _arm_timer(self):
        self.timer.stop()

        if self.settings.refresh_minutes > 0:
            self.timer.start(self.settings.refresh_minutes * 60 * 1000)


def main():
    return App().start()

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
