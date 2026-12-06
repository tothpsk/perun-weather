# Perun Weather 6.1.0

Release date: 2026-12-06

The desktop app now matches the Android app 1.6.0.

## Added

- **Fire danger:** a new tile on Now shows today's Fire Weather Index of the Copernicus EFFIS model forecast
  with its class and a flame in the class colour. It is on by default, also for saved tile lists, and a click
  opens Alerts on the fire danger panel.
- **Alerts, fire danger panel:** under the alerts chart, a row of six days (today and the next 5) in the EFFIS
  class colours, with the now marker and a cursor on hover. A click on a day opens its detail with validity,
  FWI, ISI, BUI, FFMC, DMC and DC, each with its class and a short explanation. This is a model forecast, not
  an official warning.
- **Alerts, tabs:** the screen has two tabs, Alerts and Nearby events. The app remembers the last one; a click
  on Alerts in the side bar while the screen is open switches between them. The badge still counts only
  official warnings.
- **Nearby events:** a map (OpenStreetMap) and a list of events within the chosen radius:
  - recorded earthquakes from EMSC in Europe and USGS elsewhere, with the world view of M 4.5 and more;
  - lightning detected by satellite (LibreWXR: EUMETSAT MTG LI, NOAA GOES GLM), grouped into storms, refreshed
    every 2 minutes;
  - active fires detected by satellite (Copernicus EFFIS/GWIS from NASA FIRMS and Sentinel-3), refreshed every
    30 minutes.

  Three switches under the map choose the types. A click on a marker shows a bubble, a click on the bubble opens
  the detail in the list. Place names come from OpenStreetMap Nominatim.
- **Settings, Nearby events:** the radius (100 to 2000 km), the minimum magnitude and period of earthquakes, the
  period of lightning, and the period of fires with hiding of low-confidence detections.
- **Notifications:** a Fire danger rule among the phenomena (high, very high or extreme today or tomorrow) and a
  new group Nearby events with Earthquake, Lightning and Fire rules. A click on a notification opens Alerts on
  the right tab with the event or day open.

## Changed

- The footer names the sources briefly (Open-Meteo · MeteoAlarm · EFFIS · More) and wraps onto centred lines;
  the full credits are in About.
- An opened alert has no close cross any more; a click on its header closes it.
- Forecast, humidity: the title reads Humidity and dew point, and each day shows the highest and lowest dew point.
- Sources of a place: Save keeps the editor open; closing with unsaved changes asks first.

## Fixed

- Forecast and Air quality and pollen, the expanded day: the curves run on to midnight and the cursor reaches 24:00.
- Alerts: Open-Meteo is credited only when the local estimates are shown.

Settings and rules use the same backup keys as the Android app, so a backup moves between both apps.

## Downloads

| Platform | File |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.1.0-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather-6.1.0-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.1.0-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather-6.1.0-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.1.0-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather_6.1.0-1_all.deb) |
| Flatpak | [PerunWeather-6.1.0.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/PerunWeather-6.1.0.flatpak) |
| Windows | [PerunWeather-6.1.0-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/PerunWeather-6.1.0-windows.zip) |

## Installation

### Fedora

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.1.0-1.fc45.noarch.rpm
```

### Debian

```bash
sudo apt install ./perun-weather_6.1.0-1_all.deb
```

### Flatpak

```bash
flatpak install --user ./PerunWeather-6.1.0.flatpak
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

**Full changelog:** [v6.0.3...v6.1.0](https://github.com/tothpsk/perun-weather/compare/v6.0.3...v6.1.0)
