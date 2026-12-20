<p align="center">
  <img src="docs/perun-weather-icon-512.png" alt="Perun Weather icon" width="128">
</p>

<h1 align="center">Perun Weather</h1>
<p align="center">Version 6.2.0</p>
<p align="center"><em>Weather, made visible.</em></p>

Perun Weather is a weather application for Linux and Windows built around interactive charts.
Instead of icons and a handful of numbers, it shows how forecast variables develop over time,
so you can read the data yourself and judge what it means.

![Perun Weather: the Now screen](docs/screenshots/now.png)

More screenshots are in [docs/screenshots](docs/screenshots) and in the [Screenshots](#screenshots) section below.

## One design, two apps

Perun Weather started as an HTML mockup for the desktop. That first desktop design shaped the
[Perun Weather Android app](https://github.com/tothpsk/perun-weather-android). The Android app then grew on
its own, with new screens, icons and rules, and in version 6 the circle closes: the Android app is now the
reference for the desktop. The desktop app has the same screens, icons, colours, data sources and rules as
Android 1.7.0, laid out for a large window, and both apps read and write the same backup file.

The interface is built with web technologies and shown in a native window: GTK 4 and WebKitGTK on Linux,
Qt WebEngine on Windows.

## Features

- **Now:** current conditions, the most severe alert with the number of others, a day summary, precipitation
  nowcast for the next hour, storms nearby and tiles you can switch on and arrange, including the EFFIS
  fire danger and the aurora
- **Forecast:** days with temperature, precipitation, wind, cloud cover, UV, humidity, visibility, pressure or, where it is switched on for the place, the aurora (Kp),
  and an hour-by-hour chart of the chosen day
- **Charts:** all eight charts at once over the whole forecast range, up to three custom charts and an
  ensemble envelope with adjustable percentiles
- **Maps:** LibreWXR radar with a 60-minute nowcast, satellite, lightning, storm cells and alerts
- **Alerts:** official warnings from MeteoAlarm and the FOSS Public Alert Server worldwide, plus local
  estimates from the forecast, merged as in the Android app and shown in a Gantt chart, and a six-day
  fire danger forecast (Copernicus EFFIS)
- **Nearby events:** recorded earthquakes (EMSC, USGS), lightning detected by satellite (LibreWXR), active
  fires (Copernicus EFFIS/GWIS) and disasters (GDACS: volcanoes, floods, tropical cyclones) within a chosen radius, on a map and in a list
- **Air quality and pollen:** European or US AQI, particulate matter, gases (µg/m³ or ppb) and six pollen types
- **Sun and Moon:** altitude curves, rise and set times, day length, moon phase and main phases for any date, and a day and night map of the world
- **Sea:** sea temperature, sea level with model maxima and minima, waves and their direction for coastal places, switched on for each place in its sources
- **Places:** as many as you like, found by name or coordinates, reordered by dragging, each with its own
  weather model, ensemble, nowcast source, alert sources and switches for the aurora and sea data
- **Notifications:** alerts, custom rules for 26 quantities and 7 phenomena (including fire danger),
  earthquakes, lightning, fires and disasters nearby, the aurora, a morning summary, an evening
  forecast for tomorrow and a chosen value at the panel icon (symbol, value with unit, wind arrow)
- **Background:** keeps running with a panel icon after the window is closed and can start after login
- **Backup:** export and import in the format of the Android app
- Separate units for temperature, wind, pressure and precipitation, adjustable chart text size, English and
  Slovak interface and an (i) explanation next to every value

Maps, nowcasts and local estimates supplement forecasts and official warnings; they do not replace them.

## Release notes

Version 6.2.0 · 2026-12-20: [English](docs/release-notes-6.2.0.md) · [Slovensky](docs/release-notes-6.2.0.sk.md)

Older versions: [6.1.0](docs/release-notes-6.1.0.md) · [6.0.3](docs/release-notes-6.0.3.md) · [5.2.0](docs/release-notes-5.2.0.md) · [5.1.0](docs/release-notes-5.1.0.md) ·
[5.0.0](docs/release-notes-5.0.0.md) · [4.6.0](docs/release-notes-4.6.0.md) · [4.5.1](docs/release-notes-4.5.1.md)

## Screenshots

The pictures live in [docs/screenshots](docs/screenshots).

| | |
|---|---|
| **Now**<br>[![Now](docs/screenshots/now.png)](docs/screenshots/now.png) | **Forecast**<br>[![Forecast](docs/screenshots/forecast.png)](docs/screenshots/forecast.png) |
| **Aurora**<br>[![Aurora](docs/screenshots/aurora.png)](docs/screenshots/aurora.png) | **Charts**<br>[![Charts](docs/screenshots/charts.png)](docs/screenshots/charts.png) |
| **Maps**<br>[![Maps](docs/screenshots/maps.png)](docs/screenshots/maps.png) | **Alerts**<br>[![Alerts](docs/screenshots/alerts.png)](docs/screenshots/alerts.png) |
| **Nearby events**<br>[![Nearby events](docs/screenshots/nearby.png)](docs/screenshots/nearby.png) | **Air quality and pollen**<br>[![Air quality](docs/screenshots/air.png)](docs/screenshots/air.png) |
| **Sun and Moon**<br>[![Sun and Moon](docs/screenshots/sky.png)](docs/screenshots/sky.png) | **Day and night map**<br>[![Day and night map](docs/screenshots/sky-map.png)](docs/screenshots/sky-map.png) |
| **Sea**<br>[![Sea](docs/screenshots/sea.png)](docs/screenshots/sea.png) | **Settings**<br>[![Settings](docs/screenshots/settings.png)](docs/screenshots/settings.png) |

## About the name

Perun is the highest god of the early Medieval Slavic pantheon, the lord of the
sky, thunder, lightning and storms. He was also associated with rain, fertility
and the oak, and his symbols included fire, wind, mountains, the eagle and the
thunder axe.

The name seemed fitting for an application that follows storms, rain and wind
through the data. It refers only to the mythological figure and has no political or religious meaning.

*Source: [Perun on Wikipedia](https://en.wikipedia.org/wiki/Perun).*

## Why I made it

Perun Weather is a hobby project. There are many beautiful weather
applications on Linux, but as someone who likes data, I found their
graphics-first approach less useful than I wanted.

I work as an archaeologist, and planning fieldwork depends on understanding
the weather in detail. After experimenting with vibe coding, I decided to build
an application that fits the way I read forecasts.

## Installation

The packages are on the [Releases](https://github.com/tothpsk/perun-weather/releases) page.

### Fedora (RPM)

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.2.0-1.fc45.noarch.rpm
```

`dnf` installs the required dependencies automatically.

### Debian (DEB)

```bash
sudo apt install ./perun-weather_6.2.0-1_all.deb
```

Use `apt install` with the `./` prefix rather than `dpkg -i`, so that `apt` installs the dependencies for you.
Built for Debian 13 (trixie); the application requires Python 3.12 or newer.

### Flatpak

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user ./PerunWeather-6.2.0.flatpak
```

The Flatpak uses the GNOME 49 runtime from Flathub. Start after login is not available in the Flatpak yet.

### Windows

Download the Windows ZIP, extract all of it into a new folder and run `PerunWeather.exe` from there. Do not run
it from inside the ZIP and do not extract it over an older version; keep all files in the folder together. No separate installation of Python or Qt is needed.

### Panel icon

On KDE Plasma, Cinnamon, Xfce and Windows the icon appears in the panel or the notification area. On GNOME it
needs the [AppIndicator and KStatusNotifierItem Support](https://extensions.gnome.org/extension/615/appindicator-support/)
extension (preinstalled on Fedora Workstation as `gnome-shell-extension-appindicator`).

### Dependencies (Linux)

| Component | Debian package | Fedora package |
|---|---|---|
| Python bindings for GObject | `python3-gi` | `python3-gobject` |
| GTK 4 | `gir1.2-gtk-4.0` | `gtk4` |
| libadwaita | `gir1.2-adw-1` | `libadwaita` |
| WebKitGTK 6 | `gir1.2-webkit-6.0` | `webkitgtk6.0` |

They are installed automatically with the package. You only need them by hand when running from source:

```bash
python3 -m perun_weather.main
```

## Building

GitHub Actions ([.github/workflows/build.yml](.github/workflows/build.yml)) builds the Fedora RPM, the Debian
DEB, the Flatpak bundle and the Windows ZIP for every pull request and on demand. For a tag `v*` it attaches
the packages to a draft release, which is published by hand.

Local builds:

```bash
# Fedora
git archive --format=tar.gz --prefix=perun-weather-6.2.0/ -o ~/rpmbuild/SOURCES/perun-weather-6.2.0.tar.gz HEAD
rpmbuild -ba packaging/perun-weather.spec

# Debian
dpkg-buildpackage -us -uc -b

# Flatpak
flatpak-builder --user --install --force-clean build packaging/flatpak/io.github.tothpsk.PerunWeather.yml

# Windows (PowerShell)
py -m pip install pyside6 pyinstaller
py -m PyInstaller --clean perun_weather_qt_windows.spec
```

## Roadmap

Planned ideas, in no particular order:

- ~~Weather maps and radar~~ (5.1.0)
- ~~Further weather models~~ (4.5)
- ~~.deb version~~ (4.0.1)
- ~~A mobile app~~ ([Android](https://github.com/tothpsk/perun-weather-android))
- ~~Notifications and running in the background~~ (6.0.0)
- ~~Flatpak~~ (6.0.0)
- Historical weather
- A gardening and agriculture panel (soil moisture and drought information)
- Themes

## Feedback

This is a hobby project, so replies may take a while. Bug reports and ideas are
welcome in [Issues](https://github.com/tothpsk/perun-weather/issues).

## License

The source code is released under the [MIT License](LICENSE).
Data from third-party providers remains under the terms of those providers.

## Data sources and attribution

Perun Weather does not generate meteorological data. It fetches and visualises
data from the following services:

- **Weather data by [Open-Meteo.com](https://open-meteo.com/)**, licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
  ([licence details](https://open-meteo.com/en/licence)).
  This covers forecasts, air quality, marine data and the optional 15-minute precipitation nowcast. The application converts
  units and visualises the data. Underlying model data come from national
  weather services and agencies such as DWD, ECMWF, NOAA and DMI; air quality
  data come from the Copernicus Atmosphere Monitoring Service (CAMS). Please see
  the Open-Meteo licence page for the full list and terms.
- **Place search:** [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api),
  based on [GeoNames](https://www.geonames.org/) (CC BY 4.0).
- **Place names for coordinates:** [Nominatim](https://nominatim.openstreetmap.org/),
  © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
- **Official warnings:**
  - [MeteoAlarm](https://feeds.meteoalarm.org): official warnings for Europe,
    aggregated from national meteorological services.
  - [FOSS Public Alert Server](https://github.com/KDE/foss-public-alert-server)
    ([alerts.kde.org](https://alerts.kde.org)): official CAP warnings collected
    from alerting authorities worldwide, a project of KDE and the FOSS Warn team.
- **Sun and Moon:** positions computed in the app with the
  [SunCalc](https://github.com/mourner/suncalc) algorithms (BSD-2-Clause), the same as in the Android app.
- **Charts:** drawn by the application's own code; no chart library is bundled.
- **Weather map layers:** [LibreWXR](https://librewxr.net/): radar, nowcast, satellite, lightning,
  storm cells and alerts from the public instance api.librewxr.net. Weather data via LibreWXR (librewxr.net);
  the attributions of its underlying data providers apply, see the [LibreWXR terms](https://librewxr.net/terms.html).
  Interactive map rendering: **[Leaflet 1.9.4](https://leafletjs.com/)**, bundled locally, under the
  [BSD-2-Clause license](perun_weather/data/leaflet-LICENSE.txt). Leaflet is a software library, not a weather
  data provider.
- **Aurora:** the planetary K index forecast and the 27-day outlook of the
  [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/).
- **Disasters:** [GDACS](https://www.gdacs.org/), the Global Disaster Alert and Coordination System of the United
  Nations and the European Commission: volcanoes, floods and tropical cyclones.
- **Day and night map:** land from [Natural Earth](https://www.naturalearthdata.com/) (public domain).

Map data, map backgrounds and software libraries have separate terms.
Provider credits displayed on the map must be preserved.

### Usage note

The free Open-Meteo API is intended for non-commercial use
([Terms](https://open-meteo.com/en/terms)). If you run a public deployment with
advertising, subscriptions or other commercial use, you need a commercial
Open-Meteo plan.

Weather data may contain errors or omissions. Do not rely on this application as
the only source for safety-critical decisions; consult official warnings.
