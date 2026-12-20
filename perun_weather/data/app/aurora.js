// Aurora as in Perun Weather for Android 1.7.0 (Aurora.kt, Overview.kt auroraTile, OverviewHelp.kt, LocationSourcePreferences.kt):
// the planetary Kp index of NOAA SWPC (3-hour blocks, observed and predicted) and the 27-day outlook, the Kp the place needs, what
// keeps the aurora out of sight (weak, daylight, overcast) and the Aurora tile of Now. The Sun is AS.sunAlt, the same calculation as
// SunMoonMath.kt. It is a rough estimate, not a warning. NOAA SWPC sends Access-Control-Allow-Origin: *, so the UI asks it directly.
'use strict';

const KP_URL='https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
const KP_OUTLOOK_URL='https://services.swpc.noaa.gov/text/27-day-outlook.txt';
const KP_FRESH_S=15*60,KP_STALE_S=6*3600,OUTLOOK_FRESH_S=6*3600,OUTLOOK_STALE_S=8*86400;
const AURORA_GLOW=['#B47CFF','#3FD8D0','#5CF2A0'],AURORA_OFF='#8A94A6',AURORA_SCALE_OFF='#4B586C';
const NOAA_SITE='https://www.swpc.noaa.gov/';

Object.entries({'Polárna žiara':'Aurora','Bez údajov':'No data','potrebné Kp $1':'needs Kp $1','príliš svetlo':'too much light','zamračené $1 %':'overcast $1 %',
  'Môže byť viditeľná':'May be visible','Teraz nie je viditeľná':'Not visible now','môže byť viditeľná o':'may be visible at','zamračené':'overcast','výhľad NOAA':'NOAA outlook',
  'Ostatné zdroje':'Other sources','Upozorní, keď sa v najbližších 24 hodinách objaví šanca vidieť polárnu žiaru. Najviac raz za noc a lokalitu, pre lokality so zapnutým zdrojom Polárna žiara.':'Notifies when a chance to see the aurora appears in the next 24 hours. At most once a night and place, for places with the Aurora source on.','Ostatné':'Other','Polárna žiara · Kp':'Aurora · Kp','Údaj nedostupný':'Data unavailable','Žiadne':'None','Zapnuté':'On','Vypnuté':'Off',
  'Morské údaje':'Sea data','Morské údaje a polárna žiara sa zapínajú pre každú lokalitu zvlášť v jej zdrojoch (ceruzka vpravo hore, Ostatné).':'The sea data and the aurora are turned on for each place in its sources (pencil at the top right, Other).',
  'Morské údaje sú pre túto lokalitu vypnuté. Zapneš ich v zdrojoch lokality (ceruzka vpravo hore, Ostatné).':'Sea data are off for this place. Turn them on in the sources of the place (pencil at the top right, Other).',
  'Planetárny index Kp (0 až 9) z NOAA SWPC v aktuálnom 3-hodinovom úseku, zaokrúhlený na celé číslo. Biela ryska na stupnici je Kp potrebné pre toto miesto: odhad z geomagnetickej šírky, asi (66 − geomagnetická šírka) / 2; biela bodka je Kp teraz. Žiaru možno vidieť, keď Kp dosiahne potrebnú hodnotu, je tma (slnko aspoň 6° pod obzorom) a nie je zamračené. Keď niečo z toho chýba, je bez šance: bodka, číslo, žiara a zelená časť stupnice (Kp 0–4) sú sivé a pod číslom je dôvod; farby búrok G1 až G5 zostávajú. Pri šanci majú číslo a stupnica farby NOAA a žiara sa rozžiari zeleno až fialovo.':
  'The planetary Kp index (0 to 9) of NOAA SWPC in the current 3-hour block, rounded to a whole number. The white mark on the scale is the Kp this place needs: an estimate from the geomagnetic latitude, about (66 − geomagnetic latitude) / 2; the white dot is the Kp now. The aurora can be seen when Kp reaches that value, it is dark (the Sun at least 6° below the horizon) and it is not overcast. When any of this is missing there is no chance: the dot, the number, the aurora and the green part of the scale (Kp 0–4) are grey and the reason is under the number; the storm colours G1 to G5 stay. With a chance the number and the scale have the NOAA colours and the aurora lights up green to violet.',
  'Zdroj: NOAA Space Weather Prediction Center. Je to orientačný odhad, nie výstraha; svetlo z miest a hory na severe môžu žiaru zakryť.':
  'Source: NOAA Space Weather Prediction Center. This is a rough estimate, not a warning; city lights and hills to the north can hide the aurora.',
  'Zapnuté stiahne Kp z NOAA SWPC a ukáže dlaždicu Polárna žiara a graf Kp v Predpovedi. Predvolene je zapnuté tam, kde môže byť žiara viditeľná (potrebné Kp najviac 6).':
  'On downloads Kp from NOAA SWPC and shows the Aurora tile and the Kp chart in Forecast. It is on by default where the aurora can be seen (needed Kp 6 or less).',
  'Zapnuté stiahne teplotu mora, hladinu a vlny z Open-Meteo Marine a ukáže morské dlaždice a časť More. Predvolene je zapnuté pri pobrežných lokalitách do 30 km.':
  'On downloads the sea temperature, level and waves from Open-Meteo Marine and shows the sea tiles and the Sea section. It is on by default for coastal places within 30 km.'
  }).forEach(([k,v])=>{if(!(k in EN))EN[k]=v});

// ---------- the Kp list and the outlook ----------
/** The JSON of NOAA: objects with time_tag (UTC, without a zone), kp and observed ("observed", "estimated", "predicted"). */
function parseKp(j){const out=[];(Array.isArray(j)?j:[]).forEach(o=>{if(!o||typeof o!=='object')return;const kp=Number(o.kp);if(!Number.isFinite(kp))return;
    const t=parseIso(String(o.time_tag||'').trim().replace(' ','T'));if(t==null)return;out.push({time:t,kp:Math.max(0,Math.min(9,kp)),observed:o.observed!=='predicted'})});
  return out.sort((a,b)=>a.time-b.time)}
/** The block that contains the moment, or null when the list does not reach it. */
function kpAt(points,now){let p=null;for(const x of points){if(x.time<=now)p=x;else break}return p&&now-p.time<3*3600?p:null}
const OUTLOOK_LINE=/^\s*(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})\s+\d+\s+\d+\s+(\d)\s*$/;
/** Lines such as "2026 Dec 15     155          8          3": the date, the radio flux, the Ap index and the largest Kp (UTC days "YYYY-MM-DD"). */
function parseKpOutlook(text){const M={Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12},out={};
  String(text||'').split('\n').forEach(l=>{const m=OUTLOOK_LINE.exec(l);if(!m||!M[m[2]])return;out[m[1]+'-'+String(M[m[2]]).padStart(2,'0')+'-'+String(+m[3]).padStart(2,'0')]=Math.min(9,+m[4])});return out}
const AU={kp:null,outlook:null,loadedAt:0,loading:false,failed:false,force:false};
function auCached(url,maxAge){try{const e=JSON.parse(localStorage.getItem('perun_au:'+url)||'null');return e&&Date.now()/1000-e.t<maxAge?e:null}catch(x){return null}}
function auStore(url,text){const e={t:Date.now()/1000,text};try{localStorage.setItem('perun_au:'+url,JSON.stringify(e))}catch(x){}return e}
/** The text: from the cache while fresh, otherwise from NOAA; when NOAA fails, a cached one up to the stale age. */
async function auText(url,fresh,stale,force){const f=force?null:auCached(url,fresh);if(f)return f.text;
  try{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);const r=await fetch(url,{signal:c.signal,cache:'no-store'});clearTimeout(t);if(!r.ok)throw new Error('HTTP '+r.status);return auStore(url,await r.text()).text}
  catch(x){const s=auCached(url,stale);if(s)return s.text;throw x}}
/** Loads the Kp list (and the outlook, only when the Forecast needs it) when it is older than 15 minutes or after the refresh button. */
function auEnsure(withOutlook){const now=Date.now()/1000;
  if(!AU.loading&&(AU.force||!AU.kp||now-AU.loadedAt>KP_FRESH_S)){const force=AU.force;AU.force=false;AU.loading=true;
    auText(KP_URL,KP_FRESH_S,KP_STALE_S,force).then(t=>{AU.kp=parseKp(JSON.parse(t));AU.failed=!AU.kp.length;AU.loadedAt=Date.now()/1000}).catch(()=>{AU.failed=!AU.kp}).then(()=>{AU.loading=false;auRedraw()})}
  if(withOutlook&&!AU.outlook&&!AU.outLoading){AU.outLoading=true;auText(KP_OUTLOOK_URL,OUTLOOK_FRESH_S,OUTLOOK_STALE_S,false).then(t=>{AU.outlook=parseKpOutlook(t)}).catch(()=>{AU.outlook={}}).then(()=>{AU.outLoading=false;auRedraw()})}}
function auRedraw(){if(S.view==='now'&&tileOn('aurora'))keepScroll(renderNow);else if(S.view==='forecast'&&typeof auForecastRedraw==='function')auForecastRedraw()}
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#refreshBtn'))AU.force=true},true);

// ---------- what the place needs and what keeps the aurora out of sight ----------
const POLE_LAT=80.8,POLE_LON=-72.7,RAD=Math.PI/180;
/** Geomagnetic latitude of the dipole field (IGRF about 2025), negative in the south. */
function geomagneticLatitude(lat,lon){const s=Math.sin(lat*RAD)*Math.sin(POLE_LAT*RAD)+Math.cos(lat*RAD)*Math.cos(POLE_LAT*RAD)*Math.cos((lon-POLE_LON)*RAD);return Math.asin(Math.max(-1,Math.min(1,s)))/RAD}
/** The Kp at which the aurora can be seen over the horizon of the place: about (66 - geomagnetic latitude) / 2; 10 means practically never. */
const neededKp=(lat,lon)=>Math.max(0,Math.min(10,Math.round((66-Math.abs(geomagneticLatitude(lat,lon)))/2)));
const kpInt=kp=>Math.max(0,Math.min(9,Math.round(kp)));
/** The colours of the NOAA scale of geomagnetic storms: Kp under 5, then G1 to G5. */
const kpColor=k=>k<5?'#92D050':k===5?'#F6EB14':k===6?'#FFC800':k===7?'#FF9600':k===8?'#FF0000':'#C80000';
/** What keeps the aurora out of sight; null when it can be seen. */
const auroraBlock=(kp,needed,sunAlt,cloud)=>kp<needed?'weak':sunAlt>-6?'day':Number.isFinite(cloud)&&cloud>=75?'clouds':null;
/** On where the aurora can be seen (needed Kp 6 or less) unless the user chose (auto, on, off). */
const auroraOnFor=(s,lat,lon)=>s.aurora==='on'?true:s.aurora==='off'?false:Number.isFinite(lat)&&Number.isFinite(lon)&&neededKp(lat,lon)<=6;
function auroraOnSel(){const k=APP.state.selected||0,pl=(APP.state.locations||[])[k];return !!pl&&auroraOnFor(placeSources(k),pl.latitude,pl.longitude)}
/** The sea data of the selected place: on, off, or automatic (on until a load finds no sea within 30 km). */
function marineOnSel(){const s=(APP.state.sources||[])[APP.state.selected||0];return s?s.marineOn!==false:!!APP.state.marine_enabled}

// ---------- drawings (Aurora.kt AuroraGlyph, TkAuroraGraphic) ----------
const kpScaleSvg=(w,h,kp,need,chance)=>{const r=h/2,seg=w/10,id='kc'+Math.random().toString(36).slice(2,7),x=v=>(r+(w-2*r)*v/9).toFixed(2);
  const rects=Array.from({length:10},(_,i)=>`<rect x="${(i*seg).toFixed(2)}" y="0" width="${(seg+.2).toFixed(2)}" height="${h}" fill="${chance||i>=5?kpColor(i):AURORA_SCALE_OFF}"/>`).join('');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="overflow:visible;display:block" aria-hidden="true"><defs><clipPath id="${id}"><rect width="${w}" height="${h}" rx="${r}"/></clipPath></defs><g clip-path="url(#${id})">${rects}</g>`+
    (need<=9?`<line x1="${x(need)}" y1="-1" x2="${x(need)}" y2="${h+1}" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>`:'')+
    `<circle cx="${x(kp)}" cy="${r}" r="${r}" fill="#fff"/><circle cx="${x(kp)}" cy="${r}" r="${r-1.5}" fill="${chance?kpColor(kp):AURORA_OFF}"/></svg>`};
/** The aurora: a wavy ribbon with rays of different lengths rising from it, in one gradient (green at the ribbon to violet at the tips) or grey. */
function auroraGlyph(chance,size,solid){const id='ag'+Math.random().toString(36).slice(2,7),y=x=>17-2.2*Math.sin(((x-3)/18)*1.6*Math.PI);let d='M3,'+y(3).toFixed(2);for(let x=3.5;x<=21.0001;x+=.5)d+=' L'+x.toFixed(1)+','+y(x).toFixed(2);
  const rays=[[4.4,9],[7.6,7],[10.8,10],[13.9,6],[17,8],[19.9,5]].map(([x,len])=>`M${x},${(y(x)-.875).toFixed(2)} L${x},${(y(x)-len).toFixed(2)}`).join(' ');
  const paint=solid||(chance?`url(#${id})`:AURORA_OFF);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${chance&&!solid?`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="24"><stop offset="0" stop-color="${AURORA_GLOW[0]}"/><stop offset=".5" stop-color="${AURORA_GLOW[1]}"/><stop offset="1" stop-color="${AURORA_GLOW[2]}"/></linearGradient></defs>`:''}<path d="${d} ${rays}" fill="none" stroke="${paint}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
const auroraGraphic=(kp,need,chance)=>`<div class="auG" style="width:64px;display:flex;flex-direction:column;align-items:center;gap:4px">${auroraGlyph(chance,26)}${kpScaleSvg(64,10,kp,need,chance)}</div>`;

// ---------- the Now tile (Overview.kt auroraTile) ----------
function auroraTileSpec(){auEnsure(false);const title=_t('Polárna žiara'),pt=AU.kp&&kpAt(AU.kp,S.now);
  if(!pt)return tile({title,dot:C.grey,tip:_t('Bez údajov'),help:'aurora',open:'forecast:Aurora',body:sub(_t('Bez údajov'))});
  const la=P.lat,lo=P.lon,need=neededKp(la,lo),k=kpInt(pt.kp),i=hourIndex(P.h.time,S.now),cl=P.h.cloud_cover?P.h.cloud_cover[i]:NaN,sun=AS.sunAlt(S.now,la,lo),block=auroraBlock(k,need,sun,cl);
  const dot=block==null?kpColor(k):C.grey,state=block==null?_t('Môže byť viditeľná'):_t('Teraz nie je viditeľná'),
    why=block==='day'?_t('príliš svetlo'):block==='clouds'?_t('zamračené $1 %').replace('$1',Math.round(cl)):_t('potrebné Kp $1').replace('$1',need);
  return tile({title,dot,tip:state,help:'aurora',open:'forecast:Aurora',body:vu(k,'Kp',block==null?kpColor(k):C.muted)+sub(why,block==='clouds'?'#FFB74D':C.muted),g:auroraGraphic(k,need,block==null)})}
HELP.aurora=()=>[_t('Polárna žiara'),htext(_t('Planetárny index Kp (0 až 9) z NOAA SWPC v aktuálnom 3-hodinovom úseku, zaokrúhlený na celé číslo. Biela ryska na stupnici je Kp potrebné pre toto miesto: odhad z geomagnetickej šírky, asi (66 − geomagnetická šírka) / 2; biela bodka je Kp teraz. Žiaru možno vidieť, keď Kp dosiahne potrebnú hodnotu, je tma (slnko aspoň 6° pod obzorom) a nie je zamračené. Keď niečo z toho chýba, je bez šance: bodka, číslo, žiara a zelená časť stupnice (Kp 0–4) sú sivé a pod číslom je dôvod; farby búrok G1 až G5 zostávajú. Pri šanci majú číslo a stupnica farby NOAA a žiara sa rozžiari zeleno až fialovo.'))+
  [[4,'Kp 0–4'],[5,'Kp 5 G1'],[6,'Kp 6 G2'],[7,'Kp 7 G3'],[8,'Kp 8 G4'],[9,'Kp 9 G5']].map(([k,l])=>hrow(kpColor(k),l,'')).join('')+hrow(AURORA_OFF,_t('Teraz nie je viditeľná'),'')+
  htext(_t('Zdroj: NOAA Space Weather Prediction Center. Je to orientačný odhad, nie výstraha; svetlo z miest a hory na severe môžu žiaru zakryť.'))];

// ---------- the sea data of a place with the switch automatic (marineEnabled, storeMarineRelevance) ----------
/** What the last load found (a sea within 30 km or none) goes to the app, so that an automatic place without sea stops loading it. */
function seaReport(p,rel){setTimeout(()=>{const k=APP.state.selected||0,s=(APP.state.sources||[])[k],pl=(APP.state.locations||[])[k];
  if(!s||s.marine!=='auto'||!pl||Math.abs(pl.latitude-p.lat)>1e-3||s.marineRel===!!rel)return;native('sea_relevant',{index:k,value:!!rel})},0)}


// ---------- Forecast: the Aurora mode (ForecastScreen.kt auroraDayInfo, AuroraDayBar, AuroraChanceLine, AuroraDayGraphic) ----------
const auroraGlyphSolid=(c,size)=>auroraGlyph(false,size,c);
const AU_AMBER='#FFB74D';
/** What the day of the Forecast says: the largest Kp of the day, what the place needs, the hours with a chance (the Kp list of NOAA is
 *  3-hour blocks, each hour takes its block) and what keeps the aurora out of sight. Days beyond the list show the 27-day outlook of NOAA. */
function auroraDay(d){const la=P.lat,lo=P.lon,need=neededKp(la,lo),h=P.h,
    rows=d.idx.map(i=>({i,t:h.time[i],p:AU.kp?kpAt(AU.kp,h.time[i]):null})).filter(r=>r.p);
  if(!rows.length){const o=AU.outlook&&AU.outlook[isoDay(d.start+43200)];
    if(o!=null&&d.start<=dayStart(S.now)+6*86400)return{kp:o,need,chance:false,line:_t('výhľad NOAA'),color:C.muted,outlook:true,at:[]};
    return{kp:null,need,chance:false,line:_t('Údaj nedostupný'),color:C.muted,outlook:false,at:[]}}
  const blocks=rows.map(r=>{const k=kpInt(r.p.kp);return{i:r.i,t:r.t,k,b:auroraBlock(k,need,AS.sunAlt(r.t,la,lo),h.cloud_cover?h.cloud_cover[r.i]:NaN)}}),
    kp=Math.max(...blocks.map(b=>b.k)),at=blocks.filter(b=>b.b==null);
  if(at.length)return{kp,need,chance:true,line:'',color:kpColor(kp),outlook:false,at:at.map(b=>b.t),atIdx:at.map(b=>b.i)};
  if(kp<need)return{kp,need,chance:false,line:_t('potrebné Kp $1').replace('$1',need),color:C.muted,outlook:false,at:[]};
  if(blocks.some(b=>b.b==='clouds'))return{kp,need,chance:false,line:_t('zamračené'),color:AU_AMBER,outlook:false,at:[]};
  return{kp,need,chance:false,line:_t('príliš svetlo'),color:C.muted,outlook:false,at:[]}}
/** "may be visible at 21:00–24:00, 03:00–06:00": consecutive hours are one window, as many windows as fit, the rest as +N. */
function auroraWindows(at){const w=[];at.slice().sort((a,b)=>a-b).forEach(t=>{const l=w[w.length-1];if(l&&l[1]===t)l[1]=t+3600;else w.push([t,t+3600])});
  const clock=(t,end)=>{const s=hhmm(t);return end&&s==='00:00'?'24:00':s},parts=w.map(([a,b])=>clock(a,false)+'–'+clock(b,true));
  return parts.length>2?parts.slice(0,2).join(', ')+' +'+(parts.length-2):parts.join(', ')}
/** The Kp scale of a day: one bar of the height of the track, the white mark at the Kp the place needs and the dot at the Kp of the day;
 *  an outlook day is half transparent. */
function kpDayBar(info){if(info.kp==null)return `<div class="fscale"></div>`;
  const stops=Array.from({length:10},(_,i)=>{const c=info.chance||i>=5?kpColor(i):AURORA_SCALE_OFF;return `${c} ${i*10}% ${(i+1)*10}%`}).join(','),pos=v=>`calc(4px + (100% - 8px) * ${v/9})`,
    alpha=info.outlook?.5:1;
  return `<div class="fscale au"><i class="tr" style="background:linear-gradient(90deg,${stops});opacity:${alpha}"></i>${info.need<=9?`<b class="mk" style="left:${pos(info.need)}"></b>`:''}<span class="dot" style="left:${pos(info.kp)};opacity:${alpha}"><em style="background:${info.chance?kpColor(info.kp):AURORA_OFF}"></em></span></div>`}
function fcAuroraCard(d){const info=auroraDay(d),ix=d.idx,noon=ix.reduce((b,i)=>Math.abs(hourOf(P.h.time[i])-12)<Math.abs(hourOf(P.h.time[b])-12)?i:b,ix[0]),
    partial=ix.filter(i=>ok(V('temperature_2m',i))).length<Math.round((d.end-d.start)/3600),
    top=info.kp==null?`<div class="fv"><b style="color:${C.muted}">–</b></div>`:`<div class="fv"><b style="color:${info.chance?kpColor(info.kp):C.muted}">${info.kp}</b> <span style="color:${C.muted};font-size:14px">Kp</span></div>`,
    line=info.chance?_t('môže byť viditeľná o')+' '+auroraWindows(info.at):info.line,
    gr=info.kp==null?`<span style="color:${C.muted};font-size:24px">–</span>`:auroraGlyph(info.chance,40);
  return `<button class="card fcard${d.start===S.fday?' on':''}" data-fd="${d.start}"><div class="fcTitle"><span><b>${dayName(d.start+43200,S.now)}</b> <small>· ${dmy(d.start+43200)}</small></span>${partial?_t('<span class="inc" data-tip="Neúplné údaje">•</span>'):''}${sym(V('weather_code',noon),24)}<svg width="20" height="20" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" stroke="${C.blue}" stroke-width="2" fill="none" stroke-linecap="round"/></svg></div>
   <div class="fcBody"><div class="fcText">${top}${kpDayBar(info)}<div class="fb"><span style="color:${info.color}">${line}</span></div></div><div class="fcG">${gr}</div></div></button>`}
/** The Kp row of the day meteogram (only where the aurora is on for the place): the Kp of each hour, under it a small aurora at every hour with a chance. */
function auroraRow(d){const h=P.h,info=auroraDay(d),need=neededKp(P.lat,P.lon),kpv=h.time.map(t=>{const p=AU.kp&&kpAt(AU.kp,t);return p?p.kp:null});
  return {icon:c=>auroraGlyphSolid(c,22),label:_t('Polárna žiara · Kp'),zero:true,vals:kpv.map(v=>v==null?null:kpInt(v)),color:i=>ok(kpv[i])?kpColor(kpInt(kpv[i])):C.muted,
    fmt:(i,ch)=>{const v=kpv[i];if(!ok(v))return null;const k=kpInt(v);if(!ch)return String(k);const b=auroraBlock(k,need,AS.sunAlt(h.time[i],P.lat,P.lon),h.cloud_cover?h.cloud_cover[i]:NaN);
      return k+' Kp'+(b==null?' · '+_t('Môže byť viditeľná').toLowerCase():'')},
    marks:info.atIdx||[],markSize:16,markIcon:auroraGlyph(true,16)}}
/** Whether the aurora is on for any saved place: the notification switch is shown only then. */
function auroraAnyOn(){return (APP.state.locations||[]).some((pl,i)=>auroraOnFor(placeSources(i),pl.latitude,pl.longitude))}
function auForecastRedraw(){if(S.view==='forecast'&&auroraOnSel())keepScroll(renderForecastView)}
