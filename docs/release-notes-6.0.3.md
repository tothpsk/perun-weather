# Perun Weather 6.0.3

Release date: 2026-12-02

## Fixed

- Removing a place or a custom chart asks in a dialog in the style of the app instead of the browser
  window with the file path.
- Thunderstorms nearby: the radar is animated as in the Android app. Every lightning bolt flashes on
  its own with a short glow instead of the whole picture blinking at once; the sweep has a trail and
  the storm cell moves along its arrow.

## Downloads

| Platform | File |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.3-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather-6.0.3-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.3-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather-6.0.3-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.3-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather_6.0.3-1_all.deb) |
| Flatpak | [PerunWeather-6.0.3.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/PerunWeather-6.0.3.flatpak) |
| Windows | [PerunWeather-6.0.3-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/PerunWeather-6.0.3-windows.zip) |

## Installation

### Fedora

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.0.3-1.fc45.noarch.rpm
```

### Debian

```bash
sudo apt install ./perun-weather_6.0.3-1_all.deb
```

### Flatpak

```bash
flatpak install --user ./PerunWeather-6.0.3.flatpak
```

The app needs the GNOME 49 runtime from Flathub. If Flathub is not set up yet:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Extract the whole ZIP (Extract all) into a new folder and run `PerunWeather.exe` from there. Do not run it
from inside the ZIP and do not extract it over an older version; keep all files in the folder together.
No separate installation of Python or Qt is needed.

---

**Full changelog:** [v6.0.2...v6.0.3](https://github.com/tothpsk/perun-weather/compare/v6.0.2...v6.0.3)
