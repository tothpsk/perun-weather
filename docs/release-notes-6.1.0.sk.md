# Perun Weather 6.1.0

Dátum vydania: 2026-12-06

Desktopová aplikácia je teraz na úrovni Android aplikácie 1.6.0.

## Pridané

- **Riziko požiaru:** nová dlaždica na obrazovke Teraz ukazuje dnešný index FWI z modelovej predpovede
  Copernicus EFFIS s triedou a plamienkom vo farbe triedy. Je predvolene zapnutá aj pri uloženom poradí dlaždíc
  a klik otvorí Výstrahy na paneli požiarneho nebezpečenstva.
- **Výstrahy, panel Požiarne nebezpečenstvo – model:** pod grafom výstrah riadok šiestich dní (dnes a ďalších 5)
  vo farbách tried EFFIS so značkou teraz a kurzorom pri prejdení myšou. Klik na deň otvorí detail s platnosťou
  a indexmi FWI, ISI, BUI, FFMC, DMC a DC, každý s triedou a krátkym vysvetlením. Je to modelová predpoveď, nie
  oficiálna výstraha.
- **Výstrahy, karty:** obrazovka má dve karty, Výstrahy a Udalosti v okolí. Aplikácia si pamätá poslednú; klik na
  Výstrahy v bočnom paneli pri otvorenej obrazovke medzi nimi prepína. Odznak stále počíta iba oficiálne výstrahy.
- **Udalosti v okolí:** mapa (OpenStreetMap) a zoznam udalostí v zvolenom okruhu:
  - zaznamenané zemetrasenia z EMSC v Európe a USGS inde, s pohľadom na svet od M 4,5;
  - blesky zachytené satelitom (LibreWXR: EUMETSAT MTG LI, NOAA GOES GLM), zoskupené do búrok, obnova každé 2 minúty;
  - aktívne požiare zachytené satelitom (Copernicus EFFIS/GWIS z NASA FIRMS a Sentinel-3), obnova každých 30 minút.

  Tri prepínače pod mapou vyberajú typy. Klik na značku ukáže bublinu, klik na bublinu otvorí detail v zozname.
  Názvy miest pochádzajú z OpenStreetMap Nominatim.
- **Nastavenia, Udalosti v okolí:** okruh (100 až 2000 km), najmenšia magnitúda a obdobie zemetrasení, obdobie
  bleskov a obdobie požiarov so skrytím detekcií s nízkou spoľahlivosťou.
- **Notifikácie:** pravidlo Požiarne nebezpečenstvo medzi javmi (vysoké, veľmi vysoké alebo extrémne dnes či
  zajtra) a nová skupina Udalosti v okolí s pravidlami Zemetrasenie, Blesk a Požiar. Klik na notifikáciu otvorí
  Výstrahy na správnej karte s otvorenou udalosťou alebo dňom.

## Zmenené

- Pätička uvádza zdroje stručne (Open-Meteo · MeteoAlarm · EFFIS · Viac) a zalamuje sa na centrované riadky;
  plné kredity sú v O aplikácii.
- Otvorená výstraha už nemá krížik; zatvorí sa klikom na hlavičku.
- Predpoveď, vlhkosť: nadpis znie Vlhkosť a rosný bod a každý deň ukazuje najvyšší a najnižší rosný bod.
- Zdroje lokality: Uložiť nechá editor otvorený; pri zatváraní s neuloženými zmenami sa aplikácia najprv spýta.

## Opravené

- Predpoveď a Kvalita ovzdušia a peľ, rozbalený deň: krivky pokračujú do polnoci a kurzor dôjde po 24:00.
- Výstrahy: Open-Meteo sa uvádza iba pri zobrazených lokálnych odhadoch.

Nastavenia a pravidlá používajú rovnaké kľúče zálohy ako Android aplikácia, takže záloha sa dá preniesť medzi
oboma aplikáciami.

## Na stiahnutie

| Platforma | Súbor |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.1.0-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather-6.1.0-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.1.0-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather-6.1.0-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.1.0-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/perun-weather_6.1.0-1_all.deb) |
| Flatpak | [PerunWeather-6.1.0.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/PerunWeather-6.1.0.flatpak) |
| Windows | [PerunWeather-6.1.0-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.1.0/PerunWeather-6.1.0-windows.zip) |

## Inštalácia

### Fedora

Vyber balík podľa verzie Fedory (`fc45` pre Fedoru 45, `fc44` pre Fedoru 44):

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

Aplikácia potrebuje GNOME 49 runtime z Flathubu. Ak Flathub ešte nemáš pridaný:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Rozbaľ celý ZIP (Extrahovať všetko) do nového priečinka a spusti `PerunWeather.exe` odtiaľ. Nespúšťaj ho
priamo zo ZIP-u a nerozbaľuj ho cez staršiu verziu; všetky súbory nechaj spolu v priečinku.
Python ani Qt netreba inštalovať zvlášť.

---

**Úplný zoznam zmien:** [v6.0.3...v6.1.0](https://github.com/tothpsk/perun-weather/compare/v6.0.3...v6.1.0)
