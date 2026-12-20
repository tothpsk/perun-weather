# Perun Weather 6.2.0

Release date: 2026-12-20

The desktop app now matches the Android app 1.7.0.

## Added

- **Aurora:** geomagnetic activity from the NOAA Space Weather Prediction Center.
  - A new tile on Now shows the Kp index, why the aurora can or cannot be seen now (the Kp the place needs, the Sun
    above the horizon, clouds) and the Kp scale. A click opens the Forecast on the Aurora mode.
  - Forecast, Aurora: every day shows its highest Kp on a bar with the Kp the place needs, and when the aurora may
    be visible (for example "may be visible at 21:00–24:00") or what keeps it out of sight. Days beyond the
    3-hour list show the 27-day outlook of NOAA. The hourly chart of a day has a Kp row, with a small aurora under
    every hour with a chance.
  - Notifications: one notification for the next night with a chance, at most once a night and place, for places
    with the aurora on. The switch is in Settings, Notifications, and is shown only when some place has the aurora on.
- **Sources of a place, Other sources:** the Aurora and the Sea data are now chosen for each place with their own
  switches. The sea data switch is no longer on the Sea screen; a place near no sea (within 30 km) turns its sea data off
  by itself. A place saved with the sea data off stays off.
- **Nearby events, disasters:** a new type from GDACS (UN and European Commission): volcanoes, floods and tropical
  cyclones, with markers, a bubble and legend on the map, a detail in the list (volcanic explosivity, victims,
  displaced and exposed people) and the track of a cyclone. The lists load by type as they arrive and are kept on the disk.
- **Notifications, Nearby events:** rules for a volcano, a flood and a tropical cyclone near the place.
- **Sun and Moon:** a day and night map of the world (land from Natural Earth) with the Sun, the Moon and the chosen
  place. Drag the map to move through time, choose the step of 15 minutes, 1 hour, 1 day or 7 days, and return with
  Now. A round button next to the date switches between the chart and the map.

## Changed

- Nearby events: the icon of the sort direction is the icon of the Android app; the buttons of the types and of the
  map show no tips over the map; the title of the list is as high as the title of the alerts.
- Alerts and Nearby events keep the same width whatever the length of the page, so the map keeps its size.
- Settings, Tiles: no large picture follows the pointer while a tile is dragged, and the tiles have a lighter background.
- Settings, Data sources: the note about the sea data and the aurora is in the (i) next to the title.
- About: NOAA SWPC, GDACS and Natural Earth among the sources.

## Fixed

- Windows: the sea data of a place in the automatic mode switch off where there is no sea, and the aurora notification works.
- The Charts screen no longer offers the Aurora button, which belongs to the Forecast.

Settings and rules use the same backup keys as the Android app, so a backup moves between both apps; backups
without the new keys still restore.

## Downloads

| Platform | File |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.2.0-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather-6.2.0-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.2.0-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather-6.2.0-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.2.0-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather_6.2.0-1_all.deb) |
| Flatpak | [PerunWeather-6.2.0.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/PerunWeather-6.2.0.flatpak) |
| Windows | [PerunWeather-6.2.0-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/PerunWeather-6.2.0-windows.zip) |

## Installation

### Fedora

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.2.0-1.fc45.noarch.rpm
```

### Debian

```bash
sudo apt install ./perun-weather_6.2.0-1_all.deb
```

### Flatpak

```bash
flatpak install --user ./PerunWeather-6.2.0.flatpak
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

**Full changelog:** [v6.1.0...v6.2.0](https://github.com/tothpsk/perun-weather/compare/v6.1.0...v6.2.0)
