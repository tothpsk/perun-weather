// Disasters of the Nearby events tab as in Perun Weather for Android 1.7.0 (Gdacs.kt, NearbyEvents.kt, EventsMap.kt, AlertEvents.kt):
// volcanic eruptions, floods and tropical cyclones of GDACS (Global Disaster Alert and Coordination System of the United Nations
// and the European Commission). Earthquakes and wildfires of GDACS are left out, the app has them from EMSC / USGS and EFFIS.
// Indicative information, not official warnings, so outside the alerts. One request per chosen type for the last 30 days, the
// period of the settings is applied to the answer; cached 30 minutes (an answer up to 6 hours old is shown rather than nothing).
// The UI asks GDACS directly like EMSC and USGS. The detail of an event (VEI, victims, track of a cyclone) comes later.
'use strict';

const GDACS='GDACS',GD_SITE='https://www.gdacs.org/',GD_BASE='https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH';
NB_SITES[GDACS]=GD_SITE;NB_NAMES[GDACS]='GDACS – Global Disaster Alert and Coordination System';
const GD_QUERY_DAYS=30,GD_PAGE=100,GD_CACHE_S=30*60,GD_STALE_S=6*3600,GD_REFRESH_MS=30*60000,GD_PX=8,GD_DAYS=[3,7,14];
// The outlines of PerunGlyphs.kt (VolcanoGlyphD, FloodGlyphD, CycloneGlyphD, DisasterGlyphD), shared by the pills, the cards and the map.
const GD_PATH={
  VO:'M 2.9,19.6 L 8.1,10.6 L 10.1,12.4 L 13.9,12.4 L 15.9,10.6 L 21.1,19.6 M 12,9.4 C 9.9,7.7 14.1,6.1 12,3.9',
  FL:'M 2.9,6.7 C 4.54,5 5.81,5 7.45,6.7 C 9.09,8.4 10.36,8.4 12,6.7 C 13.64,5 14.91,5 16.55,6.7 C 18.19,8.4 19.46,8.4 21.1,6.7 M 2.9,12 C 4.54,10.3 5.81,10.3 7.45,12 C 9.09,13.7 10.36,13.7 12,12 C 13.64,10.3 14.91,10.3 16.55,12 C 18.19,13.7 19.46,13.7 21.1,12 M 2.9,17.3 C 4.54,15.6 5.81,15.6 7.45,17.3 C 9.09,19 10.36,19 12,17.3 C 13.64,15.6 14.91,15.6 16.55,17.3 C 18.19,19 19.46,19 21.1,17.3',
  TC:'M 9.46,11.13 C 9.25,10.8 9.19,10.31 9.38,9.82 C 9.57,9.33 10.01,8.85 10.64,8.62 C 11.27,8.39 12.08,8.41 12.81,8.78 C 13.54,9.15 14.18,9.87 14.47,10.8 C 14.76,11.73 14.68,12.85 14.15,13.84 C 13.62,14.83 12.64,15.66 11.42,16.03 C 10.2,16.4 8.76,16.29 7.49,15.63 C 6.23,14.96 5.18,13.74 4.7,12.23 C 4.22,10.73 4.33,8.96 5.11,7.41 C 5.89,5.86 7.33,4.56 9.12,3.95 C 10.9,3.33 13,3.42 14.85,4.29 C 16.69,5.15 18.26,6.8 19.03,8.85 C 19.81,10.9 19.78,13.34 18.85,15.49 C 17.92,17.65 16.09,19.49 13.79,20.46'};
const DISASTER_GLYPH_D='M 4,9.5 L 9,9.5 L 20,4.5 L 20,19.5 L 9,14.5 L 4,14.5 Z M 9.2,14.8 L 11,20.5 L 13.8,20.5 L 12.5,16.2';
GL.Volcano=[1,[{d:GD_PATH.VO}]];GL.Flood=[1,[{d:GD_PATH.FL}]];GL.Cyclone=[1,[{d:GD_PATH.TC}]];GL.Disaster=[1,[{d:DISASTER_GLYPH_D}]];
// The glyphs of the detail cells (PerunGlyphs.kt: Burst, Memorial, Leaving, People).
GL.Burst=[1,[{d:'M 12,2.9 L 12,6.6 M 12,17.4 L 12,21.1 M 2.9,12 L 6.6,12 M 17.4,12 L 21.1,12 M 5.6,5.6 L 8.2,8.2 M 15.8,15.8 L 18.4,18.4 M 18.4,5.6 L 15.8,8.2 M 8.2,15.8 L 5.6,18.4'},{d:'M 9.7,12 A 2.3,2.3 0 1,0 14.3,12 A 2.3,2.3 0 1,0 9.7,12 Z',fill:1}]];
GL.Memorial=[1,[{d:'M 12,3 L 12,21 M 6.8,8.4 L 17.2,8.4'}]];
GL.Leaving=[1,[{d:'M 6.6,6.8 A 2.6,2.6 0 1,0 11.8,6.8 A 2.6,2.6 0 1,0 6.6,6.8 Z M 3.4,20 C 3.4,15.8 5.9,12.9 9.2,12.9 C 12.5,12.9 15,15.8 15,20'},{d:'M 15.2,11.4 L 21,11.4 M 18.4,8.8 L 21,11.4 L 18.4,14'}]];
GL.People=[1,[{d:'M 5.9,8.3 A 2.6,2.6 0 1,0 11.1,8.3 A 2.6,2.6 0 1,0 5.9,8.3 Z M 2.9,19.6 C 2.9,15.9 5.3,13.6 8.5,13.6 C 11.7,13.6 14.1,15.9 14.1,19.6 M 13.6,6.4 A 2.4,2.4 0 1,0 18.4,6.4 A 2.4,2.4 0 1,0 13.6,6.4 Z M 16.6,11.4 C 19.3,11.6 21.1,13.6 21.1,16.9'}]];
/** The types with their glyph, name and the keys of their settings (gdacsVolcano / gdacsVolcanoLevel and so on). */
const GD_TYPES={VO:{glyph:'Volcano',name:'Sopka',on:'gdacsVolcano',level:'gdacsVolcanoLevel'},FL:{glyph:'Flood',name:'Povodeň',on:'gdacsFlood',level:'gdacsFloodLevel'},
  TC:{glyph:'Cyclone',name:'Tropický cyklón',on:'gdacsCyclone',level:'gdacsCycloneLevel'}};
const GD_LEVELS=['green','orange','red'],GD_COLOR=['#66BB6A','#FFA726','#EF5350'],GD_LNAME=['Zelená','Oranžová','Červená'];

const GD_NOTE='Katastrofy (sopky, povodne a tropické cyklóny) zhromažďuje GDACS, systém OSN a Európskej komisie; úroveň zelená, oranžová alebo červená určuje GDACS. Údaje sú orientačné a nenahrádzajú úradné výstrahy; riaď sa pokynmi miestnych úradov a záchranných služieb.';
Object.entries({'Sopka':'Volcano','Povodeň':'Flood','Tropický cyklón':'Tropical cyclone','Zelená':'Green','Oranžová':'Orange','Červená':'Red',
  'predpoveď':'forecast','Katastrofy':'Disasters','Zasiahnuté krajiny':'Exposed countries','Od':'From','Do':'To','Sila':'Severity','Max. vietor':'Max. wind',
  'Katastrofa (farba podľa úrovne GDACS)':'Disaster (colour by GDACS level)','Katastrofy GDACS sú na mape z celého sveta.':'GDACS disasters are on the map from the whole world.',
  'V okruhu $1 km nebola za zvolené obdobie ($2) zaznamenaná žiadna katastrofa.':'No disaster was recorded within $1 km in the chosen period ($2).',
  'GDACS vrátil maximálny počet udalostí, niektoré môžu chýbať.':'GDACS returned the maximum number of events; some may be missing.',
  'Niektoré katastrofy sa nepodarilo načítať: $1.':'Some disasters could not be loaded: $1.',
  'Poloha je približná: ide o okolie bodu, zaplavené územie môže byť väčšie.':'The position is approximate: it is the surroundings of a point, the flooded area may be larger.',
  '14 dní':'14 days','Minimálna úroveň':'Minimum level','Iba prebiehajúce, bez predpovedí':'Ongoing only, no forecasts','Minimálna kategória':'Minimum category',
  'Všetky':'All','Kat. $1':'Cat. $1','Trasa na mape':'Track on the map','Tropická depresia':'Tropical depression','Tropická búrka':'Tropical storm','nárazy':'gusts',
  'Zasiahnuté obyvateľstvo':'Exposed population','Max. explozivita':'Max. explosivity','Obete':'Victims','Vysídlení':'Displaced','Poloha':'Position','Pribudne neskôr':'Coming later',
  [GD_NOTE]:'Disasters (volcanoes, floods and tropical cyclones) are collected by GDACS, the system of the United Nations and the European Commission; the level green, orange or red is set by GDACS. The data are indicative and do not replace official warnings; follow the instructions of local authorities and rescue services.'
  }).forEach(([k,v])=>{if(!(k in EN))EN[k]=v});

// ---------- settings (GdacsSettings; keys of perun_events; the radius is the shared area) ----------
function gdSettings(){const e=nbUi(),lv=k=>Math.max(0,Math.min(2,e[k]|0)),on=k=>e[k]!==false;
  return {radiusKm:nbSettings().radiusKm,days:GD_DAYS.includes(e.gdacsDays)?e.gdacsDays:7,volcano:on('gdacsVolcano'),flood:on('gdacsFlood'),cyclone:on('gdacsCyclone'),
    volcanoLevel:lv('gdacsVolcanoLevel'),floodLevel:lv('gdacsFloodLevel'),cycloneLevel:lv('gdacsCycloneLevel'),floodCurrent:e.gdacsFloodCurrent===true,
    cycloneCategory:Math.max(0,Math.min(5,e.gdacsCycloneCategory|0)),track:e.gdacsCycloneTrack!==false}}
const gdTypeList=s=>[s.volcano&&'VO',s.flood&&'FL',s.cyclone&&'TC'].filter(Boolean);
const gdPeriod=d=>d===14?_t('14 dní'):nbPeriod(d);
/** Category of a cyclone (Saffir-Simpson from km/h), 0 below the first one or without the wind (gdacsCategoryNumber). */
function gdCategory(e){if(e.type!=='TC'||e.sevValue==null||!/^km\/h$/i.test(e.sevUnit||''))return 0;const k=e.sevValue;return k<119?0:k<154?1:k<178?2:k<209?3:k<252?4:5}
/** The filters of the type of the event (GdacsSettings.shows). */
function gdShows(e,s,now){return e.type==='VO'?e.level>=s.volcanoLevel:e.type==='FL'?e.level>=s.floodLevel&&(!s.floodCurrent||e.from<=now):e.level>=s.cycloneLevel&&(s.cycloneCategory===0||gdCategory(e)>=s.cycloneCategory)}

// ---------- the request and the answer ----------
const gdDay=t=>new Date(t*1000).toISOString().slice(0,10);
/** The list of one type, all alert levels; whole days (UTC), so the URL and its cache entry stay the same within a day. */
const gdUrl=(type,now)=>`${GD_BASE}?eventlist=${type}&alertlevel=green;orange;red&fromdate=${gdDay(now-GD_QUERY_DAYS*86400)}&todate=${gdDay(now)}`;
/** The severity text without the empty ones: volcanoes come with "", floods with "Magnitude 0 ". */
function gdSeverity(o){if(!o)return null;const v=Number(o.severity),t=String(o.severitytext==null?'':o.severitytext).split(/\s+/).filter(Boolean).join(' ');return t&&Number.isFinite(v)&&v>0?t:null}
/** Volcanoes, floods and cyclones of a GDACS event list (GeoJSON); other types and events without an ID, a known level, a position or a start are left out. */
/** The addresses of the detail and of the geometry that the list gives with each event (only GDACS ones). */
const gdUrls=u=>({details:u&&typeof u.details==='string'&&u.details.startsWith(GD_SITE)?u.details:null,geometry:u&&typeof u.geometry==='string'&&u.geometry.startsWith(GD_SITE)?u.geometry:null});
function parseGdacs(j,lat,lon){const fs=j&&Array.isArray(j.features)?j.features:[];
  const events=fs.map(f=>{const p=f&&f.properties;if(!p)return null;const type=String(p.eventtype||'').trim().toUpperCase();if(!GD_TYPES[type])return null;
    const level=GD_LEVELS.indexOf(String(p.alertlevel||'').trim().toLowerCase());if(level<0)return null;
    const eid=Number(p.eventid);if(!Number.isInteger(eid)||eid<0)return null;
    const c=f.geometry&&f.geometry.coordinates;if(!Array.isArray(c))return null;const lo=fin(c[0]),la=fin(c[1]);if(lo==null||la==null||lo<-180||lo>180||la<-90||la>90)return null;
    const txt=k=>p[k]==null?'':String(p[k]).trim(),from=parseIso(txt('fromdate'));if(from==null)return null;let to=parseIso(txt('todate'));if(to==null||to<from)to=from;
    const aff=Array.isArray(p.affectedcountries)?p.affectedcountries:null;
    const country=txt('country')||(aff?[...new Set(aff.map(a=>a&&a.countryname?String(a.countryname).trim():'').filter(Boolean))].join(', '):'');
    const sd=p.severitydata,sv=sd?Number(sd.severity):NaN;
    return {kind:'d',type,id:type+':'+eid,episode:Number(p.episodeid)||0,level,name:txt('eventname'),country,lat:la,lon:lo,from,to,time:from,modified:parseIso(txt('datemodified')),
      severity:gdSeverity(sd),current:txt('iscurrent').toLowerCase()==='true',url:p.url&&typeof p.url.report==='string'&&p.url.report.startsWith(GD_SITE)?p.url.report:null,urls:gdUrls(p.url),
      dist:nbDistKm(lat,lon,la,lo),bearing:bearingDeg(lat,lon,la,lo),sevValue:Number.isFinite(sv)&&sv>0?sv:null,sevUnit:sd&&sd.severityunit?String(sd.severityunit).trim()||null:null}}).filter(Boolean);
  return {events,count:fs.length}}
/** One item per event (the latest episode wins), of the chosen types, that lasted into the period; newest first. The radius is not applied: the map shows distant events too. */
function selectGdacs(events,s,now){const start=now-s.days*86400,by=new Map(),types=gdTypeList(s);
  events.forEach(e=>{const o=by.get(e.id);if(!o||e.episode>o.episode||(e.episode===o.episode&&(e.modified??-Infinity)>=(o.modified??-Infinity)))by.set(e.id,e)});
  return [...by.values()].filter(e=>types.includes(e.type)&&e.to>=start&&gdShows(e,s,now)).sort((a,b)=>b.from-a.from||(a.id<b.id?-1:a.id>b.id?1:0))}

// ---------- loading: when the tab opens, every 30 minutes while it shows, with the refresh button (past the cache) ----------
// GDACS answers slowly (often 10 to 30 seconds), so the tab does not wait for it: the lists of the types are cached 30 minutes in memory and
// on disk (localStorage, as parsed events), a list up to 6 hours old is shown at once while a new one is loading, and each type appears as
// soon as its own list arrives instead of after the slowest one.
const GD={key:'',data:null,failed:false,loading:false,timer:null,active:false,seq:0,mem:new Map(),det:new Map(),busy:new Set(),tick:0};
const GD_STORE='perun_gdacs:';
function gdCacheGet(url){let e=GD.mem.get(url);if(e)return e;
  try{e=JSON.parse(localStorage.getItem(GD_STORE+url)||'null')}catch(x){e=null}
  if(e&&typeof e.t==='number'&&Array.isArray(e.ev)){GD.mem.set(url,e);return e}return null}
function gdCachePut(url,e){GD.mem.set(url,e);
  try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(GD_STORE)&&k!==GD_STORE+url){const o=JSON.parse(localStorage.getItem(k)||'{}');if(!o.t||e.t-o.t>GD_STALE_S)localStorage.removeItem(k)}}
    localStorage.setItem(GD_STORE+url,JSON.stringify(e))}catch(x){}}
/** The list of one type; HTTP 204 is a list without events. */
async function gdFetch(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),45000);
  try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});if(r.status===204)return {features:[]};if(!r.ok)throw new Error('HTTP '+r.status);
    const txt=await r.text();return txt.trim()?JSON.parse(txt):{features:[]}}finally{clearTimeout(t)}}
/** The distance and the direction from the place; the cache keeps the events without them. */
const gdPlace=(ev,lat,lon)=>ev.map(e=>({...e,dist:nbDistKm(lat,lon,e.lat,e.lon),bearing:bearingDeg(lat,lon,e.lat,e.lon)}));
const gdKey=s=>P?[P.lat.toFixed(4),P.lon.toFixed(4),s.radiusKm,s.days,s.volcano,s.flood,s.cyclone,s.volcanoLevel,s.floodLevel,s.cycloneLevel,s.floodCurrent,s.cycloneCategory].join('|'):'';
function gdLoad(force){if(!P||!P.h||!nbOn('d'))return;const s=gdSettings(),lat=P.lat,lon=P.lon,key=gdKey(s),types=gdTypeList(s),now=Date.now()/1000;
  if(GD.key!==key){GD.data=null;GD.failed=false}GD.key=key;const seq=++GD.seq,st={},failed=new Set();let pending=0;
  const publish=()=>{const got=types.filter(t=>st[t]);
    if(types.length&&!got.length){if(failed.size===types.length)GD.failed=true;return}
    GD.failed=false;const all=selectGdacs(got.flatMap(t=>gdPlace(st[t].ev,lat,lon)),s,now);
    GD.data={all,nearby:all.filter(e=>e.dist<=s.radiusKm),settings:s,fetched:Math.max(0,...got.map(t=>st[t].t)),missing:types.filter(t=>!st[t]&&failed.has(t)),capped:got.some(t=>st[t].count>=GD_PAGE)}};
  const draw=()=>{if(S.view==='alerts')keepScroll(renderAlerts)};
  types.forEach(t=>{const url=gdUrl(t,now),e=gdCacheGet(url);
    if(e&&now-e.t<GD_STALE_S)st[t]=e;
    if(e&&!force&&now-e.t<GD_CACHE_S)return;
    pending++;
    gdFetch(url).then(j=>{const a=parseGdacs(j,0,0),n={t:Date.now()/1000,ev:a.events,count:a.count};gdCachePut(url,n);st[t]=n;failed.delete(t)}).catch(()=>{failed.add(t)}).then(()=>{
      if(seq!==GD.seq)return;pending--;if(!pending){GD.loading=false;nbMapLoading(nbBusy())}publish();draw();gdPrefetch()})});
  GD.loading=pending>0;nbMapLoading(nbBusy());publish();if(GD.data||GD.failed)draw();gdPrefetch()}
function gdStart(){if(!nbOn('d')){gdStop();return}const key=gdKey(gdSettings());if(GD.active&&GD.key===key)return;
  GD.active=true;clearInterval(GD.timer);gdLoad(false);GD.timer=setInterval(()=>{if(S.view==='alerts'&&alShown()===1&&!document.hidden)gdLoad(false)},GD_REFRESH_MS)}
function gdStop(){GD.active=false;clearInterval(GD.timer);GD.timer=null}
const gdFind=id=>GD.data?GD.data.all.find(e=>e.id===id)||null:null;

// ---------- texts (Gdacs.kt gdacsTitle, gdacsCountry, gdacsPlaceLine, gdacsSubtitle, gdacsCells, gdacsDetailNote) ----------
const gdTypeName=t=>_t(GD_TYPES[t].name),gdLevelName=l=>_t(GD_LNAME[l]);
/** The locality of a flood or a volcano from its position (Nominatim); a cyclone is mostly over the sea and has its name. */
const gdLocality=(e,p)=>e.type==='TC'?null:(p&&p.name&&p.name.trim()?withoutCountry(p.name,p.country):null);
/** A flood by its locality, a volcano and a cyclone by their name; then the other of the two, the country, the type. */
function gdTitle(e,p){const loc=gdLocality(e,p),type=gdTypeName(e.type);return e.type==='FL'?(loc||e.name||(e.country&&e.country.trim())||type):(e.name||loc||(e.country&&e.country.trim())||type)}
/** The country in the language of the app when the place is known, otherwise the one of GDACS (English); null when it is the title. */
function gdCountry(e,p){const c=(e.type==='TC'?null:(p&&p.country&&p.country.trim()?p.country:null))||e.country;return c&&c.trim()&&c!==gdTitle(e,p)?c:null}
/** What follows the distance on a card: the locality of a volcano (its title is the name) and the country. */
function gdPlaceLine(e,p){const loc=gdLocality(e,p);return [e.type==='VO'&&loc&&loc!==gdTitle(e,p)?loc:null,gdCountry(e,p)].filter(Boolean).join(', ')||null}
const gdWhen=(e,now)=>e.from>now?_t('predpoveď'):eventAgo(e.from,now);
const gdSubtitle=(e,p,now)=>[nbKm(e.dist)+' '+cardinal(e.bearing),gdPlaceLine(e,p),gdWhen(e,now)].filter(Boolean).join(' · ');
/** A cyclone: the text of GDACS (English), the wind speed added only when the text does not have it. */
function gdCycloneLine(e){const text=e.severity,speed=e.sevValue!=null?String(Math.round(e.sevValue)):null,
  wind=e.type==='TC'&&e.sevValue!=null&&/^km\/h$/i.test(e.sevUnit||'')?_t('Max. vietor')+': '+Math.round(e.sevValue)+' km/h':null;
  return [text,wind&&(text==null||speed==null||!text.includes(speed))?wind:null].filter(Boolean).join(' · ')||null}
const gdDetailNote=e=>e.type==='FL'?_t('Poloha je približná: ide o okolie bodu, zaplavené územie môže byť väčšie.'):e.type==='TC'?gdCycloneLine(e):null;
/** Where it is. A flood: region and country (its locality is the title); a volcano: locality, region and country; a cyclone: the countries it reaches. */
function gdRegionCell(e,p){const cell=(l,v)=>({g:'QuakeRegion',l,v});
  if(e.type==='TC')return cell(_t('Zasiahnuté krajiny'),e.country&&e.country.trim()?e.country:'–');
  const country=(p&&p.country&&p.country.trim()?p.country:null)||e.country,title=gdTitle(e,p),loc=gdLocality(e,p);
  return cell(_t('Región'),[...new Set([loc&&loc!==title?loc:null,p&&p.region&&p.region.trim()?p.region:null,country&&country.trim()?country:null].filter(Boolean))].join(', ')||'–')}
const gdCount=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0');
function gdCells(e,p,d){const cell=(g,l,v)=>({g,l,v});
  const left=[cell('QuakePin',_t('Poloha'),positionText(e.lat,e.lon)),gdRegionCell(e,p)];
  if(e.type==='VO'&&e.severity)left.push(cell('Disaster',_t('Sila'),e.severity));
  if(d){if(e.type==='VO'&&d.vei!=null)left.push(cell('Burst',_t('Max. explozivita'),'VEI '+d.vei));
    if(e.type==='FL'&&d.deaths!=null)left.push(cell('Memorial',_t('Obete'),gdCount(d.deaths)));
    if(e.type==='FL'&&d.displaced!=null)left.push(cell('Leaving',_t('Vysídlení'),gdCount(d.displaced)));
    if(e.type==='TC'&&d.exposed!=null)left.push(cell('People',_t('Zasiahnuté obyvateľstvo'),gdCount(d.exposed)))}
  return [left,[cell('QuakeDistance',_t('Vzdialenosť'),nbKm(e.dist)+' '+cardinal(e.bearing)),cell('QuakeTime',_t('Od'),nbTime(e.from)),cell('QuakeTime',_t('Do'),nbTime(e.to))]]}

// ---------- the list ----------
const gdMark=(e,size)=>`<span class="nbMark">${glyph(GD_TYPES[e.type].glyph,GD_COLOR[e.level],size)}</span>`;
const disasterMark=(c,size)=>`<span class="nbMark">${glyph('Disaster',c,size)}</span>`;
/** A disaster: the icon of its type in the colour of its level, the title, the level at the right (DisasterCard). */
function gdCard(e,g){const p=placeOf(e),c=GD_COLOR[e.level],title=gdTitle(e,p);
  return `<button class="nbCard" data-qcard="${esc(e.id)}" data-qopen="${esc(e.id)}" aria-label="${esc(title)}">${gdMark(e,24)}<span class="nbCardT"><b>${esc(title)}</b><small>${esc(gdSubtitle(e,p,g.fetched))}</small></span><em class="gdLevel" style="color:${c}">${esc(gdLevelName(e.level))}</em></button>`}
/** The opened disaster: one button (the report of GDACS), GDACS as the publisher and the source (DisasterDetail). */
function gdDetail(e){const g=GD.data,p=placeOf(e),c=GD_COLOR[e.level];gdDetailLoad(e);
  return eventDetail({id:e.id,color:c,mark:gdMark(e,22),title:gdTitle(e,p),pill:gdLevelName(e.level),line:gdDetailNote(e),cells:gdCells(e,p,gdDetailOf(e.id)),link:e.url?['GDACS ↗',e.url]:null,
    issuer:GDACS,sources:[GDACS,...(p?[NOMINATIM_CREDIT]:[])],updated:e.modified})}
const gdEmpty=g=>`<div class="nbEmpty">${_t('V okruhu $1 km nebola za zvolené obdobie ($2) zaznamenaná žiadna katastrofa.').replace('$1',g.settings.radiusKm).replace('$2',gdPeriod(g.settings.days))}</div>`;
/** Notes under the list: the answer was full, or a type could not be loaded. */
function gdNotes(g){return (g.capped?`<div class="nbCapped">${_t('GDACS vrátil maximálny počet udalostí, niektoré môžu chýbať.')}</div>`:'')+
  (g.missing.length?`<div class="nbCapped">${_t('Niektoré katastrofy sa nepodarilo načítať: $1.').replace('$1',g.missing.map(gdTypeName).join(', '))}</div>`:'')}

// ---------- the map ----------
/** All loaded disasters, drawn outside before inside, weaker before stronger and older before newer, so a red event in the radius is on top.
 *  Inside the radius the disc has the colour of the alert level, outside it is grey (gdacsMapItems of EventsMap.kt); the icon is dark or white by the colour. */
function gdMapItems(g){const inside=new Set(g.nearby.map(e=>e.id));
  return [...g.all].sort((a,b)=>(inside.has(a.id)-inside.has(b.id))||a.level-b.level||a.from-b.from||(a.id<b.id?-1:a.id>b.id?1:0)).map(e=>{const on=inside.has(e.id),c=on?GD_COLOR[e.level]:NB_OUTSIDE;
    const o={id:e.id,k:'d',lat:e.lat,lon:e.lon,r:GD_PX,c,g:glyphOn(c),d:GD_PATH[e.type],in:on},dt=e.type==='TC'&&g.settings.track?gdDetailOf(e.id):null;
    if(dt){if(dt.points.length>=2){o.nm=gdTitle(e,placeOf(e));o.tp=dt.points}else if(dt.track.length)o.trk=dt.track}
    return o})}
const gdPaths={};
const gdPath=d=>gdPaths[d]||(gdPaths[d]=new Path2D(d));
let GdMarker=null;
/** A disaster on the map: a disc in the colour of its level (grey and faded outside the area) with a thin dark outline and the icon of its type
 *  inside, in white or dark (events_map.html Disaster). */
function gdMarkerClass(){if(GdMarker||!window.L||!window.Path2D)return GdMarker;
  GdMarker=window.L.CircleMarker.extend({_updatePath(){const r=this._renderer;if(!r||!r._drawing||this._empty())return;
    const p=this._point,ctx=r._ctx,s=this._radius,o=this.options,k=s*1.5/24;
    nbClean(ctx,o.opacity);ctx.beginPath();ctx.arc(p.x,p.y,s,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();ctx.lineWidth=1;ctx.strokeStyle='rgba(16,19,26,.6)';ctx.stroke();
    if(o.icon){ctx.translate(p.x,p.y);ctx.scale(k,k);ctx.translate(-12,-12);ctx.lineWidth=Math.max(1.3,s*.15)/k;ctx.strokeStyle=o.glyph;ctx.stroke(gdPath(o.icon))}
    ctx.restore()}});return GdMarker}
/** The bubble of a disaster: the title with the muted country, the icon of its type in the colour of the level, then the type (unless it is the title) and the start. */
function gdPopModel(id){const e=gdFind(id);if(!e)return null;const p=placeOf(e),t=gdTitle(e,p),type=gdTypeName(e.type);
  return {id,lat:e.lat,lon:e.lon,r:GD_PX,title:t,country:popupCountry(t,gdPlaceLine(e,p)),mag:type!==t?type:'',sep:type!==t?' · ':'',time:nbTime(e.from),c:GD_COLOR[e.level],icon:GD_PATH[e.type]}}
/** A disaster as in the legend and the outside row: the disc, the icon scaled to 72 % in the middle (disasterSvg of events_map.html). */
const disasterSvg=(c,g,d,size,alpha)=>nbSvg(size,size,`<g opacity="${alpha||1}"><circle cx="12" cy="12" r="11" fill="${c}" stroke="rgba(16,19,26,.6)" stroke-width="1"/>`+
  (d?`<path transform="translate(12 12) scale(.72) translate(-12 -12)" d="${d}" fill="none" stroke="${g}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`:'')+'</g>');
const gdIcon=(d,c)=>`<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/** The legend rows of the disasters: an example (the orange level with the first icon), the icons of the types and the colours of the levels. */
function gdLegendRows(){const sp=(sym,t)=>`<span>${sym}${esc(t)}</span>`;
  return `<div class="lg">${disasterSvg(GD_COLOR[1],glyphOn(GD_COLOR[1]),GD_PATH.VO,18)}<span>${esc(_t('Katastrofa (farba podľa úrovne GDACS)'))}</span></div>`+
    `<div class="lb">${Object.keys(GD_TYPES).map(t=>sp(gdIcon(GD_PATH[t],'#BBC4D2'),gdTypeName(t))).join('')}</div>`+
    `<div class="lb">${GD_COLOR.map((c,i)=>sp(disasterSvg(c,glyphOn(c),'',12),gdLevelName(i))).join('')}</div>`}

// ---------- the detail of an event (GdacsDetail): geteventdata, the population in the buffer, the timeline and the geometry of a cyclone ----------
// The addresses of the detail and of the geometry come with each event of the list; the buffer and the timeline of a cyclone with its detail.
const GD_API='https://www.gdacs.org/gdacsapi/api/';
const gdNum=v=>{const n=parseFloat(String(v==null?'':v).trim());return Number.isFinite(n)?n:null};
/** geteventdata: additionalinfos.vei; the Sendai records added up by their name; the address of the population in the 119 km/h buffer and of the timeline. */
function parseGdacsDetail(j){const p=(j&&j.properties)||{},v=gdNum(p.additionalinfos&&p.additionalinfos.vei),vei=v!=null&&Math.round(v)>=0&&Math.round(v)<=8?Math.round(v):null;
  let deaths=0,displaced=0,hasDeaths=false,hasDisplaced=false;
  (Array.isArray(p.sendai)?p.sendai:[]).forEach(o=>{if(!o)return;const name=String(o.sendainame||'').toLowerCase(),x=gdNum(o.sendaivalue);if(x==null||x<0)return;const n=Math.floor(x);
    if(['dead','death','killed','fatal'].some(w=>name.includes(w))){deaths+=n;hasDeaths=true}else if(name.includes('displac')){displaced+=n;hasDisplaced=true}});
  let buffer=null,timeline=null;(Array.isArray(p.impacts)?p.impacts:[]).forEach(i=>{const r=i&&i.resource;if(!r)return;
    if(!buffer&&typeof r.buffer74==='string'&&r.buffer74.trim())buffer=r.buffer74.trim();if(!timeline&&typeof r.timeline==='string'&&r.timeline.trim())timeline=r.timeline.trim()});
  return {vei,deaths:hasDeaths?deaths:null,displaced:hasDisplaced?displaced:null,buffer,timeline}}
/** getimpact: the first SUMPOP scalar, the people inside the buffer. */
function parseGdacsPopulation(j){for(const d of (j&&Array.isArray(j.datums)?j.datums:[]))for(const x of (d&&Array.isArray(d.datum)?d.datum:[])){const sc=x&&x.scalars&&x.scalars.scalar;
  for(const o of (Array.isArray(sc)?sc:[])){if(o&&String(o.name||'').startsWith('SUMPOP')){const n=gdNum(o.value);if(n!=null)return Math.round(n)}}}return null}
/** getgeometry of a cyclone: the LineString features of the classes Line_Line_N, each a segment of the track, [lat,lon] pairs. */
function parseGdacsTrack(j){return (j&&Array.isArray(j.features)?j.features:[]).map(f=>{if(!f||!String((f.properties||{}).Class||'').startsWith('Line_Line'))return null;
  const gm=f.geometry;if(!gm||gm.type!=='LineString'||!Array.isArray(gm.coordinates))return null;
  const s=gm.coordinates.map(q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1])&&q[1]>=-90&&q[1]<=90&&q[0]>=-180&&q[0]<=180?[q[1],q[0]]:null).filter(Boolean);
  return s.length>=2?s:null}).filter(Boolean)}
const GD_MON={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
/** gettimeline of a cyclone: one item per bulletin plus the forecast points of the latest one, oldest first, one per time. Wind in km/h (GDACS gives m/s). */
function parseGdacsTimeline(j){const it=j&&j.channel&&j.channel.item,items=Array.isArray(it)?it:it?[it]:[];
  const pts=items.map(o=>{if(!o)return null;const la=gdNum(o.latitude),lo=gdNum(o.longitude);if(la==null||lo==null||la<-90||la>90||lo<-180||lo>180)return null;
    const m=/^(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2})$/.exec(String(o.advisory_datetime||'').trim());if(!m||GD_MON[m[2]]==null)return null;
    const t=Date.UTC(+m[3],GD_MON[m[2]],+m[1],+m[4],+m[5])/1000,pos=k=>{const n=gdNum(o[k]);return n!=null&&n>0?n:null},tf=s=>String(s==null?'':s).toLowerCase()==='true';
    return {lat:la,lon:lo,t,actual:tf(o.actual),current:tf(o.current),wind:pos('wind_speed')!=null?pos('wind_speed')*3.6:null,gust:pos('wind_gusts')!=null?pos('wind_gusts')*3.6:null,
      pressure:pos('pressure')!=null?Math.round(pos('pressure')):null,weak:tf(o.alertdecreased),people:pos('pop')!=null?Math.round(pos('pop')):null}}).filter(Boolean);
  const by=new Map();pts.sort((a,b)=>a.t-b.t).forEach(p=>{if(!by.has(p.t))by.set(p.t,p)});return [...by.values()]}
async function gdGet(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),30000);
  try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const txt=await r.text();return txt.trim()?JSON.parse(txt):{}}finally{clearTimeout(t)}}
const gdDetailOf=id=>{const x=GD.det.get(id);return x?x.d:null};
/** The detail of an event, once per 30 minutes: a volcano its VEI, a flood the victims and the displaced, a cyclone the people in the buffer, its timeline and, when
 *  the track is on, its geometry. A part that fails is left out. The tab draws again when it arrives. */
async function gdDetailLoad(e){const now=Date.now()/1000,c=GD.det.get(e.id);if(GD.busy.has(e.id)||(c&&now-c.t<GD_CACHE_S))return;GD.busy.add(e.id);
  try{const u=e.urls||{},det=await gdGet(u.details||`${GD_API}events/geteventdata?eventtype=${e.type}&eventid=${e.id.split(':')[1]}`),a=parseGdacsDetail(det),
      d={vei:a.vei,deaths:a.deaths,displaced:a.displaced,exposed:null,track:[],points:[]};
    if(e.type==='TC'){const [pop,pts,trk]=await Promise.all([a.buffer?gdGet(a.buffer).then(parseGdacsPopulation).catch(()=>null):null,a.timeline?gdGet(a.timeline).then(parseGdacsTimeline).catch(()=>[]):[],
      u.geometry&&gdSettings().track?gdGet(u.geometry).then(parseGdacsTrack).catch(()=>[]):[]]);d.exposed=pop;d.points=pts;d.track=trk}
    GD.det.set(e.id,{t:now,d})}
  catch(x){GD.det.set(e.id,{t:now-GD_CACHE_S+120,d:c?c.d:{vei:null,deaths:null,displaced:null,exposed:null,track:[],points:[]}})}
  finally{GD.busy.delete(e.id);GD.tick++;if(S.view==='alerts')keepScroll(renderAlerts)}}
/** The cyclones of the radius get their track for the map (at most 6, the nearest first) while the track is on. */
function gdPrefetch(){const g=GD.data;if(!g||!g.settings.track)return;g.nearby.filter(e=>e.type==='TC').sort((a,b)=>a.dist-b.dist).slice(0,6).forEach(gdDetailLoad)}

// ---------- the track of a cyclone on the map (events_map.html trackPoints, arrowsOn, trackPopup) ----------
const GD_ARROW_KM=600;
let GdArrow=null,gdTrackPop=null;
/** An arrow on the track, drawn on the canvas like the markers (the icon of the cyclone is added after the tracks, so it is above); 12 px, turned along the track. */
function gdArrowClass(){if(GdArrow||!window.L||!window.Path2D)return GdArrow;const path=new Path2D('M3 2 L10 6 L3 10 L5 6 Z');
  GdArrow=window.L.CircleMarker.extend({_updatePath(){const r=this._renderer;if(!r||!r._drawing||this._empty())return;const p=this._point,ctx=r._ctx,o=this.options;
    nbClean(ctx,o.opacity);ctx.translate(p.x,p.y);ctx.rotate(o.deg*Math.PI/180);ctx.translate(-6,-6);ctx.fillStyle=o.color;ctx.fill(path);
    ctx.lineWidth=1;ctx.strokeStyle='rgba(16,19,26,.75)';ctx.stroke(path);ctx.restore()}});return GdArrow}
function gdArrowAt(layer,lat,lon,deg,c,alpha,tap){const A=gdArrowClass();if(!A)return;const m=new A([lat,lon],{radius:6,color:c,deg,weight:0,opacity:alpha,interactive:!!tap});if(tap)m.on('click',tap);layer.addLayer(m)}
const gdTpCat=w=>{if(!(w>0))return '';const c=[_t('Tropická depresia'),_t('Tropická búrka'),...[1,2,3,4,5].map(n=>_t('Kat. $1').replace('$1',n))];
  return w<63?c[0]:w<119?c[1]:w<154?c[2]:w<178?c[3]:w<209?c[4]:w<252?c[5]:c[6]};
/** The bubble of an arrow: name, time (a forecast says so), the state in words and the wind, the pressure and the people of the bulletin; a click opens the detail. */
function gdTrackPopup(q,p){const M=NB.map;if(!M||!M.map)return;const dv=(cls,t)=>{const d=document.createElement('div');d.className=cls;if(t!=null)d.textContent=t;return d},now=Date.now()/1000,el=dv('qp');el.setAttribute('role','button');
  el.appendChild(dv('qt',q.nm||''));el.appendChild(dv('ql',nbTime(p.t)+(p.fc?' · '+_t('predpoveď')+(p.t<now&&q.iss?' ('+dmy(q.iss)+')':''):'')));
  if(p.w>0){const l=dv('ql'),b=document.createElement('b');l.style.display='block';b.textContent=gdTpCat(p.w);b.style.color=q.c;l.appendChild(b);
    l.appendChild(document.createTextNode(' · '+Math.round(p.w)+' km/h'+(p.g>0?' · '+_t('nárazy')+' '+Math.round(p.g)+' km/h':'')));el.appendChild(l)}
  const x=[];if(p.pr>0)x.push(p.pr+' hPa');if(p.pop>0)x.push(_t('Zasiahnuté obyvateľstvo')+': '+gdCount(p.pop));if(x.length)el.appendChild(dv('ql',x.join(' · ')));
  el.addEventListener('click',ev=>{ev.stopPropagation();nbOpenFromMap(q.id)});
  if(gdTrackPop)gdTrackPop.remove();gdTrackPop=window.L.popup({closeButton:false,className:'qpop',maxWidth:240,autoPanPadding:[12,12],offset:[0,-2]}).setLatLng([p.lat,p.lon]).setContent(el).openOn(M.map)}
function gdArrowsOn(layer,a,b,q,alpha,acc){const k=Math.cos((a.lat+b.lat)/2*Math.PI/180),dx=(b.lon-a.lon)*k,dy=b.lat-a.lat,len=Math.hypot(dx,dy)*111.2;if(!len)return;
  const deg=-Math.atan2(dy,dx)*180/Math.PI;let at=GD_ARROW_KM-acc.d;
  while(at<=len){const t=at/len,n=t<.5?a:b,pt={lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t,t:Math.round((a.t+(b.t-a.t)*t)/3600)*3600,fc:b.fc,w:n.w,g:n.g,pr:n.fc?0:n.pr,pop:n.fc?0:n.pop};
    gdArrowAt(layer,pt.lat,pt.lon,deg,q.c,alpha,()=>gdTrackPopup(q,pt));at+=GD_ARROW_KM}
  acc.d=(acc.d+len)%GD_ARROW_KM}
/** The track from the timeline: a segment ending in a bulletin is solid, one ending in a forecast dotted (fainter once its time has passed). */
function gdTrackPoints(layer,q){const P=q.tp.map(x=>({lat:x.lat,lon:x.lon,t:x.t,fc:!x.actual,w:x.wind||0,g:x.gust||0,pr:x.pressure||0,pop:x.people||0})),now=Date.now()/1000,acc={d:GD_ARROW_KM/2},last=P.filter(p=>!p.fc).pop();q.iss=last?last.t:0;
  for(let i=0;i+1<P.length;i++){const a=P[i],b=P[i+1];if(Math.abs(b.lon-a.lon)>180)continue;const old=b.fc&&b.t<now,op=(q.in?.9:.6)*(old?.5:1);
    layer.addLayer(window.L.polyline([[a.lat,a.lon],[b.lat,b.lon]],{color:q.c,weight:2.5,opacity:op,dashArray:b.fc?'1 6':null,lineCap:'round',interactive:false}));
    gdArrowsOn(layer,a,b,q,Math.min(1,(q.in?.95:.65)*(b.fc?.8:1)*(old?.6:1)),acc)}}
/** The track from the geometry (segments without times): a line and an arrow about every 600 km. */
function gdTrackLines(layer,q){const acc={d:GD_ARROW_KM/2};q.trk.forEach(s=>{if(!Array.isArray(s)||s.length<2)return;layer.addLayer(window.L.polyline(s,{color:q.c,weight:2.5,opacity:q.in?.9:.6,interactive:false}));
  for(let i=0;i+1<s.length;i++){const a={lat:s[i][0],lon:s[i][1]},b={lat:s[i+1][0],lon:s[i+1][1]};if(Math.abs(b.lon-a.lon)>180)continue;
    const k=Math.cos((a.lat+b.lat)/2*Math.PI/180),dx=(b.lon-a.lon)*k,dy=b.lat-a.lat,len=Math.hypot(dx,dy)*111.2;if(!len)continue;const deg=-Math.atan2(dy,dx)*180/Math.PI;let at=GD_ARROW_KM-acc.d;
    while(at<=len){const t=at/len;gdArrowAt(layer,a.lat+(b.lat-a.lat)*t,a.lon+(b.lon-a.lon)*t,deg,q.c,q.in?.95:.65,null);at+=GD_ARROW_KM}acc.d=(acc.d+len)%GD_ARROW_KM}})}
/** Called by the map before the markers are added, so the icon of a cyclone is above every line and arrow. */
function gdDrawTracks(layer,items){items.forEach(q=>{if(q.k!=='d')return;if(q.tp)gdTrackPoints(layer,q);else if(q.trk)gdTrackLines(layer,q)})}

// ---------- settings page (AppSettingsScreen.kt NearbyEventsSettings, disasters) ----------
const gdLevelOpts=()=>[[0,gdLevelName(0)],[1,gdLevelName(1)],[2,gdLevelName(2)]];
function gdSettingsHtml(){const s=gdSettings();let h=sgroup(_t('Obdobie'),chips('gdd',GD_DAYS.map(d=>[d,gdPeriod(d)]),s.days));
  const rows=[['VO',s.volcano,s.volcanoLevel],['FL',s.flood,s.floodLevel],['TC',s.cyclone,s.cycloneLevel]];
  rows.forEach(([t,on,lv])=>{h+=`<label class="setRow"><span><b>${esc(gdTypeName(t))}</b></span><input type="checkbox" class="toggle" data-gdt="${t}"${on?' checked':''}></label>`;
    if(!on)return;h+=sgroup(_t('Minimálna úroveň'),chips('gdl'+t.toLowerCase(),gdLevelOpts(),lv));
    if(t==='FL')h+=`<label class="setRow"><span><b>${esc(_t('Iba prebiehajúce, bez predpovedí'))}</b></span><input type="checkbox" class="toggle" data-gdcur${s.floodCurrent?' checked':''}></label>`;
    if(t==='TC')h+=sgroup(_t('Minimálna kategória'),chips('gdcat',[[0,_t('Všetky')],...[1,2,3,4,5].map(n=>[n,_t('Kat. $1').replace('$1',n)])],s.cycloneCategory))+
      `<label class="setRow"><span><b>${esc(_t('Trasa na mape'))}</b></span><input type="checkbox" class="toggle" data-gdtr${s.track?' checked':''}></label>`});
  return `<div class="card scard"><div class="scTitle"><h3>${_t('Katastrofy')}</h3></div>${h}</div>`}
/** Handlers of the settings page; q(selector, fn) is the helper of renderSettings. */
function gdBindSettings(q){q('[data-gdd]',b=>b.onclick=()=>{nbWrite({gdacsDays:+b.dataset.gdd});renderSettings()});
  q('[data-gdt]',c=>c.onchange=()=>{nbWrite({[GD_TYPES[c.dataset.gdt].on]:c.checked});renderSettings()});
  Object.keys(GD_TYPES).forEach(t=>{const a='gdl'+t.toLowerCase();q('[data-'+a+']',b=>b.onclick=()=>{nbWrite({[GD_TYPES[t].level]:+b.getAttribute('data-'+a)});renderSettings()})});
  q('[data-gdcur]',c=>c.onchange=()=>{nbWrite({gdacsFloodCurrent:c.checked});renderSettings()});
  q('[data-gdcat]',b=>b.onclick=()=>{nbWrite({gdacsCycloneCategory:+b.dataset.gdcat});renderSettings()});
  q('[data-gdtr]',c=>c.onchange=()=>{nbWrite({gdacsCycloneTrack:c.checked});GD.tick++;renderSettings()})}

// ---------- the notification rule of the disasters (NearbyRules.Gdacs*, NearbyNotify.kt; rules.py and nearby.py announce them) ----------
// The threshold of a rule is the minimum level (1 orange, 2 red) + 10 * the category of a cyclone (0 off); extra the distance in km.
const NB_GD_TYPE={nb_gdacs_vo:'VO',nb_gdacs_fl:'FL',nb_gdacs_tc:'TC'};
Object.entries({'od oranžovej':'from orange','od červenej':'from red','alebo Kat. $1':'or Cat. $1','Najnižšia úroveň':'Lowest level','Alebo kategória cyklónu aspoň':'Or cyclone category at least','Vypnuté':'Off',
  'Kontroluje sa pri obnovení na pozadí, najčastejšie každých 15 minút. Každá katastrofa upozorní raz; znova len vtedy, keď sa zvýši jej úroveň alebo kategória cyklónu. Údaje GDACS sú orientačné, nie oficiálna výstraha.':
  'Checked in the background refresh, most often every 15 minutes. Each disaster notifies once; again only when its level or the category of a cyclone rises. The GDACS data are indicative, not an official warning.'}).forEach(([k,v])=>{if(!(k in EN))EN[k]=v});
const gdThreshold=(level,cat)=>Math.max(1,Math.min(2,level))+10*Math.max(0,Math.min(5,cat));
const gdRuleLevel=r=>Math.max(1,Math.min(2,Math.round(r.threshold)%10)),gdRuleCategory=r=>Math.max(0,Math.min(5,Math.floor(Math.round(r.threshold)/10)));
/** "Tropický cyklón · od oranžovej alebo Kat. 3 · do 1000 km" */
function gdRuleLabel(r){const t=NB_GD_TYPE[r.metric],cat=gdRuleCategory(r);
  return gdTypeName(t)+' · '+(gdRuleLevel(r)>=2?_t('od červenej'):_t('od oranžovej'))+(t==='TC'&&cat>0?' '+_t('alebo Kat. $1').replace('$1',cat):'')+' · '+ntWithin(r.extra||0)}
/** The dialog of a rule: the lowest level, for a cyclone also the category, and the distance. */
function gdRuleControls(r,km,note){const t=NB_GD_TYPE[r.metric];
  return sgroup(_t('Najnižšia úroveň'),chips('rgl',[[1,gdLevelName(1)],[2,gdLevelName(2)]],gdRuleLevel(r)))+
    (t==='TC'?sgroup(_t('Alebo kategória cyklónu aspoň'),chips('rgc',[[0,_t('Vypnuté')],...[1,2,3,4,5].map(n=>[n,_t('Kat. $1').replace('$1',n)])],gdRuleCategory(r))):'')+
    sgroup(_t('Vzdialenosť do'),chips('rnx',km([300,500,1000,2000]),Math.round(r.extra||0)))+
    note(_t('Kontroluje sa pri obnovení na pozadí, najčastejšie každých 15 minút. Každá katastrofa upozorní raz; znova len vtedy, keď sa zvýši jej úroveň alebo kategória cyklónu. Údaje GDACS sú orientačné, nie oficiálna výstraha.'))}
