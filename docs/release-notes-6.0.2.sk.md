# Perun Weather 6.0.2

Dátum vydania: 2026-12-02

Opravná verzia, ktorá približuje grafy a zoznamy dní Android aplikácii.

## Opravené

- Pásmo dňa vo všetkých grafoch (Predpoveď, Kvalita ovzdušia a peľ, Teraz, Grafy, More, Slnko a Mesiac)
  ide presne od východu po západ Slnka, nie po celých hodinách.
- Po výbere dňa na obrazovke Predpoveď alebo Kvalita ovzdušia a peľ zostane zoznam dní na mieste
  a neposunie sa na začiatok.

## Zmenené

- Predpoveď ukazuje iba dni, pre ktoré zvolený model dáva predpoveď; Kvalita ovzdušia a peľ vynechá
  prázdne dni na konci.
- Oranžová bodka označí deň s neúplnými údajmi na obrazovke Predpoveď aj Kvalita ovzdušia a peľ, ako
  v Android aplikácii.
- Grafy: hodiny, ktoré zvolený model nemá, sa doplnia z Best match; nadpis grafu uvádza „· Best match“
  a poznámka menuje doplnené veličiny. Ostatné obrazovky ukazujú iba údaje zvoleného modelu.

## Na stiahnutie

| Platforma | Súbor |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.2-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather-6.0.2-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.2-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather-6.0.2-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.2-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/perun-weather_6.0.2-1_all.deb) |
| Flatpak | [PerunWeather-6.0.2.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/PerunWeather-6.0.2.flatpak) |
| Windows | [PerunWeather-6.0.2-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.2/PerunWeather-6.0.2-windows.zip) |

## Inštalácia

### Fedora

Vyber balík podľa verzie Fedory (`fc45` pre Fedoru 45, `fc44` pre Fedoru 44):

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

Aplikácia potrebuje GNOME 49 runtime z Flathubu. Ak Flathub ešte nemáš pridaný:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Rozbaľ celý ZIP (Extrahovať všetko) do nového priečinka a spusti `PerunWeather.exe` odtiaľ. Nespúšťaj ho
priamo zo ZIP-u a nerozbaľuj ho cez staršiu verziu; všetky súbory nechaj spolu v priečinku.
Python ani Qt netreba inštalovať zvlášť.

---

**Úplný zoznam zmien:** [v6.0.1...v6.0.2](https://github.com/tothpsk/perun-weather/compare/v6.0.1...v6.0.2)
