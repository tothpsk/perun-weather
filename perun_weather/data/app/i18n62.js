// Texts added in Perun Weather 6.2.0 (Android 1.6.1 to 1.7.0). Loaded right after i18n.js; a text that i18n.js already
// translates is left as it is.
'use strict';
Object.entries({
 "Hodinový úhrn zrážok vrátane snehu (vodný ekvivalent). Modrý stĺpec je dážď, biely sneh, fialový zmiešané zrážky. Pri snehu je pri kurzore aj výška nového snehu.": "Hourly precipitation including snow (water equivalent). Blue bars are rain, white snow, purple mixed precipitation. When it snows, the cursor also shows the depth of fresh snow.",
 "Pri snehu ukazuje hodnota pri kurzore najprv vodný ekvivalent všetkých zrážok a potom výšku nového snehu, napríklad „1,6 mm · sneh 1,2 cm“.": "When it snows, the value at the cursor shows the water equivalent of all precipitation first and then the depth of fresh snow, for example \"1.6 mm · snow 1.2 cm\"."
}).forEach(([k,v])=>{if(!(k in EN))EN[k]=v});
