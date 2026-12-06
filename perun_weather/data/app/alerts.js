// Alerts as in Perun Weather for Android 1.5.0 (AlertsScreen.kt, AlertNames.kt, AlertView.kt, AlertPresentation.kt).
// Official warnings come from Python (cap.py): read from their CAP messages and merged over MeteoAlarm, LibreWXR
// and the FOSS Public Alert Server. Local estimates are computed here from the forecast with the Android rules.
// Desktop: hover shows a hint, a left click opens or closes the detail.

// Names of the kinds (alert_hazard_* strings).
const HZN_SK={Wind:'Vietor',Snow:'Sneženie',Ice:'Poľadovica',Storm:'Búrky',Fog:'Hmla',Heat:'Vysoká teplota',Cold:'Nízka teplota',Coastal:'Pobrežné javy',Fire:'Lesné požiare',
  Avalanche:'Lavíny',Rain:'Dážď',Flood:'Povodne',RainFlood:'Prívalové povodne',Marine:'Nebezpečenstvo na mori',Drought:'Sucho',Hail:'Krupobitie',Dust:'Prach a piesok',
  Cyclone:'Tropická cyklóna',Tornado:'Tornádo',Earthquake:'Zemetrasenie',Tsunami:'Cunami',Landslide:'Zosuvy pôdy',Volcano:'Sopečná činnosť',Air:'Kvalita ovzdušia',Generic:'Iná výstraha'};
const HZN_EN={Wind:'Wind',Snow:'Snow',Ice:'Ice',Storm:'Thunderstorms',Fog:'Fog',Heat:'High temperature',Cold:'Low temperature',Coastal:'Coastal event',Fire:'Forest fire',
  Avalanche:'Avalanches',Rain:'Rain',Flood:'Flooding',RainFlood:'Rain and flooding',Marine:'Marine hazard',Drought:'Drought',Hail:'Hail',Dust:'Dust and sand',
  Cyclone:'Tropical cyclone',Tornado:'Tornado',Earthquake:'Earthquake',Tsunami:'Tsunami',Landslide:'Landslides',Volcano:'Volcanic activity',Air:'Air quality',Generic:'Other warning'};
const HZ_ORDER=Object.keys(HZN_SK);
const hzName=h=>(LANG==='en'?HZN_EN:HZN_SK)[h]||(LANG==='en'?HZN_EN:HZN_SK).Generic;
const LEVEL_NAMES={neutral:_t('NEUTRÁLNA'),yellow:_t('ŽLTÁ'),orange:_t('ORANŽOVÁ'),red:_t('ČERVENÁ')};
const LEVEL_RANK={neutral:0,yellow:2,orange:3,red:4};
const lvInk=lv=>lv==='neutral'?'#E8EAF0':ALERT_C[lv];
const SOURCE_ORDER=['MeteoAlarm','LibreWXR','KDE'];
const sourceTitle=n=>n==='KDE'?'FOSS Public Alert Server':n;

// ---------- texts (AlertModel.kt textRank, pickText) ----------
const langKey=s=>String(s||'').trim().replace(/_/g,'-').toLowerCase();
function textRank(language,preferred){const k=langKey(language),w=langKey(preferred);
  return k===w?0:k&&k.split('-')[0]===w.split('-')[0]?1:k.split('-')[0]==='en'?2:!k||k==='und'?4:3}
const prefLang=()=>LANG==='en'?'en':'sk-SK';
const pickText=a=>(a.texts||[]).slice().sort((x,y)=>textRank(x.language,prefLang())-textRank(y.language,prefLang()))[0]||null;
// The short general name of the kinds; a warning of no known kind keeps the name its issuer gave it.
function alertTitle(a){if(a.local)return a.name;const hz=a.hzs.length?a.hzs:['Generic'];
  if(hz.every(h=>h==='Generic')){const t=pickText(a);if(t&&t.event&&t.event.trim())return t.event.trim()}
  return hz.map(hzName).join(' · ')}
const foldT=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!]+$/,'').trim();
const PLACEHOLDERS=new Set(['ziadne dalsie informacie nie su dostupne','no detailed description available','no further information available','no further information','keine weiteren informationen verfugbar']);
const informative=(text,...shown)=>{const t=foldT(text);return !!t&&!PLACEHOLDERS.has(t)&&!shown.some(s=>foldT(s)===t)};
function languageChoices(texts){const seen=new Set();
  return (texts||[]).filter(t=>informative(t.event)||informative(t.description)||informative(t.headline))
    .filter(t=>{const k=langKey(t.language).split('-')[0];if(seen.has(k))return false;seen.add(k);return true})
    .sort((x,y)=>textRank(x.language,prefLang())-textRank(y.language,prefLang()))}
function languageName(tag){const k=langKey(tag).split('-')[0];if(!k||k==='und')return'';
  try{const n=new Intl.DisplayNames([LANG==='en'?'en':'sk'],{type:'language'}).of(k);return n?n[0].toUpperCase()+n.slice(1):k}catch(e){return k}}

// ---------- official warnings from Python ----------
function officialAlert(a){const hzs=(a.hazards&&a.hazards.length?a.hazards:['Generic']).filter(h=>h in HZN_SK);
  const x={hz:hzs[0]||'Generic',hzs:hzs.length?hzs:['Generic'],lv:ALERT_C[a.level]?a.level:'neutral',start:a.start,end:a.end,sent:a.sent,texts:a.texts||[],
    issuer:a.issuer||'',web:a.web||'',sources:a.sources||[],refs:a.refs&&a.refs.length?a.refs:[a.key||''],key:a.key,estimated:a.hazardBasis>1,official:true,local:false};
  x.name=alertTitle(x);const t=pickText(x);x.text=t?(informative(t.headline,x.name)?t.headline:informative(t.event,x.name)?t.event:''):'';return x}

// ---------- local estimates (OverviewData.kt LOCAL_ALERT_RULES) ----------
// The first hour that meets a rule and whose window (hours after it) has not passed yet.
const LOCAL_RULES=[['Thunderstorm risk',_t('Riziko búrok'),'Storm','red',6,'weather_code',v=>[95,96,99].includes(Math.trunc(v))],
  ['Strong wind gusts',_t('Silné nárazy vetra'),'Wind','orange',12,'wind_gusts_10m',v=>v>=60],
  ['Heavy precipitation',_t('Silné zrážky'),'Rain','orange',6,'precipitation',v=>v>=10],
  ['Extreme heat',_t('Extrémne teplo'),'Heat','yellow',24,'temperature_2m',v=>v>=35],
  ['Extreme cold',_t('Extrémny chlad'),'Cold','yellow',24,'temperature_2m',v=>v<=-15]];
function localAlerts(p,now){const h=p.h,out=[];if(!h||!alertSet(curSources().alertSource).includes('local'))return out;
  for(const [event,name,hz,lv,hours,key,test] of LOCAL_RULES){const s=h[key]||[];
    const i=h.time.findIndex((t,k)=>s[k]!=null&&Number.isFinite(s[k])&&test(s[k])&&t+hours*3600>now);if(i<0)continue;
    out.push({hz,hzs:[hz],lv,name,event,start:h.time[i],end:h.time[i]+hours*3600,sent:now,texts:[],sources:[],issuer:_t('Lokálny odhad'),web:'',refs:['~'+event+'|'+lv],official:false,local:true,text:_t('Odhad aplikácie z predpovede počasia, nie oficiálna výstraha.')})}
  return out}

// ---------- order, rows and groups (AlertView.kt, AlertPresentation.kt) ----------
const activeAt=(a,t)=>t>=a.start&&t<a.end;
const hzIdx=a=>{const i=HZ_ORDER.indexOf(a.hzs[0]);return i<0?99:i};
const alertCmp=now=>(a,b)=>(activeAt(b,now)-activeAt(a,now))||(LEVEL_RANK[b.lv]-LEVEL_RANK[a.lv])||(a.start-b.start)||(hzIdx(a)-hzIdx(b))||(a.end-b.end);
function sortAlerts(list,now){const c=alertCmp(now);return [...list.filter(a=>!a.local).sort(c),...list.filter(a=>a.local).sort(c)]}
function alertRows(alerts,now){const c=alertCmp(now),m=new Map();
  alerts.forEach(a=>{const k=(a.local?'L':'O')+[...new Set(a.hzs)].sort().join(',');if(!m.has(k))m.set(k,[]);m.get(k).push(a)});
  return [...m.values()].map(g=>{const first=g.slice().sort(c)[0];return{hzs:first.hzs,local:first.local,first,alerts:g.slice().sort((a,b)=>LEVEL_RANK[a.lv]-LEVEL_RANK[b.lv]||a.start-b.start)}})
    .sort((a,b)=>(a.local-b.local)||c(a.first,b.first))}
const rowTop=r=>r.alerts.slice().sort((a,b)=>LEVEL_RANK[b.lv]-LEVEL_RANK[a.lv]||b.start-a.start)[0];
const rowAt=(r,t)=>r.alerts.filter(a=>activeAt(a,t)).sort((a,b)=>LEVEL_RANK[b.lv]-LEVEL_RANK[a.lv])[0];
// Warnings shown together on the Now card: the same kinds and level; local estimates stay apart.
function groupAlerts(items){const m=new Map();items.forEach(a=>{const k=(a.local?'L':'O')+'|'+[...new Set(a.hzs)].sort().join(',')+'|'+a.lv;if(!m.has(k))m.set(k,[]);m.get(k).push(a)});
  return [...m.values()].map(g=>({...g[0],items:g}))}

// ---------- the screen ----------
const hzIcons=(hzs,color,size,max=3)=>(hzs.length?hzs:['Generic']).slice(0,max).map(h=>hazard(h,color,size)).join('')+(hzs.length>max?`<small style="color:${color}">+${hzs.length-max}</small>`:'');
function spanTxt(s){const m=Math.max(1,Math.round(s/60));return m<60?m+_t(' min'):m<48*60?Math.floor(m/60)+' h '+m%60+_t(' min'):Math.floor(m/1440)+' d '+Math.floor(m/60)%24+' h'}
const stateOf=(a,now)=>now<a.start?_t('začne o ')+spanTxt(a.start-now):now<a.end?_t('platí ešte ')+spanTxt(a.end-now):_t('skončila');
const wdS=t=>{const w=WS[lt(t).getUTCDay()];return w};
const rangeTxt=(a,day)=>(day?wdS(a.start)+' ':'')+dmy(a.start)+' '+hhmm(a.start)+' – '+(day?wdS(a.end)+' ':'')+dmy(a.end)+' '+hhmm(a.end);
// Whole local days only, from yesterday at the earliest, five days at most.
function alertRange(items,now){const today=dayStart(now);let lo=dayStart(Math.min(now,...items.map(a=>a.start))),hi=dayStart(Math.max(now+6*3600,...items.map(a=>a.end)));
  if(lo<today-86400)lo=today-86400;if(hi<lo)hi=lo;if(hi>lo+4*86400)hi=lo+4*86400;return [lo,hi+86400]}
const AL={sel:null};
// The two tabs of the Alerts screen (AlertsScreen.kt PerunSegments, equal width): Alerts and Nearby events with the
// number of events in the radius. The remembered tab and its rules are in nearby.js (alShown, openAlertsOn, alertsRail).
function renderAlerts(){const tab=alShown();if(tab===1)renderNearby();else{ltStop();frStop();renderWarningsTab()}renderFoot('alerts');
  const n=nbCount();$('content').insertAdjacentHTML('afterbegin',`<div class="seg alTabs" role="tablist">${[_t('Výstrahy'),_t('Udalosti v okolí')+(n>0?' · '+n:'')].map((l,i)=>
    `<button role="tab" aria-selected="${i===tab}" class="${i===tab?'on':''}" data-altab="${i}">${esc(l)}</button>`).join('')}</div>`);
  document.querySelectorAll('[data-altab]').forEach(b=>b.onclick=()=>{if(+b.dataset.altab!==alShown())alertsTab(+b.dataset.altab)});
  // The count of the second tab needs the earthquakes, also while the Alerts tab shows.
  if(tab===0)nbEnsure()}
function renderWarningsTab(){const now=S.now,set=alertSet(curSources().alertSource),info=P.alertInfo,al=sortAlerts(P.alerts||[],now);
  const warn=s=>`<div class="awarn">${s}</div>`;let head='';
  // The EFFIS fire danger, under the alerts and also without them (FireDangerSection): not an official warning.
  const fire=`<div class="alertsGrid"><div class="alCol">${fireSection()}</div></div>`;
  if(!set.length){$('content').innerHTML=`<div class="empty">${_t('Nie je zapnutý žiadny zdroj výstrah. Zapni ho cez ceruzku.')}</div>${fire}${alertFoot(info)}`;bindFire();return}
  const REP_ID={MeteoAlarm:'meteo',LibreWXR:'libre',KDE:'kde'};if(info)info.reports.filter(r=>set.includes(REP_ID[r.name])).forEach(r=>{if(r.error)head+=warn(sourceTitle(r.name)+_t(': nepodarilo sa načítať (')+esc(r.error)+_t('). To neznamená, že žiadne výstrahy nie sú.'));
    if(r.incomplete)head+=warn(sourceTitle(r.name)+_t(': niektoré správy sa nenačítali, zoznam nemusí byť úplný.'))});
  else if(set.some(s=>s!=='local'))head+=warn(_t('Výstrahy sa nepodarilo načítať. To neznamená, že žiadne nie sú.'));
  if(!al.length){const ok=info&&info.reports.filter(r=>set.includes(REP_ID[r.name])).every(r=>!r.error&&!r.incomplete);
    $('content').innerHTML=head+(ok||!info?`<div class="empty small">${_t('Žiadne aktívne výstrahy.')}</div>`:'')+fire+alertFoot(info);bindFire();return}
  if(AL.sel&&!al.some(a=>a.refs[0]===AL.sel))AL.sel=null;
  const rows=alertRows(al,now),[from,to]=alertRange(al,now),total=to-from,fr=t=>Math.max(0,Math.min(1,(t-from)/total))*100;
  const counts=['red','orange','yellow','neutral'].map(l=>[l,al.filter(a=>a.lv===l).length]).filter(x=>x[1]).map(([l,n])=>`<span class="cnt"><i style="background:${ALERT_C[l]}"></i>×${n}</span>`).join('');
  const gut=Math.max(...rows.map(r=>Math.min(3,r.hzs.length)))*24+(rows.some(r=>r.hzs.length>3)?18:0)+8;
  const days=[];for(let d=from;d<to;d+=86400)days.push(d);
  const bars=r=>{const vis=r.alerts.filter(a=>a.end>a.start&&a.end>from&&a.start<to);
    if(!vis.length)return `<div class="mutedSmall">${_t('Mimo zobrazeného rozsahu')}</div>`;
    return `<div class="atlTrack">${vis.map(a=>`<b class="${AL.sel&&AL.sel!==a.refs[0]?'dim':''}${AL.sel===a.refs[0]?' sel':''}" data-aref="${esc(a.refs[0])}" style="left:${fr(a.start)}%;width:${Math.max(.6,fr(a.end)-fr(a.start))}%;background:${ALERT_C[a.lv]}" data-tip="${esc(a.name+' · '+LEVEL_NAMES[a.lv]+' · '+rangeTxt(a))}"></b>`).join('')}${days.slice(1).map(d=>`<i class="dl" style="left:${fr(d)}%"></i>`).join('')}</div>`};
  const axis=days.slice(1).map(d=>`<i class="tk" style="left:${fr(d)}%"></i>`).join('')+days.map(d=>`<span style="left:${fr(d+43200)}%"><b>${d===dayStart(now)?_t('Dnes'):d===dayStart(now)+86400?_t('Zajtra'):wdS(d+43200)}</b> · ${dmy(d+43200)}</span>`).join('');
  const chart=`<div class="card"><div class="cardHead" style="margin-left:0"><span>${_t('Aktuálne výstrahy')}</span><span class="grow"></span>${counts}</div>
    <div class="atl" id="atl" style="--gut:${gut}px">${now>=from&&now<to?`<div class="atlNow" style="left:calc(var(--gut) + (100% - var(--gut)) * ${fr(now)/100})"><span>${_t('Teraz')} ${hhmm(now)}</span></div>`:''}<div class="atlCur" id="atlCur" hidden><span></span><div class="atlBox"></div></div>
    ${rows.map(r=>`<div class="atlRow"><div class="atlIcons" style="width:${gut}px" data-tip="${esc(r.hzs.map(hzName).join(' · '))}">${hzIcons(r.hzs,lvInk(rowTop(r).lv),20)}</div>${bars(r)}</div>`).join('')}
    <div class="atlAxRow"><div style="width:${gut}px">${info_(_t('Kliknutím na farebný úsek v grafe alebo na výstrahu v prehľade zobrazíš podrobnosti. Ukázaním na ikonu zobrazíš druh javu.'))}</div><div class="atlAx">${axis}</div></div></div></div>`;
  const grouped=al.some(a=>a.local)&&al.some(a=>!a.local);let group=null;
  const list=al.map(a=>{let lab='';if(grouped&&group!==a.local){group=a.local;lab=`<div class="agroup">${a.local?_t('Lokálny odhad'):_t('Oficiálne výstrahy')}</div>`}
    return lab+(AL.sel===a.refs[0]?alertDetail(a,rows,now):alertCard(a))}).join('');
  $('content').innerHTML=head+`<div class="alertsGrid"><div class="alCol">${chart}${fireSection()}</div><div class="card"><div class="cardHead" style="margin-left:0"><span>${_t('Prehľad výstrah')}</span></div><div class="alist">${list}</div></div></div>${alertFoot(info)}`;
  bindAlerts(rows,from,total,gut);bindFire()}
const info_=tip=>`<button class="iinfo" data-tip="${esc(tip)}" aria-label="${_t('Stručný popis')}">${INFO_SVG}</button>`;
function alertFoot(info){const s=alertSet(curSources().alertSource).filter(x=>x!=='local').map(srcShort);
  return `<div class="foot2">${s.length?_t('Oficiálne výstrahy: ')+s.join(', ')+'.':''}${info&&info.meteo&&alertSet(curSources().alertSource).includes('meteo')?_t(' Zdroj: MeteoAlarm (EUMETNET), údaje národných meteorologických služieb.'):''} ${alertSet(curSources().alertSource).includes('local')?_t('Lokálne odhady počíta Perun Weather z predpovede.'):''}</div>`}
function alertCard(a){const [bg,bd]=ALERT_S[a.lv];
  return `<button class="acard" data-aopen="${esc(a.refs[0])}" style="background:${bg};border-color:${bd}"><span class="aicons">${hzIcons(a.hzs,lvInk(a.lv),20)}</span><span><b>${esc(a.name)}</b><span class="ts">${LEVEL_NAMES[a.lv]} · ${rangeTxt(a)}</span></span></button>`}
function alertDetail(a,rows,now){const [bg,bd]=ALERT_S[a.lv],c=ALERT_C[a.lv],ink=lvInk(a.lv),choices=languageChoices(a.texts);if(AL.lang==null||AL.langFor!==a.refs[0]){AL.lang=0;AL.langFor=a.refs[0]}
  const t=choices[AL.lang]||pickText(a),ev=t?t.event||'':'',hl=t?t.headline||'':'';
  const names=[ev,hl].filter((s,i)=>i===0?informative(s,a.name):informative(s,ev,a.name));
  const sec=(label,body)=>`<div class="asec"><div class="asecL">${label}</div>${body}</div>`;
  const done=Math.max(0,Math.min(1,(now-a.start)/Math.max(1,a.end-a.start)));
  const row=rows.find(r=>r.alerts.includes(a)),over=row?row.alerts.filter(o=>o!==a&&o.start<a.end&&a.start<o.end):[];
  const srcs=[...new Set(a.sources.map(s=>s.source))].sort((x,y)=>{const i=n=>{const k=SOURCE_ORDER.indexOf(n);return k<0?9:k};return i(x)-i(y)});
  const web=/^https?:\/\//.test(a.web)?a.web:'';
  return `<div class="adetail" style="background:${bg};border-color:${bd}">
   <div class="adHead" data-aclose="1" role="button" tabindex="0" aria-expanded="true" aria-description="${_t('Zavrieť podrobnosti')}">${hzIcons(a.hzs,ink,22)}<b>${esc(a.name)}</b><span class="lvPill" style="color:${ink};border-color:${c};background:${c}2e">${LEVEL_NAMES[a.lv]}</span></div>
   ${a.local?`<div class="mutedSmall">${_t('Odhad aplikácie z predpovede počasia, nie oficiálna výstraha.')}</div>`:''}
   ${!a.local&&a.estimated?`<div class="mutedSmall">${_t('Druh javu je odhadnutý z názvu výstrahy.')}</div>`:''}
   ${sec(_t('Platnosť'),`<div class="aprog" style="background:${c}4d"><i style="width:${done*100}%;background:${c}"></i>${done>0&&done<1?`<em style="left:${done*100}%"></em>`:''}</div><div>${rangeTxt(a,true)}</div><div class="mutedSmall">${stateOf(a,now)}</div>`)}
   ${names.length?sec(_t('Názov výstrahy'),names.map(s=>`<div>${esc(s)}</div>`).join('')):''}
   ${t&&informative(t.description,ev,hl)?sec(_t('Popis'),`<div class="apre">${esc(t.description.trim())}</div>`):''}
   ${t&&informative(t.instruction)?sec(_t('Odporúčanie'),`<div class="apre ainstr" style="border-color:${c}">${esc(t.instruction.trim())}</div>`):''}
   ${t&&informative(t.area)?sec(_t('Oblasť'),`<div>${esc(t.area.trim())}</div>`):''}
   ${choices.length>1?sec(_t('Jazyk'),`<div class="chipsRow">${choices.map((x,i)=>`<button class="chip${i===AL.lang?' on':''}" data-alang="${i}">${esc(languageName(x.language)||_t('Pôvodný jazyk'))}</button>`).join('')}</div>`):''}
   ${!a.local&&a.issuer?sec(_t('Vydavateľ'),web?`<a href="${esc(web)}">${esc(a.issuer)}</a>`:`<div>${esc(a.issuer)}</div>`):''}
   ${srcs.length?sec(_t('Zdroje'),`<div class="chipsRow">${srcs.map(s=>`<span class="srcBadge" data-tip="${esc(sourceTitle(s))}">${s==='KDE'?'FOSS':s}</span>`).join('')}</div>`):''}
   ${over.map(o=>`<button class="link aover" data-aopen="${esc(o.refs[0])}">${_t('Prekrýva sa s: ')}${LEVEL_NAMES[o.lv]} · ${rangeTxt(o)}</button>`).join('')}
   ${!a.local?`<div class="mutedSmall">${_t('Aktualizované ')}${dmy(a.sent)} ${hhmm(a.sent)}</div>`:''}</div>`}
function bindAlerts(rows,from,total,gut){const c=$('content');
  c.querySelectorAll('[data-aopen]').forEach(b=>b.onclick=()=>{AL.sel=b.dataset.aopen;renderAlerts();const d=c.querySelector('.adetail');d&&d.scrollIntoView({block:'nearest',behavior:'smooth'})});
  // A click on the header of the opened alert closes it (no close cross, Android 1.6.0); the level stays at its end.
  c.querySelectorAll('[data-aclose]').forEach(b=>{b.onclick=e=>{e.stopPropagation();AL.sel=null;renderAlerts()};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.onclick(e)}}});
  c.querySelectorAll('[data-aref]').forEach(b=>b.onclick=()=>{AL.sel=AL.sel===b.dataset.aref?null:b.dataset.aref;renderAlerts();const d=c.querySelector('.adetail');d&&d.scrollIntoView({block:'nearest',behavior:'smooth'})});
  c.querySelectorAll('[data-alang]').forEach(b=>b.onclick=()=>{AL.lang=+b.dataset.alang;renderAlerts()});
  // Cursor: the warnings valid at the time under the mouse (the finger cursor of the Android chart).
  const atl=$('atl'),cur=$('atlCur');if(!atl)return;
  atl.onmousemove=e=>{const r=atl.getBoundingClientRect(),x=e.clientX-r.left;if(x<gut){cur.hidden=true;return}
    const f=Math.max(0,Math.min(1,(x-gut)/(r.width-gut))),t=from+f*total,act=rows.map(rw=>rowAt(rw,t)).filter(Boolean);
    cur.hidden=false;cur.style.left=x+'px';cur.querySelector('span').textContent=dmy(t)+' '+hhmm(t);
    const box=cur.querySelector('.atlBox');box.innerHTML=act.length?act.slice(0,4).map(a=>`<div style="color:${lvInk(a.lv)}">${esc(a.name)}</div>`).join('')+(act.length>4?`<div>+${act.length-4}</div>`:''):`<div class="mutedSmall">${_t('Bez výstrahy')}</div>`;
    box.classList.toggle('left',x>r.width*.6)};
  atl.onmouseleave=()=>{cur.hidden=true}}
