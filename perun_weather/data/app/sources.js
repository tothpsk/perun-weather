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
function placeSources(k){const s=(APP.state.sources||[])[k]||{};return{weatherModel:s.weatherModel||'best_match',ensembleModel:s.ensembleModel||'auto',alertSource:s.alertSource||'v2:local,meteo,kde',nowcastSource:s.nowcastSource||'libre',
    aurora:['on','off'].includes(s.aurora)?s.aurora:'auto',marine:['on','off'].includes(s.marine)?s.marine:'auto',marineOn:s.marineOn,marineRel:s.marineRel}}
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
// Save keeps the editor open (Android 1.5.1); closing it (a click outside, Escape or Close) with changes that are not
// saved asks first, with Close without saving.
function askUnsaved(valid){return new Promise(res=>{let d=document.getElementById('askDlg');
  if(!d){d=document.createElement('dialog');d.id='askDlg';d.className='help ask';document.body.appendChild(d)}
  d.innerHTML=`<h3>${esc(_t('Neuložené zmeny'))}</h3><p>${esc(_t('Zmeny zdrojov tejto lokality ešte nie sú uložené.'))}</p><div class="askBtns"><button class="pill" data-a="discard">${esc(_t('Zavrieť bez uloženia'))}</button><button class="pill on" data-a="save"${valid?'':' disabled'}>${esc(_t('Uložiť a zavrieť'))}</button></div>`;
  let done=false;const close=v=>{if(done)return;done=true;if(d.open)d.close();res(v)};
  d.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>close(b.dataset.a));d.oncancel=e=>{e.preventDefault();close(null)};
  d.onclick=e=>{if(e.target===d)close(null)};d.showModal();(d.querySelector('[data-a="save"]:not([disabled])')||d.querySelector('[data-a="discard"]')).focus()})}
function openSources(k){const pl=(APP.state.locations||[])[k];if(!pl)return;const saved=placeSources(k);const ed={...saved,section:null,note:null,savedNote:false};
  // What was saved last in this editor, to tell whether the choices differ from it.
  let baseline={...saved};const choices=()=>({weatherModel:ed.weatherModel,ensembleModel:ed.ensembleModel,alertSource:alertValue(alertSet(ed.alertSource)),nowcastSource:ed.nowcastSource,aurora:ed.aurora,marine:ed.marine});
  const dirty=()=>{const c=choices();return c.aurora!==baseline.aurora||c.marine!==baseline.marine||c.weatherModel!==baseline.weatherModel||c.ensembleModel!==baseline.ensembleModel||c.alertSource!==alertValue(alertSet(baseline.alertSource))||c.nowcastSource!==baseline.nowcastSource};
  const dlg=$('help');
  // What the switches mean now: automatic is on where the aurora can be seen and where the last load found sea within 30 km.
  const auEff=()=>ed.aurora==='on'||(ed.aurora==='auto'&&auroraOnFor({aurora:'auto'},pl.latitude,pl.longitude));
  const maEff=()=>ed.marine==='on'||(ed.marine==='auto'&&saved.marineRel!==false);
  const sw=(kind)=>kind==='w'?ed.weatherModel:ed.ensembleModel;
  const watch=(kind)=>{const id=sw(kind),st=availOf(pl,id);if(st==='nodata'||st==='failed'){ed.note=(st==='nodata'?_t('%1 nemá údaje pre túto lokalitu. Ponechaný je pôvodný výber.'):_t('%1 sa nepodarilo overiť (sieť). Ponechaný je pôvodný výber.')).replace('%1',kind==='w'?wLabel(id):eLabel(id));
    if(kind==='w')ed.weatherModel=baseline.weatherModel;else ed.ensembleModel=baseline.ensembleModel}};
  const render=()=>{if(!dlg.open)return;watch('w');watch('e');const ws=availOf(pl,ed.weatherModel),es=availOf(pl,ed.ensembleModel),valid=ws==='available'&&es==='available',changed=dirty();if(changed)ed.savedNote=false;
    const spin='';
    const hub=(id,title,val,busy)=>`<button class="hubRow" data-sec="${id}"><span><b>${title}</b><small>${esc(val)}</small></span>${busy?spin:''}<i>›</i></button>`;
    const radio=(attr,v,label,on,busy)=>`<label class="srow"><input type="radio" name="${attr}" data-${attr}="${v}"${on?' checked':''}><span>${esc(label)}</span>${busy?spin:''}</label>`;
    const ids=alertSet(ed.alertSource);let title,body;
    if(!ed.section){title=_t('Zdroje · ')+pl.name;
      body=`<div class="srcHub">${hub('w',_t('Predpovedný model'),wLabel(ed.weatherModel),ws==='checking')}${hub('e',_t('Ensemble model'),eLabel(ed.ensembleModel)+(ed.ensembleModel==='auto'?' · '+eLabel(resolveEnsemble(ed.weatherModel,'auto')):''),es==='checking')}
        ${hub('n',_t('Nowcast zrážok'),(SRC_NOWCAST.find(c=>c[0]===ed.nowcastSource)||['',''])[1],false)}${hub('a',_t('Výstrahy'),ids.length?ids.map(srcShort).join(', '):_t('Žiadny zdroj'),false)}
        ${hub('o',_t('Ostatné zdroje'),[auEff()?_t('Polárna žiara'):null,maEff()?_t('Morské údaje'):null].filter(Boolean).join(', ')||_t('Žiadne'),false)}</div>
        ${ed.note?`<div class="srcNote">${esc(ed.note)}</div>`:''}${ed.savedNote?`<div class="srcNote" style="color:${C.blue}">${esc(_t('Uložené'))}</div>`:''}`}
    else if(ed.section==='w'){title=_t('Predpovedný model');body=`<div class="srcList">${CAT_W.map(([v,l])=>radio('wm',v,l,ed.weatherModel===v,ed.weatherModel===v&&ws==='checking')).join('')}</div>`}
    else if(ed.section==='e'){title=_t('Ensemble model');body=`<div class="srcList">${CAT_E.map(([v,l])=>radio('em',v,l,ed.ensembleModel===v,ed.ensembleModel===v&&es==='checking')).join('')}</div>`}
    else if(ed.section==='n'){title=_t('Nowcast zrážok');body=`<div class="srcList">${SRC_NOWCAST.map(([v,l])=>radio('nm',v,l,ed.nowcastSource===v,false)).join('')}</div>`}
    else if(ed.section==='o'){title=_t('Ostatné zdroje');const swr=(attr,label,on,inf)=>`<label class="srow swrow"><span>${esc(label)}</span>${info(inf,'src_'+attr)}<input type="checkbox" class="toggle" role="switch" data-${attr}${on?' checked':''}></label>`;
      body=`<div class="srcList">${swr('ao',_t('Polárna žiara'),auEff(),_t('Zapnuté stiahne Kp z NOAA SWPC a ukáže dlaždicu Polárna žiara a graf Kp v Predpovedi. Predvolene je zapnuté tam, kde môže byť žiara viditeľná (potrebné Kp najviac 6).'))}
        ${swr('mo',_t('Morské údaje'),maEff(),_t('Zapnuté stiahne teplotu mora, hladinu a vlny z Open-Meteo Marine a ukáže morské dlaždice a časť More. Predvolene je zapnuté pri pobrežných lokalitách do 30 km.'))}</div>`;
      HELP.src_ao=[_t('Polárna žiara'),htext(_t('Zapnuté stiahne Kp z NOAA SWPC a ukáže dlaždicu Polárna žiara a graf Kp v Predpovedi. Predvolene je zapnuté tam, kde môže byť žiara viditeľná (potrebné Kp najviac 6).'))];
      HELP.src_mo=[_t('Morské údaje'),htext(_t('Zapnuté stiahne teplotu mora, hladinu a vlny z Open-Meteo Marine a ukáže morské dlaždice a časť More. Predvolene je zapnuté pri pobrežných lokalitách do 30 km.'))]}
    else{title=_t('Výstrahy');body=`<div class="srcList">${SRC_ALERTS.map(([v,l])=>`<label class="srow"><input type="checkbox" data-am="${v}"${ids.includes(v)?' checked':''}><span>${esc(l)}</span>${SRC_ALERT_INFO[v]?info(SRC_ALERT_INFO[v],'src_'+v):''}</label>`).join('')}</div>
      <div class="mutedSmall">${_t('V Európe svetové zdroje opakujú výstrahy MeteoAlarmu. Tá istá výstraha z viacerých zdrojov sa zobrazí raz, so všetkými zdrojmi.')}</div>`;
      Object.entries(SRC_ALERT_INFO).forEach(([v,t])=>HELP['src_'+v]=[SRC_ALERTS.find(a=>a[0]===v)[1],htext(t)])}
    $('helpTitle').innerHTML=(ed.section?`<button class="iconBtn" id="srcBack" aria-label="${_t('Späť')}">${nav('Back',20,C.blue)}</button>`:'')+esc(title);
    $('helpBody').innerHTML=body+`<div class="aboutBtns srcBtns"><button class="pill" id="srcCancel">${_t('Zavrieť')}</button><button class="pill on" id="srcSave"${valid&&changed?'':' disabled'}>${_t('Uložiť')}</button></div>`;
    const q=(s,f)=>$('helpBody').querySelectorAll(s).forEach(f);
    if($('srcBack'))$('srcBack').onclick=()=>{ed.section=null;render()};
    q('[data-sec]',b=>b.onclick=()=>{ed.section=b.dataset.sec;render()});
    q('[data-wm]',r=>r.onchange=()=>{ed.note=null;ed.weatherModel=r.dataset.wm;ed.section=null;render();checkModel(pl,ed.weatherModel,false,render)});
    q('[data-em]',r=>r.onchange=()=>{ed.note=null;ed.ensembleModel=r.dataset.em;ed.section=null;render();checkModel(pl,ed.ensembleModel,true,render)});
    q('[data-nm]',r=>r.onchange=()=>{ed.nowcastSource=r.dataset.nm;ed.section=null;render()});
    q('[data-ao]',c=>c.onchange=()=>{ed.aurora=auEff()?'off':'on';render()});
    q('[data-mo]',c=>c.onchange=()=>{ed.marine=maEff()?'off':'on';render()});
    q('[data-am]',c=>c.onchange=()=>{const s=new Set(alertSet(ed.alertSource));c.checked?s.add(c.dataset.am):s.delete(c.dataset.am);ed.alertSource=alertValue([...s]);render()});
    $('srcCancel').onclick=guard;
    $('srcSave').onclick=()=>{save();render()}};
  const isValid=()=>availOf(pl,ed.weatherModel)==='available'&&availOf(pl,ed.ensembleModel)==='available';
  function save(){const v={version:1,...choices()};baseline={...v};ed.savedNote=true;
    const all=[...(APP.state.sources||[])];all[k]=v;APP.state.sources=all;if(k===APP.state.selected&&P){P.ensM=undefined;P.ens=null}
    native('sources',{index:k,value:JSON.stringify(v)});updateFoot()}
  // Close, a click outside and Escape: with unsaved changes ask first.
  async function guard(){if(!$('srcSave')||!dirty())return dlg.close();const a=await askUnsaved(isValid());
    if(a==='save'&&isValid()){save();dlg.close()}else if(a==='discard')dlg.close()}
  dlg._guard=guard;
  dlg.classList.remove('wide');dlg.showModal();render();
  checkModel(pl,saved.weatherModel,false,render);checkModel(pl,saved.ensembleModel,true,render)}
