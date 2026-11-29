// Sources of a place (Android LocationSourceEditor.kt, LocationModelAvailability.kt): forecast model, ensemble model,
// precipitation nowcast and alert sources. A hub with one row per section, each opening a plain list. A model is
// selected at once and verified in the background; an unavailable model is reverted with a one-line note.
const SRC_ALERTS=[['local',_t('Lokálne (v aplikácii)')],['meteo',_t('MeteoAlarm (Európa)')],['libre',_t('LibreWXR (svet)')],['kde',_t('FOSS Public Alert Server (svet)')]];
const SRC_ALERT_INFO={libre:_t('Úradné meteorologické výstrahy z celého sveta. LibreWXR ich preberá z uzla Svetovej meteorologickej organizácie (WMO) a z americkej NWS.'),
  kde:_t('Úradné výstrahy z národných kanálov CAP z celého sveta, ktoré zhromažďuje server projektu KDE. Aplikácia z nich zobrazuje meteorologické výstrahy.')};
const SRC_NOWCAST=[['libre','LibreWXR (radar)'],['openmeteo','Open-Meteo (model)']];
const srcShort=id=>id==='local'?_t('Lokálne'):id==='meteo'?'MeteoAlarm':id==='libre'?'LibreWXR':'FOSS';
const alertSet=v=>{v=v||'v2:local,meteo,kde';const ids=v.startsWith('v2:')?v.slice(3).split(','):['local','meteo',v==='libre'?'libre':'kde'];return SRC_ALERTS.map(a=>a[0]).filter(i=>ids.includes(i))};
const alertValue=ids=>'v2:'+SRC_ALERTS.map(a=>a[0]).filter(i=>ids.includes(i)).join(',');
const wLabel=id=>(CAT_W.find(m=>m[0]===id)||[id,id])[1],eLabel=id=>(CAT_E.find(m=>m[0]===id)||[id,id])[1];
function placeSources(k){const s=(APP.state.sources||[])[k]||{};return{weatherModel:s.weatherModel||'best_match',ensembleModel:s.ensembleModel||'auto',alertSource:s.alertSource||'v2:local,meteo,kde',nowcastSource:s.nowcastSource||'libre'}}
const curSources=()=>placeSources(APP.state.selected||0);
// Ensemble chosen automatically from the family of the forecast model (LongEnsembleData.kt resolveLongEnsemble).
function resolveEnsemble(w,sel){if(sel&&sel!=='auto'&&CAT_E.some(m=>m[0]===sel))return sel;
  return w.startsWith('ncep_')||w==='gfs_seamless'?'ncep_gefs_seamless':w.startsWith('dwd_icon_d2')?'dwd_icon_d2_eps':w.startsWith('dwd_icon_eu')?'dwd_icon_eu_eps':w.startsWith('dwd_')||w==='icon_seamless'?'dwd_icon_seamless_eps'
   :w.startsWith('ecmwf_aifs')?'ecmwf_aifs025_ensemble':w.startsWith('cmc_')?'gem_global_ensemble':w.startsWith('ukmo_uk_')?'ukmo_uk_ensemble_2km':w.startsWith('ukmo_')?'ukmo_global_ensemble_20km'
   :w==='meteoswiss_icon_ch1'?'meteoswiss_icon_ch1_ensemble':w.startsWith('meteoswiss_')?'meteoswiss_icon_ch2_ensemble':'ecmwf_ifs025_ensemble'}

// ---------- availability of a model for a place (probeLocationModel) ----------
const AVAIL={};// "lat,lon" -> {id: {status, time}}
const distKm=(a,b,c,d)=>{const r=Math.PI/180,x=Math.sin((c-a)*r/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin((d-b)*r/2)**2;return 12742*Math.asin(Math.sqrt(x))};
async function probeModel(pl,id,ens){const base=ens?'https://ensemble-api.open-meteo.com/v1/ensemble':'https://api.open-meteo.com/v1/forecast';
  try{const r=await fetch(`${base}?latitude=${pl.latitude}&longitude=${pl.longitude}&timezone=UTC&timeformat=unixtime&forecast_hours=24&hourly=temperature_2m&models=${encodeURIComponent(id)}`);
    if(r.status===400||r.status===404)return'nodata';if(!r.ok)return'failed';const j=await r.json();
    if(!isFinite(j.latitude)||!isFinite(j.longitude))return'failed';const lon=((j.longitude+180)%360+360)%360-180;if(distKm(pl.latitude,pl.longitude,j.latitude,lon)>150)return'nodata';
    const h=j.hourly||{},t=h.time||[],cols=Object.keys(h).filter(k=>/^temperature_2m(_member\d+)?$/.test(k)).map(k=>h[k]),now=Date.now()/1000,need=ens?2:1;
    return t.some((x,i)=>x>=now-3600&&x<=now+86400&&cols.filter(a=>a[i]!=null&&isFinite(a[i])).length>=need)?'available':'nodata'}
  catch(e){return'failed'}}
function availOf(pl,id){if(id==='best_match'||id==='auto')return'available';const e=(AVAIL[pl.latitude+','+pl.longitude]||{})[id];return e&&(e.status!=='available'||Date.now()-e.time<6*3600e3)?e.status:'unknown'}
function checkModel(pl,id,ens,done){if(availOf(pl,id)==='available'||availOf(pl,id)==='checking')return done();const m=AVAIL[pl.latitude+','+pl.longitude]||(AVAIL[pl.latitude+','+pl.longitude]={});
  m[id]={status:'checking',time:Date.now()};done();probeModel(pl,id,ens).then(st=>{m[id]={status:st,time:Date.now()};done()})}

// ---------- editor ----------
function openSources(k){const pl=(APP.state.locations||[])[k];if(!pl)return;const saved=placeSources(k);const ed={...saved,section:null,note:null};
  const dlg=$('help');
  const sw=(kind)=>kind==='w'?ed.weatherModel:ed.ensembleModel;
  const watch=(kind)=>{const id=sw(kind),st=availOf(pl,id);if(st==='nodata'||st==='failed'){ed.note=(st==='nodata'?_t('%1 nemá údaje pre túto lokalitu. Ponechaný je pôvodný výber.'):_t('%1 sa nepodarilo overiť (sieť). Ponechaný je pôvodný výber.')).replace('%1',kind==='w'?wLabel(id):eLabel(id));
    if(kind==='w')ed.weatherModel=saved.weatherModel;else ed.ensembleModel=saved.ensembleModel}};
  const render=()=>{if(!dlg.open)return;watch('w');watch('e');const ws=availOf(pl,ed.weatherModel),es=availOf(pl,ed.ensembleModel),valid=ws==='available'&&es==='available';
    const spin='<span class="spin" aria-hidden="true"></span>';
    const hub=(id,title,val,busy)=>`<button class="hubRow" data-sec="${id}"><span><b>${title}</b><small>${esc(val)}</small></span>${busy?spin:''}<i>›</i></button>`;
    const radio=(attr,v,label,on,busy)=>`<label class="srow"><input type="radio" name="${attr}" data-${attr}="${v}"${on?' checked':''}><span>${esc(label)}</span>${busy?spin:''}</label>`;
    const ids=alertSet(ed.alertSource);let title,body;
    if(!ed.section){title=_t('Zdroje · ')+pl.name;
      body=`<div class="srcHub">${hub('w',_t('Predpovedný model'),wLabel(ed.weatherModel),ws==='checking')}${hub('e',_t('Ensemble model'),eLabel(ed.ensembleModel)+(ed.ensembleModel==='auto'?' · '+eLabel(resolveEnsemble(ed.weatherModel,'auto')):''),es==='checking')}
        ${hub('n',_t('Nowcast zrážok'),(SRC_NOWCAST.find(c=>c[0]===ed.nowcastSource)||['',''])[1],false)}${hub('a',_t('Výstrahy'),ids.length?ids.map(srcShort).join(', '):_t('Žiadny zdroj'),false)}</div>
        ${ed.note?`<div class="srcNote">${esc(ed.note)}</div>`:''}`}
    else if(ed.section==='w'){title=_t('Predpovedný model');body=`<div class="srcList">${CAT_W.map(([v,l])=>radio('wm',v,l,ed.weatherModel===v,ed.weatherModel===v&&ws==='checking')).join('')}</div>`}
    else if(ed.section==='e'){title=_t('Ensemble model');body=`<div class="srcList">${CAT_E.map(([v,l])=>radio('em',v,l,ed.ensembleModel===v,ed.ensembleModel===v&&es==='checking')).join('')}</div>`}
    else if(ed.section==='n'){title=_t('Nowcast zrážok');body=`<div class="srcList">${SRC_NOWCAST.map(([v,l])=>radio('nm',v,l,ed.nowcastSource===v,false)).join('')}</div>`}
    else{title=_t('Výstrahy');body=`<div class="srcList">${SRC_ALERTS.map(([v,l])=>`<label class="srow"><input type="checkbox" data-am="${v}"${ids.includes(v)?' checked':''}><span>${esc(l)}</span>${SRC_ALERT_INFO[v]?info(SRC_ALERT_INFO[v],'src_'+v):''}</label>`).join('')}</div>
      <div class="mutedSmall">${_t('V Európe svetové zdroje opakujú výstrahy MeteoAlarmu. Tá istá výstraha z viacerých zdrojov sa zobrazí raz, so všetkými zdrojmi.')}</div>`;
      Object.entries(SRC_ALERT_INFO).forEach(([v,t])=>HELP['src_'+v]=[SRC_ALERTS.find(a=>a[0]===v)[1],htext(t)])}
    $('helpTitle').innerHTML=(ed.section?`<button class="iconBtn" id="srcBack" aria-label="${_t('Späť')}">${nav('Back',20,C.blue)}</button>`:'')+esc(title);
    $('helpBody').innerHTML=body+`<div class="aboutBtns srcBtns"><button class="pill" id="srcCancel">${_t('Zrušiť')}</button><button class="pill on" id="srcSave"${valid?'':' disabled'}>${_t('Uložiť')}</button></div>`;
    const q=(s,f)=>$('helpBody').querySelectorAll(s).forEach(f);
    if($('srcBack'))$('srcBack').onclick=()=>{ed.section=null;render()};
    q('[data-sec]',b=>b.onclick=()=>{ed.section=b.dataset.sec;render()});
    q('[data-wm]',r=>r.onchange=()=>{ed.note=null;ed.weatherModel=r.dataset.wm;ed.section=null;render();checkModel(pl,ed.weatherModel,false,render)});
    q('[data-em]',r=>r.onchange=()=>{ed.note=null;ed.ensembleModel=r.dataset.em;ed.section=null;render();checkModel(pl,ed.ensembleModel,true,render)});
    q('[data-nm]',r=>r.onchange=()=>{ed.nowcastSource=r.dataset.nm;ed.section=null;render()});
    q('[data-am]',c=>c.onchange=()=>{const s=new Set(alertSet(ed.alertSource));c.checked?s.add(c.dataset.am):s.delete(c.dataset.am);ed.alertSource=alertValue([...s]);render()});
    $('srcCancel').onclick=()=>dlg.close();
    $('srcSave').onclick=()=>{const v={version:1,weatherModel:ed.weatherModel,ensembleModel:ed.ensembleModel,alertSource:alertValue(alertSet(ed.alertSource)),nowcastSource:ed.nowcastSource};
      dlg.close();const all=[...(APP.state.sources||[])];all[k]=v;APP.state.sources=all;if(k===APP.state.selected&&P){P.ensM=undefined;P.ens=null}
      native('sources',{index:k,value:JSON.stringify(v)});updateFoot()}};
  dlg.classList.remove('wide');dlg.showModal();render();
  checkModel(pl,saved.weatherModel,false,render);checkModel(pl,saved.ensembleModel,true,render)}
