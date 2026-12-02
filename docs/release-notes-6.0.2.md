# Perun Weather 6.0.2

Release date: 2026-12-02

A fix release that brings the charts and day lists closer to the Android app.

## Fixed

- The daylight band of all charts and day graphs (Forecast, Air quality and pollen, Now, Charts, Sea,
  Sun and Moon) now runs exactly from sunrise to sunset instead of whole hours.
- Choosing a day on Forecast or Air quality and pollen keeps the day list where it is; it no longer
  jumps to the top.

## Changed

- Forecast shows only the days for which the chosen model gives a forecast; Air quality and pollen
  leaves out empty days at the end.
- An orange dot marks a day with incomplete data on Forecast and on Air quality and pollen, as in the
  Android app.
- Charts: hours that the chosen model leaves empty are filled in from Best match; the chart title says
  "· Best match" and a note names the completed quantities. The other screens keep the model's own data.

## Downloads

| Platform | File |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.2-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather-6.0.2-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.2-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather-6.0.2-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.2-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather_6.0.2-1_all.deb) |
| Flatpak | [PerunWeather-6.0.2.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/PerunWeather-6.0.2.flatpak) |
| Windows | [PerunWeather-6.0.2-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/PerunWeather-6.0.2-windows.zip) |

## Installation

### Fedora

Choose the package for your Fedora version (`fc45` for Fedora 45, `fc44` for Fedora 44):

```bash
sudo dnf install ./perun-weather-6.0.2-1.fc45.noarch.rpm
```

### Debian

```bash
sudo apt install ./perun-weather_6.0.2-1_all.deb
```

### Flatpak

```bash
flatpak install --user ./PerunWeather-6.0.2.flatpak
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

**Full changelog:** [v6.0.1...v6.0.2](https://github.com/tothpsk/perun-weather/compare/v6.0.1...v6.0.2)
