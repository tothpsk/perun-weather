// Nearby events of the Alerts screen as in Perun Weather for Android 1.6.0 (NearbyEvents.kt, AlertEvents.kt,
// EventsMap.kt + assets/map/events_map.html, QuakePlaces.kt): earthquakes that have already happened near the place,
// observations with a time, not warnings. The radius list comes from EMSC in Europe and from USGS elsewhere; the map
// also shows the EMSC Europe list and the USGS world feed (M 4.5+, 7 days), grey and faded outside the radius.
// EMSC and USGS send Access-Control-Allow-Origin: *, so the UI asks them directly (cache 10 min, the refresh button
// skips it). Place names come from Nominatim through the Python shell (the app's User-Agent, at most one request per
// second for the whole app), cached in localStorage as Android perun_quake_places.
// Desktop: the map and the list side by side; a click on a dot shows its bubble, a click on the bubble or a right
// click on the dot (the long press of Android) opens the detail in the list.
// Lightning and fires (later steps) are further kinds of the same list: nbItems() and the map items carry a kind.
'use strict';

const NB_RADII=[100,300,500,1000,2000],NB_MAGS=[2.0,2.5,3.0,3.5,4.0,5.0],NB_DAYS=[1,3,7];
const EMSC='EMSC',USGS='USGS';
const NB_SITES={EMSC:'https://www.emsc-csem.org/',USGS:'https://earthquake.usgs.gov/'};
const NB_NAMES={EMSC:'European-Mediterranean Seismological Centre (EMSC)',USGS:'U.S. Geological Survey (USGS)'};
const NOMINATIM_CREDIT='OpenStreetMap Nominatim';
const NB_WORLD_URL='https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',NB_WORLD_MIN=4.5;
/** Android QuakeCacheSeconds. */
const NB_CACHE_S=600;
const NB_OUTSIDE='#9AA6B7',NB_ACCENT='#4FC3F7',NB_PANEL='#202833',NB_EDGE='#4B586C';
const QUAKE_GLYPH_D='M 2.88,12 L 6.9,12 L 8.6,7.2 L 11,17.6 L 13.4,4.4 L 15.5,15.4 L 17.1,12 L 21.12,12';
// The glyphs of the detail cells (PerunGlyphs.kt: SetQuake, QuakeTime, QuakePin, QuakeRegion, QuakeDistance, QuakeDepth, QuakeFelt).
GL.SetQuake=[1,[{d:QUAKE_GLYPH_D}]];
GL.QuakeTime=[1,[{d:'M 3,12 A 9,9 0 1,0 21,12 A 9,9 0 1,0 3,12 Z'},{d:'M 12,7 L 12,12 L 15.5,14.5'}]];
GL.QuakePin=[1,[{d:'M 12,21.5 C 9,17.5 5.5,14 5.5,9.5 A 6.5,6.5 0 0,1 18.5,9.5 C 18.5,14 15,17.5 12,21.5 Z'},{d:'M 9.6,9.5 A 2.4,2.4 0 1,0 14.4,9.5 A 2.4,2.4 0 1,0 9.6,9.5 Z'}]];
GL.QuakeRegion=[1,[{d:'M 3,6 L 9,4 L 15,6 L 21,4 L 21,18 L 15,20 L 9,18 L 3,20 Z'},{d:'M 9,4 L 9,18 M 15,6 L 15,20',m:1}]];
GL.QuakeDistance=[1,[{d:'M 3,12 L 21,12 M 6.5,8.5 L 3,12 L 6.5,15.5 M 17.5,8.5 L 21,12 L 17.5,15.5'}]];
GL.QuakeDepth=[1,[{d:'M 12,3 L 12,16.5 M 7.5,12 L 12,16.5 L 16.5,12'},{d:'M 4,20.5 L 20,20.5'}]];
GL.QuakeFelt=[1,[{d:'M 9.5,8 A 3,3 0 1,0 15.5,8 A 3,3 0 1,0 9.5,8 Z'},{d:'M 5.5,20 C 5.5,15.5 8.5,13 12.5,13 C 16.5,13 19.5,15.5 19.5,20'}]];

// ---------- settings (Android NearbySettings, store perun_events; here ui.events) ----------
const nbUi=()=>((APP.state.ui||{}).events)||{};
function nbSettings(){const e=nbUi();
  return {radiusKm:NB_RADII.includes(e.radius_km)?e.radius_km:1000,minMagnitude:NB_MAGS.find(m=>Math.abs(m-e.min_magnitude)<.01)??2.5,days:NB_DAYS.includes(e.days)?e.days:7}}
function nbWrite(patch){setUi('events',{...nbUi(),...patch})}
const nbPeriod=d=>d===1?_t('1 deň'):d===3?_t('3 dni'):_t('7 dní');
const nbKm=n=>Math.round(n)+' km';
/** "Do 1000 km · M ≥ 2,5 · 7 dní", the summary of the settings row (without the lightning part of Android, coming later). */
function nbSummary(){const s=nbSettings();return _t('Do ')+s.radiusKm+' km · M ≥ '+magText(s.minMagnitude)+' · '+nbPeriod(s.days)}

// ---------- the remembered tab of the Alerts screen (AlertsNavigation.kt AlertsTabState) ----------
/** How long a targeted tab has to stay on screen before it becomes the remembered one (AlertsTabDwellMillis). */
const ALERTS_TAB_DWELL_MS=15000;
const ALT={override:null,timer:null};
const alRemembered=()=>nbUi().alertsTab===1?1:0;
const alShown=()=>ALT.override??alRemembered();
function alDwell(){clearTimeout(ALT.timer);ALT.timer=null;if(ALT.override==null||S.view!=='alerts')return;
  ALT.timer=setTimeout(()=>{ALT.timer=null;if(S.view==='alerts'&&ALT.override!=null)alRemember(ALT.override)},ALERTS_TAB_DWELL_MS)}
/** The user's own choice (a tab click, the rail while on the screen, a stay): written, no override. */
function alRemember(t){ALT.override=null;clearTimeout(ALT.timer);ALT.timer=null;if(alRemembered()!==t)nbWrite({alertsTab:t})}
/** A notification, the Now chips or the fire tile open their tab without changing the remembered one. */
function openAlertsOn(tab){ALT.override=tab!==alRemembered()?tab:null;go('alerts');alDwell()}
/** The rail: on the Alerts screen it switches the shown tab and keeps it; from elsewhere it opens the remembered tab. */
function alertsRail(){if(S.view==='alerts'){alRemember(1-alShown());keepScroll(renderAlerts)}else{ALT.override=null;go('alerts')}}
function alertsTab(t){alRemember(t);renderAlerts();const m=document.querySelector('.main');if(m)m.scrollTop=0}

// ---------- numbers and texts ----------
const magText=m=>m==null?'?':num(m,1);
const magPill=e=>'M '+magText(e.mag);
const shownMag=m=>m==null?0:Math.round(m*10)/10;
/** Magnitude colours of the map dots, the card icon and the number (magnitudeArgb). */
function magColor(m){const x=shownMag(m);return x<2?'#9CCC65':x<3?'#D4E157':x<4?'#FFB74D':x<5?'#FF7043':x<6?'#E53935':'#AD1457'}
/** USGS magnitude classes, the line under the title of the detail. */
function magClass(m){if(m==null)return null;const x=shownMag(m);
  return x<3?_t('Mikro až slabé zemetrasenie – väčšinou ho nebolo cítiť'):x<4?_t('Slabé zemetrasenie – mohli ho pocítiť niektorí ľudia'):x<5?_t('Mierne zemetrasenie – pocítili ho mnohí ľudia'):
    x<6?_t('Stredne silné zemetrasenie'):x<7?_t('Silné zemetrasenie'):x<8?_t('Veľmi silné zemetrasenie'):_t('Ničivé zemetrasenie')}
/** Seismogram on a dot: dark on the light colours, white on the dark ones (glyphOn). */
const glyphOn=c=>luminanceOf(c)>.3?'#10131A':'#FFFFFF';
const quakeDotPx=m=>6.5+Math.max(0,Math.min(6,(m??1)-1))*.25;
function eventAgo(t,now){const m=Math.floor((now-t)/60);
  return m<1?_t('práve teraz'):m<60?_t('pred $1 min').replace('$1',m):m<48*60?_t('pred $1 h').replace('$1',Math.floor(m/60)):_t('pred $1 d').replace('$1',Math.floor(m/1440))}
function magTypeLabel(t){const l=t.trim().toLowerCase();return l.startsWith('ml')?'ML'+l.slice(2):l.startsWith('mb')?l:l[0].toUpperCase()+l.slice(1)}
function magTypeName(t){const l=t.trim().toLowerCase();
  return l.startsWith('ml')?_t('lokálna (Richter)'):l.startsWith('mb')?_t('objemové vlny'):l.startsWith('ms')?_t('povrchové vlny'):l.startsWith('mw')?_t('momentová magnitúda'):l.startsWith('md')?_t('z trvania'):null}
/** "4,6 (mb, objemové vlny)", "4,6 (Mh)" for an unknown type, "4,6" without one. */
function magDetail(m,type){const t=(type||'').trim();if(!t)return magText(m);return magText(m)+' ('+[magTypeLabel(t),magTypeName(t)].filter(Boolean).join(', ')+')'}
/** "49,309° S, 14,835° V" with the compass letters of the app. */
const positionText=(lat,lon)=>num(Math.abs(lat),3)+'° '+cardinal(lat>=0?0:180)+', '+num(Math.abs(lon),3)+'° '+cardinal(lon>=0?90:270);
const feltText=n=>LANG==='en'?n+(n===1?' report':' reports'):n+(n===1?' hlásenie':n>=2&&n<=4?' hlásenia':' hlásení');
const nbTime=t=>dmy(t)+' '+hhmm(t);

// ---------- data (NearbyEvents.kt) ----------
const inEurope=(lat,lon)=>lat>=27&&lat<=72&&lon>=-25&&lon<=45;
const quakeSourceFor=(lat,lon)=>inEurope(lat,lon)?EMSC:USGS;
const rad=d=>d*Math.PI/180;
function nbDistKm(a,b,c,d){const x=Math.sin(rad(c-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(rad(d-b)/2)**2;return 6371*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x))}
function bearingDeg(a,b,c,d){const p1=rad(a),p2=rad(c),dl=rad(d-b),y=Math.sin(dl)*Math.cos(p2),x=Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dl);return (Math.atan2(y,x)*180/Math.PI+360)%360}
/** Start of the period in whole hours (UTC), so the URL (and its cache entry) stays the same within an hour. */
function quakeStart(now,days){const d=new Date(Math.floor((now-days*86400)/3600)*3600*1000);return d.toISOString().slice(0,19)}
function quakeUrl(source,lat,lon,s,now){const start=quakeStart(now,s.days),mag=s.minMagnitude.toFixed(1),la=lat.toFixed(4),lo=lon.toFixed(4);
  return source===EMSC?`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&lat=${la}&lon=${lo}&maxradius=${(s.radiusKm/111.2).toFixed(3)}&minmag=${mag}&starttime=${start}&limit=200`
    :`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${la}&longitude=${lo}&maxradiuskm=${s.radiusKm}&minmagnitude=${mag}&starttime=${start}&orderby=time&limit=200`}
const europeUrl=(s,now)=>`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minlat=27&maxlat=72&minlon=-25&maxlon=45&minmag=${s.minMagnitude.toFixed(1)}&starttime=${quakeStart(now,s.days)}&orderby=time&limit=1000`;
const emscEventUrl=unid=>'https://www.seismicportal.eu/eventdetails.html?unid='+encodeURIComponent(unid);
const parseIso=s=>{if(!s||typeof s!=='string')return null;const t=Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s)?s:s+'Z');return Number.isFinite(t)?t/1000:null};
const fin=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
/** "CZECH REPUBLIC" → "Czech Republic": EMSC names Flynn regions in English capitals. */
const regionName=s=>String(s||'').trim().toLowerCase().replace(/\p{L}+/gu,w=>['of','and','the'].includes(w)?w:w==='rg'?'Region':w[0].toUpperCase()+w.slice(1));
/** "75 km SE of Iwaki, Japan" → "Iwaki, Japan": the distance shown is the one from the place. */
const usgsPlace=s=>String(s||'').trim().replace(/^\d+(\.\d+)?\s*km\s+[NSEW]{1,3}\s+of\s+/,'');
function quakeEvent(o,lat,lon){return {kind:'q',...o,dist:nbDistKm(lat,lon,o.lat,o.lon),bearing:bearingDeg(lat,lon,o.lat,o.lon)}}
/** Earthquakes of an EMSC answer; quarry blasts and other non-earthquake types are left out. */
function parseEmsc(j,lat,lon){return (j&&Array.isArray(j.features)?j.features:[]).map(f=>{const p=f&&f.properties;if(!p||!['ke','se'].includes(p.evtype))return null;
  const c=(f.geometry&&f.geometry.coordinates)||[],la=fin(p.lat)??fin(c[1]),lo=fin(p.lon)??fin(c[0]),t=parseIso(p.time),id=String(p.unid||f.id||'');
  if(la==null||lo==null||t==null||!id)return null;const dep=fin(p.depth)??(fin(c[2])!=null?Math.abs(c[2]):null);
  return quakeEvent({id,time:t,lat:la,lon:lo,title:regionName(p.flynn_region),mag:fin(p.mag),depth:dep,source:EMSC,updated:parseIso(p.lastupdate),magType:p.magtype||null,felt:null,tsunami:false,url:emscEventUrl(id)},lat,lon)}).filter(Boolean)}
/** Earthquakes of a USGS answer; explosions, quarry blasts and the like are left out. */
function parseUsgs(j,lat,lon){return (j&&Array.isArray(j.features)?j.features:[]).map(f=>{const p=f&&f.properties;if(!p||p.type!=='earthquake')return null;
  const c=(f.geometry&&f.geometry.coordinates)||[],lo=fin(c[0]),la=fin(c[1]);if(la==null||lo==null||fin(p.time)==null||!f.id)return null;
  return quakeEvent({id:String(f.id),time:p.time/1000,lat:la,lon:lo,title:usgsPlace(p.place),mag:fin(p.mag),depth:fin(c[2]),source:USGS,updated:fin(p.updated)!=null?p.updated/1000:null,
    magType:p.magType||null,felt:fin(p.felt)!=null?Math.round(p.felt):null,tsunami:p.tsunami===1,url:/^https:\/\//.test(p.url||'')?p.url:null},lat,lon)}).filter(Boolean)}
/** One item per ID (a later update wins), inside the radius, at least the minimum magnitude, within the period; newest first. */
function selectEvents(list,s,now){const by=new Map();list.forEach(e=>{const o=by.get(e.id);if(!o||(e.updated??-Infinity)>=(o.updated??-Infinity))by.set(e.id,e)});
  const from=now-s.days*86400;return [...by.values()].filter(e=>e.dist<=s.radiusKm&&e.time>=from&&e.time<=now+300&&(e.mag??0)>=s.minMagnitude-1e-9).sort((a,b)=>b.time-a.time)}
/** All loaded earthquakes once for the map: the first list wins for an ID, a USGS event that is an EMSC one (90 s, 100 km) is left out. */
function mergeQuakes(lists){const out=new Map();lists.flat().forEach(e=>{if(out.has(e.id))return;
  for(const o of out.values())if(o.source!==e.source&&Math.abs(o.time-e.time)<=90&&nbDistKm(o.lat,o.lon,e.lat,e.lon)<100)return;out.set(e.id,e)});return [...out.values()]}

// The cache of the answers (Android NetCache): in memory, the small radius answers also in localStorage; 10 minutes.
const NB_MEM=new Map();
async function nbFetch(url,force){const now=Date.now()/1000;let e=force?null:NB_MEM.get(url);
  if(!e&&!force)try{e=JSON.parse(localStorage.getItem('perun_ev:'+url)||'null')}catch(x){e=null}
  if(e&&now-e.t<NB_CACHE_S)return e.j;
  const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);
  // EMSC answers 502 now and then: two more tries after a short pause (desktop addition).
  const get=async()=>{for(let i=0;i<2;i++){let r;try{r=await fetch(url,{signal:c.signal,cache:'no-store'})}catch(x){if(c.signal.aborted)throw x;r=null}
      if(r&&r.status<500)return r;await new Promise(f=>setTimeout(f,2000))}return fetch(url,{signal:c.signal,cache:'no-store'})};
  try{const r=await get();
    // EMSC answers 204 without events.
    const txt=r.status===204?'':await r.text();if(!r.ok)throw new Error('HTTP '+r.status);const j=txt.trim()?JSON.parse(txt):{features:[]};
    e={t:now,j};NB_MEM.set(url,e);
    if(txt.length<400000)try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith('perun_ev:')){const o=JSON.parse(localStorage.getItem(k)||'{}');if(!o.t||now-o.t>NB_CACHE_S)localStorage.removeItem(k)}}
      localStorage.setItem('perun_ev:'+url,JSON.stringify(e))}catch(x){}
    return j}finally{clearTimeout(t)}}
// The state of the tab: data of the place and settings, the opened row, the bubble, a detail outside the radius.
const NB={key:'',data:null,failed:false,loading:false,force:false,sel:null,outside:null,tapped:null,tick:0,map:null};
/** Loads the radius list (fails the whole load), the Europe list and the world feed alongside; re-renders after. */
function nbEnsure(){if(!P||!P.h)return;const s=nbSettings(),now=Date.now()/1000,lat=P.lat,lon=P.lon;
  const key=[lat.toFixed(4),lon.toFixed(4),s.radiusKm,s.minMagnitude,s.days].join('|');
  const stale=NB.data&&now-NB.data.now>NB_CACHE_S;
  if(NB.key===key&&!NB.force&&!stale)return;if(NB.loading&&NB.key===key&&!NB.force)return;
  const force=NB.force;if(NB.key!==key){NB.data=null;NB.sel=null;NB.outside=null;nbPopClose()}
  NB.key=key;NB.force=false;NB.loading=true;nbMapLoading(true);
  const src=quakeSourceFor(lat,lon),parse=x=>x===EMSC?parseEmsc:parseUsgs;
  const europe=nbFetch(europeUrl(s,now),force).then(j=>selectEvents(parseEmsc(j,lat,lon).filter(e=>inEurope(e.lat,e.lon)),{...s,radiusKm:Infinity},now)).catch(()=>null);
  const world=nbFetch(NB_WORLD_URL,force).then(j=>selectEvents(parseUsgs(j,lat,lon),{radiusKm:Infinity,minMagnitude:NB_WORLD_MIN,days:7},now)).catch(()=>null);
  const radius=nbFetch(quakeUrl(src,lat,lon,s,now),force).then(j=>selectEvents(parse(src)(j,lat,lon),s,now));
  Promise.all([radius.catch(()=>null),europe,world]).then(([events,eu,wo])=>{if(NB.key!==key)return;NB.loading=false;nbMapLoading(false);
    if(events==null){NB.failed=true;if(!NB.data)NB.data=null}
    else{NB.failed=false;const sources=[EMSC,USGS].filter(x=>x===src||(x===EMSC&&eu)||(x===USGS&&wo));
      NB.data={events,source:src,settings:s,now,europe:eu,world:wo,sources,mapEvents:mergeQuakes([events,eu,wo].filter(Boolean))}}
    if(S.view==='alerts')keepScroll(renderAlerts)})}
/** The rows of the list: earthquakes now; lightning and fires join here later. */
const nbItems=()=>NB.data?NB.data.events:[];
const nbCount=()=>nbItems().length;
const nbFind=id=>NB.data?NB.data.mapEvents.find(e=>e.id===id)||null:null;

// ---------- place names (QuakePlaces.kt, PlaceResolver) ----------
const placeKey=(lat,lon)=>(Math.round(lat*100)/100+0).toFixed(2)+','+(Math.round(lon*100)/100+0).toFixed(2);
const PL={mem:new Map(),visible:new Set(),wanted:new Set(),queue:[],queued:new Set(),failed:new Set(),busy:false,obs:null};
const PL_STORE='perun_quake_places',PL_MAX=3000;
function plStore(){try{return JSON.parse(localStorage.getItem(PL_STORE)||'{}')||{}}catch(x){return {}}}
/** [known, place]: a cached answer, also "no place" (open sea), as Android. */
function plCached(k){const id=LANG+':'+k;if(PL.mem.has(id))return [true,PL.mem.get(id)];const v=plStore()[id];if(v===undefined)return [false,null];
  const p=v==='-'?null:(([name,region,country])=>({name:name||'',region:region||'',country:country||''}))(String(v).split('\u001F'));PL.mem.set(id,p);return [true,p]}
const placeOf=e=>plCached(placeKey(e.lat,e.lon))[1];
/** The answer of the shell: {key, lang, ok, place}; a failed lookup waits for the next visit of the tab. */
function setQuakePlace(r){PL.busy=false;if(!r||!r.key)return plNext();PL.queued.delete(r.key);PL.wanted.delete(r.key);
  if(r.ok&&r.lang===LANG){const id=LANG+':'+r.key,p=r.place&&(r.place.name||r.place.region||r.place.country)?r.place:null;PL.mem.set(id,p);
    try{let st=plStore();if(Object.keys(st).length>PL_MAX)st={};st[id]=p?[p.name||'',p.region||'',p.country||''].join('\u001F'):'-';localStorage.setItem(PL_STORE,JSON.stringify(st))}catch(x){}
    nbPlaceArrived(r.key)}else if(!r.ok)PL.failed.add(r.key);
  plNext()}
function plAsk(e,wanted){const k=placeKey(e.lat,e.lon);if(plCached(k)[0]||PL.failed.has(k))return;if(wanted)PL.wanted.add(k);
  if(!PL.queued.has(k)){PL.queued.add(k);PL.queue.push([e.lat,e.lon,k])}plNext()}
/** One request at a time; cards scrolled away meanwhile are skipped (hundreds of Europe events are never hundreds of requests). */
function plNext(){if(PL.busy)return;while(PL.queue.length){const [lat,lon,k]=PL.queue.shift();
    if(plCached(k)[0]||!(PL.visible.has(k)||PL.wanted.has(k))){PL.queued.delete(k);continue}
    PL.busy=true;native('quake_place',{q:JSON.stringify({lat,lon,lang:LANG,key:k})});
    // A shell that never answers (a browser preview) does not block the queue.
    const t=k;setTimeout(()=>{if(PL.busy&&PL.queued.has(t)){PL.busy=false;PL.queued.delete(t);PL.failed.add(t);plNext()}},20000);return}}
/** Cards ask while they are visible (IntersectionObserver on the scrolling screen). */
function plObserve(){if(PL.obs)PL.obs.disconnect();PL.visible.clear();if(!window.IntersectionObserver)return;
  PL.obs=new IntersectionObserver(es=>es.forEach(x=>{const id=x.target.dataset.qcard,e=nbFind(id);if(!e)return;const k=placeKey(e.lat,e.lon);
    if(x.isIntersecting){PL.visible.add(k);plAsk(e)}else PL.visible.delete(k)}),{root:document.querySelector('.main'),rootMargin:'100px'});
  document.querySelectorAll('[data-qcard]').forEach(c=>PL.obs.observe(c))}
function nbPlaceArrived(k){if(S.view!=='alerts'||alShown()!==1)return;
  // Only the list and the bubble change, the map stays as it is.
  const l=$('nbList');if(l){const m=document.querySelector('.main'),sc=m?m.scrollTop:0;l.innerHTML=nbListHtml();bindNbList();if(m)m.scrollTop=sc}
  if(NB.tapped){const e=nbFind(NB.tapped);if(e&&placeKey(e.lat,e.lon)===k)nbPopup(e,true)}}

// The title rules of QuakePlaces.kt.
function splitPlace(raw){const s=usgsPlace(raw).trim(),i=s.lastIndexOf(', ');if(i<=0||i>=s.length-2)return [s,null];return [s.slice(0,i).trim(),s.slice(i+2).trim()]}
const withoutCountry=(n,c)=>c&&n.endsWith(', '+c)?n.slice(0,-(c.length+2)).trim():n;
const quakeTitle=(e,p)=>p&&p.name&&p.name.trim()?withoutCountry(p.name,p.country):(splitPlace(e.title)[0]||_t('Zemetrasenia'));
const placeArea=p=>{if(!p)return null;const s=[...new Set([p.region,p.country].filter(x=>x&&x.trim()))].join(', ');return s||null};
const quakeCountry=(e,p)=>(p&&p.country&&p.country.trim()?p.country:null)??splitPlace(e.title)[1]??(e.title&&e.title.trim()&&e.title!==quakeTitle(e,p)?e.title:null);
const popupCountry=(t,c)=>!c||c===t||t.endsWith(c)?'':c;
/** "214 km SZ · Česko · pred 15 h". */
const quakeSubtitle=(e,p,now)=>[nbKm(e.dist)+' '+cardinal(e.bearing),quakeCountry(e,p),eventAgo(e.time,now)].filter(Boolean).join(' · ');

// ---------- the map (events_map.html in the main page, the bundled Leaflet) ----------
const NB_SEIS=[[2,12],[7,12],[9.5,5],[14,19],[16.5,12],[22,12]];
const seisD=(cx,cy,half)=>NB_SEIS.map((q,i)=>(i?'L':'M')+(cx+(q[0]-12)/12*half).toFixed(2)+','+(cy+(q[1]-12)/12*half).toFixed(2)).join(' ');
const nbSvg=(w,h,inner)=>`<svg width="${w}" height="${h}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const quakeSvg=(c,g,size,alpha)=>nbSvg(size,size,`<g opacity="${alpha||1}"><circle cx="12" cy="12" r="11" fill="${c}" stroke="rgba(16,19,26,.6)" stroke-width="1"/><path d="${seisD(12,12,8.6)}" fill="none" stroke="${g}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></g>`);
const NB_PIN_SVG=nbSvg(14,18,'<path d="M12 23C10 20 3 13 3 8.5a9 9 0 0 1 18 0C21 13 14 20 12 23Z" fill="#e53935" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="8.5" r="3.2" fill="#fff"/>');
const NB_RING_SVG=nbSvg(18,18,'<circle cx="12" cy="12" r="9" fill="none" stroke="#9575CD" stroke-width="2.2" stroke-dasharray="4 3"/>');
const NB_BANDS=[['< 2',1.5],['2–3',2.5],['3–4',3.5],['4–5',4.5],['5–6',5.5],['≥ 6',6.5]];
const NB_TOOL_SVG={home:'<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  world:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  refresh:'<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".6" fill="#E8EAF0"/>'};
/** Leaflet sets the dash of the dashed circle on the shared canvas context: every marker resets it (events_map.html clean). */
function nbClean(ctx,alpha){ctx.save();ctx.setLineDash([]);ctx.lineDashOffset=0;ctx.globalAlpha=alpha;ctx.lineJoin='round';ctx.lineCap='round'}
let NbQuake=null;
function nbQuakeClass(){if(NbQuake||!window.L)return NbQuake;
  // An earthquake: a disc in the magnitude colour (grey and faded outside the area) with the seismogram, simplified to one swing.
  NbQuake=window.L.CircleMarker.extend({_updatePath(){const r=this._renderer;if(!r||!r._drawing||this._empty())return;
    const p=this._point,ctx=r._ctx,s=this._radius,o=this.options,half=s*.78;
    nbClean(ctx,o.opacity);ctx.beginPath();ctx.arc(p.x,p.y,s,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();ctx.lineWidth=1;ctx.strokeStyle='rgba(16,19,26,.6)';ctx.stroke();
    ctx.beginPath();NB_SEIS.forEach((q,i)=>{const x=p.x+(q[0]-12)/12*half,y=p.y+(q[1]-12)/12*half;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
    ctx.lineWidth=Math.max(1.5,s*.2);ctx.strokeStyle=o.glyph;ctx.stroke();ctx.restore()}});return NbQuake}
/** OSM tiles drawn 1 px larger than their grid: at the half zoom steps (zoomSnap .5, as Android) the scaled tiles meet at
 *  fractional pixels and WebKitGTK and Chromium leave thin dark seams of the map background between them; the overlap hides them. */
let NbTile=null;
function nbTileClass(){if(NbTile)return NbTile;const T=window.L.TileLayer;
  NbTile=T.extend({_initTile(t){T.prototype._initTile.call(this,t);const s=this.getTileSize();t.style.width=(s.x+1)+'px';t.style.height=(s.y+1)+'px'}});return NbTile}
/** The map box, created once and moved into each render of the tab (the tiles and the view stay). */
function nbMapBox(){if(NB.map)return NB.map;const Lf=window.L;const box=document.createElement('div');box.className='nbMapBox';
  const tool=(id,label)=>`<button class="nbBubble" id="${id}" aria-label="${esc(label)}" data-tip="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${NB_TOOL_SVG[id.slice(2).toLowerCase()]}</svg></button>`;
  box.innerHTML=`<div class="nbMap" id="nbMapEl" role="application"></div><div class="nbTools">${tool('nbHome',_t('Späť na lokalitu a okruh'))}${tool('nbWorld',_t('Celý svet'))}${tool('nbRefresh',_t('Obnoviť udalosti v okolí'))}${tool('nbInfo',_t('Legenda mapy'))}</div>
    <div class="nbLegend" id="nbLegend" role="dialog" hidden></div><div class="nbMsg" id="nbMsg" role="status" hidden></div>`;
  const M={box,map:null,loc:null,km:0,circle:null,pin:null,dots:null,ring:null,sel:null,touched:false,drawn:null};NB.map=M;
  const $b=id=>box.querySelector('#'+id);
  if(!Lf){const m=$b('nbMsg');m.textContent=_t('Mapu sa nepodarilo načítať.');m.hidden=false;return M}
  const map=Lf.map($b('nbMapEl'),{center:[48.7,19.1],zoom:5,minZoom:1,maxZoom:12,zoomSnap:.5,worldCopyJump:true,renderer:Lf.canvas({tolerance:8})});M.map=map;
  map.attributionControl.setPrefix('Leaflet');
  // Only the required credit "Leaflet | © OpenStreetMap contributors"; the event sources are in the source line under the list.
  new (nbTileClass())('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:12,maxNativeZoom:12,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  Lf.control.scale({position:'bottomleft',metric:true,imperial:false}).addTo(map);
  M.dots=Lf.layerGroup().addTo(map);
  map.on('mousedown',()=>{M.touched=true});map.on('click',()=>{$b('nbLegend').hidden=true});
  $b('nbHome').onclick=()=>{M.touched=false;nbHome(true)};
  $b('nbWorld').onclick=()=>{M.touched=true;map.flyTo([25,10],1,{duration:.8})};
  $b('nbRefresh').onclick=()=>{if(!NB.loading){NB.force=true;nbEnsure()}};
  $b('nbInfo').onclick=ev=>{ev.stopPropagation();const l=$b('nbLegend');if(l.hidden)nbLegend();else l.hidden=true};
  $b('nbLegend').onclick=()=>{$b('nbLegend').hidden=true};
  // A link of the attribution opens in the browser (open_url), not in the app window.
  box.addEventListener('click',ev=>{const a=ev.target.closest('a[href]');if(a&&box.contains(a)){ev.preventDefault();ev.stopPropagation();native('open_url',{url:a.href})}},true);
  // The right click is the long press of Android: it opens the detail of the nearest dot.
  $b('nbMapEl').addEventListener('contextmenu',ev=>{ev.preventDefault();const pt=map.mouseEventToContainerPoint(ev);let best=null,bd=1e9;
    (M.drawn||[]).forEach(q=>{const d=map.latLngToContainerPoint([q.lat,q.lon]).distanceTo(pt);if(d<=q.r+10&&d<=bd){bd=d;best=q}});if(best)nbOpenFromMap(best.id)});
  if(window.ResizeObserver)new ResizeObserver(()=>{map.invalidateSize(false);if(!M.touched&&M.loc)nbHome(false)}).observe($b('nbMapEl'));
  return M}
function nbMapLoading(on){const b=NB.map&&NB.map.box.querySelector('#nbRefresh');if(b){b.classList.toggle('busy',!!on);b.setAttribute('aria-busy',on?'true':'false')}}
function nbHome(animate){const M=NB.map;if(!M||!M.map||!M.loc)return;M.map.invalidateSize(false);const sz=M.map.getSize();if(!sz.x||!sz.y)return;
  M.map.fitBounds(window.L.latLng(M.loc).toBounds(M.km*2000),{padding:[10,10],animate:!!animate})}
/** Place, radius circle and pin; the view fits the radius when they changed. */
function nbMapPlace(){const M=nbMapBox(),Lf=window.L;if(!M.map)return;const s=nbSettings();
  const moved=!M.loc||M.loc[0]!==P.lat||M.loc[1]!==P.lon||M.km!==s.radiusKm;M.loc=[P.lat,P.lon];M.km=s.radiusKm;
  if(M.circle)M.circle.remove();M.circle=Lf.circle(M.loc,{radius:M.km*1000,color:'#9575CD',weight:2,dashArray:'6 6',fill:false,interactive:false}).addTo(M.map);
  const icon=Lf.divIcon({className:'nbPin',iconSize:[26,35],iconAnchor:[13,34],html:'<svg xmlns="http://www.w3.org/2000/svg" width="26" height="35" viewBox="0 0 36 48" aria-hidden="true" style="display:block;overflow:visible;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))"><path d="M18 46C15 42 2 28 2 18a16 16 0 0 1 32 0c0 10-13 24-16 28Z" fill="#e53935" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="18" cy="18" r="6" fill="#fff"/></svg>'});
  if(M.pin)M.pin.setLatLng(M.loc);else M.pin=Lf.marker(M.loc,{icon,keyboard:false,interactive:false,zIndexOffset:1000}).addTo(M.map);
  M.box.querySelector('#nbMapEl').setAttribute('aria-label',_t('Mapa udalostí v okolí, okruh $1 km').replace('$1',M.km));
  if(moved){nbPopClose();M.touched=false;nbHome(false)}}
/** The dots: inside the radius last (drawn on top), each list by time; outside grey and faded. */
function nbMapData(){const M=NB.map,Q=nbQuakeClass();if(!M||!M.map||!Q)return;const d=NB.data,all=d?d.mapEvents:[];if(M.drawn&&M.drawnFrom===d)return;
  const inside=new Set(d?d.events.map(e=>e.id):[]);
  const items=[...all].sort((a,b)=>(inside.has(a.id)-inside.has(b.id))||(a.time-b.time)).map(e=>{const on=inside.has(e.id),c=on?magColor(e.mag):NB_OUTSIDE;
    return {id:e.id,lat:e.lat,lon:e.lon,r:quakeDotPx(e.mag),c,g:glyphOn(c),in:on}});
  // New data (place, radius, period, a reload): the bubble of the old point closes, its point may be gone or moved.
  nbPopClose();M.dots.clearLayers();M.drawn=items;M.drawnFrom=d;
  items.forEach(q=>{const m=new Q([q.lat,q.lon],{radius:q.r,color:q.c,glyph:q.g,weight:0,opacity:q.in?1:.7});m.on('click',ev=>{window.L.DomEvent.stopPropagation(ev);nbTap(q.id)});M.dots.addLayer(m)});
  if(M.sel&&!all.some(e=>e.id===M.sel.id))nbSelect(null);else if(M.sel)nbSelect({...M.sel,zoom:0})}
function nbSelect(q){const M=NB.map;if(!M||!M.map)return;if(M.ring){M.ring.remove();M.ring=null}M.sel=q;if(!q)return;const at=[q.lat,q.lon];
  M.ring=window.L.circleMarker(at,{radius:(q.r||6)+5,color:'#FFFFFF',weight:2.5,fill:false,interactive:false}).addTo(M.map);
  if(q.zoom){M.touched=true;M.map.flyTo(at,Math.max(M.map.getZoom(),q.zoom),{duration:.8})}}
function nbLegend(){const M=NB.map,el=M.box.querySelector('#nbLegend'),km=nbSettings().radiusKm;
  const row=(sym,t)=>`<div class="lg">${sym}<span>${esc(t)}</span></div>`,bands=NB_BANDS.map(([t,m])=>`<span>${quakeSvg(magColor(m),glyphOn(magColor(m)),12)}${esc(t)}</span>`).join('');
  el.innerHTML=`<h3>${_t('Legenda mapy')}</h3>${row(quakeSvg(magColor(3.5),glyphOn(magColor(3.5)),18),_t('Zemetrasenie, farba podľa magnitúdy, väčšie pri silnejšom'))}<div class="lb">${bands}</div>
    ${row(NB_RING_SVG,_t('Prerušovaný kruh: zvolená oblasť, $1 km').replace('$1',km))}${row(NB_PIN_SVG,_t('Zvolená lokalita'))}${row(quakeSvg(NB_OUTSIDE,'#10131A',16,.7),_t('Sivé a tlmené: mimo zvolenej oblasti'))}
    <div class="lw">${_t('Svet: zemetrasenia od M 4,5 z celého sveta.')}</div>`;el.setAttribute('aria-label',_t('Legenda mapy'));el.hidden=false}
// The bubble of a clicked dot: place with the muted country (or the source region), the seismogram, "M 4,6" and the time.
let nbPop=null;
/** Closes the bubble and forgets its point (a place name arriving later does not open it again). */
function nbPopClose(){if(nbPop){nbPop.remove();nbPop=null}NB.tapped=null}
function nbPopup(e,update){const M=NB.map;if(!M||!M.map)return;const p=placeOf(e),t=quakeTitle(e,p),c=popupCountry(t,quakeCountry(e,p)),col=magColor(e.mag);
  const el=document.createElement('div');el.className='qp';el.setAttribute('role','button');
  el.innerHTML=`<div class="qt">${esc(t)}${c?`<span class="qc"> · ${esc(c)}</span>`:''}</div><div class="ql"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="${QUAKE_GLYPH_D}" fill="none" stroke="${col}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg><b style="color:${col}">${esc(magPill(e))}</b> · ${esc(nbTime(e.time))}</div>`;
  el.addEventListener('click',ev=>{ev.stopPropagation();nbOpenFromMap(e.id)});
  if(update){if(nbPop&&M.map.hasLayer(nbPop))nbPop.setContent(el);return}
  if(nbPop)nbPop.remove();
  nbPop=window.L.popup({closeButton:false,className:'qpop',maxWidth:260,autoPanPadding:[12,12],offset:[0,7-quakeDotPx(e.mag)]}).setLatLng([e.lat,e.lon]).setContent(el).openOn(M.map)}
function nbTap(id){const e=nbFind(id);if(!e)return;NB.tapped=id;plAsk(e,true);nbPopup(e)}
/** The bubble or a right click: the detail in the list, a point outside the radius above the list. */
function nbOpenFromMap(id){const e=nbFind(id);if(!e)return;nbOpen(e,null);if(!nbItems().some(x=>x.id===id)){NB.outside=e;plAsk(e,true)}nbRenderList(true)}
const nbTarget=e=>({id:e.id,lat:e.lat,lon:e.lon,r:quakeDotPx(e.mag)});
function nbOpen(e,zoom){NB.sel=e?e.id:null;nbSelect(e?{...nbTarget(e),zoom}:null);if(!e||e.id!==(NB.outside&&NB.outside.id))NB.outside=null}

// ---------- the list ----------
/** A seismogram line, the earthquake mark of the list (QuakeGlyph). */
const quakeMark=(c,size)=>{const P_=[[0,.5],[.22,.5],[.32,.25],[.44,.8],[.56,.12],[.66,.7],[.76,.5],[1,.5]];
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" class="nbMark"><path d="${P_.map((q,i)=>(i?'L':'M')+(q[0]*24).toFixed(2)+','+(q[1]*24).toFixed(2)).join(' ')}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`};
function quakeCard(e,now){const p=placeOf(e),c=magColor(e.mag);
  return `<button class="nbCard" data-qcard="${esc(e.id)}" data-qopen="${esc(e.id)}" aria-label="${esc(quakeTitle(e,p))}">${quakeMark(c,24)}<span class="nbCardT"><b>${esc(quakeTitle(e,p))}</b><small>${esc(quakeSubtitle(e,p,now))}</small></span><em style="color:${c}">${esc(magText(e.mag))}</em></button>`}
function quakeCells(e,p){const cell=(g,l,v)=>({g,l,v});
  const left=[cell('QuakePin',_t('Poloha'),positionText(e.lat,e.lon)),cell('QuakeRegion',_t('Región'),placeArea(p)||(e.title&&e.title.trim()?e.title:'–')),cell('QuakeTime',_t('Čas'),nbTime(e.time))];
  const right=[cell('QuakeDistance',_t('Vzdialenosť'),nbKm(e.dist)+' '+cardinal(e.bearing)),cell('QuakeDepth',_t('Hĺbka'),e.depth!=null?nbKm(e.depth):'–'),cell('SetQuake',_t('Magnitúda'),magDetail(e.mag,e.magType))];
  if(e.felt!=null)left.push(cell('QuakeFelt',_t('Pocítili'),feltText(e.felt)));
  if(e.tsunami)right.push(cell('Wave',_t('Tsunami'),_t('Oceánska oblasť – sleduj oficiálne varovania')));
  return [left,right]}
/** The opened earthquake in the layout of EventDetail: header (a click closes), class, two columns, buttons, issuer, sources, update. */
function quakeDetail(e){const p=placeOf(e),c=magColor(e.mag),cls=magClass(e.mag),[left,right]=quakeCells(e,p),srcs=[e.source,...(p?[NOMINATIM_CREDIT]:[])];
  const col=cs=>`<div class="nbCol">${cs.map(x=>`<div class="nbCell">${glyph(x.g,C.muted,14,{muted:C.muted})}<div><span>${esc(x.l)}</span><b>${esc(x.v)}</b></div></div>`).join('')}</div>`;
  return `<div class="nbDetail" id="nbDetail" style="background:${mixHex(NB_PANEL,c,.08)};border-color:${mixHex(NB_PANEL,c,.45)}">
    <div><button class="nbDHead" data-qclose aria-label="${_t('Zavrieť podrobnosti')}">${quakeMark(c,22)}<b>${esc(quakeTitle(e,p))}</b><span class="lvPill" style="color:${c};border-color:${c};background:${c}2E">${esc(magPill(e))}</span></button>
    ${cls?`<div class="nbClass">${esc(cls)}</div>`:''}</div>
    <div class="nbGrid">${col(left)}${col(right)}</div>
    <div class="nbBtns"><button class="nbBtn" data-qzoom="${esc(e.id)}">${_t('Priblížiť na mape')}</button>${e.url?`<button class="nbBtn" data-url="${esc(e.url)}">${esc(e.source)} ↗</button>`:''}</div>
    <div class="asec"><div class="asecL">${_t('Vydavateľ')}</div><div><a href="#" data-url="${NB_SITES[e.source]}">${esc(NB_NAMES[e.source]||e.source)}</a></div></div>
    <div class="asec"><div class="asecL">${_t('Zdroje')}</div><div class="chipsRow">${srcs.map(s=>`<span class="srcBadge">${esc(s)}</span>`).join('')}</div></div>
    ${e.updated!=null?`<div class="nbUpd">${_t('Aktualizované $1').replace('$1',nbTime(e.updated))}</div>`:''}</div>`}
function nbListHtml(){const d=NB.data,items=nbItems(),now=d?d.now:Date.now()/1000;let h='';
  if(NB.outside)h+=quakeDetail(NB.outside);
  if(d&&!items.length)h+=`<div class="nbEmpty">${_t('V okruhu $1 km nie je za zvolené obdobie zaznamenané žiadne zemetrasenie.').replace('$1',d.settings.radiusKm)}</div>`;
  h+=items.map(e=>e.id===NB.sel&&!NB.outside?`<div data-qcard="${esc(e.id)}">${quakeDetail(e)}</div>`:quakeCard(e,now)).join('');
  if(!d&&NB.loading)h+=`<div class="mutedSmall">${_t('Načítavam…')}</div>`;
  if(d&&d.sources.length)h+=`<div class="nbSources">${d.sources.map(s=>`<a href="#" data-url="${NB_SITES[s]}">${s}</a>`).join('<span> · </span>')}<button class="iinfo" data-help="nbNote" aria-label="${_t('Poznámka k údajom')}" data-tip="${_t('Poznámka k údajom')}">${INFO_SVG}</button></div>`;
  return h}
function bindNbList(){const q=(s,f)=>document.querySelectorAll('#nbList '+s).forEach(f);
  q('[data-qopen]',b=>b.onclick=()=>{const e=nbFind(b.dataset.qopen);if(e){nbOpen(e,6);nbRenderList(true)}});
  q('[data-qclose]',b=>b.onclick=()=>{nbOpen(null,null);nbRenderList()});
  q('[data-qzoom]',b=>b.onclick=()=>{const e=nbFind(b.dataset.qzoom);if(!e)return;nbOpen(e,9);if(NB.outside==null&&!nbItems().some(x=>x.id===e.id))NB.outside=e;nbRenderList();
    const m=NB.map&&NB.map.box;if(m)m.scrollIntoView({block:'nearest',behavior:'smooth'})});
  q('[data-url]',b=>b.onclick=ev=>{ev.preventDefault();native('open_url',{url:b.dataset.url})});
  plObserve()}
function nbRenderList(reveal){const l=$('nbList');if(!l)return;const m=document.querySelector('.main'),sc=m?m.scrollTop:0;l.innerHTML=nbListHtml();bindNbList();if(m)m.scrollTop=sc;
  if(reveal){const d=$('nbDetail');if(d)setTimeout(()=>d.scrollIntoView({block:'nearest',behavior:'smooth'}),60)}}
HELP.nbNote=()=>[_t('Poznámka k údajom'),htext(_t('Zaznamenané otrasy, nie predpoveď ani včasné varovanie.'))];

/** The Nearby events tab: the map card on the left, "Prehľad udalostí" on the right (one column on narrow windows). */
function renderNearby(){nbEnsure();PL.failed.clear();
  $('content').innerHTML=`${NB.failed?`<div class="nbFailed">${_t('Udalosti sa nepodarilo načítať. To neznamená, že žiadne neboli.')}</div>`:''}
    <div class="alertsGrid nbGrid2"><div class="alCol"><div class="card nbMapCard"><div id="nbMapSlot"></div></div></div>
    <div class="card"><div class="cardHead" style="margin-left:0"><span>${_t('Prehľad udalostí')}</span></div><div class="nbList" id="nbList">${nbListHtml()}</div></div></div>`;
  const M=nbMapBox();$('nbMapSlot').replaceWith(M.box);nbMapLoading(NB.loading);
  if(M.map){M.map.invalidateSize(false);nbMapPlace();nbMapData()}
  bindNbList()}
