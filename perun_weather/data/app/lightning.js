// Lightning of the Nearby events tab as in Perun Weather for Android 1.6.0 (Lightning.kt): strikes from LibreWXR
// (/v2/lightning, satellite detections: EUMETSAT MTG LI over Europe and Africa, NOAA GOES GLM over the Americas),
// grouped into storms (single linkage within 15 km). Observations, not warnings, so they stay out of the alerts.
// LibreWXR sends Access-Control-Allow-Origin: *, so the UI asks it directly. Not cached: the tab reloads it when it
// opens and every 2 minutes while it is shown (LightningRefreshMs).
'use strict';

const LIBREWXR='LibreWXR',LIBREWXR_SITE='https://librewxr.net/',LT_BASE='https://api.librewxr.net/v2/lightning';
NB_SITES[LIBREWXR]=LIBREWXR_SITE;NB_NAMES[LIBREWXR]=LIBREWXR;
/** LibreWXR limits: radius_km at most 2000; minutes are clamped by the server to its retention (2 h). */
const LT_MAX_KM=2000,LT_RADIUS_LIMIT=5000,LT_WIDE_LIMIT=3000,LT_MAX_BOLTS=2000,LT_REFRESH_MS=120000;
const LT_MINUTES=[15,30,60,120];
const BOLT_GLYPH_D='M 13.6,2.5 L 5.8,13.4 L 11.4,13.4 L 10.4,21.5 L 18.2,10.6 L 12.6,10.6 Z';
GL.Bolt=[1,[{d:BOLT_GLYPH_D}]];
/** Half the height of the bolt on the map in CSS pixels (a bolt of about 13 px), also its hit radius (BoltPx). */
const BOLT_PX=6.5;

// ---------- settings (LightningSettings: the shared area, the period under lightningMinutes) ----------
function ltSettings(){const e=nbUi();return {radiusKm:Math.min(nbSettings().radiusKm,LT_MAX_KM),minutes:LT_MINUTES.includes(e.lightningMinutes)?e.lightningMinutes:30}}
const ltUrl=(lat,lon,km,minutes,limit)=>`${LT_BASE}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius_km=${Math.max(1,Math.min(LT_MAX_KM,km))}&minutes=${Math.max(1,Math.min(120,minutes))}&limit=${limit}`;
/** The wider view of the map: twice the radius, at most 2000 km; none when that is the radius itself. */
const ltWideKm=s=>{const w=Math.min(s.radiusKm*2,LT_MAX_KM);return w>s.radiusKm?w:null};

// ---------- the types of the tab (NearbyType, keys showEarthquakes / showLightning / showFires) ----------
/** All three types can be chosen (EnabledTypes). */
const NB_ENABLED=['q','l','f','d'];
function nbTypes(){const e=nbUi(),t=[];if(e.showEarthquakes!==false)t.push('q');if(e.showLightning!==false)t.push('l');if(e.showFires!==false)t.push('f');if(e.showDisasters!==false)t.push('d');
  return t.some(x=>NB_ENABLED.includes(x))?t:['q',...t]}
const nbOn=k=>nbTypes().includes(k);
/** A click on a pill: on or off, one of the enabled types always stays on; a disabled type changes nothing. */
function nbToggleType(k){if(!NB_ENABLED.includes(k))return;const t=nbTypes(),next=t.includes(k)?t.filter(x=>x!==k):[...t,k];
  if(!next.some(x=>NB_ENABLED.includes(x)))return;nbWrite({showEarthquakes:next.includes('q'),showLightning:next.includes('l'),showFires:next.includes('f'),showDisasters:next.includes('d')})}

// ---------- strikes ----------
const strikeId=(t,lat,lon)=>'L:'+Math.round(t*1000)+':'+lat.toFixed(4)+','+lon.toFixed(4);
/** Strikes of a LibreWXR GeoJSON answer; points without a valid time or position are left out. */
function parseLightning(j){return (j&&Array.isArray(j.features)?j.features:[]).map(f=>{const c=f&&f.geometry&&f.geometry.coordinates;if(!Array.isArray(c))return null;
  const lon=fin(c[0]),lat=fin(c[1]);if(lon==null||lat==null||lon<-180||lon>180||lat<-90||lat>90)return null;const p=f.properties||{},t=parseIso(p.utc);if(t==null)return null;
  return {id:strikeId(t,lat,lon),time:t,lat,lon,satellite:String(p.satellite||'').trim(),energy:fin(p.energy)}}).filter(Boolean)}
/** "EUMETSAT MTG LI" for Meteosat, "NOAA GOES GLM" for GOES. */
const satelliteName=s=>/^meteosat/i.test(s)?'EUMETSAT MTG LI':/^goes/i.test(s)?'NOAA GOES GLM':s.toUpperCase();
/** Meteosat lightning is CC BY 4.0: this credit with the current year whenever a Meteosat strike is shown (in English, EUMETSAT's wording). */
const eumetsatCredit=(strikes,now)=>strikes.some(s=>/^meteosat/i.test(s.satellite))?'Contains modified EUMETSAT Meteosat data '+new Date(now*1000).getFullYear():null;
/** Age of a strike or of a storm (by its last strike): red under 15 min, yellow 15 to 30 min, grey older. */
const strikeAge=(t,now)=>{const s=now-t;return s<900?'#FF5252':s<1800?'#FFD54F':'#9AA6B7'};
const LT_AGES=[['#FF5252','do 15 min'],['#FFD54F','15–30 min'],['#9AA6B7','nad 30 min']];

// ---------- storms (single linkage at 15 km: grid buckets and union-find, deterministic order) ----------
const STORM_LINK_KM=15;
function xyz(lat,lon){const p=rad(lat),l=rad(lon);return [6371*Math.cos(p)*Math.cos(l),6371*Math.cos(p)*Math.sin(l),6371*Math.sin(p)]}
/** Single-linkage groups of points: two closer than their link distance (linkKm(i,j), at most maxLink) join one group, and
 *  so do their groups. Shared by storms and fires (Lightning.kt singleLinkage). */
function singleLinkage(pts,link,linkKm){const n=pts.length;if(!n)return [];const v=pts.map(p=>xyz(p.lat,p.lon)),parent=pts.map((_,i)=>i);
  const find=i=>{let r=i;while(parent[r]!==r)r=parent[r];while(parent[i]!==r){const nx=parent[i];parent[i]=r;i=nx}return r};
  const grid=new Map(),cell=x=>Math.floor(x/link),key=(x,y,z)=>x+','+y+','+z;
  for(let i=0;i<n;i++){const [cx,cy,cz]=v[i].map(cell);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){const g=grid.get(key(cx+dx,cy+dy,cz+dz));if(!g)continue;
      for(const j of g){const ri=find(i),rj=find(j);if(ri===rj)continue;const a=v[i],b=v[j],d=(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;const lim=linkKm?Math.min(link,linkKm(i,j)):link;if(d<=lim*lim){if(ri<rj)parent[rj]=ri;else parent[ri]=rj}}}
    const k=key(cx,cy,cz);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i)}
  const groups=new Map();for(let i=0;i<n;i++){const r=find(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i)}return [...groups.values()]}
/** Storm clusters: strikes sorted first (time, position, satellite), each group by time. */
function clusterStrikes(strikes){const by=new Map();strikes.forEach(s=>{if(!by.has(s.id))by.set(s.id,s)});
  const pts=[...by.values()].sort((a,b)=>a.time-b.time||a.lat-b.lat||a.lon-b.lon||(a.satellite<b.satellite?-1:a.satellite>b.satellite?1:0));
  return singleLinkage(pts,STORM_LINK_KM).map(g=>g.map(i=>pts[i]))}
/** One storm: centroid, the nearest strike (distance and bearing), first and last strike, satellites; its ID is the one of the oldest strike. */
function buildStorm(group,lat,lon){let x=0,y=0,z=0;group.forEach(s=>{const p=xyz(s.lat,s.lon);x+=p[0];y+=p[1];z+=p[2]});
  const clat=Math.atan2(z,Math.hypot(x,y))*180/Math.PI,clon=Math.atan2(y,x)*180/Math.PI;
  let near=null,nd=Infinity;group.forEach(s=>{const d=nbDistKm(lat,lon,s.lat,s.lon);if(d<nd||(d===nd&&s.id<near.id)){nd=d;near=s}});
  return {kind:'s',id:'S:'+group[0].id.slice(2),strikes:group,lat:clat,lon:clon,
    // Place lookups use the centroid on a 0.1° grid (about 10 km): it moves a little with every refresh.
    plat:Math.round(clat*10)/10,plon:Math.round(clon*10)/10,
    first:Math.min(...group.map(s=>s.time)),last:Math.max(...group.map(s=>s.time)),time:Math.max(...group.map(s=>s.time)),count:group.length,
    dist:nbDistKm(lat,lon,clat,clon),bearing:bearingDeg(lat,lon,clat,clon),nearestKm:nd,nearestBearing:bearingDeg(lat,lon,near.lat,near.lon),
    satellites:[...new Set(group.map(s=>satelliteName(s.satellite)).filter(Boolean))].sort()}}
/** Storms of the strikes, the most recent first (by the last strike). */
const stormsOf=(strikes,lat,lon)=>clusterStrikes(strikes).map(g=>buildStorm(g,lat,lon)).sort((a,b)=>b.last-a.last||(a.id<b.id?-1:a.id>b.id?1:0));
/** Strikes in the radius and the period; the server filters too, this keeps the list exact at the edge. */
function selectStrikes(list,lat,lon,s,now){const from=now-s.minutes*60,seen=new Set();
  return list.filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return x.time>=from&&nbDistKm(lat,lon,x.lat,x.lon)<=s.radiusKm})}
/** One load: the strikes in the radius (list and counts) and the wider view of the map (null when it failed). */
function lightningData(strikes,wide,s,now,lat,lon){const inside=new Set(strikes.map(x=>x.id)),by=new Map();[...strikes,...(wide||[])].forEach(x=>{if(!by.has(x.id))by.set(x.id,x)});
  const d={strikes,wide,settings:s,fetched:now,lat,lon,inside,all:[...by.values()],storms:stormsOf(strikes,lat,lon),_all:null};
  d.allStorms=()=>d._all||(d._all=stormsOf(d.all,lat,lon));return d}
const ltStrike=id=>LT.data?LT.data.all.find(x=>x.id===id)||null:null;
/** The storm of a strike: the radius storm when the strike is in the radius, otherwise the one of all loaded strikes. */
function ltStormOf(strikeId){const d=LT.data;if(!d)return null;const list=d.inside.has(strikeId)?d.storms:d.allStorms();return list.find(s=>s.strikes.some(x=>x.id===strikeId))||null}
const ltStorm=id=>{const d=LT.data;return d?d.storms.find(s=>s.id===id)||d.allStorms().find(s=>s.id===id)||null:null};

// ---------- loading: when the tab opens, every 2 minutes while it shows, again after a settings change ----------
const LT={key:'',data:null,failed:false,loading:false,timer:null,active:false,seq:0};
async function ltJson(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);
  try{const r=await fetch(url,{signal:c.signal,cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}}
function ltLoad(){if(!P||!P.h||!nbOn('l'))return;const s=ltSettings(),lat=P.lat,lon=P.lon,key=[lat.toFixed(4),lon.toFixed(4),s.radiusKm,s.minutes].join('|');
  if(LT.key!==key){LT.data=null;LT.failed=false}LT.key=key;const seq=++LT.seq;LT.loading=true;nbMapLoading(nbBusy());
  const wideKm=ltWideKm(s),now=Date.now()/1000,from=now-s.minutes*60;
  const wide=wideKm?ltJson(ltUrl(lat,lon,wideKm,s.minutes,LT_WIDE_LIMIT)).then(j=>parseLightning(j).filter(x=>x.time>=from)).catch(()=>null):Promise.resolve(null);
  Promise.all([ltJson(ltUrl(lat,lon,s.radiusKm,s.minutes,LT_RADIUS_LIMIT)).then(j=>selectStrikes(parseLightning(j),lat,lon,s,now)).catch(()=>null),wide]).then(([strikes,w])=>{
    if(seq!==LT.seq)return;LT.loading=false;nbMapLoading(nbBusy());
    if(strikes==null)LT.failed=true;else{LT.failed=false;LT.data=lightningData(strikes,w,s,now,lat,lon)}
    if(S.view==='alerts')keepScroll(renderAlerts)})}
/** The tab became visible (or the place or the settings changed): load now and every 2 minutes. */
function ltStart(){if(!nbOn('l')){ltStop();return}const s=ltSettings(),key=P?[P.lat.toFixed(4),P.lon.toFixed(4),s.radiusKm,s.minutes].join('|'):'';
  if(LT.active&&LT.key===key)return;LT.active=true;clearInterval(LT.timer);ltLoad();LT.timer=setInterval(()=>{if(S.view==='alerts'&&alShown()===1&&!document.hidden)ltLoad()},LT_REFRESH_MS)}
function ltStop(){LT.active=false;clearInterval(LT.timer);LT.timer=null}

// ---------- texts (Lightning.kt stormTitle, stormSubtitle, stormPill, stormClass, stormCells) ----------
const stormTitle=p=>[p&&p.name?withoutCountry(p.name,p.country):null,p&&p.region,p&&p.country].find(x=>x&&x.trim())||_t('Búrka');
const stormCountry=p=>p&&p.country&&p.country.trim()&&p.country!==stormTitle(p)?p.country:null;
/** "38 km SV · Slovensko · pred 2 min": nearest strike, country, time since the last strike. */
const stormSubtitle=(s,p,now)=>[nbKm(s.nearestKm)+' '+cardinal(s.nearestBearing),stormCountry(p),eventAgo(s.last,now)].filter(Boolean).join(' · ');
/** "24 bleskov" / "24 strikes". */
const strikesText=n=>LANG==='en'?n+(n===1?' strike':' strikes'):n+(n===1?' blesk':n>=2&&n<=4?' blesky':' bleskov');
const stormClass=(s,now)=>_t('Búrka s bleskami – posledný blesk $1').replace('$1',eventAgo(s.last,now));
function stormCells(s,p,minutes){const cell=(g,l,v)=>({g,l,v});
  return [[cell('QuakePin',_t('Poloha'),positionText(s.lat,s.lon)),cell('QuakeRegion',_t('Región'),placeArea(p)||'–'),cell('Bolt',_t('Blesky'),_t('$1 za $2 min').replace('$1',s.count).replace('$2',minutes))],
    [cell('QuakeDistance',_t('Vzdialenosť'),nbKm(s.nearestKm)+' '+cardinal(s.nearestBearing)),cell('QuakeTime',_t('Prvý'),nbTime(s.first)),cell('QuakeTime',_t('Posledný'),nbTime(s.last))]]}
