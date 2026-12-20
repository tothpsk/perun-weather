// Perun Weather 6 – connection to the Python shell (GTK/WebKit on Linux, Qt WebEngine on Windows),
// data adapter, locations panel and settings.
'use strict';
const APP={state:{locations:[],selected:0,auto:true,model:'best_match',marine_enabled:false,radar_enabled:true,icon_models_available:true},payload:null,status:'',key:''};

// ---------- native bridge ----------
function initQtBridge(){if(typeof QWebChannel==='undefined'||typeof qt==='undefined'||!qt.webChannelTransport)return;
  new QWebChannel(qt.webChannelTransport,ch=>{window.qtBridge=ch.objects.bridge||null})}
function native(a,p={}){const b=window.qtBridge;
  if(b){switch(a){case'refresh':return b.refresh();case'select':return b.select(Number(p.index));case'delete':return b.delete(Number(p.index));
    case'reorder':return b.reorder(typeof p.order==='string'?p.order:JSON.stringify(p.order||[]));case'add':return b.add(String(p.query||''));
    case'add_confirm':return b.add_confirm(typeof p.location==='string'?p.location:JSON.stringify(p.location||{}));
    case'setting':return b.setting(String(p.key||''),String(p.value??''));case'open_url':return b.open_url(String(p.url||''));case'sources':return b.sources(Number(p.index),String(p.value||'{}'));case'backup_export':return b.backup_export();case'backup_open':return b.backup_open();case'backup_apply':return b.backup_apply(String(p.mode||''));case'notify_test':return b.notify_test();case'sea_relevant':return b.sea_relevant?b.sea_relevant(Number(p.index),!!p.value):undefined;case'quake_place':return b.quake_place?b.quake_place(String(p.q||'{}')):setQuakePlace(null);default:return console.warn('Unknown native action:',a)}}
  const q=new URLSearchParams(p).toString();window.location.href='perunweather://'+a+(q?'?'+q:'')}
const setSetting=(k,v)=>native('setting',{key:k,value:String(v)});

// ---------- data adapter: payload from normalize.prepare() -> structure used by the screens ----------
const isoEpoch=(s,off)=>{if(typeof s==='number')return s;const t=Date.parse(String(s).length===16?s+':00Z':s+'Z');return Number.isFinite(t)?t/1000-off:NaN};
const series=(h,off)=>{if(!h||!Array.isArray(h.time)||!h.time.length)return null;const o={...h};o.time=h.time.map(s=>isoEpoch(s,off));return o};
const LOCAL_KEY={'Thunderstorm risk':'storm','Strong wind gusts':'wind','Heavy precipitation':'rain'};
function adapt(d){const off=Number(d.utc_offset_seconds)||0,p={name:d.name,lat:+d.latitude,lon:+d.longitude,off,src:'live'};
  p.h=series(d.hourly,off);if(!p.h)return p;const h=p.h,n=h.time.length,col=k=>{if(!Array.isArray(h[k])||h[k].length!==n)h[k]=new Array(n).fill(null)};
  ['temperature_2m','apparent_temperature','precipitation','precipitation_probability','rain','showers','snowfall','wind_speed_10m','wind_gusts_10m','wind_direction_10m','cloud_cover','uv_index','relative_humidity_2m','dew_point_2m','visibility','pressure_msl','weather_code','is_day'].forEach(col);
  // models without precipitation / is_day: derive them
  h.precipitation=h.precipitation.map((v,i)=>ok(v)?v:(ok(h.rain[i])||ok(h.showers[i])||ok(h.snowfall[i]))?(h.rain[i]||0)+(h.showers[i]||0)+(h.snowfall[i]||0)/0.7:null);
  h.is_day=h.is_day.map((v,i)=>ok(v)?v:(AS.sunAlt(h.time[i]+1800,p.lat,p.lon)>-0.833?1:0));
  const pr=h.pressure_msl;h.pressure_trend=h.time.map((_,i)=>i>=3&&ok(pr[i])&&ok(pr[i-3])?pr[i]-pr[i-3]:null);
  // Charts: hours the chosen model leaves empty come from Best match (api.fill_from_best_match); P.filled names them.
  const F=d.fill&&d.fill.hourly;p.hc=h;p.filled=new Set();
  if(F&&Array.isArray(F.time)&&F.time.length===n){const hc={...h};
    Object.keys(F).forEach(k=>{if(k==='time'||!Array.isArray(F[k])||!Array.isArray(h[k]))return;let c=0;
      hc[k]=h[k].map((v,i)=>{if(!ok(v)&&ok(F[k][i])){c++;return F[k][i]}return v});if(c)p.filled.add(k)});
    if(p.filled.size)p.hc=hc}
  const air=d.air&&d.air.hourly;p.air=air&&air.european_aqi&&air.european_aqi.some(ok)?series(air,off):null;
  const m=d.marine;p.seaH=m&&m.hourly&&((m.hourly.wave_height||[]).some(ok)||(m.hourly.sea_surface_temperature||[]).some(ok))?series(m.hourly,Number(m.utc_offset_seconds)||off):null;if(m&&!d.marine_error&&!p.seaH)seaReport(p,false);
  if(p.seaH){const M=p.seaH;['wave_height','wave_direction','wave_period','sea_surface_temperature','sea_level_height_msl'].forEach(k=>{if(!M[k])M[k]=M.time.map(()=>null)});
    // marineValue(): negative heights and periods and directions outside 0–360° are not valid
    ['wave_height','wave_period'].forEach(k=>{M[k]=M[k].map(v=>ok(v)&&v>=0?v:null)});M.wave_direction=M.wave_direction.map(v=>ok(v)&&v>=0&&v<=360?v:null);
    // keep only the hours that have some sea value (the model covers fewer days than the weather forecast)
    const keys=['wave_height','sea_surface_temperature','sea_level_height_msl','wave_period'];let last=M.time.length-1;while(last>0&&!keys.some(k=>ok(M[k][last])))last--;
    Object.keys(M).forEach(k=>{if(Array.isArray(M[k]))M[k]=M[k].slice(0,last+1)});
    p.seaC=M.sea_surface_temperature.slice();M.sea_surface_temperature=M.sea_surface_temperature.map(cT);
    const R=Math.PI/180,la=+m.latitude,lo=+m.longitude;p.seaDist=ok(la)&&ok(lo)?12742*Math.asin(Math.sqrt(Math.min(1,Math.sin((la-p.lat)*R/2)**2+Math.cos(p.lat*R)*Math.cos(la*R)*Math.sin((lo-p.lon)*R/2)**2))):NaN;
    p.seaRelevant=(!ok(p.seaDist)||p.seaDist<=30)&&['wave_height','sea_surface_temperature'].some(k=>M[k].some(ok));seaReport(p,p.seaRelevant)}
  // Official warnings of the place from its sources (cap.py); a cache from before 6.0 keeps the old MeteoAlarm list.
  p.uvSrc=Array.isArray(d.uv_sources)?d.uv_sources:null;p.tz=typeof d.timezone==='string'?d.timezone:null;
  const O=d.official;p.alertInfo=O&&Array.isArray(O.alerts)?{reports:O.reports||[],meteo:!!O.meteoalarm,fetched:O.fetched}:null;
  p.official=p.alertInfo?O.alerts.map(officialAlert):(d.alerts||[]).filter(a=>a.source&&a.source!=='Local estimate'&&a.level!=='neutral').map(a=>{const hz=alertHazard((a.event||'')+' '+(a.title||''));
    return {hz,hzs:[hz],lv:ALERT_C[a.level]?a.level:'yellow',name:hzName(hz),text:a.title||'',issuer:a.issuer||a.source,web:'',texts:[{language:'en',event:a.event||'',headline:a.title||'',description:'',instruction:'',area:''}],
      sources:[{source:a.source}],sent:isoEpoch(a.start,off),refs:['~'+(a.event||'')+'|'+a.level+'|'+a.start],start:isoEpoch(a.start,off),end:isoEpoch(a.end,off),official:true,local:false}});
  p.official=p.official.filter(a=>Number.isFinite(a.start)&&Number.isFinite(a.end));
  return p}

// ---------- screen choices kept in settings.json (key "ui") ----------
let uiLoaded=false;
function loadUi(){if(uiLoaded||!APP.state.ui)return;uiLoaded=true;const u=APP.state.ui||{};if(u.side)setSide(u.side,false);const ids=(a,all)=>Array.isArray(a)?a.filter(x=>all.includes(x)):null;
  const ch=ids(u.charts,['Temp','Rain','Wind','Cloud','Uv','Humidity','Visibility','Pressure']);if(ch)S.enabled=new Set(ch);
  const se=ids(u.sea,Object.keys(SM));if(se)S.seaShow=new Set(se);if(Array.isArray(u.seaHide))S.seaHide=new Set(u.seaHide.filter(x=>x==='max'||x==='min'));
  const cg=(a,cat)=>Array.isArray(a)?a.filter(g=>g&&g.id&&g.title&&Array.isArray(g.metrics)).map(g=>({id:String(g.id),title:String(g.title).slice(0,40),visible:g.visible!==false,metrics:g.metrics.filter(m=>m in cat).slice(0,4)})).filter(g=>g.metrics.length).slice(0,3):null;
  const c1=cg(u.custom,LM);if(c1)S.custom=c1;const c2=cg(u.seaCustom,SM);if(c2)S.seaCustom=c2}
// Tiles added in a later version (Android TilesAddedLater, perun_forecast overviewTilesFireDanger): users who chose their
// tiles get them once, shown; the flag is set after the first read, so a tile hidden later stays hidden.
function migrateTiles(){const u=APP.state.ui;if(!u||typeof u!=='object'||(u.overviewTilesFireDanger&&u.overviewTilesAurora))return;const n={...u,overviewTilesFireDanger:true,overviewTilesAurora:true};
  if(Array.isArray(u.tiles)){const add=[];if(!u.overviewTilesFireDanger&&!u.tiles.includes('fire_danger'))add.push('fire_danger');if(!u.overviewTilesAurora&&!u.tiles.includes('aurora'))add.push('aurora');n.tiles=[...u.tiles,...add]}
  APP.state.ui=n;setSetting('ui',JSON.stringify(n))}
function saveUi(){const u={...(APP.state.ui||{}),charts:[...S.enabled],custom:S.custom,sea:[...S.seaShow],seaHide:[...S.seaHide],seaCustom:S.seaCustom};APP.state.ui=u;setSetting('ui',JSON.stringify(u))}

// ---------- calls from Python ----------
function applyUnits(){const s=APP.state,n={temp:s.unit_temp||'c',wind:s.unit_wind||'kmh',pres:s.unit_pressure||'hpa',prec:s.unit_precip||'mm'};
  const changed=Object.keys(n).some(k=>UNITS[k]!==n[k]);Object.assign(UNITS,n);return changed}
window.setAppState=function(s){APP.state={...APP.state,...s};migrateTiles();loadUi();const ch=applyUnits();if(ch&&APP.payload&&S.view!=='settings')window.renderForecast(APP.payload);else{if(ch&&APP.payload)loadPayload(APP.payload);renderPlaces()}updateFoot();if(S.view==='settings')renderSettings()};
function loadPayload(d){APP.payload=d;const p=adapt(d);
  const key=p.lat.toFixed(3)+','+p.lon.toFixed(3);if(key!==APP.key){S.fday=S.aday=S.sday=S.skyDay=null;APP.key=key}
  if(!p.h){P=null;return false}
  if(P&&P.ensM!==undefined&&P.lat===p.lat&&P.lon===p.lon){p.ensM=P.ensM;p.ens=P.ens;p.ensK=P.ensK}
  P=p;OFF=p.off;S.place={name:p.name,lat:p.lat,lon:p.lon};const real=Date.now()/1000,t=P.h.time;S.now=Math.max(t[0],Math.min(t[t.length-1],real));
  P.alerts=[...P.official,...localAlerts(P,S.now)].filter(a=>a.end>S.now).sort((a,b)=>lvN(b.lv)-lvN(a.lv)||a.start-b.start);return true}
window.renderForecast=function(d){if(!d)return;
  if(!loadPayload(d)){$('content').innerHTML=_t('<div class="empty">Pre túto lokalitu nie sú dostupné údaje predpovede.</div>');return}
  renderPlaces();go(S.view);ncRefresh(P.lat,P.lon,updateNowcast)};
window.setRefreshing=function(on){const b=$('refreshBtn');if(b)b.classList.toggle('busy',!!on)};
window.showToast=function(m){const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(window._toast);window._toast=setTimeout(()=>t.classList.remove('show'),4000)};
window.showError=window.showToast;
window.setStatus=function(m){APP.status=String(m||'').replace(/^Last updated: ([\d:]+)/,_t('Aktualizované $1')).replace(/next auto-refresh: ([\d:]+)/,_t('ďalšie obnovenie $1')).replace('auto-refresh disabled',_t('automatické obnovenie vypnuté'));updateFoot()};
window.renderSearchResults=function(list){const box=$('addResults');if(!box)return;APP.results=list||[];
  box.innerHTML=APP.results.length?APP.results.map((r,i)=>`<button class="res" data-i="${i}"><b>${esc(r.name)}</b><small>${esc([r.region,r.country].filter(Boolean).join(', '))} · ${num(r.latitude,3)}, ${num(r.longitude,3)}</small></button>`).join(''):_t('<div class="mutedSmall">Nič sa nenašlo. Skús iný názov alebo súradnice, napríklad 48.15, 17.11.</div>');
  box.querySelectorAll('.res').forEach(b=>b.onclick=()=>{native('add_confirm',{location:JSON.stringify(APP.results[+b.dataset.i])});$('addDlg').close()})};
function updateFoot(){$('modelNote').textContent=_t('Model: ')+wLabel(curSources().weatherModel);$('srcNote').textContent=APP.status}

// ---------- nowcast tiles refresh without re-rendering the whole screen ----------
function updateNowcast(){if(S.view!=='now'||!P)return;const a=$('ncTile'),b=$('stTile'),i=hourIndex(P.h.time,S.now);
  if(a)a.outerHTML=nowcastTile(i);if(b)b.outerHTML=stormTile();else if(NC.storm&&$('ncTile'))$('ncTile').insertAdjacentHTML('afterend',stormTile())}
setInterval(()=>{if(P){S.now=Math.min(P.h.time[P.h.time.length-1],Date.now()/1000);ncRefresh(P.lat,P.lon,updateNowcast)}},60000);

// ---------- locations panel ----------
// Android LocationsSheet: the symbol and temperature of every place, the mark of its official warnings
// (LocationAlertMark: icon of the first group in its level colour and +N) and a drag handle.
const PLACES={};
window.setPlaceSummaries=function(list){(list||[]).forEach(x=>PLACES[x.key]=x);renderPlaces()};
const dragIcon='<svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true">'+[4,10,16].map(y=>`<circle cx="4" cy="${y}" r="1.6"/><circle cx="10" cy="${y}" r="1.6"/>`).join('')+'</svg>';
function placeMark(items){if(!items||!items.length)return'';const g=groupAlerts([...items].sort((a,b)=>LEVEL_RANK[b.lv]-LEVEL_RANK[a.lv]));
  const f=g[0],rest=g.slice(1),rc=rest.length?ALERT_C[rest.reduce((m,x)=>LEVEL_RANK[x.lv]>LEVEL_RANK[m]?x.lv:m,rest[0].lv)]:'';
  return `<span class="pmark" data-tip="${esc(g.map(x=>x.name+' · '+ALERT_N[x.lv]).join('\n'))}">${hazard(f.hz,ALERT_C[f.lv],22)}${rest.length?`<b style="color:${rc};border-color:${rc}">+${rest.length}</b>`:''}</span>`}
// The list of places can be widened by its right edge; the width is saved with the interface settings.
function setSide(w,save){w=Math.max(220,Math.min(480,Math.round(w)));document.documentElement.style.setProperty('--side',w+'px');if(save){APP.state.ui={...(APP.state.ui||{}),side:w};setSetting('ui',JSON.stringify(APP.state.ui))}}
function hookSideGrip(){const pl=document.querySelector('.places');if(!pl||pl.querySelector('.sideGrip'))return;const g=document.createElement('div');g.className='sideGrip';g.title=_t('Potiahni pre zmenu šírky');pl.appendChild(g);
  g.onpointerdown=e=>{e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('on');const x0=e.clientX,w0=pl.getBoundingClientRect().width;
    g.onpointermove=ev=>setSide(w0+ev.clientX-x0,false);g.onpointerup=ev=>{g.onpointermove=g.onpointerup=null;g.classList.remove('on');setSide(w0+ev.clientX-x0,true);if(S.view!=='maps')go(S.view)}};
  g.ondblclick=()=>{setSide(256,true);go(S.view)}}
function renderPlaces(){hookSideGrip();const L=APP.state.locations||[],sel=APP.state.selected,keys=APP.state.location_keys||[];
  $('placeList').innerHTML=L.length?L.map((p,k)=>{let wx='',al=null;const sm=PLACES[keys[k]];
    if(k===sel&&P&&P.h){const i=hourIndex(P.h.time,S.now);wx=sym(P.h.weather_code[i],28,P.h.is_day[i]===1)+`<b>${deg(P.h.temperature_2m[i])}</b>`;al=(P.alerts||[]).filter(a=>a.end>S.now)}
    else if(sm){if(sm.current)wx=sym(sm.current.code,28,sm.current.day)+`<b>${deg(sm.current.t)}</b>`;al=(sm.alerts||[]).map(a=>a.local?{...officialAlert(a),official:false,local:true,name:hzName((a.hazards||['Generic'])[0])}:officialAlert(a)).filter(a=>a.end>S.now)}
    return `<div class="place${k===sel?' on':''}" data-k="${k}" role="button" tabindex="0"><span class="pwx">${wx}</span><span class="pname"><b>${esc(p.name)}</b><small>${esc(p.country||'')}</small></span>${placeMark(al)}<span class="phandle" data-tip="${_t('Presunúť lokalitu')}" aria-label="${_t('Presunúť lokalitu')}">${dragIcon}</span>${L.length>1?`<button class="del" data-del="${k}" data-tip="${_t('Odstrániť lokalitu')}" aria-label="${_t('Odstrániť')} ${esc(p.name)}">×</button>`:''}</div>`}).join(''):_t('<div class="mutedSmall pad">Zatiaľ nemáš žiadnu lokalitu. Pridaj ju tlačidlom +.</div>');
  document.querySelectorAll('.place').forEach(el=>{const k=+el.dataset.k;
    el.onclick=e=>{if(e.target.closest('.del')||e.target.closest('.phandle'))return;if(k!==APP.state.selected){APP.state.selected=k;renderPlaces();$('content').innerHTML=_t('<div class="empty">Načítavam údaje…</div>');native('select',{index:k})}};
    el.onkeydown=e=>{if(e.key==='Enter')el.click();if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){const t=k+(e.key==='ArrowUp'?-1:1);if(t<0||t>=L.length)return;const o=[...L.keys()];o.splice(t,0,o.splice(k,1)[0]);native('reorder',{order:JSON.stringify(o)})}};
    el.querySelector('.phandle').onpointerdown=e=>placeDrag(e,el,k,L.length)});
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async e=>{e.stopPropagation();const k=+b.dataset.del;if(await askConfirm(_t('Odstrániť lokalitu?'),L[k].name))native('delete',{index:k})})}
// Drag by the handle: the card follows the pointer, the others slide aside; the order is saved on release.
function placeDrag(e,el,from,n){e.preventDefault();const cards=[...document.querySelectorAll('.place')],rects=cards.map(c=>c.getBoundingClientRect()),y0=e.clientY,h=rects[from].height+6;let to=from;
  el.classList.add('drag');el.setPointerCapture(e.pointerId);cards.forEach(c=>{if(c!==el)c.style.transition='transform .18s'});
  const move=ev=>{const dy=ev.clientY-y0;el.style.transform=`translateY(${dy}px)`;const mid=rects[from].top+rects[from].height/2+dy;
    to=rects.findIndex(r=>mid<r.top+r.height/2);if(to<0)to=n-1;else if(to>from)to--;
    cards.forEach((c,j)=>{if(j===from)return;c.style.transform=j>from&&j<=to?`translateY(${-h}px)`:j<from&&j>=to?`translateY(${h}px)`:''})};
  const up=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',up);
    if(to!==from){const o=[...Array(n).keys()];o.splice(to,0,o.splice(from,1)[0]);native('reorder',{order:JSON.stringify(o)})}
    cards.forEach(c=>{c.style.transform='';c.style.transition=''});el.classList.remove('drag')};
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)}
function openAdd(){$('addQuery').value='';$('addResults').innerHTML=_t('<div class="mutedSmall">Zadaj názov obce alebo súradnice.</div>');$('addDlg').showModal();$('addQuery').focus()}
function searchPlace(){const q=$('addQuery').value.trim();if(!q)return;$('addResults').innerHTML=_t('<div class="mutedSmall">Hľadám…</div>');native('add',{query:q})}

// ---------- settings (Android AppSettingsScreen: hub of pages; on a PC the list and the page side by side) ----------
const REFRESH=[0,15,30,60,120,180,360,720,1440];
const refLabel=m=>m<=0?_t('Nikdy'):m<60?m+' min':m/60+' h';
const chips=(attr,opts,cur)=>`<div class="chipRow">${opts.map(([v,l])=>`<button class="${String(v)===String(cur)?'on':''}" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
const setInfo=(key,title,text)=>{HELP[key]=[title,htext(text)];return info(text,key)};
// A settings card with its title inside, as Android SettingsCategory.
const scard=(title,body,inf='')=>`<div class="card scard"><div class="scTitle"><h3>${title}</h3>${inf}</div>${body}</div>`;
const sgroup=(label,body,inf='')=>`<div class="sgroup"><div class="sgHead"><span>${label}</span>${inf}</div>${body}</div>`;
/** The click of a notification (AlertsNavigation.kt alertsTarget): "nearby:<id>" the Nearby events tab with that event open,
 *  "danger:<date>" the fire danger panel with that day open, forecast/air/now that screen, otherwise the Alerts tab. */
function openNotified(view){const v=String(view||'');
  if(v.startsWith('nearby:'))return openNearbyFocus(v.slice(7));if(v.startsWith('danger:'))return openDangerFocus(v.slice(7));
  if(v==='aurora'){S.fmode='Aurora';return go('forecast')}
  if(['forecast','air','now'].includes(v))return go(v);AL.sel=null;openAlertsOn(0)}
// ---------- notifications (Android Notifications.kt; on the desktop they come while the app runs) ----------
const NT_DEF={enabled:false,alerts:true,alertLevel:'yellow',alertScope:'active',alertLocations:[],rules:[],daily:false,dailyHour:7,tomorrow:false,tomorrowHour:18,
  status:false,statusParam:'temp',statusLoc:'active',dailyLoc:'active',tomorrowLoc:'active',aurora:false};
const ntGet=()=>({...NT_DEF,...(APP.state.notifications||{})});
function ntSet(ch){const n={...ntGet(),...ch};APP.state.notifications=n;setSetting('notifications',JSON.stringify(n));renderSettings()}
// Quantities of the custom rules (Notifications.kt Specs): key, group, kind; thresholds stay in °C, km/h, mm, cm, hPa, m, µg/m³.
const NT_SPECS=[['temp','weather','temp'],['feels','weather','temp'],['precip','weather','rain'],['snow','weather','snow'],['prob','weather','pct'],
  ['wind','weather','wind'],['gust','weather','wind'],['cloud','weather','pct'],['uv','weather','plain'],['humidity','weather','pct'],['dew','weather','temp'],
  ['visibility','weather','km'],['pressure','weather','pres'],['aqi','air','plain'],['pm2_5','air','dust'],['pm10','air','dust'],['nitrogen_dioxide','air','gas'],
  ['ozone','air','gas'],['sulphur_dioxide','air','gas'],['carbon_monoxide','air','gas'],['alder_pollen','pollen','pollen'],['birch_pollen','pollen','pollen'],
  ['grass_pollen','pollen','pollen'],['mugwort_pollen','pollen','pollen'],['ragweed_pollen','pollen','pollen'],['olive_pollen','pollen','pollen'],
  ['ev_storm','events','event'],['ev_hail','events','event'],['ev_fog','events','event'],['ev_snow','events','event'],['ev_freezing','events','event'],['ev_heavy','events','event'],
  // Android 1.6.0: fire danger with the phenomena, the group Nearby events (nearby.py, NearbyNotify.kt).
  ['ev_fire_danger','events','danger'],['nb_quake','nearby','nearby'],['nb_lightning','nearby','nearby'],['nb_fire','nearby','nearby'],
  ['nb_gdacs_vo','nearby','nearby'],['nb_gdacs_fl','nearby','nearby'],['nb_gdacs_tc','nearby','nearby']];
const NT_KIND=Object.fromEntries(NT_SPECS.map(x=>[x[0],x[2]]));
const NT_STATUS=['temp','feels','precip','snow','prob','wind','gust','cloud','uv','humidity','dew','pressure','visibility','aqi','pm2_5','pm10','nitrogen_dioxide','ozone',
  'sulphur_dioxide','carbon_monoxide','alder_pollen','birch_pollen','grass_pollen','mugwort_pollen','ragweed_pollen','olive_pollen'];
const ntName=k=>({temp:_t('Teplota'),feels:_t('Pocitová teplota'),precip:_t('Zrážky'),snow:_t('Sneh'),prob:_t('Pravdepodobnosť zrážok'),wind:_t('Vietor'),
  gust:_t('Nárazy vetra'),cloud:_t('Oblačnosť'),uv:_t('UV index'),humidity:_t('Vlhkosť'),dew:_t('Rosný bod'),visibility:_t('Viditeľnosť'),pressure:_t('Tlak vzduchu'),
  aqi:_t('Index kvality ovzdušia'),pm2_5:_t('Prachové častice PM2.5'),pm10:_t('Prachové častice PM10'),nitrogen_dioxide:_t('Oxid dusičitý (NO₂)'),
  ozone:_t('Ozón (O₃)'),sulphur_dioxide:_t('Oxid siričitý (SO₂)'),carbon_monoxide:_t('Oxid uhoľnatý (CO)'),alder_pollen:_t('Jelša'),birch_pollen:_t('Breza'),
  grass_pollen:_t('Trávy'),mugwort_pollen:_t('Palina'),ragweed_pollen:_t('Ambrózia'),olive_pollen:_t('Oliva'),ev_storm:_t('Búrka'),ev_hail:_t('Búrka s krupobitím'),
  ev_fog:_t('Hmla'),ev_snow:_t('Sneženie'),ev_freezing:_t('Mrznúci dážď alebo mrholenie'),ev_heavy:_t('Silný dážď'),
  ev_fire_danger:_t('Požiarne nebezpečenstvo'),nb_quake:_t('Zemetrasenie'),nb_lightning:_t('Blesk'),nb_fire:_t('Požiar'),nb_gdacs_vo:_t('Sopka'),nb_gdacs_fl:_t('Povodeň'),nb_gdacs_tc:_t('Tropický cyklón')})[k]||k;
const ntGroup=g=>({weather:_t('Počasie'),air:_t('Ovzdušie'),pollen:_t('Peľ'),events:_t('Javy'),nearby:_t('Udalosti v okolí')})[g];
// The choices of the Nearby events and fire danger rules (NearbyRules): threshold and extra of the Android rule JSON.
const NB_RULE={mags:[2,2.5,3,3.5,4,4.5,5,5.5,6],quakeKm:[50,100,300,500,1000],lightKm:[10,25,50,100],renotify:[15,30,60,120],fireKm:[10,25,50,100],classes:[2,3,4],gdacsKm:[300,500,1000,2000]};
const NB_RULE_DEF={nb_quake:[3,300],nb_lightning:[25,30],nb_fire:[25,0],ev_fire_danger:[3,1],nb_gdacs_vo:[1,1000],nb_gdacs_fl:[1,1000],nb_gdacs_tc:[31,1000]};
const ntWithin=km=>_t('do $1 km').replace('$1',Math.round(km));
function nbRuleLabel(r){const x=Math.round(r.extra||0);
  if(NB_GD_TYPE[r.metric])return gdRuleLabel(r);
  if(r.metric==='nb_quake')return _t('Zemetrasenie')+' · M ≥ '+num(r.threshold,1)+' · '+ntWithin(x);
  if(r.metric==='nb_fire')return _t('Požiar')+' · '+ntWithin(r.threshold);
  if(r.metric==='ev_fire_danger')return _t('Požiarne nebezpečenstvo')+' · '+_t('od triedy $1').replace('$1',(FD_CLASSES[Math.max(0,Math.min(5,Math.round(r.threshold)))]||FD_CLASSES[3]).label)+' · '+((r.extra||0)>=.5?_t('zajtra'):_t('dnes'));
  return _t('Blesk')+' · '+ntWithin(r.threshold)+' · '+_t('znova najskôr o $1 min').replace('$1',x)}
// canonical value → shown value, unit, decimals; and back
function ntShow(k,v){const kind=NT_KIND[k];
  switch(kind){case'temp':return[cT(v),uT(),0];case'wind':return[cW(v),uW(),dW()];case'rain':return[cR(v),uRh(),dR(1)];case'snow':return[cS(v),uS()+'/h',dR(1)];
    case'pres':return[cP(v),uP(),dP()];case'pct':return[v,'%',0];case'km':return[v/1000,'km',1];case'gas':return[gasConv(k,v),gasUnit(k),gasDec(k,v)];
    case'dust':return[v,'µg/m³',1];case'pollen':return[v,_t('zŕn/m³'),0];default:return[v,'',k==='uv'?1:0]}}
function ntBack(k,x){const kind=NT_KIND[k];
  switch(kind){case'temp':return UNITS.temp==='f'?(x-32)/1.8:x;case'wind':return x*W_DIV[UNITS.wind];case'rain':return UNITS.prec==='in'?x*25.4:x;
    case'snow':return UNITS.prec==='in'?x*2.54:x;case'pres':return x*P_DIV[UNITS.pres];case'km':return x*1000;case'gas':return PPB()?x/(GASF[k]||1):x;default:return x}}
const ntVal=(k,v)=>{const[x,u,d]=ntShow(k,v);const dd=Math.abs(x-Math.round(x))<.05?0:Math.max(d,1);return num(x,dd)+(u?' '+u:'')};
const ntRuleLabel=r=>NT_KIND[r.metric]==='nearby'||NT_KIND[r.metric]==='danger'?nbRuleLabel(r):NT_KIND[r.metric]==='event'?ntName(r.metric)+' · '+_t('predpoveď do ')+Math.round(r.threshold)+' h'
  :ntName(r.metric)+(r.above?' ≥ ':' ≤ ')+ntVal(r.metric,r.threshold);
const ntPlaceName=sel=>{const s=APP.state,keys=s.location_keys||[];return(sel||'active').split(';').map(p=>p==='active'?_t('Aktívna lokalita'):(s.locations||[])[keys.indexOf(p)]?.name).filter(Boolean).join(', ')||_t('Aktívna lokalita')};
function ntSummary(){const n=ntGet();if(!n.enabled)return _t('Vypnuté');
  const parts=[];if(n.alerts)parts.push(_t('Výstrahy')+' · '+({yellow:_t('Žltá a vyššie'),orange:_t('Oranžová a vyššie'),red:_t('Iba červená')}[n.alertLevel]));
  if(n.rules.length)parts.push(_t('pravidlá: ')+n.rules.length);if(n.daily)parts.push(_t('prehľad o ')+n.dailyHour+':00');if(n.tomorrow)parts.push(_t('zajtra o ')+n.tomorrowHour+':00');
  if(n.status)parts.push(_t('Stavový riadok'));return parts.length?parts.join(' · '):_t('Zapnuté · nič nie je vybrané')}
const ntLocSelect=(attr,cur)=>{const s=APP.state,keys=s.location_keys||[];return`<select data-${attr}><option value="active"${cur==='active'?' selected':''}>${_t('Aktívna lokalita')}</option>${(s.locations||[]).map((l,i)=>`<option value="${esc(keys[i]||'')}"${cur===keys[i]?' selected':''}>${esc(l.name)}</option>`).join('')}</select>`};
function ntPage(head){const n=ntGet(),s=APP.state,keys=s.location_keys||[];
  const tg=(k,label,help,on)=>`<label class="setRow"><span><b>${label}</b><small>${help}</small></span><input type="checkbox" class="toggle" data-nt="${k}"${on?' checked':''}></label>`;
  const row=(label,ctl)=>`<div class="setRow"><span><b>${label}</b></span>${ctl}</div>`;
  const places=n.alertScope==='custom'?`<div class="ntPlaces">${(s.locations||[]).map((l,i)=>`<label class="ntPlace"><input type="checkbox" data-ntloc="${esc(keys[i]||'')}"${n.alertLocations.includes(keys[i])?' checked':''}> ${esc(l.name)}</label>`).join('')}</div>`:'';
  const bg=(s.refresh_minutes>0?_t('Výstrahy a pravidlá sa vyhodnocujú pri každom obnovení, teraz každých ')+refLabel(s.refresh_minutes)+_t(', kým je aplikácia spustená.')
    :_t('Obnovovanie je vypnuté – pre notifikácie sa použije interval 30 min, kým je aplikácia spustená.'))+' '+(s.background?_t('Aplikácia beží aj so zatvoreným oknom.'):_t('Po zatvorení okna sa aplikácia ukončí; beh na pozadí zapneš v Nastavenia → Obnovovanie.'));
  const statusOpts=['weather','air','pollen'].map(g=>`<optgroup label="${ntGroup(g)}">${NT_STATUS.filter(k=>NT_SPECS.find(x=>x[0]===k)[1]===g).map(k=>`<option value="${k}"${n.statusParam===k?' selected':''}>${ntName(k)}</option>`).join('')}</optgroup>`).join('');
  const hours=(attr,list,cur)=>chips(attr,list.map(h=>[h,h+':00']),cur);
  const rules=n.rules.length?`<div class="ntRules">${n.rules.map((r,i)=>`<button class="ntRule" data-ntedit="${i}"><span><b>${esc(ntRuleLabel(r))}</b><small>${esc(ntPlaceName(r.loc))}</small></span><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('')}</div>`
    :`<div class="ts">${_t('Zatiaľ žiadne pravidlo.')}</div>`;
  const T=(t,inf='')=>`<div class="scTitle"><h3>${t}</h3>${inf}</div>`;
  const main=`<div class="card scard">${T(_t('Notifikácie'))}${tg('enabled',_t('Zapnúť notifikácie'),_t('Upozornenia systému na výstrahy, vlastné pravidlá a denné prehľady.'),n.enabled)}<div class="ts ntNote">${bg}</div>
    ${n.enabled?`<div class="aboutBtns"><button class="pill" id="ntTest">${_t('Odoslať skúšobné upozornenie')}</button></div>`:''}</div>`;
  if(!n.enabled)return head+main;
  return head+main+`
  <div class="card scard">${T(_t('Výstrahy'))}${tg('alerts',_t('Upozorňovať na výstrahy'),_t('Oznámi novú výstrahu raz, aj keď prišla z viacerých zdrojov. Aktualizáciu oznámi len pri vyššom stupni.'),n.alerts)}
    ${n.alerts?sgroup(_t('Minimálna úroveň'),chips('ntlv',[['yellow',_t('Žltá a vyššie')],['orange',_t('Oranžová a vyššie')],['red',_t('Iba červená')]],n.alertLevel))
      +sgroup(_t('Lokality'),chips('ntsc',[['active',_t('Aktívna')],['all',_t('Všetky uložené')],['custom',_t('Vlastný výber')]],n.alertScope)+places,
        setInfo('setNtScope',_t('Lokality'),_t('Výstrahy aktívnej lokality sa berú z práve načítanej predpovede. Ostatné lokality sa pri obnovení načítajú navyše, najviac raz za 15 minút.'))):''}</div>
  <div class="card scard">${T(_t('Vlastné pravidlá'),setInfo('setNtRules',_t('Vlastné pravidlá'),_t('Pravidlo sa vyhodnocuje z aktuálnych hodnôt zvolenej lokality pri každom obnovení. Upozorní raz pri prekročení a znova až po návrate hodnoty o desatinu prahu späť.')+'\n\n'+_t('Javy sa vyhodnocujú z kódu počasia v predpovedi modelu na zvolené najbližšie hodiny. Nejde o pozorovanie ani o oficiálnu výstrahu – tie majú samostatnú sekciu Výstrahy. Upozornenie na blesky, zemetrasenia a požiare je v skupine Udalosti v okolí.')))}
    ${rules}<div class="aboutBtns ntAdd"><button class="pill" id="ntAdd">${_t('Pridať pravidlo')}</button></div></div>
  ${auroraAnyOn()?`<div class="card scard">${T(_t('Polárna žiara'))}
    ${tg('aurora',_t('Polárna žiara'),_t('Upozorní, keď sa v najbližších 24 hodinách objaví šanca vidieť polárnu žiaru. Najviac raz za noc a lokalitu, pre lokality so zapnutým zdrojom Polárna žiara.'),n.aurora)}</div>`:''}
  <div class="card scard">${T(_t('Denné prehľady'),setInfo('setNtSum',_t('Denné prehľady'),_t('Prehľad sa doručí v prvých dvoch hodinách od zvoleného času, ak je aplikácia spustená. Načíta sa nezávisle od intervalu obnovovania.')))}
    ${tg('daily',_t('Denný prehľad'),_t('Ráno: počasie na dnes, teploty, zrážky, nárazy vetra, UV, východ a západ Slnka.'),n.daily)}
    ${n.daily?sgroup(_t('Čas'),hours('ntdh',[5,6,7,8,9],n.dailyHour))+row(_t('Lokalita'),ntLocSelect('ntdl',n.dailyLoc)):''}
    ${tg('tomorrow',_t('Počasie na zajtra'),_t('Večer: predpoveď na zajtrajší deň.'),n.tomorrow)}
    ${n.tomorrow?sgroup(_t('Čas'),hours('nttm',[17,18,19,20,21],n.tomorrowHour))+row(_t('Lokalita'),ntLocSelect('nttl',n.tomorrowLoc)):''}
    ${n.daily||n.tomorrow?`<div class="aboutBtns"><button class="pill" id="ntSumTest">${_t('Ukázať prehľad teraz')}</button></div>`:''}</div>
  <div class="card scard">${T(_t('Stavový riadok'))}${tg('status',_t('Hodnota pri ikone na paneli'),_t('Na paneli sa namiesto ikony aplikácie ukáže ikona zvolenej veličiny a jej hodnota s jednotkou, pri vetre aj šípka smeru. Vypnuté: iba ikona aplikácie.'),n.status)}
    ${n.status?row(_t('Zobrazený parameter'),`<select data-ntsp>${statusOpts}</select>`)+row(_t('Lokalita'),ntLocSelect('ntsl',n.statusLoc))
      +`<div class="ts ntNote">${s.background?_t('Na GNOME ikonu na paneli zobrazí rozšírenie AppIndicator; text pri ikone ukazuje GNOME aj KDE. Na Windows je hodnota v popise ikony.'):_t('Ikona na paneli je len pri behu na pozadí; zapneš ho v Nastavenia → Obnovovanie.')}</div>`:''}</div>`}
// ---------- rule editor (Android NotificationsScreen RuleSheet) ----------
let RULE=null;
function ruleDlg(){let d=$('ruleDlg');if(d)return d;d=document.createElement('dialog');d.id='ruleDlg';d.className='help ruleDlg';document.body.appendChild(d);
  d.addEventListener('close',()=>{RULE=null});return d}
function openRule(i){const n=ntGet(),r=i==null?{id:'r'+Date.now().toString(36),metric:'temp',above:true,threshold:30,loc:'active'}:{...n.rules[i]};
  RULE={i,r,q:''};ruleDlg().showModal();drawRule()}
function drawRule(){const d=ruleDlg(),{r,i,q}=RULE,ev=NT_KIND[r.metric]==='event',nb=NT_KIND[r.metric]==='nearby',dg=NT_KIND[r.metric]==='danger',s=APP.state,keys=s.location_keys||[];
  const qq=q.trim().toLowerCase(),list=['weather','air','pollen','events','nearby'].map(g=>{const it=NT_SPECS.filter(x=>x[1]===g&&(!qq||ntName(x[0]).toLowerCase().includes(qq)));
    return it.length?`<div class="ruleGrp">${ntGroup(g)}</div>`+it.map(x=>`<button class="ruleMetric${x[0]===r.metric?' on':''}" data-rm="${x[0]}">${esc(ntName(x[0]))}</button>`).join(''):''}).join('')||`<div class="ts">${_t('Nič sa nenašlo')}</div>`;
  const[x,u,dec]=ntShow(r.metric,r.threshold),sel=new Set((r.loc||'active').split(';'));
  const locs=[['active',_t('Aktívna lokalita')],...(s.locations||[]).map((l,j)=>[keys[j]||'',l.name])];
  const prev=d.querySelector('.ruleList')?.scrollTop;
  d.innerHTML=`<div class="helpHead"><h3>${i==null?_t('Pridať pravidlo'):_t('Upraviť pravidlo')}</h3><button class="iconBtn" id="ruleClose" aria-label="${_t('Zavrieť')}"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M3.88 3.88l16.25 16.25M20.12 3.88L3.88 20.12" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></button></div>
  ${sgroup(_t('Veličina'),`<input id="ruleQ" type="search" placeholder="${_t('Hľadať')}" value="${esc(q)}" autocomplete="off"><div class="ruleList">${list}</div>`)}
  ${nb||dg?nbRuleControls(r):ev?sgroup(_t('Predpoveď na najbližšie'),chips('rw',[[1,'1 h'],[3,'3 h'],[6,'6 h']],Math.round(r.threshold)))
    :sgroup(_t('Podmienka'),`<div class="ruleCond">${chips('ra',[['1','≥'],['0','≤']],r.above?'1':'0').replace('class="chipRow"','class="chipRow" title="'+_t('≥ dosiahne alebo prekročí · ≤ klesne na alebo pod')+'"')}<label class="ruleTh"><input id="ruleTh" type="number" step="${dec?Math.pow(10,-dec):1}" value="${+x.toFixed(Math.max(dec,1))}"><span>${u||_t('hodnota')}</span></label></div>`)}
  ${sgroup(_t('Lokalita'),`<div class="ntPlaces">${locs.map(([k,l])=>`<label class="ntPlace"><input type="checkbox" data-rl="${esc(k)}"${sel.has(k)?' checked':''}> ${esc(l)}</label>`).join('')}</div>`)}
  <div class="dlgBtns">${i!=null?`<button class="pill" id="ruleDel">${_t('Odstrániť')}</button>`:''}<button class="pill on" id="ruleSave">${_t('Uložiť')}</button></div>`;
  const rl=d.querySelector('.ruleList'),onM=rl.querySelector('.on');
  if(prev!=null)rl.scrollTop=prev;else if(onM)rl.scrollTop=Math.max(0,onM.offsetTop-rl.offsetTop-40);
  $('ruleClose').onclick=()=>d.close();
  const qi=$('ruleQ');qi.oninput=()=>{RULE.q=qi.value;drawRule();const n2=$('ruleQ');n2.focus();n2.setSelectionRange(n2.value.length,n2.value.length)};
  d.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{const m=b.dataset.rm,wasEv=['event','nearby','danger'].includes(NT_KIND[r.metric]);if(m===r.metric)return;r.metric=m;r.extra=0;
    if(NB_RULE_DEF[m])r.threshold=NB_RULE_DEF[m][0],r.extra=NB_RULE_DEF[m][1],r.above=true;else if(NT_KIND[m]==='event')r.threshold=3,r.above=true;else{const def={temp:30,feels:30,precip:5,snow:1,prob:70,wind:40,gust:60,cloud:90,uv:6,humidity:90,dew:18,visibility:1000,pressure:1000,aqi:60}[m];
      r.threshold=def!=null?def:NT_KIND[m]==='pollen'?50:NT_KIND[m]==='gas'?(m==='carbon_monoxide'?1000:100):25;if(wasEv)r.above=true}
    drawRule()});
  d.querySelectorAll('[data-rw]').forEach(b=>b.onclick=()=>{r.threshold=+b.dataset.rw;drawRule()});
  d.querySelectorAll('[data-rnt]').forEach(b=>b.onclick=()=>{r.threshold=+b.dataset.rnt;drawRule()});
  d.querySelectorAll('[data-rnx]').forEach(b=>b.onclick=()=>{r.extra=+b.dataset.rnx;drawRule()});
  d.querySelectorAll('[data-rgl]').forEach(b=>b.onclick=()=>{r.threshold=gdThreshold(+b.dataset.rgl,gdRuleCategory(r));drawRule()});
  d.querySelectorAll('[data-rgc]').forEach(b=>b.onclick=()=>{r.threshold=gdThreshold(gdRuleLevel(r),+b.dataset.rgc);drawRule()});
  d.querySelectorAll('[data-ra]').forEach(b=>b.onclick=()=>{r.above=b.dataset.ra==='1';rTh();drawRule()});
  const rTh=()=>{const t=$('ruleTh');if(t&&t.value!==''&&isFinite(+t.value))r.threshold=ntBack(r.metric,+t.value)};
  const th=$('ruleTh');if(th)th.onchange=rTh;
  d.querySelectorAll('[data-rl]').forEach(c=>c.onchange=()=>{const on=[...d.querySelectorAll('[data-rl]:checked')].map(x=>x.dataset.rl).filter(Boolean);r.loc=(on.length?on:['active']).join(';')});
  $('ruleSave').onclick=()=>{rTh();const rules=[...ntGet().rules];if(i==null)rules.push(r);else rules[i]=r;d.close();ntSet({rules})};
  const del=$('ruleDel');if(del)del.onclick=()=>{const rules=ntGet().rules.filter((_x,j)=>j!==i);d.close();ntSet({rules})}}
/** The editor of a Nearby events or fire danger rule (RuleSheet: nearby, danger): chips and the note of the rule. */
function nbRuleControls(r){const km=list=>list.map(k=>[k,k+' km']),note=t=>`<div class="ts ntNote">${t}</div>`;
  if(NB_GD_TYPE[r.metric])return gdRuleControls(r,km,note);
  if(r.metric==='nb_quake')return sgroup(_t('Magnitúda aspoň'),chips('rnt',NB_RULE.mags.map(m=>[m,num(m,1)]),r.threshold))
    +sgroup(_t('Vzdialenosť do'),chips('rnx',km(NB_RULE.quakeKm),Math.round(r.extra||0)))+note(ntNearbyNote());
  if(r.metric==='nb_fire')return sgroup(_t('Požiar bližšie ako'),chips('rnt',km(NB_RULE.fireKm),Math.round(r.threshold)))+note(_t(NT_FIRE_NOTE));
  if(r.metric==='nb_lightning')return sgroup(_t('Vzdialenosť do'),chips('rnt',km(NB_RULE.lightKm),Math.round(r.threshold)))
    +sgroup(_t('Znova upozorniť najskôr o'),chips('rnx',NB_RULE.renotify.map(m=>[m,m+' min']),Math.round(r.extra||0)))+note(ntNearbyNote());
  return sgroup(_t('Požiarne nebezpečenstvo od triedy'),chips('rnt',NB_RULE.classes.map(c=>[c,FD_CLASSES[c].label]),Math.round(r.threshold)))
    +sgroup(_t('Pre deň'),chips('rnx',[[0,_t('dnes')],[1,_t('zajtra')]],(r.extra||0)>=.5?1:0))+note(_t(NT_DANGER_NOTE))}
// Android nt_nb_note without its last sentence (the Do Not Disturb setting of the channel is Android only).
const ntNearbyNote=()=>_t('Kontroluje sa pri obnovení na pozadí, najčastejšie každých 15 minút, a údaje o bleskoch môžu meškať až asi 30 minút. Nie je to včasné varovanie. Každé zemetrasenie upozorní raz; búrka sa so zvukom ohlási ako nová a ďalšie blesky potichu aktualizujú tú istú notifikáciu.');
const NT_FIRE_NOTE='Kontroluje sa pri obnovení na pozadí. Každý požiar upozorní raz; znova len vtedy, keď ho družice zachytia aspoň 12 h po poslednom upozornení, medzitým nové detekcie potichu aktualizujú tú istú notifikáciu. V skupine „Udalosti v okolí“. Detekcie z družíc meškajú asi 3 h – nie je to hlásenie požiaru.';
const NT_DANGER_NOTE='Raz denne pre lokalitu a pravidlo, najskôr o 7:00, spolu s upozorneniami lokality. Kliknutie otvorí požiarne nebezpečenstvo vo Výstrahách. Predpoveď EFFIS (ECMWF), nie oficiálna výstraha.';
function hookNotifications(){const q=(sel,f)=>document.querySelectorAll(sel).forEach(f);
  q('[data-bg]',c=>c.onchange=()=>{APP.state[c.dataset.bg]=c.checked;if(c.dataset.bg==='background'&&!c.checked)APP.state.autostart=false;setSetting(c.dataset.bg,c.checked);renderSettings()});
  q('[data-nt]',c=>c.onchange=()=>ntSet({[c.dataset.nt]:c.checked}));
  q('[data-ntlv]',b=>b.onclick=()=>ntSet({alertLevel:b.dataset.ntlv}));
  q('[data-ntsc]',b=>b.onclick=()=>ntSet({alertScope:b.dataset.ntsc}));
  q('[data-ntloc]',c=>c.onchange=()=>{const set=new Set(ntGet().alertLocations);c.checked?set.add(c.dataset.ntloc):set.delete(c.dataset.ntloc);ntSet({alertLocations:[...set]})});
  q('[data-ntdh]',b=>b.onclick=()=>ntSet({dailyHour:+b.dataset.ntdh}));q('[data-nttm]',b=>b.onclick=()=>ntSet({tomorrowHour:+b.dataset.nttm}));
  q('[data-ntdl]',c=>c.onchange=()=>ntSet({dailyLoc:c.value}));q('[data-nttl]',c=>c.onchange=()=>ntSet({tomorrowLoc:c.value}));
  q('[data-ntsp]',c=>c.onchange=()=>ntSet({statusParam:c.value}));q('[data-ntsl]',c=>c.onchange=()=>ntSet({statusLoc:c.value}));
  q('[data-ntedit]',b=>b.onclick=()=>openRule(+b.dataset.ntedit));
  const add=$('ntAdd');if(add)add.onclick=()=>openRule(null);
  const st=$('ntSumTest');if(st)st.onclick=()=>native('notify_summary_test');
  const t=$('ntTest');if(t)t.onclick=()=>native('notify_test')}
function setPages(){const s=APP.state,uiS=s.ui||{};
  const tilesOn=tileDefaults().filter(tileOn).length;
  return[
  ['refresh',_t('Obnovovanie'),'SetBackground',(s.refresh_minutes>0?refLabel(s.refresh_minutes):_t('Nikdy'))+(s.background?_t(' · aj na pozadí'):_t(' · kým je aplikácia otvorená'))],
  ['notifications',_t('Notifikácie'),'SetNotifications',ntSummary()],
  ['language',_t('Jazyk'),'SetLanguage',LANG==='en'?'English':'Slovenčina'],
  ['units',_t('Jednotky a kvalita ovzdušia'),'SetUnits',`${uT()} · ${uW()} · ${uP()} · ${_t('AQI detailu: ')}${s.aqi_scale==='us'?'US AQI':'EU AQI'}`],
  ['tiles',_t('Dlaždice'),'SetOverview',tilesOn+_t(' z ')+tileDefaults().length+_t(' zapnutých')],
  ['forecast',_t('Grafy a predpoveď'),'SetForecast',_t('Percentily obálky ')+`P${envLo()}–P${envHi()} · `+_t('písmo ')+({s:_t('normálne'),m:_t('väčšie'),l:_t('najväčšie')})[(s.ui||{}).chartFont||'m']],
  ['events',_t('Udalosti v okolí'),'SetQuake',nbSummary()],
  ['sources',_t('Zdroje údajov'),'Map',_t('radar ')+(s.radar_enabled?_t('zap.'):_t('vyp.'))],
  ['backup',_t('Záloha a obnova'),'SetBackup',_t('Exportovať alebo obnoviť konfiguráciu')],
  ['about',_t('O aplikácii'),'SetAbout',_t('Verzia, autor, licencia a zdroje údajov')]]}
function renderSettings(){const pages=setPages();if(!S.setPage||!pages.find(p=>p[0]===S.setPage))S.setPage=pages[0][0];
  const hub=pages.map(([id,t,g,sum])=>`<button class="hubRow${id===S.setPage?' on':''}" data-page="${id}">${id==='sources'?nav(g,24,C.blue):glyph(g,C.blue,24)}<span><b>${t}</b><small>${esc(sum)}</small></span><i>›</i></button>`).join('');
  const m=document.querySelector('.main'),sc=m?m.scrollTop:0;
  $('viewTitle').textContent=_t('Nastavenia')+' · '+pages.find(p=>p[0]===S.setPage)[1];
  $('content').innerHTML=`<div class="setWrap"><div class="card setHub">${hub}</div><div class="setPage">${setPage(S.setPage)}</div></div>`;
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{S.setPage=b.dataset.page;renderSettings();if(m)m.scrollTop=0});
  hookSettings();if(m)m.scrollTop=sc}
function setPage(id){const s=APP.state,p=setPages().find(x=>x[0]===id),head='';
  const sw=(k,label,help)=>`<label class="setRow"><span><b>${label}</b><small>${help}</small></span><input type="checkbox" class="toggle" data-set="${k}"${s[k]?' checked':''}></label>`;
  if(id==='refresh')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Obnovovanie')}</h3></div>${sgroup(_t('Interval obnovovania'),chips('refm',REFRESH.map(m=>[m,refLabel(m)]),s.refresh_minutes>0?s.refresh_minutes:0),setInfo('setRefresh',_t('Interval obnovovania'),(s.background?_t('Údaje sa obnovujú, kým aplikácia beží, aj so zatvoreným oknom. Pri spustení a pri výbere lokality sa načítajú vždy.'):_t('Údaje sa obnovujú, kým je okno otvorené. Pri spustení a pri výbere lokality sa načítajú vždy.'))))}
    ${sgroup(_t('Stav'),`<div class="ts">${esc(APP.status||_t('Zatiaľ žiadna aktualizácia.'))}</div><button class="pill" id="setRefreshNow">${_t('Obnoviť teraz')}</button>`)}</div>
    <div class="card scard"><div class="scTitle"><h3>${_t('Beh na pozadí')}</h3></div>
    <label class="setRow"><span><b>${_t('Po zatvorení okna bežať na pozadí')}</b><small>${_t('Aplikácia zostane v stavovom riadku, obnovuje údaje a posiela upozornenia. Ukončíš ju v ponuke ikony.')}</small></span><input type="checkbox" class="toggle" data-bg="background"${s.background?' checked':''}></label>
    ${s.background?`<label class="setRow"><span><b>${_t('Spustiť po prihlásení')}</b><small>${_t('Spustí sa skrytá, len s ikonou v stavovom riadku.')}</small></span><input type="checkbox" class="toggle" data-bg="autostart"${s.autostart?' checked':''}></label>`:''}
    ${s.background&&s.tray_available===false?`<div class="awarn">${_t('Ikona v stavovom riadku sa nezobrazí: panel ju nepodporuje. V GNOME zapni rozšírenie AppIndicator and KStatusNotifierItem Support. Okno otvoríš aj opätovným spustením aplikácie.')}</div>`:''}</div>`;
  if(id==='notifications')return ntPage(head);
  if(id==='language')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Jazyk')}</h3></div>${sgroup(_t('Jazyk rozhrania'),chips('lang',[['sk','Slovenčina'],['en','English']],LANG),setInfo('setLang',_t('Jazyk'),_t('Po zmene sa okno znovu načíta. Texty výstrah sa neprekladajú; zobrazia sa v jazyku vydavateľa.')))}</div>`;
  if(id==='units')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Jednotky')}</h3></div>${sgroup(_t('Teplota'),chips('unit_temp',[['c','°C'],['f','°F']],s.unit_temp||'c'))}${sgroup(_t('Vietor'),chips('unit_wind',[['kmh','km/h'],['ms','m/s'],['mph','mph'],['kn','kn']],s.unit_wind||'kmh'))}
    ${sgroup(_t('Tlak'),chips('unit_pressure',[['hpa','hPa'],['mmhg','mmHg'],['inhg','inHg']],s.unit_pressure||'hpa'))}${sgroup(_t('Zrážky'),chips('unit_precip',[['mm',_t('mm / cm snehu')],['in',_t('palce')]],s.unit_precip||'mm'),setInfo('setUnits',_t('Jednotky'),_t('Hranice farieb a výstrah ostávajú rovnaké, mení sa len zobrazenie hodnôt.')))}
    </div><div class="card scard"><div class="scTitle"><h3>${_t('Kvalita ovzdušia a peľ')}</h3></div>${sgroup(_t('Index kvality ovzdušia'),chips('aqs',[['eu','EU AQI'],['us','US AQI']],s.aqi_scale==='us'?'us':'eu'),setInfo('setAqi',_t('Index kvality ovzdušia'),_t('Platí pre obrazovku Ovzdušie. Dlaždica na obrazovke Teraz a výhľad na 5 dní ukazujú vždy európsky AQI, rovnako ako v Android aplikácii.')))}
    ${sgroup(_t('Koncentrácie plynov'),chips('gas',[['ugm3','µg/m³'],['ppb',_t('ppb (CO v ppm)')]],s.gas_unit==='ppb'?'ppb':'ugm3'),setInfo('setGas',_t('Koncentrácie plynov'),_t('Prachové častice PM2.5 a PM10 sa zobrazujú vždy v µg/m³, peľ v zrnách na m³. Prepočet na ppb a ppm platí pre 25 °C a 1 atm.')))}</div>`;
  if(id==='tiles'){const lab=new Map([...TILE_W,...TILE_M.map(([k,l])=>['marine:'+k,l])]);
    return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Dlaždice obrazovky Teraz')}</h3>${setInfo('setTiles',_t('Dlaždice'),_t('Zaškrtnuté dlaždice sa zobrazia na obrazovke Teraz. Poradie zmeníš potiahnutím za úchyt vľavo. Morské dlaždice sa zobrazia len pri zapnutých morských údajoch a pobrežnej lokalite.'))}</div>
    <div class="tileGrid" id="tileGrid">${tileOrder().map(k=>`<div class="tcell" draggable="true" data-tk="${k}"><span class="drag" aria-hidden="true">${nav('Drag',18,C.muted)}</span><label><span>${lab.get(k)}</span><input type="checkbox" data-ton="${k}"${tileOn(k)?' checked':''}></label></div>`).join('')}</div>
    <button class="pill" id="tilesReset">${_t('Obnoviť predvolené zobrazenie a poradie')}</button></div>`}
  if(id==='forecast')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Grafy')}</h3></div>${sgroup(_t('Písmo v grafoch'),chips('cfs',[['s',_t('Normálne')],['m',_t('Väčšie')],['l',_t('Najväčšie')]],(s.ui||{}).chartFont||'m'),
      setInfo('setChartFont',_t('Písmo v grafoch'),_t('Veľkosť popisov, hodnôt a kurzora vo všetkých grafoch aplikácie.')))}</div><div class="card scard"><div class="scTitle"><h3>${_t('Ensemble obálka')}</h3></div>${sgroup(_t('Percentily ensemble obálky'),`<div class="pctRow"><label class="fld"><span>${_t('Dolný percentil')}</span><input id="envLo" inputmode="numeric" maxlength="3" value="${envLo()}"></label><label class="fld"><span>${_t('Horný percentil')}</span><input id="envHi" inputmode="numeric" maxlength="3" value="${envHi()}"></label></div>
    <div class="err" id="envErr" hidden>${_t('Zadaj dve čísla od 0 do 100 v rastúcom poradí.')}</div><div class="aboutBtns"><button class="pill" id="envSave">${_t('Uložiť percentily')}</button><button class="pill" id="envReset">${_t('Obnoviť P10–P90')}</button></div>
    <div class="mutedSmall">${_t('Uložené pásmo: ')}P${envLo()}–P${envHi()}</div>`,setInfo('setEnv',_t('Percentily ensemble obálky'),_t('Rozsah 0–100. Dolný percentil musí byť menší než horný. P10–P90 je pásmo medzi 10. a 90. percentilom členov ensemble; minimum a maximum budú P0–P100. Obálku zapneš na obrazovke Grafy.')))}</div>`;
  // Settings > Nearby events (AppSettingsScreen.kt NearbyEventsSettings): the area of all event types, then earthquakes.
  if(id==='events'){const e=nbSettings();return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Udalosti v okolí')}</h3></div>${sgroup(_t('Oblasť'),chips('evr',NB_RADII.map(r=>[r,r+' km']),e.radiusKm))}</div>
    <div class="card scard"><div class="scTitle"><h3>${_t('Zemetrasenia')}</h3></div>${sgroup(_t('Najmenšia magnitúda'),chips('evm',NB_MAGS.map(m=>[m,magText(m)]),e.minMagnitude))}${sgroup(_t('Obdobie'),chips('evd',NB_DAYS.map(d=>[d,nbPeriod(d)]),e.days))}</div>
    <div class="card scard"><div class="scTitle"><h3>${_t('Blesky')}</h3></div>${sgroup(_t('Obdobie'),chips('evl',LT_MINUTES.map(m=>[m,m+' min']),ltSettings().minutes))}</div>
    <div class="card scard"><div class="scTitle"><h3>${_t('Požiare')}</h3></div>${sgroup(_t('Obdobie'),chips('evfd',FR_DAYS.map(d=>[d,nbPeriod(d)]),frSettings().days))}
    <label class="setRow"><span><b>${_t('Skryť detekcie s nízkou istotou')}</b></span><input type="checkbox" class="toggle" data-evfl${frSettings().hideLow?' checked':''}></label></div>
    ${gdSettingsHtml()}`}
  if(id==='sources')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Zdroje údajov')}</h3>${setInfo('setSources',_t('Zdroje údajov'),_t('Morské údaje a polárna žiara sa zapínajú pre každú lokalitu zvlášť v jej zdrojoch (ceruzka vpravo hore, Ostatné).'))}</div>
    ${sw('radar_enabled',_t('Nowcast a búrky z radaru'),_t('Zrážky na najbližšiu hodinu a búrkové bunky z LibreWXR.'))}</div>`;
  if(id==='backup')return head+`<div class="card scard"><div class="scTitle"><h3>${_t('Záloha a obnova')}</h3></div><div class="ts">${_t('Export uloží lokality a ich poradie, jednotky, zobrazenie a poradie dlaždíc, nastavenia grafov a vlastné grafy, morský panel a kvalitu ovzdušia do jedného súboru JSON v rovnakom formáte ako Android aplikácia. API kľúče sa neexportujú.')}</div>
    <div class="ts">${_t('Zo zálohy z Androidu sa prevezmú nastavenia, ktoré majú zmysel na počítači. Ostatné (pravidlá a prehľady notifikácií, widgety, obnovovanie na pozadí) sa uchovajú a pri ďalšom exporte sa zapíšu späť, takže súbor môže putovať medzi telefónom a počítačom bez straty.')}</div>
    <div class="aboutBtns"><button class="pill on" id="bkExport">${_t('Exportovať konfiguráciu')}</button><button class="pill" id="bkOpen">${_t('Obnoviť zo súboru…')}</button></div>
    <div class="ts bkMsg" id="bkMsg">${esc(APP.backupMsg||'')}</div></div>`;
  return head+`<div class="card scard"><div class="scTitle"><h3>${_t('O aplikácii')}</h3></div><div class="ts">${_t('Osobná aplikácia na počasie, výstrahy, kvalitu ovzdušia a peľ. Predpoveď je modelová a nenahrádza oficiálne výstrahy.')}</div>
    <div class="aboutRows"><div><span>${_t('Verzia')}</span><b>${esc(s.version||'–')}</b></div><div><span>${_t('Autor')}</span><b>Peter Tóth</b></div>
    <div><span>${_t('Zdrojový kód')}</span><a href="https://github.com/tothpsk/perun-weather">github.com/tothpsk/perun-weather</a></div></div>
    <div class="aboutBtns"><button class="pill" data-about="changelog">${_t('História zmien')}</button><button class="pill" data-about="lic">${_t('Licencie a zdroje dát')}</button><button class="pill" data-about="mit">${_t('Licencia MIT')}</button></div></div>`}
function setUi(k,v){const u={...(APP.state.ui||{})};if(v==null)delete u[k];else u[k]=v;APP.state.ui=u;setSetting('ui',JSON.stringify(u))}
function hookSettings(){const q=(sel,f)=>document.querySelectorAll(sel).forEach(f),s=APP.state;hookNotifications();
  q('[data-about]',b=>b.onclick=()=>openAbout(b.dataset.about));
  q('[data-refm]',b=>b.onclick=()=>{s.refresh_minutes=+b.dataset.refm;s.auto=s.refresh_minutes>0;setSetting('refresh_minutes',b.dataset.refm);renderSettings()});
  const rn=$('setRefreshNow');if(rn)rn.onclick=()=>native('refresh');
  q('[data-lang]',b=>b.onclick=()=>{if(b.dataset.lang!==LANG)setSetting('lang',b.dataset.lang)});
  ['unit_temp','unit_wind','unit_pressure','unit_precip'].forEach(k=>q(`[data-${k}]`,b=>b.onclick=()=>{s[k]=b.getAttribute('data-'+k);applyUnits();if(APP.payload)loadPayload(APP.payload);renderPlaces();setSetting(k,s[k]);renderSettings()}));
  q('[data-aqs]',b=>b.onclick=()=>{s.aqi_scale=b.dataset.aqs;setSetting('aqi_scale',s.aqi_scale);renderSettings()});
  q('[data-cfs]',b=>b.onclick=()=>{APP.state.ui={...(APP.state.ui||{}),chartFont:b.dataset.cfs};saveUi();renderSettings()});
  q('[data-evr]',b=>b.onclick=()=>{nbWrite({radius_km:+b.dataset.evr});renderSettings()});
  q('[data-evm]',b=>b.onclick=()=>{nbWrite({min_magnitude:+b.dataset.evm});renderSettings()});
  q('[data-evd]',b=>b.onclick=()=>{nbWrite({days:+b.dataset.evd});renderSettings()});
  q('[data-evl]',b=>b.onclick=()=>{nbWrite({lightningMinutes:+b.dataset.evl});renderSettings()});
  q('[data-evfd]',b=>b.onclick=()=>{nbWrite({fireDays:+b.dataset.evfd});renderSettings()});
  q('[data-evfl]',c=>c.onchange=()=>{nbWrite({fireHideLow:c.checked});renderSettings()});
  gdBindSettings(q);
  q('[data-gas]',b=>b.onclick=()=>{s.gas_unit=b.dataset.gas;setSetting('gas_unit',s.gas_unit);renderSettings()});
  q('[data-ton]',c=>c.onchange=()=>{const k=c.dataset.ton,m=k.startsWith('marine:');
    if(m){const cur=TILE_M.map(t=>t[0]).filter(x=>tileOn('marine:'+x));const x=k.slice(7);setUi('marineTiles',c.checked?[...new Set([...cur,x])]:cur.filter(y=>y!==x))}
    else{const cur=TILE_W.map(t=>t[0]).filter(tileOn);setUi('tiles',c.checked?[...new Set([...cur,k])]:cur.filter(y=>y!==k))}renderSettings()});
  const tr=$('tilesReset');if(tr)tr.onclick=()=>{const u={...(s.ui||{})};delete u.tiles;delete u.marineTiles;delete u.tileOrder;s.ui=u;setSetting('ui',JSON.stringify(u));renderSettings()};
  const g=$('tileGrid');if(g){let drag=null;g.querySelectorAll('.tcell').forEach(c=>{c.ondragstart=e=>{drag=c;c.classList.add('dragging');e.dataTransfer.effectAllowed='move';
      // The row itself moves in the list; the large picture the system drags along is replaced by nothing.
      {const bl=document.createElement('canvas');bl.width=bl.height=1;bl.style.cssText='position:fixed;left:-10px;top:-10px;width:1px;height:1px';document.body.appendChild(bl);e.dataTransfer.setDragImage(bl,0,0);setTimeout(()=>bl.remove(),0)}e.dataTransfer.setData('text/plain',c.dataset.tk)};
    c.ondragend=()=>{c.classList.remove('dragging');if(drag){drag=null;setUi('tileOrder',[...g.querySelectorAll('.tcell')].map(x=>x.dataset.tk));renderSettings()}};
    c.ondragover=e=>{e.preventDefault();if(!drag||drag===c)return;const r=c.getBoundingClientRect(),after=(e.clientY-r.top)/r.height>.5||((e.clientY-r.top)/r.height>.2&&(e.clientX-r.left)/r.width>.5);c.parentNode.insertBefore(drag,after?c.nextSibling:c)}})}
  const es=$('envSave');if(es){const lo=$('envLo'),hi=$('envHi'),chk=()=>{const a=+lo.value,b=+hi.value,v=/^\d{1,3}$/.test(lo.value)&&/^\d{1,3}$/.test(hi.value)&&a>=0&&b<=100&&a<b;$('envErr').hidden=v;es.disabled=!v||(a===envLo()&&b===envHi());return v};
    lo.oninput=hi.oninput=chk;chk();const put=(a,b)=>{s.envelope_lower=a;s.envelope_upper=b;setSetting('envelope',a+','+b);renderSettings()};
    es.onclick=()=>{if(chk())put(+lo.value,+hi.value)};$('envReset').onclick=()=>put(10,90)}
  const bx=$('bkExport');if(bx){bx.onclick=()=>native('backup_export');$('bkOpen').onclick=()=>native('backup_open')}
  const so=$('srcOpen');if(so)so.onclick=()=>openSources(s.selected||0);
  q('[data-set]',c=>c.onchange=()=>{s[c.dataset.set]=c.checked;setSetting(c.dataset.set,c.checked?'true':'false');if(c.dataset.set==='radar_enabled'&&P)ncRefresh(P.lat,P.lon,updateNowcast,true);renderSettings()})}

// ---------- backup: messages and the restore dialog (AppSettingsScreen BackupSettings) ----------
const BK_LABEL={perun_locations:_t('Lokality'),perun_forecast:_t('Predpoveď, jednotky a dlaždice'),perun_marine:_t('More'),perun_location_preferences:_t('Modely a zdroje lokalít'),
  perun_long_forecast:_t('Dlhodobá predpoveď a grafy'),perun_air_detail:_t('Kvalita ovzdušia a peľ'),perun_notifications:_t('Notifikácie a pravidlá'),perun_background:_t('Obnovovanie na pozadí'),
  perun_widgets:_t('Widgety'),perun_widget_day:_t('Widgety'),perun_widget_air:_t('Widgety'),perun_widget_sky:_t('Widgety'),perun_widget_storm:_t('Widgety'),perun_desktop:_t('Počítač (jazyk, obnovovanie, radar)')};
window.backupResult=function(k){const m={exported:_t('Konfigurácia bola uložená.'),failed:_t('Export sa nepodaril.'),invalid:_t('Súbor nie je platná záloha aplikácie Perun.'),restored:_t('Konfigurácia bola obnovená.')}[k]||'';
  APP.backupMsg=m;showToast(m);const e=$('bkMsg');if(e)e.textContent=m};
window.backupPreview=function(p){const g=new Map();Object.entries(p.stores||{}).forEach(([n,c])=>{const l=BK_LABEL[n]||n.replace(/^perun_/,'');g.set(l,(g.get(l)||0)+c)});
  $('helpTitle').textContent=_t('Obnoviť konfiguráciu');
  $('helpBody').innerHTML=(p.exported?`<div class="ts">${_t('Exportované: ')}${esc(p.exported)}</div>`:'')+[...g].map(([l,c])=>`<div class="ts">${esc(l)} · ${c} ${_t('položiek')}</div>`).join('')
    +(p.widgets?`<div class="ts">${_t('Widgety na ploche: ')}${p.widgets}${_t('. Na počítači sa nepoužijú, ale ostanú v zálohe.')}</div>`:'')
    +`<div class="mutedSmall">${_t('Nahradiť zmaže terajšie nastavenia a použije zálohu. Zlúčiť ponechá, čo v zálohe chýba. Okno sa potom znovu načíta.')}</div>
    <div class="aboutBtns" style="justify-content:flex-end;margin-top:14px"><button class="pill" id="bkCancel">${_t('Zrušiť')}</button><button class="pill" id="bkMerge">${_t('Zlúčiť')}</button><button class="pill on" id="bkReplace">${_t('Nahradiť')}</button></div>`;
  $('help').classList.remove('wide');$('help').showModal();
  $('bkCancel').onclick=()=>$('help').close();$('bkMerge').onclick=()=>{$('help').close();native('backup_apply',{mode:'merge'})};$('bkReplace').onclick=()=>{$('help').close();native('backup_apply',{mode:'replace'})}};

// ---------- about: changelog, licences ----------
function openAbout(k){const A=ABOUT[LANG]||ABOUT.sk;let t,b;
  if(k==='changelog'){t=_t('História zmien');b=`<div class="changelog">${A.changelog}</div>`}
  else if(k==='mit'){t=_t('Licencia MIT');b=`<pre class="mit">${esc(MIT_TEXT)}</pre>`}
  else{t=_t('Licencie a zdroje dát');b=A.lic.map(([n,d,u])=>`<div class="lic"><b>${u?`<a href="${u}">${esc(n)}</a>`:esc(n)}</b><div>${esc(d)}</div></div>`).join('')+`<div class="mutedSmall">${_t('Údaje tretích strán zostávajú v podmienkach ich poskytovateľov.')}</div>`}
  $('helpTitle').textContent=t;$('helpBody').innerHTML=b;$('help').classList.toggle('wide',k!=='mit');$('help').showModal()}
$('help').addEventListener('close',()=>$('help').classList.remove('wide'));
// External links open in the system browser, never inside the app window.
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a)return;const u=a.getAttribute('href');
  if(/^https?:\/\//i.test(u)){e.preventDefault();native('open_url',{url:u})}},true);

// ---------- start ----------
initQtBridge();
translateStatic();
shell();updateFoot();
$('addBtn').onclick=openAdd;$('addGo').onclick=searchPlace;$('addQuery').onkeydown=e=>{if(e.key==='Enter')searchPlace()};
$('addClose').onclick=()=>$('addDlg').close();$('refreshBtn').onclick=()=>native('refresh');$('srcBtn').onclick=()=>openSources(APP.state.selected||0);
$('content').innerHTML=_t('<div class="empty">Načítavam údaje…</div>');
