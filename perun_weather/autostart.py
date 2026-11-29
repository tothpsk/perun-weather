"""Start after login, hidden in the panel (--background). Linux: the XDG autostart folder, or the Background
portal inside Flatpak. Windows: the Run key of the current user."""
from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

APP_ID = "io.github.tothpsk.PerunWeather"
FLAG = "--background"


def in_flatpak() -> bool:
    return os.path.exists("/.flatpak-info")


def command() -> list[str]:
    """The command that starts this copy of the app."""
    if getattr(sys, "frozen", False):
        return [sys.executable, FLAG]
    exe = shutil.which("perun-weather")
    if exe and Path(sys.argv[0]).name == "perun-weather":
        return [exe, FLAG]
    return [sys.executable, "-m", "perun_weather", FLAG]


def _desktop_file() -> Path:
    base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "autostart" / f"{APP_ID}.desktop"


def _quote(arg: str) -> str:
    if all(c.isalnum() or c in "-_./=:" for c in arg):
        return arg
    return '"' + arg.replace("\\", "\\\\").replace('"', '\\"').replace("`", "\\`").replace("$", "\\$") + '"'


def set_linux(on: bool) -> str | None:
    """Writes or removes the autostart entry; returns an error text or None."""
    if in_flatpak():
        return _portal(on)
    f = _desktop_file()
    try:
        if not on:
            f.unlink(missing_ok=True)
            return None
        cmd = command()
        # From the sources the package is found through the folder that holds it.
        env = ""
        if cmd[1:3] == ["-m", "perun_weather"]:
            env = "env PYTHONPATH=" + _quote(str(Path(__file__).resolve().parent.parent)) + " "
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text("[Desktop Entry]\nType=Application\nName=Perun Weather\nIcon=" + APP_ID + "\n"
                     "Exec=" + env + " ".join(_quote(a) for a in cmd) + "\n"
                     "X-GNOME-Autostart-enabled=true\nNoDisplay=false\nTerminal=false\n", encoding="utf-8")
        return None
    except OSError as exc:
        return str(exc)


def _portal(on: bool) -> str | None:
    """Flatpak: ask the Background portal (GNOME lists the app under background apps)."""
    try:
        from gi.repository import Gio, GLib
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        options = {"reason": GLib.Variant("s", "Perun Weather checks weather alerts in the background."),
                   "autostart": GLib.Variant("b", on),
                   "commandline": GLib.Variant("as", ["perun-weather", FLAG]),
                   "dbus-activatable": GLib.Variant("b", False)}
        bus.call_sync("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop",
                      "org.freedesktop.portal.Background", "RequestBackground",
                      GLib.Variant("(sa{sv})", ("", options)), None, Gio.DBusCallFlags.NONE, 5000, None)
        return None
    except Exception as exc:  # noqa: BLE001
        return str(exc)


def set_windows(on: bool) -> str | None:
    try:
        import winreg
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
        with key:
            if on:
                winreg.SetValueEx(key, "PerunWeather", 0, winreg.REG_SZ, " ".join(f'"{a}"' if " " in a else a for a in command()))
            else:
                try:
                    winreg.DeleteValue(key, "PerunWeather")
                except FileNotFoundError:
                    pass
        return None
    except OSError as exc:
        return str(exc)


def set_enabled(on: bool) -> str | None:
    return set_windows(on) if sys.platform.startswith("win") else set_linux(on)


def started_in_background() -> bool:
    return FLAG in sys.argv[1:]


def current_temperature(payload: dict | None, unit: str) -> str:
    """The temperature of the current hour of a payload, for the panel label and tooltip."""
    from datetime import datetime, timezone
    h = (payload or {}).get("hourly") or {}
    times, temps = h.get("time") or [], h.get("temperature_2m") or []
    if not times or not temps:
        return ""
    off = int((payload or {}).get("utc_offset_seconds") or 0)
    now = datetime.now(timezone.utc).timestamp() + off
    best = None
    for i, t in enumerate(times):
        try:
            x = datetime.fromisoformat(t).replace(tzinfo=timezone.utc).timestamp()
        except (TypeError, ValueError):
            continue
        if x <= now:
            best = i
    if best is None or best >= len(temps) or temps[best] is None:
        return ""
    v = temps[best] * 1.8 + 32 if unit == "f" else temps[best]
    return f"{round(v):d}°".replace("-", "−")
