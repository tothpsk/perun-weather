// Perun Weather 6 – precipitation nowcast and storms nearby from LibreWXR (ported from the 5.x chart.html).
'use strict';
const RADAR_PAL=['009f9f', '009e9e', '009d99', '009a8c', '009573', '008c4b', '008c4a', '009047', '009b40', '00b031', '00d319', '00d319', '02d519', '07dc1a', '10e81d', '21fd22', '22fd21', '2ffd21', '50fd20', '92fd1e', 'fffd1b', 'fffc1a', 'fffa19', 'fff415', 'ffe80d', 'ffd400', 'ffd300', 'ffd100', 'ffcb00', 'ffbf00', 'ffab00', 'ffaa00', 'ffa700', 'ff9d00', 'ff8b00', 'ff6e00', 'fe6d00', 'fe6700', 'fb5900', 'f73d01', 'f01002', 'ef0f02', 'ed0f04', 'e90d09', 'df0a12', 'd00523', 'd00424', 'd1042c', 'd40341', 'da026b', 'e400b1', 'e400b1', 'e503b5', 'e90bc1', 'f11ad8', 'ff33ff', 'ff33ff', 'ff36ff', 'ff3eff', 'ff4dff', 'ff66ff', 'ff66ff', 'ff69ff', 'ff71ff', 'ff80ff', 'ff99ff', 'ff99ff', 'ff9aff', 'ff9cff', 'ffa1ff', 'ffaaff'].map(h=>[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]);
const LWX='https://api.librewxr.net';
const NC={key:'',at:0,busy:false,pts:null,src:null,storm:null};
function ncDbz(r,g,b,a){if(a<128)return 0;let best=-1,bd=1e9;for(let i=0;i<RADAR_PAL.length;i++){const p=RADAR_PAL[i],d=(p[0]-r)**2+(p[1]-g)**2+(p[2]-b)**2;if(d<bd){bd=d;best=i}}return bd<=4800?10+best:0}
const ncRate=d=>d>=10?Math.pow(Math.pow(10,d/10)/200,1/1.6):0; // Z = 200·R^1.6
function ncTile(lat,lon,z=7){const n=2**z,x=(lon+180)/360*n,r=lat*Math.PI/180,y=(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n,tx=Math.floor(x),ty=Math.floor(y);
  return{z,tx,ty,px:Math.min(255,Math.floor((x-tx)*256)),py:Math.min(255,Math.floor((y-ty)*256))}}
function ncSample(path,lat,lon){const t=ncTile(lat,lon);return new Promise((res,rej)=>{const img=new Image();img.crossOrigin='anonymous';
  img.onload=()=>{try{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.drawImage(img,0,0);
    const x0=Math.max(0,t.px-1),y0=Math.max(0,t.py-1),d=g.getImageData(x0,y0,Math.min(256,t.px+2)-x0,Math.min(256,t.py+2)-y0).data;let best=0;
    for(let i=0;i<d.length;i+=4)best=Math.max(best,ncDbz(d[i],d[i+1],d[i+2],d[i+3]));res(best)}catch(e){rej(e)}};
  img.onerror=()=>rej(new Error('tile'));img.src=`${LWX}${path}/256/${t.z}/${t.tx}/${t.ty}/7/0_0.png`})}
async function ncRadar(lat,lon){const r=await fetch(LWX+'/public/weather-maps.json',{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const meta=await r.json();
  const past=meta?.radar?.past||[],next=meta?.radar?.nowcast||[];if(!past.length||!next.length)throw new Error('no nowcast');
  const frames=[past[past.length-1],...next.slice(0,6)];
  return Promise.all(frames.map(async f=>{const d=await ncSample(f.path,lat,lon);return[Number(f.time),ncRate(d),false,d]}))}
const ncKm=(lat0,lon0,lat,lon)=>{const dx=(lon-lon0)*111.32*Math.cos(lat0*Math.PI/180),dy=(lat-lat0)*110.57;return{dx,dy,dist:Math.hypot(dx,dy)}};
function ncCells(gj,lat0,lon0){if(!gj||!Array.isArray(gj.features))return null;const out=[];
  gj.features.forEach(f=>{const c=f?.geometry?.coordinates,pr=f?.properties||{};if(!Array.isArray(c)||c.length<2)return;
    const k=ncKm(lat0,lon0,+c[1],+c[0]),sp=pr.motion_speed_kmh==null?NaN:+pr.motion_speed_kmh,hd=pr.motion_heading_deg==null?NaN:+pr.motion_heading_deg;let eta=null;
    if(Number.isFinite(sp)&&Number.isFinite(hd)){const vx=sp*Math.sin(hd*Math.PI/180)/60,vy=sp*Math.cos(hd*Math.PI/180)/60;for(let t=0;t<=120;t+=5){if(Math.hypot(k.dx+vx*t,k.dy+vy*t)<8){eta=t;break}}}
    out.push({dx:k.dx,dy:k.dy,dist:k.dist,bearing:(Math.atan2(k.dx,k.dy)*180/Math.PI+360)%360,dbz:+pr.max_dbz,speed:sp,heading:hd,eta})});
  out.sort((a,b)=>(a.eta??1e6)-(b.eta??1e6)||a.dist-b.dist);return out}
function ncStrikes(gj,lat0,lon0){if(!gj||!Array.isArray(gj.features))return null;return gj.features.map(f=>f?.geometry?.coordinates).filter(c=>Array.isArray(c)&&c.length>1).map(c=>ncKm(lat0,lon0,+c[1],+c[0]))}
async function ncStorm(lat,lon){const q=`lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius_km=100`,j=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
  const [c,l]=await Promise.all([j(`${LWX}/v2/storm-cells?${q}`),j(`${LWX}/v2/lightning?${q}&limit=500`)]);const strikes=ncStrikes(l,lat,lon);
  return{cells:ncCells(c,lat,lon),strikes,lightning:strikes?strikes.filter(x=>x.dist<=25).length:null}}
// Open-Meteo minutely_15 every 10 minutes over the next hour, the rate of each quarter hour in mm/h (OverviewNowcast.kt ncModel).
async function ncModel(lat,lon){const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&minutely_15=precipitation&forecast_minutely_15=8&past_minutely_15=1&timeformat=unixtime&timezone=GMT`);
  if(!r.ok)throw new Error('HTTP '+r.status);const m=(await r.json()).minutely_15;const t=m.time,v=m.precipitation,base=Math.floor(Date.now()/1000);
  return [0,10,20,30,40,50,60].map(min=>{const st=base+min*60,i=t.findIndex(x=>st>x-900&&st<=x);if(i<0||!(v[i]>=0))throw new Error('Missing nowcast interval');return[st,v[i]*4,false]})}
/** Nowcast of the place by its source (Android ncLoad): "libre" = LibreWXR radar, the Open-Meteo model only as a fallback;
 * "openmeteo" = the model directly. Storm cells and lightning come from LibreWXR. At most every 10 minutes. */
async function ncRefresh(lat,lon,done,force=false){const source=curSources().nowcastSource,radarOn=!!APP.state.radar_enabled;
  const key=lat.toFixed(3)+','+lon.toFixed(3)+','+source+','+radarOn;if(NC.busy||(!force&&key===NC.key&&Date.now()-NC.at<600000))return;
  if(key!==NC.key){NC.pts=NC.storm=null}NC.busy=true;
  const useRadar=radarOn&&source!=='openmeteo';
  const [radar,storm]=await Promise.all([useRadar?ncRadar(lat,lon).catch(e=>{console.warn('[Perun Weather] radar nowcast:',e);return null}):null,
    radarOn?ncStorm(lat,lon).catch(()=>({cells:null,strikes:null,lightning:null})):null]);
  let pts=radar,src=radar?'radar':null;if(!pts){pts=await ncModel(lat,lon).catch(e=>{console.warn('[Perun Weather] model nowcast:',e);return null});src=pts?'openmeteo':null}
  NC.pts=pts;NC.src=src;NC.fallback=!radar&&source!=='openmeteo';NC.storm=storm;NC.key=key;NC.at=Date.now();NC.busy=false;done&&done()}
