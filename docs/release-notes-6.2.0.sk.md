# Perun Weather 6.2.0

Dátum vydania: 2026-12-20

Desktopová aplikácia je teraz na úrovni Android aplikácie 1.7.0.

## Pridané

- **Polárna žiara:** geomagnetická aktivita z NOAA Space Weather Prediction Center.
  - Nová dlaždica na obrazovke Teraz ukazuje index Kp, dôvod, prečo je alebo nie je polárna žiara viditeľná
    (potrebné Kp pre lokalitu, Slnko nad obzorom, oblačnosť) a stupnicu Kp. Klik otvorí Predpoveď v režime Polárna žiara.
  - Predpoveď, Polárna žiara: každý deň ukazuje najvyššie Kp na pruhu s Kp, ktoré lokalita potrebuje, a kedy môže
    byť polárna žiara viditeľná (napríklad „môže byť viditeľná o 21:00–24:00“), alebo čo jej bráni. Dni mimo
    3-hodinového zoznamu ukazujú 27-dňový výhľad NOAA. Hodinový graf dňa má riadok Kp s malou polárnou žiarou pod
    každou hodinou so šancou.
  - Notifikácie: jedna notifikácia o najbližšej noci so šancou, najviac raz za noc a lokalitu, pre lokality so
    zapnutou polárnou žiarou. Prepínač je v Nastaveniach, Notifikácie, a zobrazí sa len vtedy, keď má polárnu žiaru
    zapnutú aspoň jedna lokalita.
- **Zdroje lokality, Ostatné zdroje:** Polárna žiara a Morské údaje sa teraz volia pre každú lokalitu zvlášť vlastnými
  prepínačmi. Prepínač morských údajov už nie je na obrazovke More; lokalita bez mora do 30 km si morské údaje vypne
  sama. Lokalita uložená s vypnutými morskými údajmi ostane vypnutá.
- **Udalosti v okolí, katastrofy:** nový typ z GDACS (OSN a Európska komisia): sopky, povodne a tropické cyklóny so
  značkami, bublinou a legendou na mape, detailom v zozname (index explozívnosti, obete, vysídlení a ohrození ľudia)
  a dráhou cyklóny. Zoznamy sa načítavajú po typoch a ukladajú sa na disk.
- **Notifikácie, Udalosti v okolí:** pravidlá pre sopku, povodeň a tropický cyklón v okolí lokality.
- **Slnko a Mesiac:** mapa dňa a noci sveta (pevniny z Natural Earth) so Slnkom, Mesiacom a zvolenou lokalitou.
  Ťahaním po mape sa posúvaš v čase, krok sa volí 15 minút, 1 hodina, 1 deň alebo 7 dní, tlačidlo Teraz vráti
  súčasnosť. Okrúhle tlačidlo vedľa dátumu prepína medzi grafom a mapou.

## Zmenené

- Udalosti v okolí: ikona smeru zoradenia je ikona Android aplikácie; tlačidlá typov a tlačidlá na mape neukazujú
  bubliny nad mapou; nadpis zoznamu je v rovnakej výške ako nadpis výstrah.
- Výstrahy a Udalosti v okolí majú rovnakú šírku bez ohľadu na dĺžku stránky, takže mapa si drží veľkosť.
- Nastavenia, Dlaždice: pri presúvaní dlaždice za ukazovateľom neputuje veľký obrázok a dlaždice majú svetlejšie pozadie.
- Nastavenia, Zdroje údajov: poznámka o morských údajoch a polárnej žiare je v (i) vedľa nadpisu.
- O aplikácii: NOAA SWPC, GDACS a Natural Earth medzi zdrojmi.

## Opravené

- Windows: morské údaje lokality v automatickom režime sa vypnú tam, kde nie je more, a notifikácia o polárnej žiare funguje.
- Obrazovka Grafy už neponúka tlačidlo Polárna žiara, ktoré patrí do Predpovede.

Nastavenia a pravidlá používajú rovnaké kľúče zálohy ako Android aplikácia, takže záloha sa dá preniesť medzi
oboma aplikáciami; zálohy bez nových kľúčov sa obnovia ďalej.

## Na stiahnutie

| Platforma | Súbor |
|---|---|
| Fedora 45 (RPM) | [perun-weather-6.2.0-1.fc45.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather-6.2.0-1.fc45.noarch.rpm) |
| Fedora 44 (RPM) | [perun-weather-6.2.0-1.fc44.noarch.rpm](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather-6.2.0-1.fc44.noarch.rpm) |
| Debian 13 (DEB) | [perun-weather_6.2.0-1_all.deb](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/perun-weather_6.2.0-1_all.deb) |
| Flatpak | [PerunWeather-6.2.0.flatpak](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/PerunWeather-6.2.0.flatpak) |
| Windows | [PerunWeather-6.2.0-windows.zip](https://github.com/tothpsk/perun-weather/releases/download/v6.2.0/PerunWeather-6.2.0-windows.zip) |

## Inštalácia

### Fedora

Vyber balík podľa verzie Fedory (`fc45` pre Fedoru 45, `fc44` pre Fedoru 44):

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

Aplikácia potrebuje GNOME 49 runtime z Flathubu. Ak Flathub ešte nemáš pridaný:

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
```

### Windows

Rozbaľ celý ZIP (Extrahovať všetko) do nového priečinka a spusti `PerunWeather.exe` odtiaľ. Nespúšťaj ho
priamo zo ZIP-u a nerozbaľuj ho cez staršiu verziu; všetky súbory nechaj spolu v priečinku.
Python ani Qt netreba inštalovať zvlášť.

---

**Úplný zoznam zmien:** [v6.1.0...v6.2.0](https://github.com/tothpsk/perun-weather/compare/v6.1.0...v6.2.0)
