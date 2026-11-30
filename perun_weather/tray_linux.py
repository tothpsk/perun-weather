"""Icon in the panel on Linux: a StatusNotifierItem with a small dbusmenu, written with Gio only.

GNOME shows it with the AppIndicator extension (Fedora, Ubuntu); KDE Plasma, Cinnamon, Xfce and others show it
natively. Without a StatusNotifierWatcher on the bus nothing is shown and the app works as before. With the
status value on, the symbol of the chosen quantity replaces the app glyph and the label beside it
(XAyatanaLabel, GNOME) carries the value with its unit; panels without labels (KDE) show it in the tooltip.
"""
from __future__ import annotations

import os
from pathlib import Path

import gi
from gi.repository import Gio, GLib

APP_ID = "io.github.tothpsk.PerunWeather"
WATCHER = "org.kde.StatusNotifierWatcher"
ITEM_PATH = "/StatusNotifierItem"
MENU_PATH = "/MenuBar"

SNI_XML = """
<node>
 <interface name="org.kde.StatusNotifierItem">
  <property name="Category" type="s" access="read"/>
  <property name="Id" type="s" access="read"/>
  <property name="Title" type="s" access="read"/>
  <property name="Status" type="s" access="read"/>
  <property name="WindowId" type="i" access="read"/>
  <property name="IconName" type="s" access="read"/>
  <property name="IconPixmap" type="a(iiay)" access="read"/>
  <property name="IconThemePath" type="s" access="read"/>
  <property name="OverlayIconName" type="s" access="read"/>
  <property name="AttentionIconName" type="s" access="read"/>
  <property name="ToolTip" type="(sa(iiay)ss)" access="read"/>
  <property name="ItemIsMenu" type="b" access="read"/>
  <property name="Menu" type="o" access="read"/>
  <property name="XAyatanaLabel" type="s" access="read"/>
  <property name="XAyatanaLabelGuide" type="s" access="read"/>
  <method name="ContextMenu"><arg name="x" type="i" direction="in"/><arg name="y" type="i" direction="in"/></method>
  <method name="Activate"><arg name="x" type="i" direction="in"/><arg name="y" type="i" direction="in"/></method>
  <method name="SecondaryActivate"><arg name="x" type="i" direction="in"/><arg name="y" type="i" direction="in"/></method>
  <method name="Scroll"><arg name="delta" type="i" direction="in"/><arg name="orientation" type="s" direction="in"/></method>
  <signal name="NewTitle"/>
  <signal name="NewIcon"/>
  <signal name="NewToolTip"/>
  <signal name="NewStatus"><arg name="status" type="s"/></signal>
  <signal name="XAyatanaNewLabel"><arg name="label" type="s"/><arg name="guide" type="s"/></signal>
 </interface>
</node>"""

MENU_XML = """
<node>
 <interface name="com.canonical.dbusmenu">
  <property name="Version" type="u" access="read"/>
  <property name="TextDirection" type="s" access="read"/>
  <property name="Status" type="s" access="read"/>
  <property name="IconThemePath" type="as" access="read"/>
  <method name="GetLayout">
   <arg type="i" name="parentId" direction="in"/><arg type="i" name="recursionDepth" direction="in"/>
   <arg type="as" name="propertyNames" direction="in"/>
   <arg type="u" name="revision" direction="out"/><arg type="(ia{sv}av)" name="layout" direction="out"/>
  </method>
  <method name="GetGroupProperties">
   <arg type="ai" name="ids" direction="in"/><arg type="as" name="propertyNames" direction="in"/>
   <arg type="a(ia{sv})" name="properties" direction="out"/>
  </method>
  <method name="GetProperty">
   <arg type="i" name="id" direction="in"/><arg type="s" name="name" direction="in"/><arg type="v" name="value" direction="out"/>
  </method>
  <method name="Event">
   <arg type="i" name="id" direction="in"/><arg type="s" name="eventId" direction="in"/>
   <arg type="v" name="data" direction="in"/><arg type="u" name="timestamp" direction="in"/>
  </method>
  <method name="EventGroup">
   <arg type="a(isvu)" name="events" direction="in"/><arg type="ai" name="idErrors" direction="out"/>
  </method>
  <method name="AboutToShow"><arg type="i" name="id" direction="in"/><arg type="b" name="needUpdate" direction="out"/></method>
  <method name="AboutToShowGroup">
   <arg type="ai" name="ids" direction="in"/><arg type="ai" name="updatesNeeded" direction="out"/>
   <arg type="ai" name="idErrors" direction="out"/>
  </method>
  <signal name="ItemsPropertiesUpdated"><arg type="a(ia{sv})" name="updatedProps"/><arg type="a(ias)" name="removedProps"/></signal>
  <signal name="LayoutUpdated"><arg type="u" name="revision"/><arg type="i" name="parent"/></signal>
 </interface>
</node>"""


from .tray_glyphs import glyph_svg  # noqa: E402
from .tray_svg import TRAY_COLORS, TRAY_SVG  # noqa: E402


def tray_icon_dir() -> str:
    """Writes both panel glyphs into the cache once and returns the folder (the IconThemePath of the item)."""
    d = Path(GLib.get_user_cache_dir()) / "perun-weather" / "tray"
    try:
        d.mkdir(parents=True, exist_ok=True)
        for mode, color in TRAY_COLORS.items():
            f = d / f"perun-weather-tray-{mode}.svg"
            text = TRAY_SVG.format(c=color)
            if not f.exists() or f.read_text(encoding="utf-8") != text:
                f.write_text(text, encoding="utf-8")
    except OSError:
        return ""
    return str(d)


def symbol_icon(tray_dir: str, param: str, mode: str) -> str:
    """Writes the symbol of a quantity for the panel into the tray folder and returns its icon name, or ""."""
    svg = glyph_svg(param, TRAY_COLORS.get(mode, TRAY_COLORS["dark"]))
    if not tray_dir or not svg:
        return ""
    name = f"perun-weather-tray-{param.replace('_', '-')}-{mode}"
    f = Path(tray_dir) / f"{name}.svg"
    try:
        if not f.exists() or f.read_text(encoding="utf-8") != svg:
            f.write_text(svg, encoding="utf-8")
    except OSError:
        return ""
    return name


def _icon_dir() -> str:
    """A folder with the app icon when it is not installed (running from the sources)."""
    for d in (Path(__file__).resolve().parent.parent / "data", Path(__file__).resolve().parent / "data"):
        if (d / f"{APP_ID}.svg").exists():
            return str(d)
    return ""


def _pixmaps(sizes=(22, 32, 48), path: str = ""):
    """The icon as ARGB32 pixmaps, for panels that cannot find the icon by name."""
    d = _icon_dir()
    if not path and not d:
        return []
    path = path or os.path.join(d, f"{APP_ID}.svg")
    try:
        gi.require_version("GdkPixbuf", "2.0")
        from gi.repository import GdkPixbuf
    except (ValueError, ImportError):
        return []
    out = []
    for s in sizes:
        try:
            pb = GdkPixbuf.Pixbuf.new_from_file_at_size(path, s, s)
        except GLib.Error:
            continue
        if not pb.get_has_alpha():
            pb = pb.add_alpha(False, 0, 0, 0)
        w, h, stride, px = pb.get_width(), pb.get_height(), pb.get_rowstride(), pb.get_pixels()
        argb = bytearray()
        for y in range(h):
            row = px[y * stride:y * stride + w * 4]
            for x in range(0, w * 4, 4):
                r, g, b, a = row[x], row[x + 1], row[x + 2], row[x + 3]
                argb += bytes((a, r, g, b))
        out.append((w, h, bytes(argb)))
    return out


class LinuxTray:
    """on_open, on_refresh and on_quit are called on the main loop; texts is a dict of the menu labels."""

    def __init__(self, on_open, on_refresh, on_quit, texts):
        self.on_open, self.on_refresh, self.on_quit = on_open, on_refresh, on_quit
        self.texts = texts
        self.label = ""
        self.tooltip = "Perun Weather"
        self.revision = 1
        self.bus = None
        self.ids = []
        self.name_id = 0
        self.watch_id = 0
        self.mode = "dark"
        self.tray_dir = tray_icon_dir()
        self.icon_dir = self.tray_dir or _icon_dir()
        self.symbol = ""       # the quantity whose symbol replaces the app glyph (the status value), "" for none
        self.icon_name = f"perun-weather-tray-{self.mode}" if self.tray_dir else APP_ID
        self.pixmaps = self._glyph_pixmaps()
        self.portal_sub = 0
        self.service = f"org.kde.StatusNotifierItem-{os.getpid()}-1"
        self.shown = False     # a panel (StatusNotifierWatcher) shows the icon
        self.on_change = None

    # ---------- lifetime ----------
    def start(self):
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        except GLib.Error as exc:
            print(f"[Perun Weather] tray: no session bus ({exc.message})")
            return False
        sni = Gio.DBusNodeInfo.new_for_xml(SNI_XML).interfaces[0]
        menu = Gio.DBusNodeInfo.new_for_xml(MENU_XML).interfaces[0]
        self.ids.append(self.bus.register_object(ITEM_PATH, sni, self._item_call, self._item_prop, None))
        self.ids.append(self.bus.register_object(MENU_PATH, menu, self._menu_call, self._menu_prop, None))
        self.name_id = Gio.bus_own_name_on_connection(self.bus, self.service, Gio.BusNameOwnerFlags.NONE, None, None)
        # The watcher can start later (the extension is turned on) or restart; the item registers again each time.
        self.watch_id = Gio.bus_watch_name_on_connection(self.bus, WATCHER, Gio.BusNameWatcherFlags.NONE,
                                                         lambda *_: self._appeared(), lambda *_: self._vanished())
        self.follow_theme()
        return True

    def _glyph_pixmaps(self):
        if self.tray_dir:
            px = _pixmaps(path=os.path.join(self.tray_dir, f"{self.icon_name}.svg"))
            if px:
                return px
        return _pixmaps()

    def _choose_icon(self):
        name = symbol_icon(self.tray_dir, self.symbol, self.mode) if self.symbol else ""
        if name:
            self.icon_name = name
        elif self.tray_dir:
            self.icon_name = f"perun-weather-tray-{self.mode}"
        else:
            self.icon_name = APP_ID
        self.pixmaps = self._glyph_pixmaps()
        if self.bus:
            self._emit(ITEM_PATH, "org.kde.StatusNotifierItem", "NewIcon", None)

    def set_mode(self, mode: str):
        """'dark' (white glyph) or 'light' (dark glyph), after the colour scheme of the desktop."""
        if mode not in TRAY_COLORS or mode == self.mode:
            return
        self.mode = mode
        self._choose_icon()

    def set_symbol(self, param: str):
        """The symbol of the quantity shown at the icon (the status value), or "" for the app glyph."""
        param = param or ""
        if param == self.symbol:
            return
        self.symbol = param
        self._choose_icon()

    def follow_theme(self):
        """The colour scheme from the desktop portal (GNOME, KDE and others): 1 dark, 2 light, 0 no preference."""
        if not self.bus:
            return

        def apply(value):
            try:
                v = value.unpack() if isinstance(value, GLib.Variant) else value
                while isinstance(v, GLib.Variant):
                    v = v.unpack()
                self.set_mode("light" if int(v) == 2 else "dark")
            except (TypeError, ValueError):
                pass

        def done(bus, res):
            try:
                apply(bus.call_finish(res).get_child_value(0))
            except GLib.Error:
                pass
        self.bus.call("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings",
                      "Read", GLib.Variant("(ss)", ("org.freedesktop.appearance", "color-scheme")), None,
                      Gio.DBusCallFlags.NONE, 3000, None, done)

        def changed(_bus, _sender, _path, _iface, _signal, params):
            ns, key, value = params.unpack()[0], params.unpack()[1], params.get_child_value(2)
            if ns == "org.freedesktop.appearance" and key == "color-scheme":
                apply(value)
        if not self.portal_sub:
            self.portal_sub = self.bus.signal_subscribe("org.freedesktop.portal.Desktop", "org.freedesktop.portal.Settings",
                                                        "SettingChanged", "/org/freedesktop/portal/desktop", None,
                                                        Gio.DBusSignalFlags.NONE, changed)

    def stop(self):
        if not self.bus:
            return
        if self.portal_sub:
            self.bus.signal_unsubscribe(self.portal_sub)
            self.portal_sub = 0
        for i in self.ids:
            self.bus.unregister_object(i)
        self.ids = []
        if self.watch_id:
            Gio.bus_unwatch_name(self.watch_id)
        if self.name_id:
            Gio.bus_unown_name(self.name_id)
        self.watch_id = self.name_id = 0
        self.bus = None

    def _appeared(self):
        self.shown = True
        self._register()
        if self.on_change:
            GLib.idle_add(self._call, self.on_change)

    def _vanished(self):
        self.shown = False
        if self.on_change:
            GLib.idle_add(self._call, self.on_change)

    def _register(self):
        self.bus.call(WATCHER, "/StatusNotifierWatcher", WATCHER, "RegisterStatusNotifierItem",
                      GLib.Variant("(s)", (self.service,)), None, Gio.DBusCallFlags.NONE, -1, None,
                      lambda bus, res: self._registered(bus, res))

    @staticmethod
    def _registered(bus, res):
        try:
            bus.call_finish(res)
        except GLib.Error as exc:
            print(f"[Perun Weather] tray: {exc.message}")

    # ---------- updates ----------
    def set_label(self, label: str, tooltip: str):
        changed_label = label != self.label
        self.label, self.tooltip = label, tooltip or "Perun Weather"
        if not self.bus:
            return
        if changed_label:
            self._emit(ITEM_PATH, "org.kde.StatusNotifierItem", "XAyatanaNewLabel", GLib.Variant("(ss)", (label, "")))
        self._emit(ITEM_PATH, "org.kde.StatusNotifierItem", "NewToolTip", None)
        self._emit(ITEM_PATH, "org.kde.StatusNotifierItem", "NewTitle", None)

    def set_texts(self, texts):
        self.texts = texts
        self.revision += 1
        if self.bus:
            self._emit(MENU_PATH, "com.canonical.dbusmenu", "LayoutUpdated", GLib.Variant("(ui)", (self.revision, 0)))

    def _emit(self, path, iface, name, params):
        try:
            self.bus.emit_signal(None, path, iface, name, params)
        except GLib.Error:
            pass

    # ---------- StatusNotifierItem ----------
    def _item_prop(self, _bus, _sender, _path, _iface, name):
        title = "Perun Weather" + (" · " + self.label if self.label else "")
        values = {
            "Category": GLib.Variant("s", "ApplicationStatus"), "Id": GLib.Variant("s", "perun-weather"),
            "Title": GLib.Variant("s", title), "Status": GLib.Variant("s", "Active"), "WindowId": GLib.Variant("i", 0),
            "IconName": GLib.Variant("s", self.icon_name), "IconPixmap": GLib.Variant("a(iiay)", self.pixmaps),
            "IconThemePath": GLib.Variant("s", self.icon_dir), "OverlayIconName": GLib.Variant("s", ""),
            "AttentionIconName": GLib.Variant("s", ""),
            "ToolTip": GLib.Variant("(sa(iiay)ss)", (APP_ID, [], "Perun Weather", self.tooltip)),
            "ItemIsMenu": GLib.Variant("b", False), "Menu": GLib.Variant("o", MENU_PATH),
            "XAyatanaLabel": GLib.Variant("s", self.label), "XAyatanaLabelGuide": GLib.Variant("s", ""),
        }
        return values.get(name)

    def _item_call(self, _bus, _sender, _path, _iface, method, _params, invocation):
        if method in ("Activate", "SecondaryActivate"):
            GLib.idle_add(self._call, self.on_open)
        invocation.return_value(None)

    # ---------- dbusmenu ----------
    def _items(self):
        t = self.texts
        return [(1, {"label": GLib.Variant("s", t.get("open", "Open Perun Weather"))}),
                (2, {"label": GLib.Variant("s", t.get("refresh", "Refresh"))}),
                (3, {"type": GLib.Variant("s", "separator")}),
                (4, {"label": GLib.Variant("s", t.get("quit", "Quit"))})]

    def _layout(self):
        children = [GLib.Variant("(ia{sv}av)", (i, props, [])) for i, props in self._items()]
        return (0, {"children-display": GLib.Variant("s", "submenu")}, children)

    def _menu_prop(self, _bus, _sender, _path, _iface, name):
        return {"Version": GLib.Variant("u", 3), "TextDirection": GLib.Variant("s", "ltr"),
                "Status": GLib.Variant("s", "normal"), "IconThemePath": GLib.Variant("as", [])}.get(name)

    def _menu_call(self, _bus, _sender, _path, _iface, method, params, invocation):
        if method == "GetLayout":
            invocation.return_value(GLib.Variant("(u(ia{sv}av))", (self.revision, self._layout())))
        elif method == "GetGroupProperties":
            ids = params.unpack()[0]
            items = dict(self._items())
            items[0] = {"children-display": GLib.Variant("s", "submenu")}
            invocation.return_value(GLib.Variant("(a(ia{sv}))", ([(i, items[i]) for i in (ids or items.keys()) if i in items],)))
        elif method == "GetProperty":
            i, name = params.unpack()
            v = dict(self._items()).get(i, {}).get(name)
            invocation.return_value(GLib.Variant("(v)", (v if v is not None else GLib.Variant("s", ""),)))
        elif method == "Event":
            i, event, _data, _ts = params.unpack()
            if event == "clicked":
                self._clicked(i)
            invocation.return_value(None)
        elif method == "EventGroup":
            for i, event, _data, _ts in params.unpack()[0]:
                if event == "clicked":
                    self._clicked(i)
            invocation.return_value(GLib.Variant("(ai)", ([],)))
        elif method == "AboutToShow":
            invocation.return_value(GLib.Variant("(b)", (False,)))
        elif method == "AboutToShowGroup":
            invocation.return_value(GLib.Variant("(aiai)", ([], [])))
        else:
            invocation.return_value(None)

    def _clicked(self, i):
        f = {1: self.on_open, 2: self.on_refresh, 4: self.on_quit}.get(i)
        if f:
            GLib.idle_add(self._call, f)

    @staticmethod
    def _call(f):
        try:
            f()
        except Exception as exc:  # noqa: BLE001
            print(f"[Perun Weather] tray: {exc}")
        return False
