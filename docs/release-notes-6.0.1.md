# Perun Weather 6.0.1

Release date: 2026-11-30

Version 6.0.1 replaces 6.0.0, which was withdrawn because its packages were built from an older commit.
The content is the same as planned for 6.0.0.

Version 6 is a new desktop app. The first Perun Weather desktop design shaped the Android app; now the Android
app (1.5.0) shapes the new desktop design. Both apps share the screens, icons, colours, data sources and rules.

## Added

- New interface with the screens of the Android app: Now, Forecast, Charts, Maps, Alerts, Air quality,
  Sun and Moon and Sea, with (i) explanations of every value.
- Now: current conditions, the most severe alert with the number of others, a day summary with pressure,
  precipitation nowcast, storms nearby and tiles you switch on and arrange in the settings. A click on the
  temperature opens the temperature forecast, a click on the alert opens the Alerts screen.
- List of places with weather icon, temperature and alert mark. Reorder by dragging; widen the list by
  dragging its edge.
- Each place has its own weather model, ensemble, nowcast source and alert sources, as in the Android app.
- Alerts from MeteoAlarm, the FOSS Public Alert Server and local estimates, merged by the Android rules,
  with a Gantt chart and day boundaries.
- Charts: all 8 charts at once, up to three custom charts, the ensemble envelope and an adjustable chart
  text size.
- Sun and Moon: the same astronomy as in the Android app, the main moon phases on the moon curve and a
  date picker.
- Sea: sea temperature, sea level with model maxima and minima on the curve, waves and their direction.
- Maps: the LibreWXR map page of the Android app (radar with nowcast, satellite, lightning, storm cells).
- Notifications: alerts, custom rules for 26 quantities and 6 phenomena (thunderstorm, hail, fog,
  snowfall, freezing rain, heavy rain), a morning summary of the day, an evening forecast for tomorrow
  and a chosen value at the panel icon: the symbol of the quantity, the value with its unit and, for
  wind, an arrow of the direction.
- Running in the background with an icon in the panel (white or dark after the desktop theme) and start
  after login.
- Backup and restore in the format of the Android app, so settings can move between phone and computer.
- Separate units for temperature, wind, pressure and precipitation; English and Slovak interface
  (English is the default for new installations).
- Flatpak bundle and automatic builds of all packages on GitHub, with RPM packages for Fedora 44 and 45.

## Changed

- Charts are drawn by the app's own code; the bundled Plotly library and the old interface were removed.
- Maps and the radar nowcast come only from LibreWXR; the xWeather and WeatherAPI.com sources were removed.
- Settings are pages as in the Android app.

## Known limitations

- Notifications and summaries work only while the app is running, in a window or in the background.
- On GNOME the panel icon needs the AppIndicator extension. KDE Plasma shows the panel value in the
  tooltip. On Windows the number is written into the tray icon and the full text is in its tooltip.
- In the Flatpak, start after login is not available yet.
- Forecasts, nowcasts and local estimates do not replace official warnings.

## Downloads

| Platform | File |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.1-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather-6.0.1-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.1-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather-6.0.1-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.1-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather_6.0.1-1_all.deb) |
| Flatpak | [PerunWeather-6.0.1.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/PerunWeather-6.0.1.flatpak) |
| Windows | [PerunWeather-6.0.1-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/PerunWeather-6.0.1-windows.zip) |

## Installation

### Fedora

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.0.1-1.fc45.noarch.rpm
```

### Debian

```bash
sudo apt install ./perun-weather_6.0.1-1_all.deb
```

### Flatpak

```bash
flatpak install --user ./PerunWeather-6.0.1.flatpak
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

**Full changelog:** [v5.2.0...v6.0.1](https://github.com/tothpsk/perun-weather/compare/v5.2.0...v6.0.1)
