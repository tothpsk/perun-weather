# Perun Weather 6 – desktop design mockup

Static HTML/JS mockup of the version 6 interface, following the Android app 1.5.0 (icons, colours, scales, help texts).
Open `index.html` through a local web server (`python3 -m http.server`) – browsers block `fetch` from `file://`.

- `glyphs.js` – icons generated from the Android sources (PerunGlyphs.kt, AlertHazards.kt, PerunIcons.kt)
- `core.js` – colour scales, formatting, weather symbols, tooltips (hover) and help (click), data loading, astronomy
- `charts.js` – own SVG charts (time chart with shared cursor, day meteogram); no Plotly
- `screens.js` – Now, Forecast, Charts, Maps, Alerts, Air quality, Sun & Moon, Sea
- `fixtures/` – Open-Meteo snapshot of 28 Nov 2026, used when the live API does not answer

Návrh rozhrania verzie 6 podľa Android aplikácie 1.5.0. Spusti cez lokálny server (`python3 -m http.server`).
