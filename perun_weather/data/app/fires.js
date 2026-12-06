// Fires of the Nearby events tab as in Perun Weather for Android 1.6.0 (Fires.kt): active fire detections (hotspots)
// of GWIS / EFFIS (Copernicus EMS), the satellite detections of NASA FIRMS (VIIRS, MODIS) and Sentinel-3 SLSTR, through
// the WFS layer all.hs.query. Detections close to each other are grouped into fires like strikes into storms.
// Observations, not warnings, so they stay out of the alerts. GWIS sends Access-Control-Allow-Origin: *, so the UI asks
// it directly; an answer is kept 30 minutes in memory (the URL changes every hour), the refresh button skips it.
'use strict';

const EFFIS_SOURCE='EFFIS/GWIS',FIRMS_SOURCE='NASA FIRMS';
// EFFIS_SITE comes from firedanger.js (the same EFFIS site as the fire danger).
const FIRMS_SITE='https://firms.modaps.eosdis.nasa.gov/';
NB_SITES[EFFIS_SOURCE]=EFFIS_SITE;NB_SITES[FIRMS_SOURCE]=FIRMS_SITE;
/** The publisher of the detections (EffisIssuer). */
NB_NAMES[EFFIS_SOURCE]='Copernicus EMS – EFFIS/GWIS';
const GWIS_BASE='https://maps.effis.emergency.copernicus.eu/gwis';
/** Cap of one request, newest first (FireLimit); flames drawn at most (MaxFlames); refresh and cache 30 min. */
const FR_LIMIT=5000,FR_MAX_FLAMES=2000,FR_REFRESH_MS=30*60000,FR_CACHE_S=30*60;
const FR_DAYS=[1,3,7];
/** Half the height of the flame on the map in CSS pixels, the same size as the bolt, also its hit radius (FlamePx). */
const FLAME_PX=6.5;

// ---------- settings (FireSettings: the shared area, fireDays 1/3/7 default 3, fireHideLow default on) ----------
function frSettings(){const e=nbUi();return {radiusKm:nbSettings().radiusKm,days:FR_DAYS.includes(e.fireDays)?e.fireDays:3,hideLow:e.fireHideLow!==false}}

// ---------- the request (fireBox, fireFilter, fireUrl) ----------
/** Start of the period in whole hours (UTC), so the URL (and its cache entry) stays the same within an hour. */
const frPeriodStart=(now,days)=>Math.floor((now-days*86400)/3600)*3600;
/** The box around the circle: latitude ± r/111.2, longitude ± r/(111.2·cos lat), clamped to the world. */
function fireBox(lat,lon,km){const dLat=km/111.2,c=Math.max(.01,Math.cos(rad(lat))),dLon=Math.min(180,km/(111.2*c));
  return [Math.max(-90,lat-dLat),Math.max(-180,lon-dLon),Math.min(90,lat+dLat),Math.min(180,lon+dLon)]}
/** "yyyy-MM-dd HH:mm:ss" in UTC, the format of acq_at. */
const acqText=t=>new Date(t*1000).toISOString().slice(0,19).replace('T',' ');
/** The FES 2.0 filter: the box (EPSG:4326, latitude first), detections since start, without low confidence when asked. */
function fireFilter(box,start,hideLow){const n=x=>x.toFixed(4);
  const low=hideLow?'<fes:PropertyIsNotEqualTo><fes:ValueReference>confidence</fes:ValueReference><fes:Literal>Low</fes:Literal></fes:PropertyIsNotEqualTo>':'';
  return '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2"><fes:And>'+
    '<fes:BBOX><fes:ValueReference>msGeometry</fes:ValueReference><gml:Envelope srsName="urn:ogc:def:crs:EPSG::4326">'+
    `<gml:lowerCorner>${n(box[0])} ${n(box[1])}</gml:lowerCorner><gml:upperCorner>${n(box[2])} ${n(box[3])}</gml:upperCorner></gml:Envelope></fes:BBOX>`+
    '<fes:PropertyIsGreaterThanOrEqualTo><fes:ValueReference>acq_at</fes:ValueReference><fes:Literal>'+acqText(start)+
    '</fes:Literal></fes:PropertyIsGreaterThanOrEqualTo>'+low+'</fes:And></fes:Filter>'}
/** GetFeature of GWIS: GeoJSON, only the fields the app uses, newest first. */
const fireUrl=(lat,lon,km,start,hideLow,limit=FR_LIMIT)=>`${GWIS_BASE}?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:all.hs.query&count=${limit}&outputFormat=geojson`+
  '&propertyName=id,acq_at,frp,confidence,satellite&sortBy=acq_at%20DESC&filter='+encodeURIComponent(fireFilter(fireBox(lat,lon,km),start,hideLow));

// ---------- detections ----------
const parseAcq=s=>{const m=/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(String(s||'').trim());return m?Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5],+m[6])/1000:null};
/** Detections of a GWIS GeoJSON answer and numberMatched (null when absent); points without an ID, time or position are left out. */
function parseFires(j){const list=(j&&Array.isArray(j.features)?j.features:[]).map(f=>{const c=f&&f.geometry&&f.geometry.coordinates;if(!Array.isArray(c))return null;
    const lon=fin(c[0]),lat=fin(c[1]);if(lon==null||lat==null||lon<-180||lon>180||lat<-90||lat>90)return null;const p=f.properties;if(!p)return null;
    const id=String(p.id??'').trim();if(!id)return null;const t=parseAcq(p.acq_at);if(t==null)return null;
    const frp=parseFloat(String(p.frp??'').trim());
    return {id:'D:'+id,time:t,lat,lon,frp:Number.isFinite(frp)&&frp>=0?frp:null,confidence:String(p.confidence??'').trim(),satellite:String(p.satellite??'').trim()}}).filter(Boolean);
  return {detections:list,matched:j&&Number.isInteger(j.numberMatched)&&j.numberMatched>=0?j.numberMatched:null}}
const isModis=s=>/MODIS/i.test(s);
const isLowConfidence=d=>/^(low|l)$/i.test(d.confidence);
/** The source pill of a detection: NASA FIRMS (VIIRS) / (MODIS), Sentinel-3 (SLSTR, Copernicus). */
const fireSourceName=s=>/VIIRS/i.test(s)?FIRMS_SOURCE+' (VIIRS)':isModis(s)?FIRMS_SOURCE+' (MODIS)':/SENTINEL-3/i.test(s)||/^S3/i.test(s)?'Sentinel-3':s;
/** Detections of the period (and without low confidence when asked; the server filters too, the cache may be older than a change). */
function selectDetections(all,s,now){const from=now-s.days*86400,seen=new Set();
  return all.filter(d=>{if(seen.has(d.id))return false;seen.add(d.id);return d.time>=from&&d.time<=now+3600&&!(s.hideLow&&isLowConfidence(d))})}

// ---------- fires (single linkage: 3 km, 5 km when one of the pair is MODIS) ----------
const FIRE_LINK_KM=3,FIRE_LINK_MODIS_KM=5;
const idCmp=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
function clusterFires(dets){const by=new Map();dets.forEach(d=>{if(!by.has(d.id))by.set(d.id,d)});
  const pts=[...by.values()].sort((a,b)=>a.time-b.time||idCmp(a,b)),modis=pts.map(d=>isModis(d.satellite));
  return singleLinkage(pts,FIRE_LINK_MODIS_KM,(i,j)=>modis[i]||modis[j]?FIRE_LINK_MODIS_KM:FIRE_LINK_KM).map(g=>g.map(i=>pts[i]))}
/** One fire: centroid, nearest detection, first and last detection, the strongest FRP, sources; its ID is the one of the oldest detection. */
function buildFire(group,lat,lon){let x=0,y=0,z=0;group.forEach(d=>{const p=xyz(d.lat,d.lon);x+=p[0];y+=p[1];z+=p[2]});
  const clat=Math.atan2(z,Math.hypot(x,y))*180/Math.PI,clon=Math.atan2(y,x)*180/Math.PI;
  let near=null,nd=Infinity;group.forEach(d=>{const k=nbDistKm(lat,lon,d.lat,d.lon);if(k<nd||(k===nd&&d.id<near.id)){nd=k;near=d}});
  const frps=group.map(d=>d.frp).filter(v=>v!=null),times=group.map(d=>d.time);
  return {kind:'f',id:'F:'+group[0].id.slice(2),detections:group,lat:clat,lon:clon,first:Math.min(...times),last:Math.max(...times),time:Math.max(...times),count:group.length,
    nearestKm:nd,nearestBearing:bearingDeg(lat,lon,near.lat,near.lon),maxFrp:frps.length?Math.max(...frps):null,
    sources:[...new Set(group.map(d=>fireSourceName(d.satellite)).filter(s=>s&&s.trim()))].sort()}}
/** Fires of the detections, the most recent first (by the last detection). */
const firesOf=(dets,lat,lon)=>clusterFires(dets).map(g=>buildFire(g,lat,lon)).sort((a,b)=>b.last-a.last||idCmp(a,b));
/** Age of a detection or of a fire: deep orange under 6 h, amber 6 to 24 h, grey older (FireAge). */
const fireAge=(t,now)=>{const m=(now-t)/60;return m<360?'#FF6D00':m<1440?'#FFA000':'#9AA6B7'};
const FR_AGES=[['#FF6D00','do 6 h'],['#FFA000','6–24 h'],['#9AA6B7','nad 24 h']];
/** One load: all detections of the box (outside the circle grey on the map), those in the circle make the list (FireData). */
function fireData(all,s,now,lat,lon,capped){const inside=new Set(all.filter(d=>nbDistKm(lat,lon,d.lat,d.lon)<=s.radiusKm).map(d=>d.id));
  const d={all,settings:s,fetched:now,lat,lon,capped,inside,fires:firesOf(all.filter(x=>inside.has(x.id)),lat,lon),_all:null};
  d.allFires=()=>d._all||(d._all=firesOf(d.all,lat,lon));return d}
const frDetection=id=>FR.data?FR.data.all.find(d=>d.id===id)||null:null;
/** The fire of a detection: the radius fire when the detection is in the radius, otherwise the one of all loaded detections. */
function frFireOf(detId){const d=FR.data;if(!d)return null;return (d.inside.has(detId)?d.fires:d.allFires()).find(f=>f.detections.some(x=>x.id===detId))||null}
const frFire=id=>{const d=FR.data;return d?d.fires.find(f=>f.id===id)||d.allFires().find(f=>f.id===id)||null:null};

// ---------- loading: when the tab opens, every 30 minutes while it shows, with the refresh button (past the cache) ----------
const FR={key:'',data:null,failed:false,loading:false,timer:null,active:false,seq:0,mem:new Map()};
async function frJson(url,force){const now=Date.now()/1000,e=force?null:FR.mem.get(url);if(e&&now-e.t<FR_CACHE_S)return e.j;
  const c=new AbortController(),t=setTimeout(()=>c.abort(),40000);
  try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
    for(const [k,v] of FR.mem)if(now-v.t>FR_CACHE_S)FR.mem.delete(k);FR.mem.set(url,{t:now,j});return j}finally{clearTimeout(t)}}
const frKey=s=>P?[P.lat.toFixed(4),P.lon.toFixed(4),s.radiusKm,s.days,s.hideLow].join('|'):'';
function frLoad(force){if(!P||!P.h||!nbOn('f'))return;const s=frSettings(),lat=P.lat,lon=P.lon,key=frKey(s);
  if(FR.key!==key){FR.data=null;FR.failed=false}FR.key=key;const seq=++FR.seq;FR.loading=true;nbMapLoading(nbBusy());
  const now=Date.now()/1000;
  frJson(fireUrl(lat,lon,s.radiusKm,frPeriodStart(now,s.days),s.hideLow),force).then(j=>{const a=parseFires(j);
      return fireData(selectDetections(a.detections,s,now),s,now,lat,lon,(a.matched??0)>a.detections.length||a.detections.length>=FR_LIMIT)}).catch(()=>null).then(d=>{
    if(seq!==FR.seq)return;FR.loading=false;nbMapLoading(nbBusy());
    if(d==null)FR.failed=true;else{FR.failed=false;FR.data=d}
    if(S.view==='alerts')keepScroll(renderAlerts)})}
/** The tab became visible (or the place or the settings changed): load now and every 30 minutes. */
function frStart(){if(!nbOn('f')){frStop();return}const key=frKey(frSettings());if(FR.active&&FR.key===key)return;
  FR.active=true;clearInterval(FR.timer);frLoad(false);FR.timer=setInterval(()=>{if(S.view==='alerts'&&alShown()===1&&!document.hidden)frLoad(false)},FR_REFRESH_MS)}
function frStop(){FR.active=false;clearInterval(FR.timer);FR.timer=null}

// ---------- texts (Fires.kt fireTitle, fireSubtitle, firePill, fireClass (fireLine here), fireCells, credits) ----------
const fireTitle=p=>[p&&p.name?withoutCountry(p.name,p.country):null,p&&p.region,p&&p.country].find(x=>x&&x.trim())||_t('Požiar');
const fireCountry=p=>p&&p.country&&p.country.trim()&&p.country!==fireTitle(p)?p.country:null;
/** "28 km SV · Slovensko · pred 3 h": nearest detection, country, time since the last detection. */
const fireSubtitle=(f,p,now)=>[nbKm(f.nearestKm)+' '+cardinal(f.nearestBearing),fireCountry(p),eventAgo(f.last,now)].filter(Boolean).join(' · ');
/** "6 detekcií" / "6 detections". */
const firePill=n=>LANG==='en'?n+(n===1?' detection':' detections'):n+(n===1?' detekcia':n>=2&&n<=4?' detekcie':' detekcií');
const fireLine=(f,now)=>_t('Aktívny požiar zachytený satelitom – posledná detekcia $1').replace('$1',eventAgo(f.last,now));
/** "6 (najvyššia 12,4 MW)", only the count without any FRP. */
const fireDetectionsText=f=>f.maxFrp!=null?_t('$1 (najvyššia $2 MW)').replace('$1',f.count).replace('$2',num(f.maxFrp,1)):String(f.count);
function fireCells(f,p){const cell=(g,l,v)=>({g,l,v});
  return [[cell('QuakePin',_t('Poloha'),positionText(f.lat,f.lon)),cell('QuakeRegion',_t('Región'),placeArea(p)||'–'),cell('Fire',_t('Detekcie'),fireDetectionsText(f))],
    [cell('QuakeDistance',_t('Vzdialenosť'),nbKm(f.nearestKm)+' '+cardinal(f.nearestBearing)),cell('QuakeTime',_t('Prvá'),nbTime(f.first)),cell('QuakeTime',_t('Posledná'),nbTime(f.last))]]}
/** Licence credits, in English as the licensors word them: EFFIS (EFFIS_CREDIT of firedanger.js, CC BY 4.0) always, Copernicus
 *  Sentinel with Sentinel-3 detections. */
const sentinelCredit=(dets,now)=>dets.some(d=>fireSourceName(d.satellite)==='Sentinel-3')?'Contains modified Copernicus Sentinel data '+new Date(now*1000).getFullYear():null;
/** The short line of the fire detail under its sources. */
const fireCredit=(f,now)=>[EFFIS_CREDIT,sentinelCredit(f.detections,now),f.sources.some(s=>s.startsWith(FIRMS_SOURCE))?'NASA FIRMS (LANCE)':null].filter(Boolean).join(' · ');
/** NASA FIRMS acknowledgement and the LANCE disclaimer, for the (i) note of the tab. */
const FIRMS_ACK="We acknowledge the use of data and/or imagery from NASA's Fire Information for Resource Management System (FIRMS) "+
  "(https://earthdata.nasa.gov/firms), part of NASA's Land, Atmosphere Near real-time Capability for Earth observations (LANCE) "+
  "(https://earthdata.nasa.gov/lance) and NASA's Earth Science Data and Information System (ESDIS). The information presented through LANCE, "+
  'GIBS, Worldview, and FIRMS are provided "as is" and users bear all responsibility and liability for their use of data.';
