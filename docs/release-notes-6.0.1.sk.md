# Perun Weather 6.0.1

Dátum vydania: 2026-11-30

Verzia 6.0.1 nahrádza verziu 6.0.0, ktorá bola stiahnutá, lebo jej balíky boli zostavené zo staršieho commitu.
Obsah je rovnaký, aký bol plánovaný pre 6.0.0.

Verzia 6 je nová desktopová aplikácia. Prvý desktopový dizajn Perun Weather ovplyvnil Android aplikáciu; teraz
Android aplikácia (1.5.0) ovplyvnila nový dizajn desktopu. Obe aplikácie majú spoločné obrazovky, ikony, farby,
zdroje údajov aj pravidlá.

## Pridané

- Nové rozhranie s obrazovkami Android aplikácie: Teraz, Predpoveď, Grafy, Mapy, Výstrahy, Ovzdušie,
  Slnko a Mesiac a More, s vysvetlivkami (i) ku každej hodnote.
- Teraz: aktuálne podmienky, najzávažnejšia výstraha s počtom ďalších, súhrn dňa s tlakom, nowcast zrážok,
  búrky v okolí a dlaždice, ktoré si zapneš a usporiadaš v nastaveniach. Klik na teplotu otvorí predpoveď
  teploty, klik na výstrahu obrazovku Výstrahy.
- Zoznam lokalít s ikonou počasia, teplotou a značkou výstrahy. Poradie meníš ťahaním, šírku zoznamu
  potiahnutím jeho okraja.
- Každá lokalita má vlastný predpovedný model, ensemble, zdroj nowcastu a zdroje výstrah ako v Androide.
- Výstrahy z MeteoAlarm, FOSS Public Alert Server a lokálne odhady, zlúčené podľa pravidiel z Androidu,
  s Ganttovým grafom a hranicami dní.
- Grafy: všetkých 8 grafov naraz, najviac tri vlastné grafy, ensemble obálka a nastaviteľná veľkosť písma
  v grafoch.
- Slnko a Mesiac: rovnaký astronomický výpočet ako v Androide, hlavné fázy na krivke Mesiaca a výber dátumu.
- More: teplota mora, hladina s modelovými maximami a minimami na krivke, vlny a ich smer.
- Mapy: mapová stránka LibreWXR z Android aplikácie (radar s nowcastom, satelit, blesky, búrkové bunky).
- Notifikácie: výstrahy, vlastné pravidlá pre 26 veličín a 6 javov (búrka, krupobitie, hmla, sneženie,
  mrznúci dážď, silný dážď), ranný prehľad dňa, večerná predpoveď na zajtra a zvolená hodnota pri ikone
  na paneli: ikona veličiny, hodnota s jednotkou a pri vetre šípka smeru.
- Beh na pozadí s ikonou na paneli (biela alebo tmavá podľa témy prostredia) a spustenie po prihlásení.
- Záloha a obnova vo formáte Android aplikácie, nastavenia sa dajú preniesť medzi telefónom a počítačom.
- Samostatné jednotky teploty, vetra, tlaku a zrážok; rozhranie po anglicky aj po slovensky
  (pri novej inštalácii je predvolená angličtina).
- Balík Flatpak a automatické zostavenie všetkých balíkov na GitHube, s RPM balíkmi pre Fedoru 44 a 45.

## Zmenené

- Grafy kreslí vlastný kód aplikácie; pribalená knižnica Plotly a staré rozhranie boli odstránené.
- Mapy a radarový nowcast sú iba z LibreWXR; zdroje xWeather a WeatherAPI.com boli odstránené.
- Nastavenia sú rozdelené na stránky ako v Android aplikácii.

## Známe obmedzenia

- Notifikácie a prehľady fungujú, len kým je aplikácia spustená, v okne alebo na pozadí.
- Na GNOME potrebuje ikona na paneli rozšírenie AppIndicator. KDE Plasma ukáže hodnotu v bublinke pri
  ikone. Na Windows je číslo vpísané do ikony a celý text je v jej bublinke.
- Vo Flatpaku zatiaľ nie je dostupné spustenie po prihlásení.
- Predpovede, nowcast ani lokálne odhady nenahrádzajú oficiálne výstrahy.

## Na stiahnutie

| Platforma | Súbor |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.0.1-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather-6.0.1-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.0.1-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather-6.0.1-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.0.1-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/perun-weather_6.0.1-1_all.deb) |
| Flatpak | [PerunWeather-6.0.1.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/PerunWeather-6.0.1.flatpak) |
| Windows | [PerunWeather-6.0.1-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.0.1/PerunWeather-6.0.1-windows.zip) |

## Inštalácia

### Fedora

Vyber balík podľa verzie Fedory (`fc45` pre Fedoru 45, `fc44` pre Fedoru 44):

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

Aplikácia potrebuje GNOME 49 runtime z Flathubu. Ak Flathub ešte nemáš pridaný:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Rozbaľ celý ZIP (Extrahovať všetko) do nového priečinka a spusti `PerunWeather.exe` odtiaľ. Nespúšťaj ho
priamo zo ZIP-u a nerozbaľuj ho cez staršiu verziu; všetky súbory nechaj spolu v priečinku.
Python ani Qt netreba inštalovať zvlášť.

---

**Úplný zoznam zmien:** [v5.2.0...v6.0.1](https://github.com/tothpsk/perun-weather/compare/v5.2.0...v6.0.1)
