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
/** "Do 1000 km · M ≥ 2,5 · 7 dní · blesky 30 min", the summary of the settings row (events_summary). */
function nbSummary(){const s=nbSettings();return _t('Do ')+s.radiusKm+' km · M ≥ '+magText(s.minMagnitude)+' · '+nbPeriod(s.days)+' · '+_t('blesky')+' '+ltSettings().minutes+' min'}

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
const NB={key:'',data:null,failed:false,loading:false,force:false,sel:null,outside:null,tapped:null,tick:0,map:null,want:null,reveal:null};
/** Loads the radius list (fails the whole load), the Europe list and the world feed alongside; re-renders after. */
function nbEnsure(){if(!P||!P.h||!nbOn('q'))return;const s=nbSettings(),now=Date.now()/1000,lat=P.lat,lon=P.lon;
  const key=[lat.toFixed(4),lon.toFixed(4),s.radiusKm,s.minMagnitude,s.days].join('|');
  const stale=NB.data&&now-NB.data.now>NB_CACHE_S;
  if(NB.key===key&&!NB.force&&!stale)return;if(NB.loading&&NB.key===key&&!NB.force)return;
  const force=NB.force;if(NB.key!==key){NB.data=null;NB.sel=null;NB.outside=null;nbPopClose()}
  NB.key=key;NB.force=false;NB.loading=true;nbMapLoading(true);
  const src=quakeSourceFor(lat,lon),parse=x=>x===EMSC?parseEmsc:parseUsgs;
  const europe=nbFetch(europeUrl(s,now),force).then(j=>selectEvents(parseEmsc(j,lat,lon).filter(e=>inEurope(e.lat,e.lon)),{...s,radiusKm:Infinity},now)).catch(()=>null);
  const world=nbFetch(NB_WORLD_URL,force).then(j=>selectEvents(parseUsgs(j,lat,lon),{radiusKm:Infinity,minMagnitude:NB_WORLD_MIN,days:7},now)).catch(()=>null);
  const radius=nbFetch(quakeUrl(src,lat,lon,s,now),force).then(j=>selectEvents(parse(src)(j,lat,lon),s,now));
  Promise.all([radius.catch(()=>null),europe,world]).then(([events,eu,wo])=>{if(NB.key!==key)return;NB.loading=false;nbMapLoading(nbBusy());
    if(events==null){NB.failed=true;if(!NB.data)NB.data=null}
    else{NB.failed=false;const sources=[EMSC,USGS].filter(x=>x===src||(x===EMSC&&eu)||(x===USGS&&wo));
      NB.data={events,source:src,settings:s,now,europe:eu,world:wo,sources,mapEvents:mergeQuakes([events,eu,wo].filter(Boolean))}}
    if(S.view==='alerts')keepScroll(renderAlerts)})}
/** The loaded data of the selected types (null when a type is off or not loaded yet). */
const nbQuakes=()=>nbOn('q')?NB.data:null,nbLight=()=>nbOn('l')?LT.data:null,nbFire=()=>nbOn('f')?FR.data:null,nbDis=()=>nbOn('d')?GD.data:null;
/** One list of the selected types, newest first (a storm by its last strike, a fire by its last detection); also the number
 *  on the tab (nearbyItems). */
function nbItems(){const q=nbQuakes(),l=nbLight(),f=nbFire(),g=nbDis();return [...(q?q.events:[]),...(l?l.storms:[]),...(f?f.fires:[]),...(g?g.nearby:[])].sort((a,b)=>b.time-a.time||(a.id<b.id?-1:a.id>b.id?1:0))}
const nbCount=()=>nbItems().length;
const nbBusy=()=>(nbOn('q')&&NB.loading)||(nbOn('l')&&LT.loading)||(nbOn('f')&&FR.loading)||(nbOn('d')&&GD.loading);
/** The row behind an ID: an earthquake, the storm of a strike (L:), a storm (S:), the fire of a detection (D:) or a fire (F:). */
function nbFind(id){if(!id)return null;if(/^(VO|FL|TC):/.test(id))return nbDis()?gdFind(id):null;if(id.startsWith('D:'))return nbFire()?frFireOf(id):null;if(id.startsWith('F:'))return nbFire()?frFire(id):null;if(id.startsWith('L:'))return nbLight()?ltStormOf(id):null;if(id.startsWith('S:'))return nbLight()?ltStorm(id):null;
  const q=nbQuakes();return q?q.mapEvents.find(e=>e.id===id)||null:null}
/** Where the place of a row is looked up: the epicentre, or the centroid of a storm on its 0.1° grid. */
const nbPoint=e=>[e.plat??e.lat,e.plon??e.lon];

// ---------- place names (QuakePlaces.kt, PlaceResolver) ----------
const placeKey=(lat,lon)=>(Math.round(lat*100)/100+0).toFixed(2)+','+(Math.round(lon*100)/100+0).toFixed(2);
const PL={mem:new Map(),visible:new Set(),wanted:new Set(),queue:[],queued:new Set(),failed:new Set(),busy:false,obs:null};
const PL_STORE='perun_quake_places',PL_MAX=3000;
function plStore(){try{return JSON.parse(localStorage.getItem(PL_STORE)||'{}')||{}}catch(x){return {}}}
/** [known, place]: a cached answer, also "no place" (open sea), as Android. */
function plCached(k){const id=LANG+':'+k;if(PL.mem.has(id))return [true,PL.mem.get(id)];const v=plStore()[id];if(v===undefined)return [false,null];
  const p=v==='-'?null:(([name,region,country])=>({name:name||'',region:region||'',country:country||''}))(String(v).split('\u001F'));PL.mem.set(id,p);return [true,p]}
const placeOf=e=>plCached(placeKey(...nbPoint(e)))[1];
/** The answer of the shell: {key, lang, ok, place}; a failed lookup waits for the next visit of the tab. */
function setQuakePlace(r){PL.busy=false;if(!r||!r.key)return plNext();PL.queued.delete(r.key);PL.wanted.delete(r.key);
  if(r.ok&&r.lang===LANG){const id=LANG+':'+r.key,p=r.place&&(r.place.name||r.place.region||r.place.country)?r.place:null;PL.mem.set(id,p);
    try{let st=plStore();if(Object.keys(st).length>PL_MAX)st={};st[id]=p?[p.name||'',p.region||'',p.country||''].join('\u001F'):'-';localStorage.setItem(PL_STORE,JSON.stringify(st))}catch(x){}
    nbPlaceArrived(r.key)}else if(!r.ok)PL.failed.add(r.key);
  plNext()}
function plAsk(e,wanted){const [la,lo]=nbPoint(e),k=placeKey(la,lo);if(plCached(k)[0]||PL.failed.has(k))return;if(wanted)PL.wanted.add(k);
  if(!PL.queued.has(k)){PL.queued.add(k);PL.queue.push([la,lo,k])}plNext()}
/** One request at a time; cards scrolled away meanwhile are skipped (hundreds of Europe events are never hundreds of requests). */
function plNext(){if(PL.busy)return;while(PL.queue.length){const [lat,lon,k]=PL.queue.shift();
    if(plCached(k)[0]||!(PL.visible.has(k)||PL.wanted.has(k))){PL.queued.delete(k);continue}
    PL.busy=true;native('quake_place',{q:JSON.stringify({lat,lon,lang:LANG,key:k})});
    // A shell that never answers (a browser preview) does not block the queue.
    const t=k;setTimeout(()=>{if(PL.busy&&PL.queued.has(t)){PL.busy=false;PL.queued.delete(t);PL.failed.add(t);plNext()}},20000);return}}
/** Cards ask while they are visible (IntersectionObserver on the scrolling screen). */
function plObserve(){if(PL.obs)PL.obs.disconnect();PL.visible.clear();if(!window.IntersectionObserver)return;
  PL.obs=new IntersectionObserver(es=>es.forEach(x=>{const id=x.target.dataset.qcard,e=nbFind(id);if(!e)return;const k=placeKey(...nbPoint(e));
    if(x.isIntersecting){PL.visible.add(k);plAsk(e)}else PL.visible.delete(k)}),{root:document.querySelector('.main'),rootMargin:'100px'});
  document.querySelectorAll('[data-qcard]').forEach(c=>PL.obs.observe(c))}
function nbPlaceArrived(k){if(S.view!=='alerts'||alShown()!==1)return;
  // Only the list and the bubble change, the map stays as it is.
  const l=$('nbList');if(l){const m=document.querySelector('.main'),sc=m?m.scrollTop:0;l.innerHTML=nbListHtml();bindNbList();if(m)m.scrollTop=sc}
  if(NB.tapped){const e=nbFind(NB.tapped);if(e&&placeKey(...nbPoint(e))===k)nbPopup(NB.tapped,true)}}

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
let NbBolt=null;
function nbBoltClass(){if(NbBolt||!window.L||!window.Path2D)return NbBolt;const path=new Path2D(BOLT_GLYPH_D);
  // A strike: the bolt of the app filled in the colour of its age, thin dark outline, 2*r high (events_map.html Bolt).
  NbBolt=window.L.CircleMarker.extend({_updatePath(){const r=this._renderer;if(!r||!r._drawing||this._empty())return;
    const p=this._point,ctx=r._ctx,k=this._radius*2/19,o=this.options;
    nbClean(ctx,o.opacity);ctx.translate(p.x,p.y);ctx.scale(k,k);ctx.translate(-12,-12);
    ctx.lineWidth=1.6/k;ctx.strokeStyle='rgba(16,19,26,.85)';ctx.stroke(path);ctx.fillStyle=o.color;ctx.fill(path);ctx.restore()}});return NbBolt}
let NbFlame=null;
function nbFlameClass(){if(NbFlame||!window.L||!window.Path2D)return NbFlame;const path=new Path2D(FIRE_GLYPH_D);
  // A fire detection: the flame of the app filled in the colour of its age, thin dark outline, 2*r high (events_map.html Flame).
  NbFlame=window.L.CircleMarker.extend({_updatePath(){const r=this._renderer;if(!r||!r._drawing||this._empty())return;
    const p=this._point,ctx=r._ctx,k=this._radius*2/16.3,o=this.options;
    nbClean(ctx,o.opacity);ctx.translate(p.x,p.y);ctx.scale(k,k);ctx.translate(-12,-13.35);
    ctx.lineWidth=1.6/k;ctx.strokeStyle='rgba(16,19,26,.85)';ctx.stroke(path);ctx.fillStyle=o.color;ctx.fill(path);ctx.restore()}});return NbFlame}
const flameSvg=(c,size,alpha)=>nbSvg(size,size,`<path d="${FIRE_ICON_D}" fill="${c}" stroke="rgba(16,19,26,.85)" stroke-width="1.6" stroke-linejoin="round" opacity="${alpha||1}"/>`);
const boltSvg=(c,size,alpha)=>nbSvg(size,size,`<path d="${BOLT_GLYPH_D}" fill="${c}" stroke="rgba(16,19,26,.85)" stroke-width="1.6" stroke-linejoin="round" opacity="${alpha||1}"/>`);
/** The map box, created once and moved into each render of the tab (the tiles and the view stay). */
function nbMapBox(){if(NB.map)return NB.map;const Lf=window.L;const box=document.createElement('div');box.className='nbMapBox';
  const tool=(id,label)=>`<button class="nbBubble" id="${id}" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${NB_TOOL_SVG[id.slice(2).toLowerCase()]}</svg></button>`;
  box.innerHTML=`<div class="nbMap" id="nbMapEl" role="application"></div><div class="nbTools">${tool('nbHome',_t('Späť na lokalitu a okruh'))}${tool('nbWorld',_t('Celý svet'))}${tool('nbRefresh',_t('Obnoviť udalosti v okolí'))}${tool('nbInfo',_t('Legenda mapy'))}</div>
    <div class="nbLegend" id="nbLegend" role="dialog" hidden></div><div class="nbMsg" id="nbMsg" role="status" hidden></div>`;
  const M={box,map:null,loc:null,km:0,circle:null,pin:null,dots:null,ring:null,sel:null,touched:false,drawn:null};NB.map=M;
  const $b=id=>box.querySelector('#'+id);
  if(!Lf){const m=$b('nbMsg');m.textContent=_t('Mapu sa nepodarilo načítať.');m.hidden=false;return M}
  const map=Lf.map($b('nbMapEl'),{center:[48.7,19.1],zoom:5,minZoom:1,maxZoom:12,zoomSnap:.5,worldCopyJump:true,renderer:Lf.canvas({tolerance:8})});M.map=map;
  // No native tips on the zoom buttons: they would show over the map as the round buttons used to.
  map.getContainer().querySelectorAll('.leaflet-control-zoom a').forEach(a=>a.removeAttribute('title'));
  map.attributionControl.setPrefix('Leaflet');
  // Only the required credit "Leaflet | © OpenStreetMap contributors"; the event sources are in the source line under the list.
  new (nbTileClass())('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:12,maxNativeZoom:12,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  Lf.control.scale({position:'bottomleft',metric:true,imperial:false}).addTo(map);
  M.dots=Lf.layerGroup().addTo(map);
  map.on('mousedown',()=>{M.touched=true});map.on('click',()=>{$b('nbLegend').hidden=true});
  $b('nbHome').onclick=()=>{M.touched=false;nbHome(true)};
  $b('nbWorld').onclick=()=>{M.touched=true;map.flyTo([25,10],1,{duration:.8})};
  // Reloads earthquakes and lightning, as pull to refresh.
  $b('nbRefresh').onclick=()=>{if(nbBusy())return;NB.force=true;nbEnsure();ltLoad();frLoad(true);gdLoad(true)};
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
/** The points of the selected types: earthquakes first, then fire detections, then strikes, so the flames and bolts are drawn
 *  above the dots. Inside the radius last (on top), each by time; outside faded. At most 2000 bolts and 2000 flames, those in
 *  the radius and the newest first. */
function nbMapData(){const M=NB.map,Q=nbQuakeClass(),B=nbBoltClass(),F=nbFlameClass();if(!M||!M.map||!Q)return;const d=nbQuakes(),l=nbLight(),f=nbFire(),g=nbDis();
  if(M.drawn&&M.drawnFrom===d&&M.drawnLight===l&&M.drawnFire===f&&M.drawnDis===g&&M.drawnTick===GD.tick)return;
  const inside=new Set(d?d.events.map(e=>e.id):[]);
  const quakes=[...(d?d.mapEvents:[])].sort((a,b)=>(inside.has(a.id)-inside.has(b.id))||(a.time-b.time)).map(e=>{const on=inside.has(e.id),c=on?magColor(e.mag):NB_OUTSIDE;
    return {id:e.id,k:'q',lat:e.lat,lon:e.lon,r:quakeDotPx(e.mag),c,g:glyphOn(c),in:on}});
  let bolts=[];if(l&&B){const cmp=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
    const picked=[...l.all].sort((a,b)=>(l.inside.has(a.id)-l.inside.has(b.id))*-1||b.time-a.time||cmp(a,b)).slice(0,LT_MAX_BOLTS);
    bolts=picked.sort((a,b)=>(l.inside.has(a.id)-l.inside.has(b.id))||a.time-b.time||cmp(a,b)).map(x=>({id:x.id,k:'l',lat:x.lat,lon:x.lon,r:BOLT_PX,c:strikeAge(x.time,l.fetched),in:l.inside.has(x.id)}))}
  let flames=[];if(f&&F){const cmp=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
    const picked=[...f.all].sort((a,b)=>(f.inside.has(a.id)-f.inside.has(b.id))*-1||b.time-a.time||cmp(a,b)).slice(0,FR_MAX_FLAMES);
    flames=picked.sort((a,b)=>(f.inside.has(a.id)-f.inside.has(b.id))||a.time-b.time||cmp(a,b)).map(x=>({id:x.id,k:'f',lat:x.lat,lon:x.lon,r:FLAME_PX,c:fireAge(x.time,f.fetched),in:f.inside.has(x.id)}))}
  const dis=g?gdMapItems(g):[],items=[...dis,...quakes,...flames,...bolts];
  // New data (place, radius, period, types, a reload): the bubble of the old point closes, its point may be gone or moved.
  nbPopClose();M.dots.clearLayers();M.drawn=items;gdDrawTracks(M.dots,items);M.drawnFrom=d;M.drawnLight=l;M.drawnFire=f;M.drawnDis=g;M.drawnTick=GD.tick;
  items.forEach(q=>{const m=q.k==='d'?new (gdMarkerClass())([q.lat,q.lon],{radius:q.r,color:q.c,glyph:q.g,icon:q.d,weight:0,opacity:q.in?1:.7}):q.k==='f'?new F([q.lat,q.lon],{radius:q.r,color:q.c,weight:0,opacity:q.in?1:.6}):q.k==='l'?new B([q.lat,q.lon],{radius:q.r,color:q.c,weight:0,opacity:q.in?1:.6}):new Q([q.lat,q.lon],{radius:q.r,color:q.c,glyph:q.g,weight:0,opacity:q.in?1:.7});
    m.on('click',ev=>{window.L.DomEvent.stopPropagation(ev);nbTap(q.id)});M.dots.addLayer(m)});
  if(M.sel&&!nbFind(M.sel.id))nbSelect(null);else if(M.sel)nbSelect({...M.sel,zoom:0})}
function nbSelect(q){const M=NB.map;if(!M||!M.map)return;if(M.ring){M.ring.remove();M.ring=null}M.sel=q;if(!q)return;const at=[q.lat,q.lon];
  M.ring=window.L.circleMarker(at,{radius:(q.r||6)+5,color:'#FFFFFF',weight:2.5,fill:false,interactive:false}).addTo(M.map);
  // A map without a size yet (the tab is being built) cannot fly; renderNearby selects again once it is laid out.
  if(q.zoom){const sz=M.map.getSize();if(!sz.x||!sz.y)return;M.touched=true;M.map.flyTo(at,Math.max(M.map.getZoom(),q.zoom),{duration:.8})}}
/** The legend behind the (i): the symbols of the selected types with their real colours, area, location, outside (mapLegend). */
function nbLegend(){const M=NB.map,el=M.box.querySelector('#nbLegend'),km=nbSettings().radiusKm,q=nbOn('q'),l=nbOn('l'),f=nbOn('f'),d=nbOn('d');
  const row=(sym,t)=>`<div class="lg">${sym}<span>${esc(t)}</span></div>`,band=list=>`<div class="lb">${list.join('')}</div>`;
  let h=`<h3>${_t('Legenda mapy')}</h3>`;
  if(q)h+=row(quakeSvg(magColor(3.5),glyphOn(magColor(3.5)),18),_t('Zemetrasenie, farba podľa magnitúdy, väčšie pri silnejšom'))+band(NB_BANDS.map(([t,m])=>`<span>${quakeSvg(magColor(m),glyphOn(magColor(m)),12)}${esc(t)}</span>`));
  if(l)h+=row(boltSvg(LT_AGES[0][0],18),_t('Blesk, farba podľa veku'))+band(LT_AGES.map(([c,t])=>`<span>${boltSvg(c,14)}${esc(_t(t))}</span>`));
  if(f)h+=row(flameSvg(FR_AGES[0][0],18),_t('Požiar (satelitná detekcia), farba podľa veku'))+band(FR_AGES.map(([c,t])=>`<span>${flameSvg(c,14)}${esc(_t(t))}</span>`));
  if(d)h+=gdLegendRows();
  h+=row(NB_RING_SVG,_t('Prerušovaný kruh: zvolená oblasť, $1 km').replace('$1',km))+row(NB_PIN_SVG,_t('Zvolená lokalita'))+
    row((d?disasterSvg(NB_OUTSIDE,'#10131A',GD_PATH.VO,16,.7):'')+(q?quakeSvg(NB_OUTSIDE,'#10131A',16,.7):'')+(f?flameSvg(NB_OUTSIDE,16,.6):'')+(l?boltSvg(NB_OUTSIDE,16,.6):''),_t('Sivé a tlmené: mimo zvolenej oblasti'));
  const world=[q&&_t('Svet: zemetrasenia od M 4,5 z celého sveta.'),(l||f)&&_t('Blesky a požiare sa načítajú len okolo miesta (najviac 2000 km).'),d&&_t('Katastrofy GDACS sú na mape z celého sveta.')].filter(Boolean);
  if(world.length)h+=`<div class="lw">${world.map(esc).join(' ')}</div>`;
  el.innerHTML=h;el.setAttribute('aria-label',_t('Legenda mapy'));el.hidden=false}
// The bubble of a clicked point: place with the muted country, the icon of the event in its colour and "M 4,6 · time"
// (an earthquake) or "blesk · time" (a strike, with the place of its storm); one line each (quakePopupJson, strikePopupJson).
let nbPop=null;
/** Closes the bubble and forgets its point (a place name arriving later does not open it again). */
function nbPopClose(){if(nbPop){nbPop.remove();nbPop=null}NB.tapped=null}
function nbPopModel(id){if(id.startsWith('F:')){const fi=frFire(id);if(!fi)return null;id=fi.detections.reduce((a,b)=>b.time>a.time?b:a).id}
  if(id.startsWith('D:')){const x=frDetection(id),fi=frFireOf(id),f=FR.data;if(!x||!f)return null;const p=fi?placeOf(fi):null,t=fireTitle(p);
    return {id,lat:x.lat,lon:x.lon,r:FLAME_PX,title:t,country:popupCountry(t,fireCountry(p)),mag:_t('požiar'),time:nbTime(x.time),c:fireAge(x.time,f.fetched),icon:FIRE_ICON_D}}
  if(id.startsWith('S:')){const st=ltStorm(id);if(!st)return null;id=st.strikes.reduce((a,b)=>b.time>a.time?b:a).id}
  if(id.startsWith('L:')){const x=ltStrike(id),st=ltStormOf(id),l=LT.data;if(!x||!l)return null;const p=st?placeOf(st):null,t=stormTitle(p);
    return {id,lat:x.lat,lon:x.lon,r:BOLT_PX,title:t,country:popupCountry(t,stormCountry(p)),mag:_t('blesk'),time:nbTime(x.time),c:strikeAge(x.time,l.fetched),icon:BOLT_GLYPH_D}}
  if(/^(VO|FL|TC):/.test(id))return gdPopModel(id);
  const e=nbFind(id);if(!e)return null;const p=placeOf(e),t=quakeTitle(e,p);
  return {id,lat:e.lat,lon:e.lon,r:quakeDotPx(e.mag),title:t,country:popupCountry(t,quakeCountry(e,p)),mag:magPill(e),time:nbTime(e.time),c:magColor(e.mag),icon:QUAKE_GLYPH_D}}
function nbPopup(id,update){const M=NB.map;if(!M||!M.map)return;const q=nbPopModel(id);if(!q)return;
  const el=document.createElement('div');el.className='qp';el.setAttribute('role','button');
  el.innerHTML=`<div class="qt">${esc(q.title)}${q.country?`<span class="qc"> · ${esc(q.country)}</span>`:''}</div><div class="ql"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="${q.icon}" fill="none" stroke="${q.c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg><b style="color:${q.c}">${esc(q.mag)}</b>${q.sep!=null?q.sep:' · '}${esc(q.time)}</div>`;
  el.addEventListener('click',ev=>{ev.stopPropagation();nbOpenFromMap(id)});
  if(update){if(nbPop&&M.map.hasLayer(nbPop)&&nbPop._nbId===id)nbPop.setContent(el);return}
  if(nbPop)nbPop.remove();
  nbPop=window.L.popup({closeButton:false,className:'qpop',maxWidth:260,autoPanPadding:[12,12],offset:[0,7-q.r]}).setLatLng([q.lat,q.lon]).setContent(el).openOn(M.map);nbPop._nbId=id}
function nbTap(id){const e=nbFind(id);if(!e)return;NB.tapped=id;plAsk(e,true);nbPopup(id)}
/** The bubble or a right click: the detail in the list, a row outside the radius above the list. */
function nbOpenFromMap(id){const e=nbFind(id);if(!e)return;nbOpen(e,null);if(!nbItems().some(x=>x.id===e.id)){NB.outside=e;plAsk(e,true)}nbRenderList(true)}
const nbTarget=e=>e.kind==='s'||e.kind==='f'?{id:e.id,lat:e.lat,lon:e.lon,r:8}:e.kind==='d'?{id:e.id,lat:e.lat,lon:e.lon,r:GD_PX}:{id:e.id,lat:e.lat,lon:e.lon,r:quakeDotPx(e.mag)};
/** How close a card and the zoom button fly: earthquakes in their wide radius, storms closer, fires closest. */
const nbCardZoom=e=>e.kind==='s'?8:e.kind==='f'?9:e.kind==='d'?5:6,nbDetailZoom=e=>e.kind==='s'?10:e.kind==='f'?12:e.kind==='d'?7:9;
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
/** An opened row in the layout of EventDetail: header (a click closes), class line, two columns, buttons, issuer, sources (and
 *  the licence credit), update time. Shared by earthquakes and storms. */
function eventDetail(o){const c=o.color;
  const col=cs=>`<div class="nbCol">${cs.map(x=>`<div class="nbCell">${glyph(x.g,C.muted,14,{muted:C.muted})}<div><span>${esc(x.l)}</span><b>${esc(x.v)}</b></div></div>`).join('')}</div>`;
  return `<div class="nbDetail" id="nbDetail" style="background:${mixHex(NB_PANEL,c,.08)};border-color:${mixHex(NB_PANEL,c,.45)}">
    <div><button class="nbDHead" data-qclose aria-label="${_t('Zavrieť podrobnosti')}">${o.mark}<b>${esc(o.title)}</b><span class="lvPill" style="color:${c};border-color:${c};background:${c}2E">${esc(o.pill)}</span></button>
    ${o.line?`<div class="nbClass">${esc(o.line)}</div>`:''}</div>
    <div class="nbGrid">${col(o.cells[0])}${col(o.cells[1])}</div>
    <div class="nbBtns"><button class="nbBtn" data-qzoom="${esc(o.id)}">${_t('Priblížiť na mape')}</button>${o.link?`<button class="nbBtn" data-url="${esc(o.link[1])}">${esc(o.link[0])}</button>`:''}</div>
    <div class="asec"><div class="asecL">${_t('Vydavateľ')}</div><div><a href="#" data-url="${NB_SITES[o.issuer]}">${esc(NB_NAMES[o.issuer]||o.issuer)}</a></div></div>
    <div class="asec"><div class="asecL">${_t('Zdroje')}</div><div class="chipsRow">${o.sources.map(s=>`<span class="srcBadge">${esc(s)}</span>`).join('')}</div>${o.credit?`<div class="nbCredit">${esc(o.credit)}</div>`:''}</div>
    ${o.updated!=null?`<div class="nbUpd">${_t('Aktualizované $1').replace('$1',nbTime(o.updated))}</div>`:''}</div>`}
function quakeDetail(e){const p=placeOf(e),c=magColor(e.mag);
  return eventDetail({id:e.id,color:c,mark:quakeMark(c,22),title:quakeTitle(e,p),pill:magPill(e),line:magClass(e.mag),cells:quakeCells(e,p),link:e.url?[e.source+' ↗',e.url]:null,
    issuer:e.source,sources:[e.source,...(p?[NOMINATIM_CREDIT]:[])],updated:e.updated})}
/** The bolt of the app, outlined in the colour (GlyphIcon(Glyph.Bolt)). */
const boltMark=(c,size)=>`<span class="nbMark">${glyph('Bolt',c,size)}</span>`;
/** A storm: bolt and strike count in the colour of its last strike's age (StormCard). */
function stormCard(s,l){const p=placeOf(s),c=strikeAge(s.last,l.fetched);
  return `<button class="nbCard" data-qcard="${esc(s.id)}" data-qopen="${esc(s.id)}" aria-label="${esc(stormTitle(p))}">${boltMark(c,24)}<span class="nbCardT"><b>${esc(stormTitle(p))}</b><small>${esc(stormSubtitle(s,p,l.fetched))}</small></span><em style="color:${c}">${s.count}</em></button>`}
/** The opened storm: one button (LibreWXR has no page per storm), the satellites as sources, the EUMETSAT credit (StormDetail). */
function stormDetail(s){const l=LT.data,p=placeOf(s),c=strikeAge(s.last,l.fetched);
  return eventDetail({id:s.id,color:c,mark:boltMark(c,22),title:stormTitle(p),pill:strikesText(s.count),line:stormClass(s,l.fetched),cells:stormCells(s,p,l.settings.minutes),link:null,
    issuer:LIBREWXR,sources:[...s.satellites,...(p?[NOMINATIM_CREDIT]:[])],updated:l.fetched,credit:eumetsatCredit(s.strikes,l.fetched)})}
/** The flame of the app, outlined in the colour (GlyphIcon(Glyph.Fire)). */
const flameMark=(c,size)=>`<span class="nbMark">${glyph('Fire',c,size)}</span>`;
/** A fire: flame and detection count in the colour of its last detection's age (FireCard). */
function fireCard(f,d){const p=placeOf(f),c=fireAge(f.last,d.fetched);
  return `<button class="nbCard" data-qcard="${esc(f.id)}" data-qopen="${esc(f.id)}" aria-label="${esc(fireTitle(p))}">${flameMark(c,24)}<span class="nbCardT"><b>${esc(fireTitle(p))}</b><small>${esc(fireSubtitle(f,p,d.fetched))}</small></span><em style="color:${c}">${f.count}</em></button>`}
/** The opened fire: one button, EFFIS as the publisher, the satellites as sources and the licence credits (FireDetail). */
function fireEventDetail(f){const d=FR.data,p=placeOf(f),c=fireAge(f.last,d.fetched);
  return eventDetail({id:f.id,color:c,mark:flameMark(c,22),title:fireTitle(p),pill:firePill(f.count),line:fireLine(f,d.fetched),cells:fireCells(f,p),link:null,
    issuer:EFFIS_SOURCE,sources:[...f.sources,...(p?[NOMINATIM_CREDIT]:[])],updated:d.fetched})}
const itemDetail=e=>e.kind==='s'?(LT.data?stormDetail(e):''):e.kind==='f'?(FR.data?fireEventDetail(e):''):e.kind==='d'?(GD.data?gdDetail(e):''):quakeDetail(e);
function nbListHtml(){const q=nbQuakes(),l=nbLight(),f=nbFire(),g=nbDis(),items=nbItems(),now=q?q.now:Date.now()/1000;let h='';
  if(NB.outside)h+=itemDetail(NB.outside);
  // One sentence per selected type that has loaded, as the empty Sea panel.
  if(!items.length){if(q)h+=`<div class="nbEmpty">${_t('V okruhu $1 km nie je za zvolené obdobie zaznamenané žiadne zemetrasenie.').replace('$1',q.settings.radiusKm)}</div>`;
    if(l)h+=`<div class="nbEmpty">${_t('V okruhu $1 km nebol za posledných $2 min zaznamenaný žiadny blesk.').replace('$1',l.settings.radiusKm).replace('$2',l.settings.minutes)}</div>`;
    if(f)h+=`<div class="nbEmpty">${_t('V okruhu $1 km nebol za zvolené obdobie ($2) zachytený žiadny požiar.').replace('$1',f.settings.radiusKm).replace('$2',nbPeriod(f.settings.days))}</div>`;
    if(g)h+=gdEmpty(g)}
  const one=e=>e.id===NB.sel&&!NB.outside?`<div data-qcard="${esc(e.id)}">${itemDetail(e)}</div>`:e.kind==='s'?stormCard(e,l):e.kind==='f'?fireCard(e,f):e.kind==='d'?gdCard(e,g):quakeCard(e,now);
  h+=evSort(items,evOrder()).map(g=>(g.kind?evHeading(g):'')+g.items.map(one).join('')).join('');
  if(g)h+=gdNotes(g);
  if(f&&f.capped)h+=`<div class="nbCapped">${_t('Detekcií je viac ako 5000; zobrazené sú najnovšie, staršie chýbajú.')}</div>`;
  if(!q&&!l&&!f&&nbBusy())h+=`<div class="mutedSmall">${_t('Načítavam…')}</div>`;
  const sources=[...(q?q.sources:[]),...(l?[LIBREWXR]:[]),...(f?[EFFIS_SOURCE,FIRMS_SOURCE]:[]),...(g?[GDACS]:[])];
  if(sources.length)h+=`<div class="nbSources">${sources.map(s=>`<a href="#" data-url="${NB_SITES[s]}">${s}</a>`).join('<span> · </span>')}<button class="iinfo" data-help="nbNote" aria-label="${_t('Poznámka k údajom')}" data-tip="${_t('Poznámka k údajom')}">${INFO_SVG}</button></div>`;
  return h}
function bindNbList(){const q=(s,f)=>document.querySelectorAll('#nbList '+s).forEach(f);
  q('[data-qopen]',b=>b.onclick=()=>{const e=nbFind(b.dataset.qopen);if(e){nbOpen(e,nbCardZoom(e));nbRenderList(true)}});
  q('[data-qclose]',b=>b.onclick=()=>{nbOpen(null,null);nbRenderList()});
  q('[data-qzoom]',b=>b.onclick=()=>{const e=nbFind(b.dataset.qzoom);if(!e)return;nbOpen(e,nbDetailZoom(e));if(NB.outside==null&&!nbItems().some(x=>x.id===e.id))NB.outside=e;nbRenderList();
    const m=NB.map&&NB.map.box;if(m)m.scrollIntoView({block:'nearest',behavior:'smooth'})});
  q('[data-url]',b=>b.onclick=ev=>{ev.preventDefault();native('open_url',{url:b.dataset.url})});
  plObserve()}
function nbRenderList(reveal){const l=$('nbList');if(!l)return;const m=document.querySelector('.main'),sc=m?m.scrollTop:0;l.innerHTML=nbListHtml();bindNbList();if(m)m.scrollTop=sc;
  if(reveal){const d=$('nbDetail');if(d)setTimeout(()=>d.scrollIntoView({block:'nearest',behavior:'smooth'}),60)}}
/** The (i) under the list: the notes of the selected types, the EUMETSAT credit whenever Meteosat strikes are shown, and with
 *  fires the EFFIS licence (CC BY 4.0), the Copernicus Sentinel credit and the NASA FIRMS acknowledgement with the LANCE disclaimer. */
HELP.nbNote=()=>{const q=nbQuakes(),l=nbLight(),f=nbFire(),g=nbDis();
  return [_t('Poznámka k údajom'),[q&&_t('Zaznamenané otrasy, nie predpoveď ani včasné varovanie.'),
    l&&_t('Blesky zaznamenávajú satelity (EUMETSAT MTG LI nad Európou a Afrikou, NOAA GOES GLM nad Amerikou) vrátane bleskov v oblakoch. Poloha je približná (niekoľko km) a údaje môžu meškať niekoľko minút až asi pol hodiny (Meteosat posiela blesky v dávkach); farby ukazujú vek každého blesku od jeho času: červená – posledných 15 min, žltá – 15 až 30 min, sivá – staršie ako 30 min. Nie je to včasné varovanie.'),
    l&&eumetsatCredit(l.all,l.fetched),
    f&&_t('Požiare sú aktívne ohniská zachytené satelitmi (VIIRS a MODIS z NASA FIRMS, Sentinel-3), ktoré zbiera Copernicus EFFIS/GWIS. Detekcie bližšie ako asi 3 km (pri MODIS 5 km) tvoria jeden požiar. Satelit vidí len pri prelete a cez oblačnosť nie, údaje meškajú asi 3 hodiny a detekcia môže byť aj pálenie, priemyselný zdroj tepla alebo omyl. Farby ukazujú vek detekcie: oranžová – posledných 6 h, jantárová – 6 až 24 h, sivá – staršie. Nie je to hlásenie požiaru ani včasné varovanie; pri požiari volaj 150 alebo 112.'),
    f&&[EFFIS_CREDIT+' (CC BY 4.0)',sentinelCredit(f.all,f.fetched)].filter(Boolean).join('\n'),
    f&&FIRMS_ACK,
    g&&_t(GD_NOTE)].filter(Boolean).map(s=>htext(esc(s).replace(/\n/g,"<br>"))).join('')]};

/** The type pills under the map (TypePills): icon and count, three equal outlined pills, any combination, one always on. */
function nbPillsHtml(){const t=nbTypes(),q=nbQuakes(),l=nbLight(),f=nbFire(),g=nbDis();
  const pill=(k,g,name,count)=>{const en=NB_ENABLED.includes(k),on=en&&t.includes(k),label=count==null?name:name+': '+count;
    return `<button class="nbPill${on?' on':''}" data-nbtype="${k}" role="checkbox" aria-checked="${on}" aria-label="${esc(label)}"${en?'':' aria-disabled="true"'}>${glyph(g,on?C.text:C.muted,16)}${count!=null?`<span>${count}</span>`:''}</button>`};
  return `<div class="nbPills">${pill('q','SetQuake',_t('Zemetrasenia'),q?q.events.length:null)}${pill('l','Bolt',_t('Blesky'),l?l.storms.length:null)}${pill('f','Fire',_t('Požiare'),f?f.fires.length:null)}${pill('d','Disaster',_t('Katastrofy'),g?g.nearby.length:null)}</div>`}

/** From a nearby notification ("nearby:<id>": an earthquake, a strike L: or a detection D:): the Nearby events tab, the row of
 *  its earthquake, storm or fire opens once the data are there (outside the radius above the list); when it is no longer in
 *  the data, nothing opens. A new target first closes the opened row (AlertEvents.kt focusId). */
function openNearbyFocus(id){NB.want=id||null;NB.sel=null;NB.outside=null;openAlertsOn(1)}
function nbApplyFocus(){if(!NB.want)return null;const e=nbFind(NB.want);
  if(e){NB.want=null;NB.reveal=e.id;nbOpen(e,null);if(!nbItems().some(x=>x.id===e.id)){NB.outside=e;plAsk(e,true)}return e}
  if(!nbBusy()&&(!nbOn('q')||NB.data||NB.failed)&&(!nbOn('l')||LT.data||LT.failed)&&(!nbOn('f')||FR.data||FR.failed)&&(!nbOn('d')||GD.data||GD.failed))NB.want=null;return null}
/** The Nearby events tab: the map with the type pills under it on the left, "Prehľad udalostí" on the right (one column on narrow windows). */
function renderNearby(){nbEnsure();ltStart();frStart();gdStart();PL.failed.clear();const focused=nbApplyFocus();
  const failed=(nbOn('q')&&NB.failed)||(nbOn('l')&&LT.failed)||(nbOn('f')&&FR.failed)||(nbOn('d')&&GD.failed);
  $('content').innerHTML=`${failed?`<div class="nbFailed">${_t('Udalosti sa nepodarilo načítať. To neznamená, že žiadne neboli.')}</div>`:''}
    <div class="alertsGrid nbGrid2"><div class="alCol nbMapCol"><div class="card nbMapCard"><div id="nbMapSlot"></div></div>${nbPillsHtml()}</div>
    <div class="card"><div class="cardHead nbHeadSort" style="margin-left:0"><span>${_t('Prehľad udalostí')}</span>${evBarHtml()}</div><div class="nbList" id="nbList">${nbListHtml()}</div></div></div>`;
  const M=nbMapBox();$('nbMapSlot').replaceWith(M.box);nbMapLoading(nbBusy());
  if(M.map){M.map.invalidateSize(false);nbMapPlace();nbMapData()}
  if(focused&&M.map)nbSelect({...nbTarget(focused),zoom:nbDetailZoom(focused)});
  document.querySelectorAll('[data-nbtype]').forEach(b=>b.onclick=()=>{const k=b.dataset.nbtype;if(!NB_ENABLED.includes(k))return;hideTip();nbToggleType(k);
    if(NB.sel&&!nbItems().some(x=>x.id===NB.sel))nbOpen(null,null);if(NB.tapped&&!nbFind(NB.tapped))nbPopClose();keepScroll(renderAlerts)});
  bindNbList();evBind();
  // The row opened from a notification stays scrolled into view while the other types still load and move it down.
  if(NB.reveal){const d=NB.sel===NB.reveal&&$('nbDetail');if(d)setTimeout(()=>d.scrollIntoView({block:'nearest'}),60);else NB.reveal=null;if(!nbBusy())NB.reveal=null}}
