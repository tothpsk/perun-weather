# Perun Weather 6.0.3

Dátum vydania: 2026-12-02

## Opravené

- Odstránenie lokality alebo vlastného grafu sa potvrdzuje v dialógu v štýle aplikácie namiesto okna
  prehliadača s cestou k súboru.
- Búrky v okolí: radar je animovaný ako v Android aplikácii. Každý blesk bliká samostatne s krátkou
  žiarou, obrázok už nezhasína celý naraz; lúč má vlečku a búrková bunka sa pohybuje po šípke.

## Na stiahnutie

| Platforma | Súbor |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.3-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather-6.0.3-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.3-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather-6.0.3-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.3-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/perun-weather_6.0.3-1_all.deb) |
| Flatpak | [PerunWeather-6.0.3.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/PerunWeather-6.0.3.flatpak) |
| Windows | [PerunWeather-6.0.3-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.3/PerunWeather-6.0.3-windows.zip) |

## Inštalácia

### Fedora

Vyber balík podľa verzie Fedory (`fc45` pre Fedoru 45, `fc44` pre Fedoru 44):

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

Aplikácia potrebuje GNOME 49 runtime z Flathubu. Ak Flathub ešte nemáš pridaný:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Rozbaľ celý ZIP (Extrahovať všetko) do nového priečinka a spusti `PerunWeather.exe` odtiaľ. Nespúšťaj ho
priamo zo ZIP-u a nerozbaľuj ho cez staršiu verziu; všetky súbory nechaj spolu v priečinku.
Python ani Qt netreba inštalovať zvlášť.

---

**Úplný zoznam zmien:** [v6.0.2...v6.0.3](https://github.com/tothpsk/perun-weather/compare/v6.0.2...v6.0.3)
