// Fire danger as in Perun Weather for Android 1.6.0 (FireDanger.kt, FireDangerSection.kt, Overview.kt fireTile):
// the EFFIS forecast of the Canadian Fire Weather Index (ECMWF model), a model forecast and not a warning. Read for
// the place with WMS GetFeatureInfo of the GWIS layer ecmwf.query, one request per day, today and the next 5 days.
// GWIS sends Access-Control-Allow-Origin: *, so the UI asks it directly. Desktop: hover shows the cursor (the
// hold-and-drag of Android), a click on a day opens it, a click on the header of the detail closes it.
'use strict';

const GWIS_WMS='https://maps.effis.emergency.copernicus.eu/gwis';
const EFFIS_SITE='https://forest-fire.emergency.copernicus.eu/';
const EFFIS_LICENCE='https://forest-fire.emergency.copernicus.eu/about-effis/data-license';
const EFFIS_CREDIT='© European Union, Copernicus EMS – EFFIS/GWIS';
const DANGER_ISSUER='Copernicus EMS – EFFIS';
const DANGER_DAYS=6;
/** A day of a place is cached for 6 hours (the forecast is computed once a day), as Android NetCache. */
const DANGER_CACHE_S=6*3600;
const FIRE_GLYPH_D='M 12,21.5 C 8.4,21.5 5.8,18.9 5.8,15.4 C 5.8,11.6 8.7,9.6 9.6,5.2 C 11.6,6.8 12.6,8.5 12.8,10.6 C 13.9,9.7 14.5,8.4 14.6,7 C 17,8.9 18.2,12 18.2,15.4 C 18.2,18.9 15.6,21.5 12,21.5 Z';
// The flame of Android PerunGlyphs (Glyph.Fire) with its tile bounds (OverviewTileGraphics tileBounds).
/** The same flame centred on 12,12 (its drawing spans y 5.2–21.5): an icon beside a title then sits on the title's middle like the
 *  hazard icons of an alert header. The tile fits it by these (shifted) bounds, so it does not change. */
const FIRE_ICON_D=FIRE_GLYPH_D.replace(/(-?[\d.]+),(-?[\d.]+)/g,(m,x,y)=>x+','+(+(+y-1.35).toFixed(2)));
GL.Fire=[1,[{d:FIRE_ICON_D}]];BOUNDS.Fire=[5.8,3.85,18.2,20.15];

// The six EFFIS danger classes of the FWI with their official colours; a value on a boundary belongs to the higher class.
const FD_CLASSES=[
  {id:'low',color:'#9CFFC0',from:-Infinity,label:_t('nízke'),short:_t('nízke')},
  {id:'moderate',color:'#CDE24E',from:11.2,label:_t('stredné'),short:_t('stredné')},
  {id:'high',color:'#E6AC00',from:21.3,label:_t('vysoké'),short:_t('vysoké')},
  {id:'very_high',color:'#D97010',from:38,label:_t('veľmi vysoké'),short:_t('veľmi vys.')},
  {id:'extreme',color:'#AD060E',from:50,label:_t('extrémne'),short:_t('extrémne')},
  {id:'very_extreme',color:'#3A0015',from:70,label:_t('mimoriadne extrémne'),short:_t('mim. extr.')}];
const fireClass=fwi=>FD_CLASSES.filter(c=>fwi>=c.from).pop();
// The indices of the Canadian FWI system with the EFFIS class thresholds of each (lower bounds of moderate .. very extreme).
const FWI_INDEX=[
  ['FWI','fwi',[11.2,21.3,38,50,70],1,_t('Celkové požiarne nebezpečenstvo (ISI a BUI).')],
  ['ISI','isi',[3.2,5,7.5,13.4,26.8],1,_t('Očakávaná rýchlosť šírenia ohňa (FFMC a vietor).')],
  ['BUI','bui',[24.2,40.7,73.3,133.1,193.1],0,_t('Množstvo paliva, ktoré môže horieť (DMC a DC).')],
  ['FFMC','ffmc',[82.7,86.1,89.2,93,96],0,_t('Vlhkosť jemného povrchového paliva (opad, ihličie, tenké halúzky) – ako ľahko oheň vznikne.')],
  ['DMC','dmc',[15.7,27.9,53.1,83.6,160.7],0,_t('Vlhkosť stredne hlbokej vrstvy rozkladajúcej sa organickej hmoty.')],
  ['DC','dc',[256.1,334.1,450.6,600,749.4],0,_t('Vlhkosť hlbokých zhutnených vrstiev – dlhodobé sucho, tlenie.')]];
const indexClass=(ix,v)=>FD_CLASSES[ix[2].filter(b=>v>=b).length];
/** The value as shown: FWI and ISI with one decimal below 100, the others whole. */
const indexFmt=(ix,v)=>num(v,ix[3]===1&&v<100?1:0);
const capFirst=s=>s?s[0].toUpperCase()+s.slice(1):s;

// ---------- colours on the dark panels (WCAG 2 contrast, as FireDanger.kt) ----------
const FD_PANEL='#202833',FD_TRACK='#2A3446',FD_INK_LIGHT='#FFFFFF',FD_INK_DARK='#10131A';
const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
function luminanceOf(h){const ch=c=>{c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)};const [r,g,b]=hexRgb(h);return .2126*ch(r)+.7152*ch(g)+.0722*ch(b)}
function contrastOf(a,b){const x=luminanceOf(a),y=luminanceOf(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
/** The colour with its HSL lightness raised until it has min contrast on bg: same hue and saturation. */
function liftedFor(h,bg,min){if(contrastOf(h,bg)>=min)return h;
  const [r,g,b]=hexRgb(h).map(x=>x/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),l0=(hi+lo)/2,d=hi-lo,s=d===0?0:d/(1-Math.abs(2*l0-1));
  const mod=(a,n)=>((a%n)+n)%n,hue=d===0?0:hi===r?60*mod((g-b)/d,6):hi===g?60*((b-r)/d+2):60*((r-g)/d+4);
  const rgbAt=l=>{const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(mod(hue/60,2)-1)),m=l-c/2,k=Math.max(0,Math.min(5,Math.floor(hue/60)));
    const t=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][k];return rgb(...t.map(v=>Math.max(0,Math.min(255,Math.round((v+m)*255)))))};
  let l=l0;while(l<1){l=Math.min(1,l+.01);const c=rgbAt(l);if(contrastOf(c,bg)>=min)return c}return FD_INK_LIGHT}
/** The class as text on the dark panels: its colour, lightened to 4.5:1 where it is too dark (extreme, very extreme). */
const fdText=c=>liftedFor(c.color,FD_PANEL,4.5);
/** A light outline around a drawing in the class colour when the colour itself has less than 3:1 on bg. */
const fdOutline=(c,bg=FD_PANEL)=>contrastOf(c.color,bg)<3?fdText(c):null;
/** Text on a fill of the class colour: white or near black, whichever has more contrast. */
const fdInk=c=>contrastOf(c.color,FD_INK_LIGHT)>=contrastOf(c.color,FD_INK_DARK)?FD_INK_LIGHT:FD_INK_DARK;
/** A mix of two colours, as Compose lerp. */
const mixHex=(a,b,f)=>{const x=hexRgb(a),y=hexRgb(b);return rgb(...x.map((v,i)=>v+(y[i]-v)*f))};

// ---------- data ----------
/** GetFeatureInfo of one day: a 3x3 image of 0.1° around the place (rounded to 0.01°), the centre pixel. */
function fwiUrl(lat,lon,date){const la=Math.round(lat*100)/100,lo=Math.round(lon*100)/100,n=x=>x.toFixed(2);
  return `${GWIS_WMS}?service=WMS&version=1.1.1&request=GetFeatureInfo&layers=ecmwf.query&query_layers=ecmwf.query&styles=&srs=EPSG:4326`+
    `&bbox=${n(lo-.05)},${n(la-.05)},${n(lo+.05)},${n(la+.05)}&width=3&height=3&x=1&y=1&info_format=text/html&time=${date}&feature_count=1`}
/** The values of the table ("Fire Weather Index (FWI)" | 0.39...); null without a table or without FWI (-9999 over the sea). */
function parseFwi(html){const v={},re=/<td>\s*([^<]*?)\s*<\/td>\s*<td>\s*([^<]*?)\s*<\/td>/gi;let m;
  while((m=re.exec(html))){const k=(m[1].match(/\(([A-Z]+)\)/)||[])[1]||m[1],x=parseFloat(m[2]);v[k]=Number.isFinite(x)&&x>-9000?x:null}
  if(v.FWI==null)return null;return {fwi:Math.max(0,v.FWI),isi:v.ISI??null,bui:v.BUI??null,ffmc:v.FFMC??null,dmc:v.DMC??null,dc:v.DC??null}}
// The cache of the answers (Android NetCache): in memory and in localStorage, 6 hours; the refresh button skips it.
const FD_MEM=new Map();
function fdCacheGet(url){const now=Date.now()/1000;let e=FD_MEM.get(url);
  if(!e)try{e=JSON.parse(localStorage.getItem('perun_fd:'+url)||'null')}catch(x){e=null}
  return e&&now-e.t<DANGER_CACHE_S?e:null}
function fdCachePut(url,html){const e={t:Date.now()/1000,html};FD_MEM.set(url,e);
  try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith('perun_fd:')){const o=JSON.parse(localStorage.getItem(k)||'{}');if(!o.t||e.t-o.t>DANGER_CACHE_S)localStorage.removeItem(k)}}
    localStorage.setItem('perun_fd:'+url,JSON.stringify(e))}catch(x){}return e}
async function loadDangerDay(lat,lon,date,force){const url=fwiUrl(lat,lon,date);
  try{let e=force?null:fdCacheGet(url);
    if(!e){const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);const r=await fetch(url,{signal:c.signal,cache:'no-store'});clearTimeout(t);
      if(!r.ok)throw new Error('HTTP '+r.status);e=fdCachePut(url,await r.text())}
    return {values:parseFwi(e.html),t:e.t}}catch(x){return {values:null,t:null}}}
const isoDay=t=>{const d=lt(t);return d.getUTCFullYear()+'-'+two(d.getUTCMonth()+1)+'-'+two(d.getUTCDate())};
// The state of the place: its band (six days from today in the place's time), the opened day and a focus from Now.
const FD={key:'',band:null,failed:false,loading:false,day:null,focus:false,force:false,want:null};
/** Loads the band when the place or the day changed (or after the refresh button); re-renders Now or Alerts after. */
function fdEnsure(){if(!P||!P.h)return;const today=dayStart(S.now),key=P.lat.toFixed(2)+','+P.lon.toFixed(2)+'|'+isoDay(today+43200);
  if(FD.key===key&&!FD.force)return;if(FD.key.split('|')[0]!==key.split('|')[0])FD.day=null;
  const force=FD.force;FD.key=key;FD.force=false;FD.loading=true;if(!FD.band||FD.band.key!==key){FD.band=null;FD.failed=false}
  const lat=P.lat,lon=P.lon,days=Array.from({length:DANGER_DAYS},(_,k)=>today+k*86400);
  Promise.all(days.map(d=>loadDangerDay(lat,lon,isoDay(d+43200),force))).then(r=>{if(FD.key!==key)return;
    const ts=r.map(x=>x.t).filter(ok);FD.band={key,today,days:days.map((d,k)=>({start:d,end:d+86400,values:r[k].values,cls:r[k].values?fireClass(r[k].values.fwi):null})),fetched:ts.length?Math.min(...ts):Date.now()/1000};
    FD.failed=FD.band.days.every(d=>!d.values);FD.loading=false;
    if(S.view==='now'&&tileOn('fire_danger'))keepScroll(renderNow);else if(S.view==='alerts')keepScroll(renderAlerts)})}

// ---------- the Now tile (Overview.kt fireTile) ----------
function fireTileSpec(){fdEnsure();const b=FD.band,d=b&&b.days.find(x=>x.start===b.today),v=d&&d.values,title=_t('Riziko požiaru');
  if(!v)return tile({title,dot:C.grey,tip:_t('Bez údajov'),help:'fire',open:'alerts:fire',body:sub(_t('Bez údajov'))});
  const c=fireClass(v.fwi),name=capFirst(c.label),tx=fdText(c);
  return tile({title,dot:tx,tip:name,help:'fire',open:'alerts:fire',body:vu(indexFmt(FWI_INDEX[0],v.fwi),'FWI')+sub(name,tx),g:fillGraphic('Fire',1,c.color)})}

// ---------- the Alerts panel (FireDangerSection.kt) ----------
function fireDangerInfo(){return htext(_t('Predpoveď modelu ECMWF (rozlíšenie asi 8 km) zo služby EFFIS pre zvolenú lokalitu na dnes a ďalších 5 dní. Nie je to oficiálna výstraha: oficiálne výstrahy sa zobrazujú v zozname výstrah.'))+
  FWI_INDEX.map(ix=>`<div class="fdInfoRow"><b>${ix[0]}</b> – ${esc(ix[4])}</div>`).join('')+
  htext(_t('Vyššia hodnota znamená suchšie palivo a väčšie nebezpečenstvo. Triedy a farby podľa EFFIS, každý index má vlastné hranice tried.'))+
  htext(_t('Zdroj: kanadský systém Fire Weather Index (FWI), ktorý používa EFFIS.')+`<br><a href="${EFFIS_LICENCE}">${EFFIS_CREDIT} (CC BY 4.0)</a>`)}
const fdName=d=>d.start===FD.band.today?_t('Dnes'):d.start===FD.band.today+86400?_t('Zajtra'):wdS(d.start+43200);
function fireSection(){fdEnsure();const b=FD.band;
  const head=`<div class="cardHead" style="margin-left:0"><span>${_t('Požiarne nebezpečenstvo – model')}</span><span class="grow"></span><button class="iinfo" data-help="fireInfo" data-tip="${_t('Stručný popis')}" aria-label="${_t('Stručný popis')}">${INFO_SVG}</button></div>`;
  let body='';
  if(!b||FD.failed){if(FD.failed||(!FD.loading&&b))body=`<div class="mutedSmall fdFail">${_t('Požiarne nebezpečenstvo sa nepodarilo načítať.')}</div>`}
  else{if(FD.want&&b.key===FD.key){const w=b.days.find(d=>d.values&&isoDay(d.start+43200)===FD.want);FD.day=w?w.start:null;FD.want=null}
    if(FD.day==='today')FD.day=b.today;if(FD.day!=null&&!b.days.some(d=>d.start===FD.day&&d.values))FD.day=null;
    const from=b.days[0].start,to=b.days[b.days.length-1].end,total=to-from,fr=t=>Math.max(0,Math.min(1,(t-from)/total))*100,now=Date.now()/1000,gut=28;
    const top=b.days.map(d=>d.cls).filter(Boolean).reduce((m,c)=>!m||FD_CLASSES.indexOf(c)>FD_CLASSES.indexOf(m)?c:m,null);
    const caps=b.days.map(d=>{if(!d.cls)return '';const c=d.cls,o=fdOutline(c,FD_TRACK),sel=FD.day===d.start,dim=FD.day!=null&&!sel;
      return `<b class="${dim?'dim':''}${sel?' sel':''}" data-fday="${d.start}" style="left:${fr(d.start)}%;width:${fr(d.end)-fr(d.start)}%;background:${c.color}${o?`;box-shadow:inset 0 0 0 1px ${o}`:''}" aria-label="${esc(dangerDayTitle(d)+': '+c.label)}" role="button"></b>`}).join('');
    const lines=b.days.slice(1).map(d=>`<i class="dl" style="left:${fr(d.start)}%"></i>`).join('');
    const axis=b.days.slice(1).map(d=>`<i class="tk" style="left:${fr(d.start)}%"></i>`).join('')+b.days.map(d=>`<span style="left:${fr(d.start+43200)}%"><b>${fdName(d)}</b> · ${dmy(d.start+43200)}</span>`).join('');
    body=`<div class="atl fdl" id="fdl" style="--gut:${gut}px" data-from="${from}" data-to="${to}">${now>=from&&now<to?`<div class="atlNow" style="left:calc(var(--gut) + (100% - var(--gut)) * ${fr(now)/100})"><span>${_t('Teraz')} ${hhmm(now)}</span></div>`:''}<div class="atlCur" id="fdCur" hidden><span></span><div class="atlBox"></div></div>
      <div class="atlRow"><div class="atlIcons" style="width:${gut}px">${glyph('Fire',top?fdText(top):C.muted,20)}</div><div class="atlTrack fdTrack">${caps}${lines}</div></div>
      <div class="atlAxRow"><div style="width:${gut}px">${info_(_t('Klikni na deň na časovej osi: podrobnosti sa otvoria pod ňou.'))}</div><div class="atlAx">${axis}</div></div></div>`;
    const d=b.days.find(x=>x.start===FD.day);if(d)body+=fireDetail(d)}
  return `<div class="card fdCard" id="fdCard">${head}${body}</div>`}
const dangerDayTitle=d=>_t('Požiarne nebezpečenstvo – %1$s').replace('%1$s',fdName(d)+' '+dmy(d.start+43200));
/** The opened day, in the structure of an opened warning. */
function fireDetail(d){const v=d.values,c=fireClass(v.fwi),tx=fdText(c),now=Date.now()/1000,done=Math.max(0,Math.min(1,(now-d.start)/(d.end-d.start)));
  const sec=(label,body)=>`<div class="asec"><div class="asecL">${label}</div>${body}</div>`;
  const state=now<d.start?_t('začne o ')+spanTxt(d.start-now):now<d.end?_t('platí ešte ')+spanTxt(d.end-now):_t('skončila');
  const rows=FWI_INDEX.map(ix=>{const x=v[ix[1]];if(!ok(x))return '';const k=indexClass(ix,x),o=fdOutline(k);
    return `<div class="fdIx"><span class="fdPill" style="background:${k.color};border-color:${o||k.color};color:${fdInk(k)}">${indexFmt(ix,x)}</span><div><b>${ix[0]} · ${esc(k.label)}</b><div class="mutedSmall">${esc(ix[4])}</div></div></div>`}).join('');
  return `<div class="adetail fdDetail" style="background:${mixHex(FD_PANEL,c.color,.12)};border-color:${mixHex(C.edge,tx,.6)}">
   <div class="adHead" data-fclose="1" role="button" tabindex="0" aria-expanded="true" aria-description="${_t('Zavrieť podrobnosti')}">${glyph('Fire',tx,22)}<b>${_t('Požiarne nebezpečenstvo')}</b><span class="lvPill" style="color:${tx};border-color:${tx};background:${c.color}2e">${esc(capFirst(c.short))}</span></div>
   ${sec(_t('Platnosť'),`<div class="aprog" style="background:${tx}4d">${done>0?`<i style="width:${done*100}%;background:${tx}"></i>`:''}${done>0&&done<1?`<em style="left:${done*100}%"></em>`:''}</div><div>${wdS(d.start+43200)} ${dmy(d.start+43200)} 00:00 – 24:00</div><div class="mutedSmall">${state}</div>`)}
   ${sec(_t('Podrobnosti'),`<div class="fdIxs">${rows}</div>`)}
   ${sec(_t('Vydavateľ'),`<a href="${EFFIS_SITE}">${DANGER_ISSUER}</a>`)}
   ${sec(_t('Zdroje'),`<div class="chipsRow"><span class="srcBadge">EFFIS</span><span class="srcBadge">ECMWF</span></div>`)}
   <div class="mutedSmall">${_t('Aktualizované ')}${dmy(FD.band.fetched)} ${hhmm(FD.band.fetched)}</div></div>`}
function bindFire(){const c=$('fdCard');if(!c)return;
  const open=t=>{FD.day=FD.day===t?null:t;keepScroll(renderAlerts);const d=document.querySelector('.fdDetail');d&&d.scrollIntoView({block:'nearest',behavior:'smooth'})};
  c.querySelectorAll('[data-fday]').forEach(b=>b.onclick=()=>open(+b.dataset.fday));
  c.querySelectorAll('[data-fclose]').forEach(b=>{b.onclick=e=>{e.stopPropagation();hideTip();FD.day=null;keepScroll(renderAlerts)};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.onclick(e)}}});
  // Cursor: the time under the mouse and the class of its day (the finger cursor of the Android row).
  const atl=$('fdl'),cur=$('fdCur');if(atl&&cur){const gut=28,from=+atl.dataset.from,to=+atl.dataset.to;
    atl.onmousemove=e=>{const r=atl.getBoundingClientRect(),x=e.clientX-r.left;if(x<gut){cur.hidden=true;return}
      const f=Math.max(0,Math.min(1,(x-gut)/(r.width-gut))),t=from+f*(to-from),d=FD.band.days.find(z=>t>=z.start&&t<z.end)||FD.band.days[FD.band.days.length-1];
      cur.hidden=false;cur.style.left=x+'px';cur.querySelector('span').textContent=dmy(t)+' '+hhmm(t);
      const box=cur.querySelector('.atlBox');box.innerHTML=d&&d.cls?`<div style="color:${fdText(d.cls)}">${esc(capFirst(d.cls.short))}</div>`:`<div class="mutedSmall">${_t('bez údajov')}</div>`;
      box.classList.toggle('left',x>r.width*.6)};
    atl.onmouseleave=()=>{cur.hidden=true}}
  if(FD.focus){if(FD.band||FD.failed)FD.focus=false;setTimeout(()=>c.scrollIntoView({block:'center',behavior:'smooth'}),60)}}
/** From the Now tile: Alerts with the panel in view and today open (once the band is there). */
function openFireFocus(){FD.focus=true;FD.day='today';openAlertsOn(0)}
/** From a fire danger notification ("danger:YYYY-MM-DD"): Alerts with the panel in view and that day open; a day no longer
 *  in the band opens nothing (AlertsNavigation.kt DangerFocus). */
function openDangerFocus(date){FD.focus=true;FD.want=/^\d{4}-\d\d-\d\d$/.test(date||'')?date:null;FD.day=null;openAlertsOn(0)}

HELP.fire=()=>[_t('Riziko požiaru'),htext(_t('Dnešný index FWI a trieda požiarneho nebezpečenstva z modelovej predpovede EFFIS (ECMWF). Nie je to oficiálna výstraha. Kliknutie otvorí predpoveď na 6 dní vo Výstrahách.'))+FD_CLASSES.map(c=>hrow(c.color,capFirst(c.label),'FWI '+(c.from===-Infinity?'< '+indexFmt(FWI_INDEX[0],11.2):'≥ '+indexFmt(FWI_INDEX[0],c.from)))).join('')];
HELP.fireInfo=()=>[_t('Požiarne nebezpečenstvo (EFFIS)'),fireDangerInfo()];
// The refresh button asks EFFIS again, past the cache (Android: pull to refresh invalidates NetCache).
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#refreshBtn'))FD.force=true},true);
