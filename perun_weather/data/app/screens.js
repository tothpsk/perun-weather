// Perun Weather 6 – desktop screens: Teraz, Predpoveď, Grafy, Mapy, Výstrahy, Ovzdušie, Slnko a Mesiac, More.
'use strict';
const S={place:{name:''},view:'now',outlook:'Temp',fmode:'Temp',fday:null,amode:'Index',aday:null,smode:'Temperature',sday:null,band:false,
  enabled:new Set(['Temp','Rain','Wind','Cloud','Uv','Humidity','Visibility','Pressure']),
  custom:[],skyDay:null,now:0,seaShow:new Set(['Temperature','Level','Waves','Period']),seaHide:new Set(),seaCustom:[]};
let P=null; // loaded place
const V=(k,i)=>P.h[k]?P.h[k][i]:null;
const sum=a=>a.filter(ok).reduce((x,y)=>x+y,0),mx=a=>{a=a.filter(ok);return a.length?Math.max(...a):null},mn=a=>{a=a.filter(ok);return a.length?Math.min(...a):null},mean=a=>{a=a.filter(ok);return a.length?sum(a)/a.length:null};
const median=a=>{a=a.filter(v=>ok(v)&&v>=0&&v<=100).sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null};
function daysOf(times,from){const out=[];times.forEach((t,i)=>{if(t<from)return;const s=dayStart(t);let d=out[out.length-1];if(!d||d.start!==s){d={start:s,end:s+86400,idx:[]};out.push(d)}d.idx.push(i)});return out}
const hourIndex=(times,t)=>{let b=0;for(let i=0;i<times.length;i++)if(times[i]<=t)b=i;return b};
const vals=(k,idx,src=P.h)=>idx.map(i=>src[k]?src[k][i]:null);

// ---------- shell ----------
const NAVS=[['now',_t('Teraz'),'Home'],['forecast',_t('Predpoveď'),'Detail'],['charts',_t('Grafy'),'Chart'],['maps',_t('Mapy'),'Map'],['alerts',_t('Výstrahy'),'Alert'],['air',_t('Ovzdušie'),'Air'],['sky',_t('Slnko a Mesiac'),'SunMoon'],['sea',_t('More'),'Wave']];
function shell(){$('brand').innerHTML=LOGO(46);
  $('railMain').innerHTML=NAVS.map(([id,l,ic])=>`<button class="railBtn" data-v="${id}">${nav(ic)}<span>${l}</span></button>`).join('');
  $('railFoot').innerHTML=`<button class="railBtn" data-v="settings">${nav('Settings')}<span>${_t('Nastavenia')}</span></button>`;
  document.querySelectorAll('.railBtn').forEach(b=>b.onclick=()=>go(b.dataset.v));
  $('helpClose').onclick=()=>$('help').close();$('help').addEventListener('click',e=>{if(e.target===$('help'))$('help').close()});
}
const lvN=l=>({red:3,orange:2,yellow:1}[l]||0);
let mapInit=false;
function go(v){S.view=v;document.querySelectorAll('.railBtn').forEach(b=>b.classList.toggle('on',b.dataset.v===v));if(v==='settings'){$('viewTitle').textContent=_t('Nastavenia');$('viewSub').textContent='';Object.values(CUR).forEach(g=>g.charts.clear());renderSettings();return}if(!P||!P.h)return;
  const n=NAVS.find(x=>x[0]===v);$('viewTitle').textContent=S.place.name+(v==='now'||!n?'':' · '+n[1]);$('viewSub').textContent=longDate(S.now)+' · '+hhmm(S.now);
  Object.values(CUR).forEach(g=>g.charts.clear());const R={now:renderNow,forecast:renderForecastView,charts:renderCharts,maps:renderMaps,alerts:renderAlerts,air:renderAir,sky:renderSky,sea:renderSea,settings:renderSettings}[v];R()}
let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(S.view!=='maps')go(S.view)},150)});

// ---------- common pieces ----------
const tile=(o)=>`<div class="tile${o.w2?' w2':''}${o.open?' click':''}" ${o.open?`data-open="${o.open}"`:''}><div class="tileHead">${idot(o.dot,o.tip,o.help,o.ring)}<span>${o.title}</span></div><div class="tileBody"><div class="tileText">${o.body}</div>${o.g?`<div class="tileG">${o.g}</div>`:''}</div></div>`;
const vu=(v,u,c=C.text)=>`<div class="tv"><b style="color:${c}">${v}</b>${u?`<small>${u}</small>`:''}</div>`;
const sub=(s,c=C.muted)=>`<div class="ts" style="color:${c}">${s}</div>`;
const modeBtns=(modes,cur,attr)=>`<div class="modes">${modes.map(m=>`<button class="mode${m.id===cur?' on':''}" data-${attr}="${m.id}" data-tip="${esc(m.label)}" aria-label="${esc(m.label)}">${m.icon(m.id===cur?'#101F39':C.text)}</button>`).join('')}</div>`;
const segs=(labels,cur,attr)=>`<div class="seg">${labels.map(([id,l])=>`<button class="${id===cur?'on':''}" data-${attr}="${id}">${l}</button>`).join('')}</div>`;
const nowBtn=(id,on=true)=>`<button class="pill nowBtn${on?'':' dim'}" id="${id}">${_t('Teraz')}</button>`;
function hookOpen(){document.querySelectorAll('[data-open]').forEach(t=>t.onclick=e=>{if(e.target.closest('.idot'))return;const [v,m]=t.dataset.open.split(':');if(m){if(v==='forecast')S.fmode=m;if(v==='air')S.amode=m;if(v==='sea'){S.seaShow=new Set([m]);saveUi()}}go(v)})}

// ---------- HELP texts (OverviewHelp.kt) ----------
Object.assign(HELP,{
 precip:[_t('Zrážky'),htext(_t('Úhrn zrážok za posledný interval modelu. Farba bodky a hodnoty podľa typu zrážok.'))+hrow(C.blue,_t('Dážď'),_t('Súvislé zrážky.'))+hrow('#2196C9',_t('Prehánky'),_t('Krátke a lokálne zrážky.'))+hrow('#E8EAF0',_t('Sneh'),_t('Výška snehu je v cm.'))+hrow('#B388FF',_t('Dážď so snehom'),_t('Zmiešané zrážky.'))+htext(_t('Dáždnik ukazuje pravdepodobnosť zrážok. Čím je modrejší, tým je pravdepodobnosť vyššia. Nevypovedá o intenzite.'))],
 wind:()=>[_t('Vietor'),htext(_t('Vietor vo výške 10 m. Šípka ukazuje, kam vietor fúka, nie odkiaľ. Farba hodnoty: žltá od 50 km/h, oranžová od 62 km/h, červená od 89 km/h.'))+BFT_N.map((n,i)=>hrow(BFT_C[i],`${i} Bft · ${n}`,i===12?'od 117,7 km/h':`${num(BFT_L[i],BFT_L[i]%1?1:0)} – ${num(BFT_L[i+1],BFT_L[i+1]%1?1:0)} km/h`)).join('')],
 uv:['UV',htext(_t('Aktuálny modelový UV index podľa stupnice WHO.'))+hrow(uvColor(1),_t('Nízka · 0–2'),_t('Ochrana zvyčajne nie je potrebná.'))+hrow(uvColor(4),_t('Mierna · 3–5'),_t('V poludnie hľadaj tieň, použi klobúk a krém s ochranným faktorom.'))+hrow(uvColor(6),_t('Vysoká · 6–7'),_t('Obmedz pobyt na slnku v poludňajších hodinách, použi SPF 30 a viac.'))+hrow(uvColor(8),_t('Veľmi vysoká · 8–10'),_t('V poludnie sa slnku vyhýbaj, používaj SPF 50, oblečenie a okuliare.'))+hrow(uvColor(11),_t('Extrémna · 11 a viac'),_t('Dlhý pobyt vonku v poludnie sa neodporúča.'))],
 cloud:[_t('Oblačnosť'),htext(_t('Celková modelová oblačnosť v percentách. Oblak sa napĺňa zdola podľa percent.'))+hrow('#B8C4D8',_t('Jasno'),_t('menej ako 12,5 %'))+hrow('#A0AEC4',_t('Prevažne jasno'),'12,5 – 37,5 %')+hrow('#8294AD',_t('Polooblačno'),'37,5 – 62,5 %')+hrow('#66758C',_t('Prevažne oblačno'),'62,5 – 87,5 %')+hrow('#4B586C',_t('Zamračené'),_t('viac ako 87,5 %'))+htext(_t('Denný údaj je medián hodinovej oblačnosti od východu do západu slnka.'))],
 humidity:[_t('Vlhkosť'),htext(_t('Relatívna vlhkosť vzduchu a rosný bod. Rosný bod je teplota, pri ktorej by sa vzduch nasýtil vodnou parou. Čím je vyšší, tým je vzduch pocitovo dusnejší.'))+hrow('#E6C27A',_t('Suchý vzduch'),_t('vlhkosť pod 30 %; môže vysúšať pokožku a sliznice'))+hrow('#66D17A',_t('Príjemná'),_t('rosný bod pod 16 °'))+hrow('#FFB74D',_t('Vlhká'),_t('rosný bod od 16 °'))+hrow('#FF6B6B',_t('Dusno'),_t('rosný bod od 21 °'))],
 pressure:[_t('Tlak vzduchu'),htext(_t('Tlak vzduchu prepočítaný na hladinu mora a jeho zmena za posledné 3 hodiny. Farba bodky vyjadruje trend.'))+hrow('#1E6FD9',_t('Rýchlo stúpa'),_t('zmena +3 hPa a viac za 3 hodiny'))+hrow('#4FC3F7',_t('Stúpa'),_t('zmena od +1 do +3 hPa'))+hrow('#66D17A',_t('Stabilný'),_t('zmena do 1 hPa'))+hrow('#FFB74D',_t('Klesá'),_t('zmena od −1 do −3 hPa'))+hrow('#FF6B6B',_t('Rýchlo klesá'),_t('zmena −3 hPa a viac'))+htext(_t('Rýchly pokles tlaku často predchádza zhoršeniu počasia. Nie je to však výstraha.'))],
 visibility:[_t('Viditeľnosť'),htext(_t('Modelová horizontálna viditeľnosť v km.'))+hrow('#66D17A',_t('Dobrá'),_t('10 km a viac'))+hrow('#FFD166',_t('Znížená'),'4 – 10 km')+hrow('#FB8C00',_t('Zlá'),'1 – 4 km')+hrow('#E53935',_t('Hmla'),_t('menej ako 1 km; pri šoférovaní zníž rýchlosť'))],
 sun:[_t('Slnko dnes'),htext(_t('Východ a západ Slnka v miestnom čase lokality. Grafika ukazuje ilustračnú výšku Slnka: nad čiarou je deň, pod ňou noc.'))+hrow('#FFD166',_t('Deň'),_t('Bodka je zlatá.'))+hrow('#2B3550',_t('Noc'),_t('Bodka je tmavomodrá.'))],
 moon:[_t('Mesiac dnes'),htext(_t('Východ a západ Mesiaca sa počítajú v aplikácii. Ak Mesiac nevychádza alebo nezapadá, zobrazí sa --. Prejdenie myšou nad bodku ukáže fázu a osvetlenú časť.'))+[[0,true,_t('Nov')],[.5,true,_t('Prvá štvrť')],[1,true,_t('Spln')],[.5,false,_t('Posledná štvrť')]].map(([f,w,n])=>`<div class="hrow">${moonDisc(f,w,26)}<div><b>${n} · ${Math.round(f*100)} %</b></div></div>`).join('')],
 air:[_t('Kvalita ovzdušia'),htext(_t('Európsky AQI z CAMS/Copernicus cez Open-Meteo. Nie je to americký index.'))+[[10,'0–20'],[30,'21–40'],[50,'41–60'],[70,'61–80'],[90,'81–100'],[120,_t('nad 100')]].map(([v,r])=>{const b=aqiBand(v);return hrow(b[1],b[2]+' · '+r)}).join('')+htext(_t('Pri zlej a horšej kvalite ovzdušia obmedz namáhavú aktivitu vonku, najmä ak si citlivý alebo máš ochorenie dýchacích ciest.'))],
 pollen:[_t('Peľ aktuálne'),htext(_t('Dva druhy s najvyššou záťažou v aktuálnej hodine; vedľa názvu je koncentrácia v zrnách na m³. Farba podľa úrovne daného druhu.'))+hrow(POLLEN_C[0],_t('Nízka'),_t('pod prahom zvýšenej úrovne'))+hrow(POLLEN_C[1],_t('Zvýšená'),_t('od prahu zvýšenej úrovne'))+hrow(POLLEN_C[2],_t('Vysoká'),_t('od prahu vysokej úrovne'))+htext(_t('Prahy zvýšená / vysoká: jelša 50 / 200, breza 50 / 400, tráva 20 / 50, palina 20 / 50, ambrózia 10 / 50, oliva 50 / 200 zŕn/m³.'))],
 alerts:[_t('Výstrahy'),htext(_t('Oficiálne výstrahy a lokálne odhady z predpovede. Farba zodpovedá stupňu závažnosti.'))+hrow('#FDD835',_t('Žltá'),_t('Buď pozorný.'))+hrow('#FB8C00',_t('Oranžová'),_t('Nebezpečné počasie.'))+hrow('#E53935',_t('Červená'),_t('Veľmi nebezpečné počasie.'))+htext(_t('Lokálny odhad (označený „odhad“): búrka do 6 h – červená; nárazy od 60 km/h do 12 h – oranžová; hodinový úhrn od 10 mm do 6 h – oranžová; teplota od 35 °C alebo do −15 °C do 24 h – žltá.'))],
 nowcast:[_t('Nowcast zrážok'),htext(_t('Krátkodobá predpoveď zrážok na najbližšiu hodinu po 10 minútach z radaru LibreWXR. Množstvo je orientačný odhad z odrazivosti (Z = 200·R^1,6), nie meranie. Keď radar nie je dostupný, použije sa hodinový model. Výška stĺpca rastie s intenzitou.'))+hrow('#EF5350',_t('Silné'),'od 7,6 mm/h')+hrow('#FFCA28',_t('Mierne'),'2,5 – 7,6 mm/h')+hrow('#66BB6A',_t('Slabé'),'0,5 – 2,5 mm/h')+hrow('#A5D6A7',_t('Veľmi slabé'),'0,1 – 0,5 mm/h')+hrow('#2A3446',_t('Bez zrážok'),_t('pod 0,1 mm/h'))],
 storms:[_t('Búrky v okolí'),htext(_t('Búrkové bunky z radaru LibreWXR a blesky do 100 km. Farba bunky zodpovedá najvyššej odrazivosti (farby radarovej mapy). Prerušovaná čiara ukazuje smer pohybu na pol hodiny, odhad príchodu platí pri nezmenenom pohybe. Bodkovaný kruh má polomer 8 km.'))+hrow('#FFE14D',_t('Blesk'),_t('za posledných 30 minút'))],
 summary:[_t('Súhrn dňa'),htext(_t('Najnižšia a najvyššia teplota, úhrn zrážok (alebo snehu), najsilnejší vietor a najvyšší UV index dnešného dňa. Vietor je farebný od 50 km/h, UV podľa stupnice WHO.'))],
 outlook:()=>{const m=OUTLOOK.find(o=>o.id===S.outlook);return[_t('Výhľad na 5 dní · ')+m.label,htext(m.info)+htext(_t('Graf pod dňami ukazuje hodinový priebeh. Prejdi myšou nad graf pre hodnoty; kliknutím kurzor ukotvíš.'))]},
 feels:[_t('Pocitová teplota'),htext(_t('Teplota, ktorú vnímame so zohľadnením vetra, vlhkosti a slnečného žiarenia. Farba bodky podľa teplotnej stupnice.'))],
 next24:[_t('Najbližších 24 hodín'),htext(_t('Hodinová predpoveď: symbol počasia, teplota, zrážky a vietor. Dáždnik ukazuje pravdepodobnosť zrážok; šípka ukazuje, kam vietor fúka.'))],
});

// ---------- NOW ----------
// Tiles of Now (Android OverviewTilePreferences: perun_forecast visibleOverviewTiles2, marineOverviewTiles, overviewTileOrder).
const TILE_W=[['precipitation',_t('Zrážky')],['wind',_t('Vietor')],['cloud',_t('Oblačnosť')],['uv','UV'],['humidity',_t('Vlhkosť')],['pressure',_t('Tlak vzduchu')],['visibility',_t('Viditeľnosť')],['sun',_t('Slnko dnes')],['moon',_t('Mesiac dnes')],['air',_t('Kvalita ovzdušia')],['pollen',_t('Peľ aktuálne')]];
const TILE_M=[['sea_surface_temperature',_t('Teplota mora')],['sea_level_height_msl',_t('Hladina mora')],['wave_height',_t('Výška vĺn')],['wave_period',_t('Perióda vĺn')]];
const tileDefaults=()=>[...TILE_W.map(t=>t[0]),...TILE_M.map(t=>'marine:'+t[0])];
function tileOrder(){const d=tileDefaults(),u=(APP.state.ui||{}).tileOrder,known=Array.isArray(u)?[...new Set(u.filter(k=>d.includes(k)))]:[];return [...known,...d.filter(k=>!known.includes(k))]}
function tileOn(k){const u=APP.state.ui||{};if(k.startsWith('marine:')){const m=u.marineTiles;return !Array.isArray(m)||m.includes(k.slice(7))}const w=u.tiles;return !Array.isArray(w)||w.includes(k)}
function tileLayout(T){const m=new Map(T);return tileOrder().filter(k=>m.has(k)&&tileOn(k)).map(k=>m.get(k))}
const OUTLOOK=[
 {id:'Temp',label:_t('Teplota'),dot:'#FF6B6B',info:_t('Najvyššia a najnižšia teplota dňa. Farby vychádzajú z °C.')},
 {id:'Rain',label:_t('Zrážky'),dot:'#4FC3F7',info:_t('Denný úhrn dažďa a prehánok a samostatne výška snehu. Dáždnik ukazuje najvyššiu hodinovú pravdepodobnosť.')},
 {id:'Wind',label:_t('Vietor'),dot:'#4CAF50',info:_t('Najsilnejší vietor a nárazy dňa. Šípka ukazuje, kam fúka; farebné prahy vychádzajú z km/h.')},
 {id:'Cloud',label:_t('Oblačnosť'),dot:'#AEB4C0',info:_t('Priemerná hodinová oblačnosť dňa v percentách.')},
 {id:'Uv',label:'UV',dot:'#FFD166',info:_t('Najvyššia hodinová hodnota UV indexu dňa. Farba a stupeň podľa stupnice WHO.')},
 {id:'Air',label:_t('Kvalita ovzdušia'),dot:'#E8EAF0',info:_t('Najvyšší európsky AQI dňa, nie americký index.')}];
function renderNow(){const h=P.h,i=hourIndex(h.time,S.now),day=daysOf(h.time,dayStart(S.now))[0],di=day.idx,isDay=h.is_day[i]===1;
  const t=V('temperature_2m',i),fe=V('apparent_temperature',i),code=V('weather_code',i);
  // hero
  const hero=`<div class="hero"><div class="heroL"><div class="bigT">${deg(t)}</div><div class="cond">${CODE(code)}</div><div class="feels">${idot(tempDotColor(fe),_t('Pocitová teplota ')+deg(fe),'feels')}<span style="color:${tempDotColor(fe)}">${_t('Pocitovo')} ${deg(fe)}</span></div></div><div class="heroR">${sym(code,150,isDay,true)}</div></div>`;
  // alerts
  const al=P.alerts||[];const chip=a=>{const [bg,bd]=ALERT_S[a.lv],c=ALERT_C[a.lv],when=a.start>S.now?'od '+(dayStart(a.start)===dayStart(S.now)?'':dayName(a.start,S.now).toLowerCase()+' ')+hhmm(a.start):'do '+(dayStart(a.end)===dayStart(S.now)?'':dmy(a.end)+' ')+hhmm(a.end);
    return `<button class="achip" style="background:${bg};border-color:${bd}" data-tip="${esc(a.text||'')}" onclick="go('alerts')">${hazard(a.hz,c,22)}<span><b>${a.name}</b><small style="color:${c}">${ALERT_N[a.lv]}${a.official?'':_t(' · odhad')} · ${when}</small></span></button>`};
  const alerts=`<div class="card alertsCard"><div class="cardHead">${idot(al.length?ALERT_C[al[0].lv]:'#66D17A',al.length?al.length+' '+(al.length===1?_t('výstraha'):al.length<5?_t('výstrahy'):_t('výstrah')):_t('Bez výstrah'),'alerts')}<span>${_t('Výstrahy')}</span>${al.length?`<button class="link" onclick="go('alerts')">${_t('Všetky výstrahy')}</button>`:''}</div>${al.length?`<div class="chips">${al.map(chip).join('')}</div>`:_t('<div class="ts">Pre túto lokalitu nie sú aktívne výstrahy.</div>')}</div>`;
  // day summary with white icons (SummaryGlyph)
  const tmin=mn(vals('temperature_2m',di)),tmax=mx(vals('temperature_2m',di)),liq=sum(vals('rain',di))+sum(vals('showers',di)),snow=sum(vals('snowfall',di)),wmax=mx(vals('wind_speed_10m',di)),gmax=mx(vals('wind_gusts_10m',di)),uvmax=mx(vals('uv_index',di));
  const summary=`<div class="card summary"><div class="cardHead">${info(_t('Súhrn dňa'),'summary')}<span>${_t('Súhrn dňa')}</span></div><div class="sumRow">
    <div>${glyph('Temp','#fff',22)}<b>${deg(tmin)}/${deg(tmax)}</b></div><i></i>
    <div>${glyph(snow>0&&liq<=0?'Snow':'Rain','#fff',22)}<b>${snow>0&&liq<=0?fS(snow)+' '+uS():fR(liq)+' '+uR()}</b></div><i></i>
    <div>${glyph('Wind','#fff',22)}<b style="color:${windAlert(gmax)||'#fff'}">${fW(wmax)} ${uW()}</b></div><i></i>
    <div>${glyph('Uv','#fff',22)}<b style="color:${uvColor(uvmax)}">${num(uvmax)}</b></div></div></div>`;
  // next 24 hours
  const hrs=[];for(let k=1;k<=24;k++)if(i+k<h.time.length)hrs.push(i+k);
  const next=`<div class="card"><div class="cardHead">${info(_t('Najbližších 24 hodín'),'next24')}<span>${_t('Najbližších 24 hodín')}</span></div><div class="hours">${hrs.map(j=>{const pr=V('precipitation',j),pp=V('precipitation_probability',j),pc=precipType(V('rain',j),V('showers',j),V('snowfall',j));
    return `<div class="hr"><span class="hrT">${two(hourOf(h.time[j]))}</span>${sym(V('weather_code',j),30,V('is_day',j)===1)}<b style="color:${tempDotColor(V('temperature_2m',j))}">${deg(V('temperature_2m',j))}</b>
     <span class="hrP" style="color:${pr>0?(pc||C.blue):'#8C9BB2'}">${pr>0?fR(pr):'–'}</span><span class="hrU">${glyph('Umbrella',probColor(pp),12)}${ok(pp)?Math.round(pp):'–'}</span>${arrow(V('wind_direction_10m',j),fw(V('wind_speed_10m',j)),16)}<span class="hrW">${fW(V('wind_speed_10m',j))}</span></div>`}).join('')}</div></div>`;
  const outlook=`<div class="card outlook"><div class="cardHead">${idot(OUTLOOK.find(o=>o.id===S.outlook).dot,OUTLOOK.find(o=>o.id===S.outlook).label,'outlook')}<span>${_t('Výhľad na 5 dní')}</span></div>${segs(OUTLOOK.map(o=>[o.id,o.label]),S.outlook,'ol')}<div class="dayCards" id="olCards"></div><div class="olChart" id="olChart"></div></div>`;
  // tiles (right column)
  const pr=V('precipitation',i),pp=V('precipitation_probability',i),ptc=precipType(V('rain',i),V('showers',i),V('snowfall',i)),w=V('wind_speed_10m',i),g=V('wind_gusts_10m',i),wd=V('wind_direction_10m',i),b=bft(w);
  const cl=V('cloud_cover',i),clDay=median(di.filter(j=>V('is_day',j)===1).map(j=>V('cloud_cover',j))),uv=V('uv_index',i),hu=V('relative_humidity_2m',i),dew=V('dew_point_2m',i),hb=humidityBand(hu,dew);
  const ps=V('pressure_msl',i),tr=V('pressure_trend',i),pb=pressureBand(tr),vis=V('visibility',i),vb=visibilityBand(vis);
  const sk=skyDay(dayStart(S.now));const ill=AS.illum(S.now),wax=ill.phase<.5;
  const T=[];
  T.push(['precipitation',tile({title:_t('Zrážky'),dot:ptc||C.grey,tip:precipName(V('rain',i),V('showers',i),V('snowfall',i)),help:'precip',open:'forecast:Rain',body:vu(fR(pr),uR(),ptc||C.blue)+`<div class="ts">${glyph('Umbrella',probColor(pp),16)} <b>${ok(pp)?Math.round(pp):'–'} %</b></div>`,g:V('snowfall',i)>0&&!(V('rain',i)>0)?glyph('Snow','#E8EAF0',40):fillGraphic('Rain',Math.sqrt(Math.min(1,sum(vals('precipitation',di))/20)),C.blue)})]);
  T.push(['wind',tile({title:_t('Vietor'),dot:fw(w),tip:b>=0?`${BFT_N[b]} (${b} Bft)`:_t('Údaj nedostupný'),help:'wind',open:'forecast:Wind',body:vu(fW(w),uW(),windAlert(w)||C.text)+sub(_t('nárazy ')+fW(g),windAlert(g)||C.muted),g:arrow(wd,fw(w),44)})]);
  T.push(['cloud',tile({title:_t('Oblačnosť'),dot:cloudGrey(cl),tip:cloudName(cl),help:'cloud',open:'forecast:Cloud',body:vu(num(cl),'%')+sub(_t('dnes ')+num(clDay)+' %'),g:fillGraphic('Cloud',cl/100,'#8294AD')})]);
  T.push(['uv',tile({title:'UV',dot:isDay?uvColor(uv):C.grey,tip:isDay?uvLabel(uv):_t('Noc'),help:'uv',open:'forecast:Uv',body:vu(num(uv),'',uvColor(uv))+sub(_t('max ')+num(uvmax)),g:scaleGraphic(false,uv,11,uvColor,uvColor(uv))})]);
  T.push(['humidity',tile({title:_t('Vlhkosť'),dot:hb?hb.c:C.grey,tip:hb?hb.n:_t('Údaj nedostupný'),help:'humidity',open:'forecast:Humidity',body:vu(num(hu),'%')+sub(_t('Rosný bod ')+deg(dew)),g:fillGraphic('Rain',hu/100,hb?hb.c:C.grey,40,'%')})]);
  T.push(['pressure',tile({title:_t('Tlak vzduchu'),dot:pb.c,tip:pb.n,help:'pressure',open:'forecast:Pressure',body:vu(fP(ps),uP())+sub((tr>0?'+':'')+fPt(tr)+' / 3 h',pb.c),g:glyph('Trend',pb.c,44,{muted:'#8C9BB2',turn:Math.max(-60,Math.min(60,-tr/3*60))})})]);
  T.push(['visibility',tile({title:_t('Viditeľnosť'),dot:vb?vb.c:C.grey,tip:vb?vb.n:_t('Údaj nedostupný'),help:'visibility',open:'forecast:Visibility',body:vu(num(vis/1000,vis<10000?1:0),'km')+sub(vb?vb.n:'—',vb?vb.c:C.muted),g:glyph('EyeTile',vb?vb.c:C.grey,44,{muted:'#BBC4D2'})})]);
  T.push(['sun',tile({title:_t('Slnko dnes'),dot:isDay?'#FFD166':'#2B3550',tip:_t('Teraz ')+hhmm(S.now),help:'sun',open:'sky',body:`<div class="rs"><span>${riseArrow(true)}${sk.sun.up?hhmm(sk.sun.up):'--'}</span><span>${riseArrow(false)}${sk.sun.dn?hhmm(sk.sun.dn):'--'}</span></div>`,g:sunArc(sk.sun.up,sk.sun.dn,S.now)})]);
  T.push(['moon',tile({title:_t('Mesiac dnes'),dot:'#8C9BB2',ring:true,tip:moonPhaseName(ill)+' '+Math.round(ill.frac*100)+' %',help:'moon',open:'sky',body:`<div class="rs"><span>${riseArrow(true)}${sk.moon.up?hhmm(sk.moon.up):'--'}</span><span>${riseArrow(false)}${sk.moon.dn?hhmm(sk.moon.dn):'--'}</span></div>`,g:moonDisc(ill.frac,wax,44)})]);
  if(P.air){const ai=hourIndex(P.air.time,S.now),aq=P.air.european_aqi[ai],ab=aqiBand(aq);
    T.push(['air',tile({title:_t('Kvalita ovzdušia'),dot:ab?ab[1]:C.grey,tip:ab?ab[2]:_t('Údaj nedostupný'),help:'air',open:'air:Index',body:vu(num(aq),'',ab?ab[1]:C.text)+sub(ab?ab[2]:'—',ab?ab[1]:C.muted),g:scaleGraphic(true,aq,100,v=>(aqiBand(v)||AQIB[0])[1],ab?ab[1]:C.grey)})]);
    const pl=POLLEN.map(pp=>[pp,P.air[pp[0]]?P.air[pp[0]][ai]:null]).filter(([,v])=>ok(v)&&v>0).sort((a,b)=>b[1]-a[1]).slice(0,2),top=pl[0]?pollenLevel(pl[0][0],pl[0][1]):0;
    T.push(['pollen',tile({title:_t('Peľ aktuálne'),dot:POLLEN_C[Math.max(0,top)],tip:pl.length?POLLEN_N[top]+_t(' úroveň'):_t('Bez peľu'),help:'pollen',open:'air:Pollen',body:pl.length?pl.map(([pp,v])=>`<div class="ts" style="color:${POLLEN_C[pollenLevel(pp,v)]}"><b>${pp[1]}</b> ${num(v)} ${_t('zŕn/m³')}</div>`).join(''):vu('0',_t('zŕn/m³'))+sub(_t('Žiadny peľ v dostupných údajoch')),g:`<svg width="40" height="40" viewBox="2.1 2.1 19.8 19.8"><circle cx="12" cy="12" r="3" fill="${POLLEN_C[Math.max(0,top)]}"/>${[0,1,2,3,4,5].map(k=>`<circle cx="${12+7.5*Math.cos(k*Math.PI/3)}" cy="${12+7.5*Math.sin(k*Math.PI/3)}" r="2.4" fill="${POLLEN_C[Math.max(0,top)]}" opacity=".75"/>`).join('')}</svg>`})])}
  T.push(...seaTiles());
  const TL=tileLayout(T);if(TL.length%2){TL[TL.length-1]=TL[TL.length-1].replace('class="tile','class="tile w2')}
  $('content').innerHTML=`<div class="nowGrid"><div class="nowL">${hero}${alerts}${summary}${next}${outlook}</div><div class="nowR"><div class="tiles">${TL.join('')}${nowcastTile(i)}${stormTile()}</div></div></div>`;
  document.querySelectorAll('[data-ol]').forEach(b=>b.onclick=()=>{S.outlook=b.dataset.ol;renderNow()});
  hookOpen();drawOutlook()}
const riseArrow=up=>`<svg width="12" height="15" aria-hidden="true"><path d="M6 ${up?1:14}V${up?14:1}M6 ${up?1:14}l-3.5 ${up?3.5:-3.5}M6 ${up?1:14}l3.5 ${up?3.5:-3.5}" stroke="${up?'#66D17A':'#FF8F6B'}" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`;
const moonPhaseName=il=>{const p=il.phase;return p<.03||p>.97?_t('Nov'):p<.22?_t('Dorastajúci kosák'):p<.28?_t('Prvá štvrť'):p<.47?_t('Dorastajúci mesiac'):p<.53?_t('Spln'):p<.72?_t('Cúvajúci mesiac'):p<.78?_t('Posledná štvrť'):_t('Ubúdajúci kosák')};
function skyDay(d){const f=t=>AS.sunAlt(t,P.lat,P.lon),m=t=>AS.moonAlt(t,P.lat,P.lon);const s=AS.cross(f,d,d+86400,-.833),mo=AS.cross(m,d,d+86400,.133),[noon,nalt]=AS.peak(f,d+6*3600,d+18*3600);
  return{sun:s,moon:mo,noon,nalt,len:s.up&&s.dn?s.dn-s.up:null}}

function drawOutlook(){const h=P.h,days=daysOf(h.time,dayStart(S.now)).slice(0,5),m=S.outlook;
  const gT=days.flatMap(d=>[mn(vals('temperature_2m',d.idx)),mx(vals('temperature_2m',d.idx))]).filter(ok),gmin=Math.min(...gT),span=Math.max(Math.max(...gT)-gmin,2),maxG=Math.max(1,...days.map(d=>mx(vals('wind_gusts_10m',d.idx))||0));
  const air=P.air?daysOf(P.air.time,dayStart(S.now)).slice(0,5):[];
  const bar=(a,w,c)=>`<div class="obar"><i style="left:${a*100}%;width:${Math.max(0,Math.min(1-a,w))*100}%;background:${c}"></i></div>`;
  $('olCards').innerHTML=days.map((d,k)=>{const ix=d.idx,wd=WD[lt(d.start+43200).getUTCDay()],noon=ix.reduce((b,i)=>Math.abs(hourOf(h.time[i])-12)<Math.abs(hourOf(h.time[b])-12)?i:b,ix[0]);let b='';
    if(m==='Temp'){const a=mn(vals('temperature_2m',ix)),z=mx(vals('temperature_2m',ix));b=`${sym(V('weather_code',noon),54)}<div class="ov"><b>${deg(z)}</b><small> / ${deg(a)}</small></div>`+`<div class="obar"><i style="left:${(a-gmin)/span*100}%;width:${Math.max(.08,(z-a)/span)*100}%;background:linear-gradient(90deg,${tempDotColor(a)},${tempDotColor(z)})"></i></div><div class="om">${CODE(V('weather_code',noon))}</div>`}
    if(m==='Rain'){const lq=sum(vals('rain',ix))+sum(vals('showers',ix)),sn=sum(vals('snowfall',ix)),pp=mx(vals('precipitation_probability',ix)),eq=lq+sn,ty=precipType(sum(vals('rain',ix)),sum(vals('showers',ix)),sn)||C.blue;
      b=`${sym(V('weather_code',noon),54)}${eq>0?(lq>0?`<div class="ov"><b style="color:${C.blue}">${fR(lq)}</b><small> ${uR()}</small></div>`:'')+(sn>0?`<div class="om" style="color:#E8EAF0">${fS(sn)} ${uS()}</div>`:''):_t('<div class="ov"><b>Žiadne</b></div>')}${bar(0,eq>0?Math.max(.06,Math.min(1,Math.sqrt(eq/20))):0,ty)}<div class="om">${glyph('Umbrella',probColor(pp),16)} <b style="color:${C.text}">${num(pp)} %</b></div>`}
    if(m==='Wind'){const w=mx(vals('wind_speed_10m',ix)),g=mx(vals('wind_gusts_10m',ix)),wi=ix.reduce((b,i)=>V('wind_speed_10m',i)>V('wind_speed_10m',b)?i:b,ix[0]);
      b=`<div class="o54">${arrow(V('wind_direction_10m',wi),fw(w),40)}</div><div class="ov"><b style="color:${windAlert(w)||C.text}">${fW(w)}</b><small> ${uW()}</small></div>${bar(0,Math.max(.06,Math.min(1,g/maxG)),windAlert(g)||'#4CAF50')}<div class="om" style="color:${windAlert(g)||C.muted}">${_t('Nárazy')} ${fW(g)} ${uW()}</div>`}
    if(m==='Cloud'){const c=mean(vals('cloud_cover',ix));b=`<div class="o54">${fillGraphic('Cloud',c/100,'#8294AD',44)}</div><div class="ov"><b>${num(c)}</b><small> %</small></div>${bar(0,Math.max(.04,c/100),'#8294AD')}<div class="om">${cloudName(c)}</div>`}
    if(m==='Uv'){const u=mx(vals('uv_index',ix)),c=uvColor(u);b=`<div class="o54">${glyph('Uv',c,40)}</div><div class="ov"><b style="color:${c}">${num(u)}</b></div>${bar(0,Math.max(.04,Math.min(1,u/11)),c)}<div class="om" style="color:${c}">${uvLabel(u)}</div>`}
    if(m==='Air'){const ad=air[k],q=ad?mx(ad.idx.map(i=>P.air.european_aqi[i])):null,band=aqiBand(q),c=band?band[1]:C.text;b=`<div class="o54">${glyph('AqIndex',c,40)}</div><div class="ov"><b style="color:${c}">${num(q)}</b></div>${bar(0,ok(q)?Math.max(.04,Math.min(1,q/100)):0,c)}<div class="om" style="color:${band?c:C.muted}">${band?band[2]:_t('Údaj nedostupný')}</div>`}
    return `<div class="dcard"><div><b>${k===0?_t('Dnes'):wd[0].toUpperCase()+wd.slice(1)}</b><div class="om">${dmy(d.start+43200).replace(/ /g,LANG==='en'?' ':'')}</div></div>${b}</div>`}).join('');
  // hourly chart under the day cards: icon on the Y axis, time on the X axis (Android chart style)
  const st=days[0].start,en=days[days.length-1].end,times=h.time,isDay=i=>h.is_day[i]===1;let cfg;
  const yi=g=>c=>glyph(g,c,20);
  if(m==='Temp')cfg={metrics:[{id:'t',label:_t('Teplota'),vals:h.temperature_2m.map(cT),color:'#EF5350',axis:'temp',unit:uT(),dec:1},{id:'f',label:_t('Pocitová'),vals:h.apparent_temperature.map(cT),color:'#FF8A80',axis:'temp',unit:uT(),dec:1}],axes:{temp:{icon:yi('Temp')}}};
  if(m==='Rain')cfg={metrics:[{id:'r',label:_t('Zrážky'),vals:h.precipitation.map(cR),color:C.blue,axis:'rain',unit:uR(),dec:dR(),kind:'bar',barColor:i=>precipType(h.rain[i],h.showers[i],h.snowfall[i])||C.blue},{id:'p',label:_t('Pravdepodobnosť'),vals:h.precipitation_probability,color:'#9EA7B5',axis:'percent',unit:'%',dec:0,dash:true}],axes:{rain:{zero:true,icon:yi('Rain')},percent:{zero:true,pct:true,icon:yi('Umbrella')}}};
  if(m==='Wind')cfg={metrics:[{id:'w',label:_t('Vietor'),vals:h.wind_speed_10m.map(cW),color:'#66D17A',axis:'wind',unit:uW(),dec:dW()},{id:'g',label:_t('Nárazy'),vals:h.wind_gusts_10m.map(cW),color:'#268341',axis:'wind',unit:uW(),dec:dW()}],axes:{wind:{zero:true,icon:yi('Wind')}},windDir:h.wind_direction_10m};
  if(m==='Cloud')cfg={metrics:[{id:'c',label:_t('Oblačnosť'),vals:h.cloud_cover,color:'#8294AD',axis:'percent',unit:'%',dec:0,kind:'area'}],axes:{percent:{zero:true,pct:true,icon:yi('Cloud')}}};
  if(m==='Uv')cfg={metrics:[{id:'u',label:'UV',vals:h.uv_index,color:v=>uvColor(v),axis:'uv',unit:'',dec:1,kind:'bar',barColor:i=>uvColor(h.uv_index[i])}],axes:{uv:{zero:true,icon:yi('Uv')}}};
  if(m==='Air'){if(!P.air)return;cfg={times:P.air.time,metrics:[{id:'a',label:'AQI',vals:P.air.european_aqi,color:v=>(aqiBand(v)||AQIB[0])[1],axis:'aqi',unit:'',dec:0}],axes:{aqi:{zero:true,icon:yi('AqIndex')}},isDay:null}}
  $('olChart').id='olChart';timeChart($('olChart'),Object.assign({times,start:st,end:en,now:S.now,isDay,group:'outlook',height:178,compact:true,hourLabels:true,badgeTime:false},cfg))}

// Nowcast: LibreWXR radar (10-min steps) when available, otherwise the 15-minute or hourly model.
const ncCol=r=>r>=7.6?'#EF5350':r>=2.5?'#FFCA28':r>=.5?'#66BB6A':r>=.1?'#A5D6A7':'#2A3446';
const ncClass=r=>r>=7.6?_t('silné'):r>=2.5?_t('mierne'):r>=.5?_t('slabé'):r>=.1?_t('veľmi slabé'):_t('bez zrážok');
function nowcastTile(i){let pts=[],src;
  if(NC.pts&&NC.pts.length){pts=NC.pts;src=NC.src==='radar'?_t('LibreWXR radar a nowcast · odhad z odrazivosti'):_t('Open-Meteo, 15-minútový model')+(NC.fallback&&APP.state.radar_enabled?_t(' (radar nie je dostupný)'):'')}
  else{for(let q=0;q<8;q++){const tt=Math.floor(S.now/900)*900+q*900,hi=hourIndex(P.h.time,tt);pts.push([tt,V('precipitation',hi)||0,V('snowfall',hi)>0])}src=_t('Open-Meteo, hodinový model')+(APP.state.radar_enabled?_t(' (radar nie je dostupný)'):'')}
  const wet=pts.map(p=>p[1]>=.1),first=wet.indexOf(true),snowy=pts.some(p=>p[2])||(V('snowfall',i)>0&&!(V('rain',i)>0))||(NC.pts&&V('temperature_2m',i)<=0.5),w=snowy?_t('Sneženie'):_t('Dážď'),last=pts[pts.length-1][0]+(pts.length>1?pts[1][0]-pts[0][0]:900);let head;
  const mins=t=>Math.max(0,Math.round((t-S.now)/60));
  if(first<0)head=`${_t('Bez zrážok do')} ${hhmm(last)}`;else if(first>0)head=`${w} ${_t('začne o')} ~${mins(pts[first][0])} ${_t('min')}`;else{const end=wet.indexOf(false);head=end<0?`${w} ${_t('potrvá aspoň do')} ${hhmm(last)}`:wet.slice(end).some(Boolean)?`${w} ${_t('s prestávkami')}`:`${w} ${_t('skončí o')} ~${mins(pts[end][0])} ${_t('min')}`}
  const peak=pts.reduce((b,p)=>p[1]>b[1]?p:b,pts[0]),maxc=ncCol(peak[1]);
  return `<div class="tile w2 nowcast" id="ncTile"><div class="tileHead">${idot(maxc==='#2A3446'?C.grey:maxc,head,'nowcast')}<span>${_t('Nowcast zrážok')}</span></div><div class="ncHead">${head}</div><div class="ncBars">${pts.map(p=>`<div><span style="height:${p[1]>=.1?Math.max(8,Math.min(54,Math.sqrt(p[1]/10)*54)):4}px;background:${ncCol(p[1])}" data-tip="${hhmm(p[0])} · ${ncClass(p[1])}${p[1]>=.1?' · '+fR(p[1])+' '+uRh():''}${p[3]?' · '+p[3]+' dBZ':''}"></span><small>${hhmm(p[0])}</small></div>`).join('')}</div>
   <div class="ts">${first<0?'':`${_t('Najsilnejšie o')} ${hhmm(peak[0])} · ${ncClass(peak[1])} · ${fR(peak[1])} ${uRh()} · `}${src}</div></div>`}
function stormTile(){if(!APP.state.radar_enabled)return'';const st=NC.storm;
  if(!st)return `<div class="tile w2 storm" id="stTile"><div class="tileHead">${idot(C.grey,_t('Načítavam'),'storms')}<span>${_t('Búrky v okolí')}</span></div><div class="ts">${_t('Načítavam búrkové bunky a blesky…')}</div></div>`;
  const cells=st.cells,strikes=st.strikes||[],main=cells&&cells[0];const R=78,cx=90,cy=90;
  const maxD=Math.max(main?main.dist:0,...strikes.slice(0,80).map(x=>x.dist),1),range=[25,50,100].find(r=>maxD*1.2<=r)||100,px=k=>k/range*R;
  const xy=(dx,dy)=>[cx+px(dx),cy-px(dy)],dz=d=>{if(!ok(d))return'#BBC4D2';const c=RADAR_PAL[Math.max(0,Math.min(RADAR_PAL.length-1,Math.round(d)-10))];return `rgb(${c})`};
  let dot=C.grey,tip=_t('Bez búrok do 100 km'),lines=[],big='';
  if(main){dot='#FFB74D';tip=_t('Búrková bunka do ')+Math.ceil(main.dist)+' km';big=`<div class="tv"><b>${Math.round(main.dist)}</b><small>km</small></div><div class="ts">${_t('Búrková bunka na')} ${cardinal(main.bearing)}</div>`;
    if(ok(main.speed)&&ok(main.heading))lines.push(`${_t('pohyb na')} ${cardinal(main.heading)} · ${fW(main.speed)} ${uW()}`);
    if(main.eta!=null)lines.push(`<span style="color:#FFB74D">${main.eta===0?_t('už je pri vás'):_t('pri vás o ~')+main.eta+_t(' min')}</span>`)}
  else if(cells){big=`<div class="tv"><b style="color:${C.muted}">${_t('Žiadne')}</b></div><div class="ts">${_t('V okolí 100 km nie je búrková bunka')}</div>`}
  else{big=`<div class="tv"><b style="color:${C.muted}">—</b></div><div class="ts">${_t('Údaje o búrkach nie sú dostupné')}</div>`}
  if(st.lightning>0){dot='#FF7043';tip+=_t(' · blesky do 25 km')}
  lines.push(`${_t('Blesky do 25 km (30 min')}): <b>${st.lightning==null?'—':st.lightning}</b>`);
  let svg=`<svg width="180" height="186" viewBox="0 0 180 186" class="radar" aria-label="${_t('Búrky v okolí')}"><circle cx="${cx}" cy="${cy}" r="${R}" fill="#141821" stroke="#4B586C"/><circle cx="${cx}" cy="${cy}" r="${R/2}" fill="none" stroke="#4B586C" stroke-dasharray="3 4"/><circle cx="${cx}" cy="${cy}" r="${px(8)}" fill="none" stroke="#ffffff55" stroke-dasharray="2 2"/><text x="${cx}" y="9" text-anchor="middle" font-size="11" font-weight="700" fill="#E8EAF0">${cardinal(0)}</text>
   <g class="sweep" style="transform-origin:${cx}px ${cy}px"><path d="M${cx} ${cy}L${cx} ${cy-R}A${R} ${R} 0 0 1 ${cx+R*Math.sin(.5)} ${cy-R*Math.cos(.5)}Z" fill="url(#swg)" opacity=".5"/><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy-R}" stroke="#66BB6A" stroke-width="1.2"/></g>
   <defs><linearGradient id="swg" x1="0" x2="1"><stop offset="0" stop-color="#66BB6A" stop-opacity=".6"/><stop offset="1" stop-color="#66BB6A" stop-opacity="0"/></linearGradient></defs>`;
  (cells||[]).slice(1,8).forEach(c=>{if(c.dist>range*1.05)return;const [x,y]=xy(c.dx,c.dy);svg+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${dz(c.dbz)}" fill-opacity=".7"/>`});
  if(main){const [x0,y0]=xy(main.dx,main.dy);
    if(ok(main.speed)&&ok(main.heading)&&main.speed>=3){let ex=main.dx+main.speed*.5*Math.sin(main.heading*Math.PI/180),ey=main.dy+main.speed*.5*Math.cos(main.heading*Math.PI/180);const len=Math.hypot(ex,ey);if(len>range){ex*=range/len;ey*=range/len}
      const [x1,y1]=xy(ex,ey);svg+=`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="#E8EAF0" stroke-dasharray="3 3" stroke-opacity=".7"/><circle r="2.5" fill="#E8EAF0"><animateMotion dur="3s" repeatCount="indefinite" path="M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}"/></circle>`}
    svg+=`<circle cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" r="8" fill="${dz(main.dbz)}" stroke="#fff" stroke-width="1.2" data-tip="${ok(main.dbz)?Math.round(main.dbz)+' dBZ':''}"/>`}
  strikes.slice(0,80).forEach(s=>{if(s.dist>range*1.05)return;const [x,y]=xy(s.dx,s.dy);svg+=`<path class="bolt" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" d="M0.6 -4.5L-2.6 0.8H-0.4L-1.2 4.5L2.6 -1H0.4Z" fill="#FFE14D" stroke="#141821" stroke-width=".5"/>`});
  svg+=`<circle cx="${cx}" cy="${cy}" r="4.5" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="2.6" fill="#E53935"/><text x="6" y="182" font-size="10" fill="#BBC4D2">${range} km</text></svg>`;
  return `<div class="tile w2 storm" id="stTile"><div class="tileHead">${idot(dot,tip,'storms')}<span>${_t('Búrky v okolí')}</span></div><div class="stBody"><div>${big}${lines.map(l=>`<div class="ts">${l}</div>`).join('')}<div class="mutedSmall" style="margin-top:6px">${_t('Zdroj: LibreWXR')}</div></div>${svg}</div></div>`}

// ---------- FORECAST (ForecastScreen.kt) ----------
const FMODES=[
 {id:'Temp',label:_t('Teplota'),icon:c=>glyph('Temp',c,22)},{id:'Rain',label:_t('Zrážky'),icon:c=>glyph('Rain',c,22)},{id:'Wind',label:_t('Vietor'),icon:c=>glyph('Wind',c,22)},{id:'Cloud',label:_t('Oblačnosť'),icon:c=>glyph('Cloud',c,22)},
 {id:'Uv',label:'UV',icon:c=>glyph('Uv',c,22)},{id:'Humidity',label:_t('Vlhkosť'),icon:c=>glyph('Humidity',c,22)},{id:'Visibility',label:_t('Viditeľnosť'),icon:c=>glyph('Visibility',c,22)},{id:'Pressure',label:_t('Tlak vzduchu'),icon:c=>glyph('Pressure',c,22)}];
function fcAgg(d,m){const ix=d.idx,v=k=>vals(k,ix);switch(m){case'Cloud':return median(ix.filter(i=>V('is_day',i)===1).map(i=>V('cloud_cover',i)));case'Rain':return sum(v('precipitation'));case'Wind':return mx(v('wind_speed_10m'));case'Uv':return mx(v('uv_index'));
  case'Humidity':return mean(v('relative_humidity_2m'));case'Visibility':return mean(v('visibility'));case'Pressure':return mean(v('pressure_msl'));default:return mean(v('temperature_2m'))}}
function renderForecastView(){const days=daysOf(P.h.time,dayStart(S.now));if(!S.fday||!days.find(d=>d.start===S.fday))S.fday=days[0].start;const m=S.fmode;
  $('content').innerHTML=`<div class="toolbar">${modeBtns(FMODES,m,'fm')}<h2>${FMODES.find(x=>x.id===m).label}</h2></div><div class="fcGrid"><div class="dayList">${days.map(d=>fcCard(d,days,m)).join('')}</div><div class="card dayDetail" id="fcDetail"></div></div><div class="foot2">${_t('Rozsah podľa dostupnej teplotnej predpovede zvoleného modelu. Pomlčka znamená nedostupný údaj.')}</div>`;
  document.querySelectorAll('[data-fm]').forEach(b=>b.onclick=()=>{S.fmode=b.dataset.fm;renderForecastView()});
  document.querySelectorAll('[data-fd]').forEach(b=>b.onclick=()=>{S.fday=+b.dataset.fd;renderForecastView()});
  fcDetail(days)}
function fcCard(d,days,m){const ix=d.idx,a=fcAgg(d,m),dew=mean(vals('dew_point_2m',ix)),trend=mean(vals('pressure_trend',ix)),w=mx(vals('wind_speed_10m',ix)),g=mx(vals('wind_gusts_10m',ix));
  const noon=ix.reduce((b,i)=>Math.abs(hourOf(P.h.time[i])-12)<Math.abs(hourOf(P.h.time[b])-12)?i:b,ix[0]),partial=ix.length<24;
  // scale bar over all days (ForecastDayScale)
  const all=days.flatMap(x=>vals({Temp:'temperature_2m',Rain:'precipitation',Wind:'wind_speed_10m',Cloud:'cloud_cover',Uv:'uv_index',Humidity:'relative_humidity_2m',Visibility:'visibility',Pressure:'pressure_msl'}[m],x.idx)).filter(ok);
  const lo=['Temp','Pressure'].includes(m)?Math.min(...all):0,hi=m==='Wind'?Math.max(...days.flatMap(x=>vals('wind_gusts_10m',x.idx).concat(vals('wind_speed_10m',x.idx))).filter(ok)):m==='Rain'?Math.max(1,...days.map(x=>sum(vals('precipitation',x.idx)))):['Cloud','Humidity'].includes(m)?100:m==='Uv'?11:Math.max(...all),sp=Math.max(1e-6,hi-lo),ext=x=>Math.max(0,Math.min(1,(x-lo)/sp))*100;
  const tintF={Temp:tempDotColor(a),Rain:C.blue,Wind:fw(a),Cloud:'#8294AD',Uv:uvColor(a),Humidity:(humidityBand(a,dew)||{c:C.muted}).c,Visibility:(visibilityBand(a)||{c:C.muted}).c,Pressure:'#BA9EDB'}[m];
  let scale;if(m==='Temp'){const tl=mn(vals('temperature_2m',ix)),th=mx(vals('temperature_2m',ix));scale=`<i style="left:${ext(tl)}%;width:${Math.max(3,ext(th)-ext(tl))}%;background:linear-gradient(90deg,${tempDotColor(tl)},${tempDotColor(th)})"></i>`}
  else if(m==='Wind'){scale=`<i style="left:0;width:${ext(Math.max(w,g))}%;background:${fw(g)}"></i><i class="sq" style="left:0;width:${ext(w)}%;background:${fw(w)}"></i>${g>w?`<b style="left:${ext(w)}%"></b>`:''}`}
  else scale=ok(a)&&a>lo?`<i style="left:0;width:${Math.max(3,ext(a))}%;background:${tintF}"></i>`:'';
  let top,bottom,gr;const val=(s,u,c)=>`<div class="fv" style="color:${c}"><b>${s}</b>${u?` ${u}`:''}</div>`;
  switch(m){case'Temp':top=`<div class="fv"><b style="color:${tempDotColor(mx(vals('temperature_2m',ix)))};font-size:28px">${deg(mx(vals('temperature_2m',ix)))}</b><span style="font-size:19px"> / ${deg(mn(vals('temperature_2m',ix)))}</span></div>`;
      const fd=ix.filter(i=>V('is_day',i)===1).map(i=>V('apparent_temperature',i)),fn=ix.filter(i=>V('is_day',i)!==1).map(i=>V('apparent_temperature',i));bottom=`${_t('pocitovo')} ${deg(mx(fd))} / ${deg(mn(fn))}`;gr=glyph('Temp',tempDotColor(mx(vals('temperature_2m',ix))),44);break;
    case'Rain':{const sn=sum(vals('snowfall',ix)),pp=mx(vals('precipitation_probability',ix)),wet=sum(vals('rain',ix))+sum(vals('showers',ix))>0;top=val(fR(a),uR(),C.blue);bottom=`${glyph('Umbrella',probColor(pp),16)} <span style="color:${C.text}">${num(pp)} %${sn>0?_t(' · sneh ')+fS(sn)+' '+uS():''}</span>`;
      gr=sn>0&&wet?`<span class="duo">${fillGraphic('Rain',Math.sqrt(Math.min(1,a/20)),C.blue,30)}${glyph('Snow','#E8EAF0',26)}</span>`:sn>0?glyph('Snow','#E8EAF0',40):fillGraphic('Rain',Math.sqrt(Math.min(1,a/20)),C.blue);break}
    case'Wind':{const wi=ix.reduce((b,i)=>V('wind_speed_10m',i)>V('wind_speed_10m',b)?i:b,ix[0]);top=val(fW(a),uW(),fw(a));bottom=`<span style="color:${fw(g)}">${_t('Nárazy')} ${fW(g)} ${uW()}</span>`;gr=arrow(V('wind_direction_10m',wi),fw(w),40);break}
    case'Cloud':top=val(num(a),'%',C.text);bottom=`<span style="color:${C.text}">${cloudName(a)}</span>`;gr=fillGraphic('Cloud',a/100,'#8294AD');break;
    case'Uv':top=val(num(a),'',uvColor(a));bottom=`<span style="color:${uvColor(a)}">${uvLabel(a)}</span>`;gr=glyph('Uv',uvColor(a),40);break;
    case'Humidity':{const hb=humidityBand(a,dew);top=`<div class="fv" style="color:${tintF}"><b>${num(a)}</b> % <small class="dew">${_t('Rosný bod')} ${deg(dew)}</small></div>`;bottom=`<span style="color:${tintF}">${hb?hb.n:_t('Údaj nedostupný')}</span>`;gr=fillGraphic('Rain',a/100,tintF,40,'%');break}
    case'Visibility':{const vb=visibilityBand(a);top=val(num(a/1000,1),'km',tintF);bottom=`<span style="color:${tintF}">${vb?vb.n:'—'}</span>`;gr=glyph('EyeTile',tintF,44,{muted:'#BBC4D2'});break}
    case'Pressure':{const pb=pressureBand(trend);top=val(fP(a),uP(),'#BA9EDB');bottom=`<span style="color:${pb.c}">${pb.n}</span>`;gr=glyph('Trend',pb.c,44,{muted:'#8C9BB2',turn:Math.max(-60,Math.min(60,-trend/3*60))});break}}
  return `<button class="card fcard${d.start===S.fday?' on':''}" data-fd="${d.start}"><div class="fcTitle"><span><b>${dayName(d.start+43200,S.now)}</b> <small>· ${dmy(d.start+43200)}</small></span>${partial?_t('<span class="inc" data-tip="Neúplné údaje">•</span>'):''}${sym(V('weather_code',noon),24)}<svg width="20" height="20" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" stroke="${C.blue}" stroke-width="2" fill="none" stroke-linecap="round"/></svg></div>
   <div class="fcBody"><div class="fcText">${top}<div class="fscale">${scale}</div><div class="fb">${bottom}</div></div><div class="fcG">${gr}</div></div></button>`}
function fcDetail(days){const k=days.findIndex(d=>d.start===S.fday),d=days[k],h=P.h,u=(v,dc)=>num(v,dc);
  const F=(key,dec,unit,cv=v=>v)=>(i,ch)=>ok(V(key,i))?u(cv(V(key,i)),dec)+(ch&&unit?' '+unit:''):null;
  const pc=i=>precipType(h.rain[i],h.showers[i],h.snowfall[i])||C.blue;
  const rows=[
   {icon:c=>glyph('Temp',c,22),label:_t('Teplota · ')+uT(),vals:h.temperature_2m.map(cT),color:i=>tempDotColor(h.temperature_2m[i]),fmt:F('temperature_2m',0,uT(),cT),minSpan:cTd(4)},
   {icon:c=>glyph(d.idx.some(i=>h.snowfall[i]>0)?'Snow':'Rain',c,22),label:_t('Zrážky · ')+uR()+_t(' (vodný ekvivalent). Sneh pri kurzore · ')+uS()+'.',kind:'bar',zero:true,vals:h.precipitation.map(cR),color:pc,fmt:(i,ch)=>{if(!ch)return fR(h.precipitation[i]);const sn=h.snowfall[i],wet=(h.rain[i]||0)+(h.showers[i]||0);return sn>0&&wet>0?fR(wet)+' '+uR()+_t(' · sneh ')+fS(sn)+' '+uS():sn>0?fS(sn)+' '+uS():fR(h.precipitation[i])+' '+uR()}},
   {icon:c=>glyph('Umbrella',c,22),label:_t('Pravdepodobnosť zrážok · %'),zero:true,max:100,vals:h.precipitation_probability,color:()=>C.blue,fmt:F('precipitation_probability',0,'%')},
   {icon:c=>glyph('Wind',c,22),label:_t('Vietor · ')+uW(),zero:true,vals:h.wind_speed_10m.map(cW),color:i=>fw(h.wind_speed_10m[i]),fmt:F('wind_speed_10m',dW(),uW(),cW)},
   {icon:c=>glyph('Gust',c,22),label:_t('Nárazový vietor · ')+uW(),zero:true,vals:h.wind_gusts_10m.map(cW),color:i=>fw(h.wind_gusts_10m[i]),fmt:F('wind_gusts_10m',dW(),uW(),cW)},
   {icon:c=>arrow(225,c,22),label:_t('Smer vetra · šípka ukazuje, kam vietor fúka'),kind:'dir',vals:h.wind_direction_10m,color:()=>C.green,fmt:(i,ch)=>ok(h.wind_direction_10m[i])?(ch?Math.round(h.wind_direction_10m[i])+'° '+cardinal(h.wind_direction_10m[i]):''):null},
   {icon:c=>glyph('Cloud',c,22),label:_t('Oblačnosť · %'),zero:true,max:100,vals:h.cloud_cover,color:()=>'#8294AD',fmt:F('cloud_cover',0,'%')},
   {icon:c=>glyph('Uv',c,22),label:_t('UV index'),zero:true,vals:h.uv_index,color:i=>uvColor(h.uv_index[i]),fmt:F('uv_index',0,'')},
   {icon:c=>glyph('Humidity',c,22),label:_t('Vlhkosť · %'),zero:true,max:100,vals:h.relative_humidity_2m,color:i=>(humidityBand(h.relative_humidity_2m[i],h.dew_point_2m[i])||{c:C.muted}).c,fmt:F('relative_humidity_2m',0,'%')},
   {icon:c=>glyph('Dew',c,22),label:_t('Rosný bod · ')+uT(),vals:h.dew_point_2m.map(cT),color:i=>tempDotColor(h.dew_point_2m[i]),fmt:F('dew_point_2m',0,uT(),cT),minSpan:cTd(4)},
   {icon:c=>glyph('Visibility',c,22),label:_t('Viditeľnosť · km'),vals:h.visibility.map(v=>ok(v)?v/1000:v),zero:true,color:i=>(visibilityBand(h.visibility[i])||{c:C.muted}).c,fmt:(i,ch)=>ok(h.visibility[i])?u(h.visibility[i]/1000,1)+(ch?' km':''):null},
   {icon:c=>glyph('Pressure',c,22),label:_t('Tlak vzduchu · ')+uP(),vals:h.pressure_msl.map(cP),color:()=>'#BA9EDB',fmt:F('pressure_msl',dP(),uP(),cP),noLabels:true}];
  $('fcDetail').innerHTML=`<div class="ddHead"><button class="iconBtn" id="ddPrev" ${k?'':'disabled'} aria-label="${_t('Predchádzajúci deň')}">${nav('Back',20)}</button><span><b>${dayName(d.start+43200,S.now)}</b> <small>· ${dmy(d.start+43200)}</small></span><button class="iconBtn flip" id="ddNext" ${k<days.length-1?'':'disabled'} aria-label="${_t('Nasledujúci deň')}">${nav('Back',20)}</button><span class="mutedSmall grow">${_t('Prejdi myšou nad graf pre hodnoty · ikona riadku ukáže názov a jednotku')}</span></div><div id="mg"></div>`;
  $('ddPrev').onclick=()=>{S.fday=days[k-1].start;renderForecastView()};$('ddNext').onclick=()=>{S.fday=days[k+1].start;renderForecastView()};
  meteogram($('mg'),{times:h.time,day:d,now:S.now,rows,symbols:h.weather_code,isDay:i=>h.is_day[i]===1,rowH:46})}

// ---------- CHARTS (LongForecastScreen.kt) ----------
const LM={Temp:[_t('Teplota'),'temperature_2m','temp','°C','#EF5350'],Feels:[_t('Pocitová'),'apparent_temperature','temp','°C','#FF8A80'],Rain:[_t('Zrážky'),'precipitation','rain','mm',C.blue],Prob:[_t('Pravdepodobnosť'),'precipitation_probability','percent','%','#9EA7B5'],
  Wind:[_t('Vietor'),'wind_speed_10m','wind','km/h','#66D17A'],Gust:[_t('Nárazy'),'wind_gusts_10m','wind','km/h','#268341'],Cloud:[_t('Oblačnosť'),'cloud_cover','percent','%','#8294AD'],Uv:['UV','uv_index','uv','UV',null],
  Humidity:[_t('Vlhkosť'),'relative_humidity_2m','percent','%',C.blue],Dew:[_t('Rosný bod'),'dew_point_2m','temp','°C','#B8D957'],Visibility:[_t('Viditeľnosť'),'visibility','visibility','km','#FF9800'],Pressure:[_t('Tlak vzduchu'),'pressure_msl','pressure','hPa','#BA9EDB']};
const SERIES={Temp:['Temp','Feels'],Rain:['Rain','Prob'],Wind:['Wind','Gust'],Cloud:['Cloud'],Uv:['Uv'],Humidity:['Humidity','Dew'],Visibility:['Visibility'],Pressure:['Pressure']};
const LTIP={Temp:_t('Teplota vzduchu vo výške 2 m.'),Feels:_t('Pocitová teplota so zohľadnením vetra a vlhkosti.'),Rain:_t('Hodinový úhrn zrážok vrátane snehu (vodný ekvivalent).'),Prob:_t('Pravdepodobnosť zrážok v danej hodine.'),Wind:_t('Priemerná rýchlosť vetra vo výške 10 m.'),Gust:_t('Najsilnejšie nárazy vetra v hodine.'),Cloud:_t('Celková oblačnosť.'),Uv:_t('UV index podľa stupnice WHO.'),Humidity:_t('Relatívna vlhkosť vzduchu.'),Dew:_t('Rosný bod.'),Visibility:_t('Horizontálna viditeľnosť.'),Pressure:_t('Tlak vzduchu prepočítaný na hladinu mora.')};
function ensNote(){const src=curSources(),m=resolveEnsemble(src.weatherModel,src.ensembleModel);
  let t=_t('Ensemble: ')+eLabel(m)+' ('+m+') · '+(src.ensembleModel==='auto'?_t('automatický výber podľa rodiny predpovedného modelu'):_t('výber lokality'))+` · P${envLo()}–P${envHi()}.`;
  if(P&&P.ensM===null)t+=' '+_t('Ensemble pre túto lokalitu nie je dostupný.');
  else if(P&&P.ensM){const nm=k=>(Object.values(LM).find(x=>x[1]===k)||[k])[0],miss=ENSK.split(',').filter(k=>!P.ensM.v[k]&&!(P.ensFailed||[]).includes(k));
    if(miss.length)t+=' '+_t('Bez dostatočných členov: ')+miss.map(nm).join(', ')+'.';
    if(P.ensFailed&&P.ensFailed.length)t+=' '+_t('Požiadavka zlyhala alebo ju API odmietlo: ')+P.ensFailed.map(nm).join(', ')+'.'}
  return t}
function metricCfg(id){const [label,key,axis,unit0,col]=LM[id],h=P.h,ens=S.band&&ensBands(P)&&P.ens[key];const conv={visibility:v=>ok(v)?v/1000:v,temp:cT,wind:cW,rain:cR,pressure:cP}[axis]||(v=>v);
  const unit={temp:uT(),wind:uW(),rain:uR(),pressure:uP()}[axis]||unit0;
  let vs=h[key].map(conv),band=null;if(ens){const idxMap=new Map(P.ens.time.map((t,i)=>[t,i]));const g=(arr,i)=>{const j=idxMap.get(h.time[i]);return j==null?null:conv(arr[j])};
    if(id!=='Prob'){band=[h.time.map((_,i)=>g(ens[0],i)),h.time.map((_,i)=>g(ens[2],i))];if(id!=='Rain'&&id!=='Uv')vs=h.time.map((_,i)=>{const v=g(ens[1],i);return ok(v)?v:null})}}
  return{id,label,vals:vs,axis,unit,dec:axis==='rain'?dR():axis==='visibility'?1:axis==='wind'?dW():axis==='pressure'?dP():0,color:col||(v=>uvColor(v)),kind:id==='Rain'||id==='Uv'?'bar':'line',dash:id==='Prob',band,
    barColor:id==='Rain'?(i=>{const sn=h.snowfall[i]>0,r=h.rain[i]>0||h.showers[i]>0;return sn&&r?'#BA68C8':sn?'#FFFFFF':C.blue}):id==='Uv'?(i=>uvColor(h.uv_index[i])):null}}
const AXES={rain:{zero:true},wind:{zero:true},percent:{zero:true,pct:true},uv:{zero:true},visibility:{zero:true}};
function renderCharts(){const graphs=[...['Temp','Rain','Wind','Cloud','Uv','Humidity','Visibility','Pressure'].filter(m=>S.enabled.has(m)).map(m=>({id:m,title:LM[m][0],metrics:SERIES[m]})),...S.custom.filter(g=>g.visible!==false).map(g=>({id:'c'+g.id,title:g.title,metrics:g.metrics,custom:true}))];
  const G=cursorGroup('charts');
  $('content').innerHTML=`<div class="toolbar">${modeBtns(FMODES.map(m=>({...m})),null,'cm').replace(/class="mode"/g,'class="mode"')}<button class="pill" id="customBtn">${nav('Settings',18)} ${_t('Vlastné')} (${S.custom.length}/3)</button><span class="grow"></span><span class="mutedSmall">${_t('Obálka')}</span>${segs([['0',_t('Vypnutá')],['1',_t('Zapnutá')]],S.band?'1':'0','bd')}${nowBtn('chNow',G.pin==null)}</div>
   <div class="chartGrid">${graphs.map(g=>`<div class="card chart"><div class="chHead"><b>${esc(g.title)}${S.band&&g.metrics.some(m=>m!=='Prob')?_t(' <small class="mutedSmall">· medián ensemble</small>'):''}</b><div class="legend" id="lg_${g.id}"></div></div><div class="chBox" id="ch_${g.id}"></div>${info(g.metrics.map(m=>LTIP[m]).join(' ')+(S.band?envText(_t(' Zobrazený je medián ensemble (P50), pásmo P10–P90.')):''),'chart_'+g.id)}</div>`).join('')}</div>
   <div class="foot2">${_t('Rozsah: všetky dostupné dni modelu')} (${daysOf(P.h.time,dayStart(S.now)).length} ${_t('dní). Prejdi myšou nad graf pre hodnoty vo všetkých grafoch naraz; kliknutím kurzor ukotvíš, tlačidlo Teraz ho presunie na aktuálny čas.')}${S.band?' '+ensNote():''}</div>`;
  FMODES.forEach(m=>{const b=document.querySelector(`[data-cm="${m.id}"]`);if(!b)return;const on=S.enabled.has(m.id);b.classList.toggle('on',on);b.innerHTML=m.icon(on?'#101F39':C.text);b.onclick=()=>{on?S.enabled.delete(m.id):S.enabled.add(m.id);saveUi();renderCharts()}});
  document.querySelectorAll('[data-bd]').forEach(b=>b.onclick=async()=>{S.band=b.dataset.bd==='1';if(S.band){b.textContent=_t('Načítavam…');await loadEnsemble(P)}renderCharts()});
  $('chNow').onclick=()=>{const g=cursorGroup('charts');setCursor('charts',g.pin==null?S.now:null,'pin');$('chNow').classList.toggle('dim',g.pin==null)};
  $('customBtn').onclick=()=>customDialog();
  const start=dayStart(P.h.time.find(t=>t>=dayStart(S.now))),end=P.h.time[P.h.time.length-1]+3600;
  graphs.forEach(g=>{HELP['chart_'+g.id]=()=>[g.title,g.metrics.map(m=>hrow(typeof LM[m][4]==='string'?LM[m][4]:uvColor(5),LM[m][0]+' · '+LM[m][3],LTIP[m])).join('')+(g.metrics.includes('Rain')?hrow(C.blue,_t('Stĺpec dážď'))+hrow('#FFFFFF',_t('Stĺpec sneh'))+hrow('#BA68C8',_t('Dážď so snehom'),_t('Zmiešané zrážky.')):'')+
    htext(S.band?envText(_t('Obálka je zapnutá. Čiara ukazuje stredný scenár, medián (P50): polovica výpočtov ensemble vychádza vyššie a polovica nižšie. Pásmo okolo čiary siaha od P10 po P90; čím je širšie, tým je predpoveď neistejšia. Pravdepodobnosť zrážok zostáva predpoveďou modelu.')):_t('Obálka je vypnutá. Čiara ukazuje predpoveď zvoleného modelu. Po zapnutí obálky uvidíš stredný scenár z mnohých výpočtov ensemble a to, aká istá predpoveď je.'))+
    htext(_t('Ovládanie: prejdi myšou nad graf pre odčítanie hodnôt, kliknutím kurzor ukotvíš. Ak je v grafe viac premenných, kliknutím na legendu ich skryješ alebo zobrazíš.'))];
    timeChart($('ch_'+g.id),{title:g.title,times:P.h.time,start,end,now:S.now,metrics:g.metrics.map(metricCfg),axes:AXES,isDay:i=>P.h.is_day[i]===1,windDir:g.metrics.some(m=>LM[m][2]==='wind')?P.h.wind_direction_10m:null,group:'charts',legendEl:$('lg_'+g.id),onPin:()=>$('chNow').classList.toggle('dim',cursorGroup('charts').pin==null)})})}
// Custom charts (LongCustomGraphs.kt): up to three, each with 1–4 quantities; used by the Charts and Sea screens.
function customDialog(o=null){o=o||{list:S.custom,cat:Object.fromEntries(Object.entries(LM).map(([k,v])=>[k,[v[0],typeof v[4]==='string'?v[4]:uvColor(5)]])),title:_t('Vlastné grafy'),intro:_t('Najviac 3 grafy, každý s 1 až 4 premennými. Prepínač určuje zobrazenie grafu.'),edit:_t('Upraviť vlastný graf'),def:_t('Môj graf'),first:'Temp',rerender:renderCharts};
  const L=o.list,save=()=>{saveUi();o.rerender()};
  const list=()=>L.map((g,k)=>`<div class="cg"><div class="cgTop"><b>${esc(g.title)}</b><label class="sw"><input type="checkbox" data-vis="${k}" ${g.visible!==false?'checked':''}><span></span></label></div><div class="mutedSmall">${g.metrics.map(m=>o.cat[m][0]).join(' · ')}</div><div><button class="link" data-ed="${k}">${_t('Upraviť')}</button><button class="link" data-del="${k}">${_t('Odstrániť')}</button></div></div>`).join('');
  const main=()=>{$('helpTitle').textContent=o.title;$('helpBody').innerHTML=htext(o.intro)+list()+`<button class="pill" id="cgAdd" ${L.length>=3?'disabled':''}>${nav('Plus',18)} ${_t('Pridať graf')}</button>`;
    document.querySelectorAll('#helpBody [data-vis]').forEach(c=>c.onchange=()=>{L[+c.dataset.vis].visible=c.checked;save()});
    document.querySelectorAll('#helpBody [data-del]').forEach(b=>b.onclick=()=>{if(!confirm(_t('Odstrániť graf?')+' '+L[+b.dataset.del].title))return;L.splice(+b.dataset.del,1);save();main()});
    document.querySelectorAll('#helpBody [data-ed]').forEach(b=>b.onclick=()=>edit(+b.dataset.ed));const add=$('cgAdd');if(add)add.onclick=()=>edit(-1)};
  const edit=k=>{const g=k<0?{id:Date.now().toString(36),title:o.def,metrics:[o.first],visible:true}:{...L[k],metrics:[...L[k].metrics]};
    $('helpTitle').textContent=o.edit;$('helpBody').innerHTML=`<label class="fld"><span>${_t('Názov grafu')}</span><input id="cgName" maxlength="40" value="${esc(g.title)}"></label><div class="cgList">${Object.keys(o.cat).map(m=>`<label class="chk"><input type="checkbox" value="${m}" ${g.metrics.includes(m)?'checked':''}><i style="background:${o.cat[m][1]}"></i>${o.cat[m][0]}</label>`).join('')}</div><div class="mutedSmall" id="cgMsg">${_t('Vyber 1 až 4 premenné.')}</div><div class="dlgBtns"><button class="link" id="cgCancel">${_t('Zrušiť')}</button><button class="pill" id="cgSave">${_t('Uložiť')}</button></div>`;
    $('cgCancel').onclick=main;$('cgSave').onclick=()=>{const ms=[...document.querySelectorAll('.cgList input:checked')].map(c=>c.value),t=$('cgName').value.trim();if(!t||ms.length<1||ms.length>4){$('cgMsg').style.color='#FFB74D';return}
      g.title=t.slice(0,40);g.metrics=Object.keys(o.cat).filter(m=>ms.includes(m));if(k<0)L.push(g);else L[k]=g;save();main()}};
  main();$('help').showModal()}

// ---------- MAPS (LibreWXR only) ----------
let map,frames=[],fi=0,layers={},playing=false,timer;
function renderMaps(){map=null;layers={};$('content').innerHTML=`<div class="mapGrid"><div class="card mapCard"><div id="map"></div><div class="timeline"><button class="playBtn" id="play" aria-label="${_t('Prehrať')}">▶</button><input type="range" id="tl" min="0" max="0" value="0" aria-label="${_t('Čas snímky')}"><b id="tlLabel">${_t('Načítavam…')}</b></div></div>
 <div class="mapSide"><div class="card"><div class="cardHead"><span>${_t('Vrstva')}</span></div><div class="ts">${_t('Radar a nowcast · −2 h až +60 min')}</div></div>
 <div class="card"><div class="cardHead"><span>${_t('Legenda · odrazivosť')}</span></div><div class="dbz"></div><div class="dbzAx"><span>10</span><span>30</span><span>50</span><span>70 dBZ</span></div><div class="ts">${_t('Odrazivosť, nie úhrn v mm. Nowcast je odhad pohybu ech.')}</div>
 <div class="ts" style="margin-top:8px">${_t('Krytie vrstvy')}</div><input type="range" id="op" min="20" max="100" value="80"></div><div class="mutedSmall">${_t('Mapy: Weather data via LibreWXR (librewxr.net) · podklad © OpenStreetMap')}</div></div></div>`;
 setTimeout(initMap,30)}
function initMap(){if(!window.L){$('map').innerHTML=_t('<div class="empty">Mapovú knižnicu sa nepodarilo načítať.</div>');return}
 map=L.map('map',{center:[P.lat,P.lon],zoom:7,minZoom:4,maxZoom:10});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:10,attribution:'© OpenStreetMap'}).addTo(map);L.control.scale({imperial:false}).addTo(map);
 L.circleMarker([P.lat,P.lon],{radius:6,color:'#fff',weight:2,fillColor:'#E53935',fillOpacity:1}).addTo(map);
 const use=(past,now)=>{frames=past.map(f=>({...f,fc:false})).concat(now.map(f=>({...f,fc:true})));$('tl').max=frames.length-1;fi=past.length-1;$('tl').value=fi;show(fi)};
 fetch('https://api.librewxr.net/public/weather-maps.json').then(r=>r.json()).then(j=>use(j.radar.past,j.radar.nowcast||[])).catch(()=>{$('tlLabel').textContent=_t('LibreWXR je nedostupné')});
 $('tl').oninput=e=>{stop();show(+e.target.value)};$('op').oninput=e=>Object.values(layers).forEach(l=>l.setOpacity(e.target.value/100));
 $('play').onclick=()=>{if(playing)stop();else{playing=true;$('play').textContent='❚❚';timer=setInterval(()=>show((fi+1)%frames.length),600)}}}
function stop(){playing=false;clearInterval(timer);if($('play'))$('play').textContent='▶'}
function show(i){fi=i;const f=frames[i];if(!f||!map)return;if(!layers[i])layers[i]=L.tileLayer('https://api.librewxr.net'+f.path+'/256/{z}/{x}/{y}/7/1_0.png',{opacity:0,maxZoom:10,attribution:'LibreWXR'}).addTo(map);
 Object.entries(layers).forEach(([k,l])=>l.setOpacity(+k===i?$('op').value/100:0));$('tl').value=i;const m=Math.round((f.time*1000-Date.now())/60000);
 $('tlLabel').innerHTML=(Math.abs(m)<6?_t('Teraz'):(m<0?'−':'+')+Math.abs(m)+_t(' min'))+' · '+new Date(f.time*1000).toLocaleTimeString('sk-SK',{hour:'2-digit',minute:'2-digit'})+(f.fc?' · <span style="color:#FFB74D">nowcast</span>':'')}

// ---------- ALERTS ----------
function renderAlerts(){const al=P.alerts||[],st=dayStart(S.now),en=st+4*86400,x=t=>Math.max(0,Math.min(100,(t-st)/(en-st)*100));const kinds=[...new Set(al.map(a=>a.hz))];
  const tl=`<div class="card"><div class="cardHead">${info(_t('Časová os výstrah'),'alerts')}<span>${_t('Aktuálne výstrahy')}</span><span class="grow"></span>${al.length?`<span class="cnt"><i style="background:${ALERT_C[al[0].lv]}"></i>×${al.length}</span>`:''}</div>
   ${al.length?`<div class="atl"><div class="atlNow" style="left:calc(36px + (100% - 36px) * ${x(S.now)/100})"><span>${_t('Teraz')} ${hhmm(S.now)}</span></div>${kinds.map(k=>`<div class="atlRow">${hazard(k,ALERT_C[al.find(a=>a.hz===k).lv],20)}<div class="atlTrack">${[1,2,3].map(d=>`<i class="dl" style="left:${d*25}%"></i>`).join('')}${al.filter(a=>a.hz===k).map(a=>`<b style="left:${x(a.start)}%;width:${Math.max(1.5,x(a.end)-x(a.start))}%;background:${ALERT_C[a.lv]}" data-tip="${esc(a.name+' · '+ALERT_N[a.lv]+' · '+dmy(a.start)+' '+hhmm(a.start)+' – '+dmy(a.end)+' '+hhmm(a.end))}"></b>`).join('')}</div></div>`).join('')}
   <div class="atlAx">${[0,1,2,3].map(d=>`<span style="left:${d*25+12.5}%">${dayName(st+d*86400+43200,S.now)} · ${dmy(st+d*86400+43200)}</span>`).join('')}</div></div>`:_t('<div class="empty small">Pre túto lokalitu nie sú aktívne výstrahy.</div>')}</div>`;
  const list=al.map(a=>{const [bg,bd]=ALERT_S[a.lv],c=ALERT_C[a.lv];return `<div class="acard" style="background:${bg};border-color:${bd}">${hazard(a.hz,c,26)}<div><b>${a.name}${a.official?'':_t(' <small class="est">odhad z predpovede</small>')}</b><div class="ts">${ALERT_N[a.lv].toUpperCase()} · ${dmy(a.start)} ${hhmm(a.start)} – ${dmy(a.end)} ${hhmm(a.end)}</div>${a.text?`<div class="ts">${esc(a.text)}</div>`:''}<div class="mutedSmall">${a.official?esc(a.src+' · '+a.area):_t('Lokálny odhad Perun Weather')}</div></div></div>`}).join('');
  $('content').innerHTML=`<div class="alertsGrid">${tl}<div><h3 class="secT">${_t('Prehľad výstrah')}</h3><div class="alist">${list||_t('<div class="mutedSmall">Žiadne výstrahy.</div>')}</div></div></div><div class="foot2">${_t('Oficiálne výstrahy: MeteoAlarm (Európa) alebo WMO cez KDE (inde). Odhady z predpovede počíta Perun Weather.')}</div>`}

// ---------- AIR QUALITY (AirQualityScreen.kt) ----------
const AMODES=[{id:'Index',label:_t('Index kvality ovzdušia'),sym:'AQI',key:'european_aqi',g:'AqIndex'},{id:'Pm25',label:_t('Jemné častice PM2.5'),sym:'PM2.5',key:'pm2_5',g:'AqPm25',unit:'µg/m³',lim:25},{id:'Pm10',label:_t('Prachové častice PM10'),sym:'PM10',key:'pm10',g:'AqPm10',unit:'µg/m³',lim:50},
 {id:'No2',label:_t('Oxid dusičitý NO₂'),sym:'NO₂',key:'nitrogen_dioxide',g:'AqNo2',unit:'µg/m³',lim:40},{id:'O3',label:_t('Ozón O₃'),sym:'O₃',key:'ozone',g:'AqO3',unit:'µg/m³',lim:120},{id:'So2',label:_t('Oxid siričitý SO₂'),sym:'SO₂',key:'sulphur_dioxide',g:'AqSo2',unit:'µg/m³',lim:100},
 {id:'Co',label:_t('Oxid uhoľnatý CO'),sym:'CO',key:'carbon_monoxide',g:'AqCo',unit:'µg/m³',lim:4000},{id:'Pollen',label:_t('Peľ'),sym:_t('Peľ'),g:'AqPollen'}].map(m=>({...m,icon:c=>glyph(m.g,c,22)}));
function renderAir(){if(!P.air){$('content').innerHTML=_t('<div class="empty">Údaje o ovzduší nie sú dostupné. To neznamená dobrú kvalitu ovzdušia.</div>');return}
  const A=P.air,AK=AQKEY(),days=daysOf(A.time,dayStart(S.now));if(!S.aday||!days.find(d=>d.start===S.aday))S.aday=days[0].start;const m=AMODES.find(x=>x.id===S.amode);
  const subKey=k=>AK+'_'+k,colAt=(k,i)=>{const s=A[subKey(k)];return s&&ok(s[i])?aqColor(s[i]):'#8294AD'};
  const card=d=>{let val,unit='',col,frac,label,gl;if(m.id==='Pollen'){const dom=POLLEN.map(p=>[p,mx(d.idx.map(i=>A[p[0]]?.[i]))]).filter(([,v])=>ok(v)&&v>0).sort((a,b)=>b[1]-a[1])[0];
      if(!dom){val='0';unit=_t('zŕn/m³');col=POLLEN_C[0];frac=0;label=_t('Žiadny peľ v dostupných údajoch')}else{const l=pollenLevel(dom[0],dom[1]);val=num(dom[1]);unit=_t('zŕn/m³');col=POLLEN_C[l];frac=dom[1]/dom[0][3];label=dom[0][1]+' · '+POLLEN_N[l]}gl=glyph(dom?dom[0][4]:'AqPollen',col,40)}
    else{const mk=m.id==='Index'?AK:m.key,vs=d.idx.map(i=>gasConv(mk,A[mk]?.[i])),pk=vs.reduce((b,v,j)=>ok(v)&&(b<0||v>vs[b])?j:b,-1);if(pk<0){val='—';col='#8294AD';frac=0;label=_t('Údaj nie je dostupný')}else{const v=vs[pk],hi=d.idx[pk];
      if(m.id==='Index'){col=aqColor(v);frac=v/(AQUS()?300:100);label=aqLabel(aqLevel(v))}else{col=colAt(m.key,hi);unit=gasUnit(m.key);const wk=mx(A[m.key].map(x=>gasConv(m.key,x)));frac=wk>0?v/wk:0;const s=A[subKey(m.key)];label=s&&ok(s[hi])?aqLabel(aqLevel(s[hi])):_t('Bez čiastkového indexu')}
      val=num(v,m.id==='Index'?0:gasDec(m.key,v))}gl=glyph(m.g,col,40)}
    const partial=d.idx.length<24;
    return `<button class="card fcard${d.start===S.aday?' on':''}" data-ad="${d.start}"><div class="fcTitle"><span><b>${dayName(d.start+43200,S.now)}</b> <small>· ${dmy(d.start+43200)}</small></span>${partial?_t('<span class="inc" data-tip="Neúplné údaje">•</span>'):''}<svg width="20" height="20" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" stroke="${C.blue}" stroke-width="2" fill="none" stroke-linecap="round"/></svg></div>
     <div class="fcBody"><div class="fcText"><div class="fv" style="color:${col}"><b>${val}</b> ${unit}</div><div class="fscale"><i style="left:0;width:${Math.max(0,Math.min(1,frac))*100}%;background:${col}"></i></div><div class="fb" style="color:${col}">${label}</div></div><div class="fcG">${gl}</div></div></button>`};
  $('content').innerHTML=`<div class="toolbar">${modeBtns(AMODES,m.id,'am')}<h2>${m.id==='Index'?m.label+' · '+(AQUS()?'US AQI':'EU AQI'):m.label}</h2></div><div class="fcGrid"><div class="dayList">${days.map(card).join('')}</div><div class="card dayDetail" id="aqDetail"></div></div><div class="foot2">${(AQUS()?_t('Ovzdušie: Open-Meteo, CAMS/Copernicus. Americký AQI; čiastkové indexy určujú farbu látok.'):_t('Ovzdušie: Open-Meteo, CAMS/Copernicus. Európsky AQI; čiastkové indexy určujú farbu látok.'))}</div>`;
  document.querySelectorAll('[data-am]').forEach(b=>b.onclick=()=>{S.amode=b.dataset.am;renderAir()});document.querySelectorAll('[data-ad]').forEach(b=>b.onclick=()=>{S.aday=+b.dataset.ad;renderAir()});
  const k=days.findIndex(d=>d.start===S.aday),d=days[k];
  const rows=m.id==='Pollen'?POLLEN.map(p=>({icon:c=>glyph(p[4],c,22),label:p[1]+_t(' · zŕn/m³'),zero:true,max:p[2]*2,vals:A[p[0]]||[],color:i=>{const l=pollenLevel(p,A[p[0]]?.[i]);return l<0?'#8294AD':POLLEN_C[l]},fmt:(i,ch)=>ok(A[p[0]]?.[i])?num(A[p[0]][i])+(ch?_t(' zŕn/m³'):''):null}))
    :[{icon:c=>glyph('AqIndex',c,22),label:AQUS()?_t('Americký AQI'):_t('Európsky AQI'),zero:true,max:AQUS()?150:60,vals:A[AK]||[],color:i=>aqColor(A[AK]?.[i]),fmt:(i,ch)=>ok(A[AK]?.[i])?num(A[AK][i]):null},
      ...AMODES.filter(x=>x.unit).map(x=>({icon:c=>glyph(x.g,c,22),label:x.sym+' · '+gasUnit(x.key),zero:true,max:gasConv(x.key,x.lim),vals:A[x.key].map(v=>gasConv(x.key,v)),color:i=>colAt(x.key,i),fmt:(i,ch)=>{const v=gasConv(x.key,A[x.key][i]);return ok(v)?num(v,gasDec(x.key,v))+(ch?' '+gasUnit(x.key):''):null}}))];
  $('aqDetail').innerHTML=`<div class="ddHead"><button class="iconBtn" id="adPrev" ${k?'':'disabled'}>${nav('Back',20)}</button><span><b>${dayName(d.start+43200,S.now)}</b> <small>· ${dmy(d.start+43200)}</small></span><button class="iconBtn flip" id="adNext" ${k<days.length-1?'':'disabled'}>${nav('Back',20)}</button><span class="mutedSmall grow">${_t('Farba riadku podľa čiastkového indexu látky')}</span></div><div id="aqMg"></div>`;
  $('adPrev').onclick=()=>{S.aday=days[k-1].start;renderAir()};$('adNext').onclick=()=>{S.aday=days[k+1].start;renderAir()};
  const hi=i=>{const j=hourIndex(P.h.time,A.time[i]);return P.h.is_day[j]===1};
  meteogram($('aqMg'),{times:A.time,day:d,now:S.now,rows,isDay:hi,rowH:50})}

// ---------- SUN AND MOON (SunMoonScreen.kt) ----------
function renderSky(){if(!S.skyDay)S.skyDay=dayStart(S.now);const d=S.skyDay,today=dayStart(S.now),a=skyDay(d),y=skyDay(d-86400),ref=d===today?S.now:d+43200,il=AS.illum(ref),wax=il.phase<.5;
  const md=t=>{const x=lt(t);return WD[x.getUTCDay()][0].toUpperCase()+WD[x.getUTCDay()].slice(1)+' '+x.getUTCDate()+(LANG==='en'?' ':'. ')+MO[x.getUTCMonth()]+' '+x.getUTCFullYear()};
  const dur=s=>s==null?'--':Math.floor(s/3600)+' h '+Math.round(s%3600/60)+_t(' min');const ch=a.len!=null&&y.len!=null?a.len-y.len:null;
  const chTxt=ch==null?'--':(ch<0?'−':'+')+Math.floor(Math.abs(ch)/60)+_t(' min ')+Math.round(Math.abs(ch)%60)+' s',chC=ch>0?'#66D17A':'#FF8F6B';
  const moonUp=a.moon.up&&a.moon.dn?(a.moon.dn>a.moon.up?a.moon.dn-a.moon.up:a.moon.dn+86400-a.moon.up):null;
  const row=(icon,txt,c=C.text,tip='')=>`<div class="skRow" ${tip?`data-tip="${esc(tip)}"`:''}>${icon}<span style="color:${c}">${txt}</span></div>`;
  $('content').innerHTML=`<div class="card chart sky"><div class="chHead"><b>${_t('Výška na oblohe')}</b><div class="legend"><span class="lg"><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke="#FFD166" stroke-width="2"/></svg><span style="color:#FFD166">${_t('Slnko')}</span></span><span class="lg"><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke="#C8CED8" stroke-width="2" stroke-dasharray="3 2"/></svg><span style="color:#C8CED8">${_t('Mesiac')}</span></span></div></div><div class="chBox" id="skyCh"></div>${info(_t('Výška Slnka a Mesiaca nad obzorom v stupňoch; 0° je obzor.'),'skyChart')}</div>
   <div class="skyNav"><div class="dateNav"><button class="iconBtn" id="skPrev">${nav('Back',22,C.blue)}</button><b>${md(d+43200)}</b><button class="iconBtn flip" id="skNext">${nav('Back',22,C.blue)}</button></div>${nowBtn('skNow',d!==today)}</div>
   <div class="skyCards"><div class="card"><div class="cardHead"><span>${_t('Slnko')} ${d===today?_t('dnes'):'· '+dmy(d+43200)}</span><span class="grow"></span>${info(_t('Východ, poludnie, západ, dĺžka dňa a jej zmena oproti predchádzajúcemu dňu.'),'sunDay')}</div>
     ${row(riseArrow(true),a.sun.up?hhmm(a.sun.up):'--',C.text,_t('Východ Slnka'))}${row(glyph('SkyNoon','#FFD166',22),hhmm(a.noon)+' <small class="mutedSmall">· '+num(a.nalt)+'°</small>',C.text,_t('Slnečné poludnie a výška Slnka'))}${row(riseArrow(false),a.sun.dn?hhmm(a.sun.dn):'--',C.text,_t('Západ Slnka'))}${row(glyph('SkyDayLength',C.muted,22),dur(a.len),C.text,_t('Dĺžka dňa'))}${row(glyph(ch>0?'SkyLonger':'SkyShorter',chC,22),chTxt,chC,_t('Zmena dĺžky dňa oproti včerajšku'))}</div>
    <div class="card"><div class="cardHead"><span>${_t('Mesiac')} ${d===today?_t('dnes'):'· '+dmy(d+43200)}</span><span class="grow"></span>${info(_t('Východ a západ Mesiaca, čas nad obzorom a osvetlená časť.'),'moon')}</div>
     ${row(riseArrow(true),a.moon.up?hhmm(a.moon.up):'--',C.text,_t('Východ Mesiaca'))}${row(glyph('SkyMoonUp',C.muted,22),dur(moonUp),C.text,_t('Čas nad obzorom'))}${row(riseArrow(false),a.moon.dn?hhmm(a.moon.dn):'--',C.text,_t('Západ Mesiaca'))}${row(moonDisc(il.frac,wax,24),Math.round(il.frac*100)+' % · '+moonPhaseName(il),C.text,_t('Osvetlená časť'))}${row(glyph(wax?'SkyLonger':'SkyShorter',wax?'#66D17A':'#FF8F6B',22),wax?_t('Dorastá'):_t('Cúva'),wax?'#66D17A':'#FF8F6B')}</div></div>
   <div class="foot2">${_t('Polohy Slnka a Mesiaca sa počítajú v aplikácii (miestny čas lokality).')}</div>`;
  HELP.skyChart=[_t('Výška na oblohe'),htext(_t('Výška Slnka (plná čiara) a Mesiaca (prerušovaná čiara) nad obzorom na 3 dni od zvoleného dňa. Nad 0° je teleso nad obzorom. Svetlé pásy sú deň.'))+hrow('#FFD166',_t('Slnko'))+hrow('#C8CED8',_t('Mesiac'))];
  HELP.sunDay=[_t('Slnko'),htext(_t('Východ a západ Slnka (horný okraj disku, s refrakciou), slnečné poludnie s najvyššou výškou Slnka, dĺžka dňa a jej zmena oproti predchádzajúcemu dňu.'))];
  $('skPrev').onclick=()=>{S.skyDay-=86400;renderSky()};$('skNext').onclick=()=>{S.skyDay+=86400;renderSky()};$('skNow').onclick=()=>{S.skyDay=today;renderSky()};
  const times=[];for(let t=d;t<=d+3*86400;t+=600)times.push(t);const sa=times.map(t=>AS.sunAlt(t,P.lat,P.lon)),ma=times.map(t=>AS.moonAlt(t,P.lat,P.lon));
  timeChart($('skyCh'),{title:_t('Výška na oblohe'),times,step:600,start:d,end:d+3*86400,now:S.now,group:'sky',height:300,zeroLine:true,badgeTime:false,
    metrics:[{id:'s',label:_t('Slnko'),vals:sa,color:'#FFD166',axis:'alt',unit:'°',dec:0,kind:'area'},{id:'m',label:_t('Mesiac'),vals:ma,color:'#C8CED8',axis:'alt',unit:'°',dec:0,dash:true}],
    axes:{alt:{fixed:[-90,90],fmt:v=>num(v)+'°'}},isDay:i=>sa[i]>-.833})}

// ---------- SEA (MarineScreen.kt and MarineOverview.kt, Android 1.5.0) ----------
// Charts like the Charts screen: one chart per selected quantity, up to three custom charts, the sea data switch and Now.
const SEA_RISE='#4FC3F7',SEA_FALL='#FFA45B';
const SM={Temperature:{key:'sea_surface_temperature',label:_t('Teplota mora'),color:'#FFB74D',g:'SeaTemp',tip:_t('Modelová teplota povrchovej vrstvy mora.')},
  Level:{key:'sea_level_height_msl',label:_t('Hladina mora'),color:'#BA9EDB',g:'SeaLevel',tip:_t('Modelová hladina voči strednej hladine mora (MSL).')},
  Waves:{key:'wave_height',label:_t('Výška vĺn'),color:SEA_RISE,g:'Wave',tip:_t('Významná výška vĺn; šípky ukazujú, kam sa vlny šíria.')},
  Period:{key:'wave_period',label:_t('Perióda vĺn'),color:'#66D17A',g:'SeaPeriod',tip:_t('Časový interval medzi vlnami v sekundách.')}};
const seaUnit=id=>id==='Temperature'?uT():id==='Period'?'s':'m';
const SEA_BANDS={
  Temperature:[[10,'#4FC3F7',_t('Studená'),_t('menej ako 10 °C')],[18,'#4D8D7C',_t('Chladná'),_t('10 – 18 °C')],[24,'#66D17A',_t('Príjemná'),_t('18 – 24 °C')],[28,'#FFB74D',_t('Teplá'),_t('24 – 28 °C')],[1e9,'#FF6B6B',_t('Veľmi teplá'),_t('28 °C a viac')]],
  Waves:[[.5,'#66D17A',_t('Pokojné'),_t('menej ako 0,5 m')],[1.25,'#B5D46A',_t('Mierne'),_t('0,5 – 1,25 m')],[2.5,'#FFD166',_t('Rozbúrené'),_t('1,25 – 2,5 m')],[4,'#FB8C00',_t('Silne rozbúrené'),_t('2,5 – 4 m')],[1e9,'#E53935',_t('Vysoké'),_t('4 m a viac')]],
  Period:[[6,'#8FD3F4',_t('Krátka'),_t('menej ako 6 s, vlny od miestneho vetra')],[10,'#4FC3F7',_t('Stredná'),_t('6 – 10 s, zmiešané vlnenie')],[1e9,'#7C6FCD',_t('Dlhá'),_t('10 s a viac, vlny z diaľky')]],
  Level:[[0,SEA_RISE,_t('Stúpa'),_t('hladina v ďalšej hodine stúpne')],[0,'#BA9EDB',_t('Stabilná'),_t('zmena do 1 cm voči strednej hladine mora')],[0,SEA_FALL,_t('Klesá'),_t('hladina v ďalšej hodine klesne')]]};
function seaBand(id,raw,next){if(!ok(raw))return null;if(id==='Level'){if(!ok(next))return null;return SEA_BANDS.Level[next-raw>.01?0:raw-next>.01?2:1]}return SEA_BANDS[id].find(b=>raw<b[0])}
const travel=from=>ok(from)&&from>=0&&from<=360?(from+180)%360:NaN; // waves: the direction they travel to
// sea level extremes (marineExtremes): a plateau within 1 cm counts as one point
function seaExtremes(v){const out=[];let i=1;while(i<v.length-1){const c=v[i];if(!ok(c)){i++;continue}let e=i;while(e+1<v.length&&ok(v[e+1])&&Math.abs(v[e+1]-c)<=.01)e++;
  const b=v[i-1],a=v[e+1];if(ok(b)&&ok(a)){const hi=c-b>.01&&c-a>.01,lo=b-c>.01&&a-c>.01;if(hi||lo)out.push([(i+e)>>1,hi])}i=e+1}return out}
Object.assign(HELP,Object.fromEntries(Object.keys(SM).map(id=>['sea'+id,()=>[SM[id].label,htext(SM[id].tip)+SEA_BANDS[id].map(b=>hrow(b[1],b[2],b[3])).join('')+htext(_t('Hodnoty sú modelované, nie merané. Nie sú určené na navigáciu ani na rozhodnutia o bezpečnosti.'))]])));
/** Sea tiles of the Now screen: only for a relevant sea point and while the current hour is in the data. */
function seaTiles(){const M=P.seaH;if(!M||!P.seaRelevant)return[];const i=M.time.findLastIndex(t=>t<=S.now);if(i<0||S.now-M.time[i]>=3600)return[];
  return Object.keys(SM).map(id=>{const m=SM[id],raw=M[m.key][i],next=M.time[i+1]-M.time[i]===3600?M[m.key][i+1]:NaN,band=seaBand(id,id==='Temperature'?P.seaC[i]:raw,id==='Temperature'?P.seaC[i+1]:next);
    const col=!ok(raw)?C.grey:id==='Level'?(band?band[1]:m.color):band?band[1]:C.grey,b=travel(M.wave_direction[i]);
    let subt;if(!ok(raw))subt=_t('Údaj nedostupný');else if(id==='Temperature'){const ds=M.time.map((t,k)=>dayStart(t)===dayStart(S.now)?M[m.key][k]:null).filter(ok);subt=ds.length?num(Math.min(...ds),1)+'–'+num(Math.max(...ds),1)+_t('° dnes'):''}
    else if(id==='Level')subt=_t('MSL · ')+(!ok(next)?_t('Trend nedostupný'):next-raw>.01?_t('Stúpa'):raw-next>.01?_t('Klesá'):_t('Stabilná'));else if(id==='Waves')subt=ok(b)?_t('Smer na ')+cardinal(b)+' · '+Math.round(b)%360+'°':_t('Smer nedostupný');else subt=_t('Modelová hodina');
    const g=id==='Temperature'?glyph('SeaTemp',col,44):id==='Level'?glyph(!ok(next)||!ok(raw)||Math.abs(next-raw)<=.01?'Wave':next>raw?'SeaLevel':'SeaLevelDown',col,44):id==='Waves'?(ok(b)?arrow(M.wave_direction[i],col,44):glyph('Wave',col,44)):glyph('SeaPeriod',col,44);
    return ['marine:'+m.key,tile({title:m.label,dot:col,tip:band?band[2]:_t('Údaj nedostupný'),help:'sea'+id,open:'sea:'+id,body:vu(num(raw,1),seaUnit(id))+sub(subt),g})]})}
function seaSave(){saveUi()}
function renderSea(){const M=P.seaH,G=cursorGroup('sea'),on=!!APP.state.marine_enabled;
  const btns=Object.keys(SM).map(id=>`<button class="mode${S.seaShow.has(id)?' on':''}" data-sm="${id}" data-tip="${esc(SM[id].label)}" aria-label="${esc(SM[id].label)}">${glyph(SM[id].g,S.seaShow.has(id)?'#101F39':C.text,22)}</button>`).join('');
  let body='';
  if(!on)body=`<div class="empty">${_t('Zapni morské údaje pre zvolenú lokalitu. Pri vypnutí sa Marine API nenačítava.')}</div>`;
  else if(APP.payload&&APP.payload.marine_error&&!M)body=`<div class="empty">${_t('Načítanie zlyhalo: ')}${esc(APP.payload.marine_error)}</div>`;
  else if(!M||!P.seaRelevant)body=`<div class="empty">${_t('Pre túto lokalitu nie sú dostupné použiteľné morské údaje do 30 km. Vyber pobrežnú alebo morskú lokalitu.')}</div>`;
  const graphs=on&&M&&P.seaRelevant?[...Object.keys(SM).filter(id=>S.seaShow.has(id)).map(id=>({id,title:SM[id].label,metrics:[id]})),...S.seaCustom.filter(g=>g.visible!==false).map(g=>({id:'c'+g.id,title:g.title,metrics:g.metrics}))]:[];
  if(on&&M&&P.seaRelevant&&!graphs.length)body=`<div class="empty small">${_t('Vyber aspoň jeden graf.')}</div>`;
  $('content').innerHTML=`<div class="toolbar">${btns}<button class="pill" id="seaCustomBtn">${nav('Settings',18)} ${_t('Vlastné')} (${S.seaCustom.length}/3)</button><span class="grow"></span><span class="mutedSmall">${_t('Morské údaje')}</span>${segs([['0',_t('Vypnuté')],['1',_t('Zapnuté')]],on?'1':'0','sen')}${nowBtn('seaNow',G.pin==null)}</div>
   ${body}<div class="chartGrid">${graphs.map(g=>`<div class="card chart"><div class="chHead"><b>${esc(g.title)}</b><div class="legend" id="lg_s${g.id}"></div></div><div class="chBox" id="ch_s${g.id}"></div>${info(g.metrics.map(m=>SM[m].tip).join(' '),'seaChart_'+g.id)}</div>`).join('')}</div>
   <div class="foot2">${_t('More: Open-Meteo Marine (Copernicus Marine, MeteoFrance). Modelové hodnoty, nie merania; nie sú určené na navigáciu.')}${M&&ok(P.seaDist)?' '+_t('Morský bod modelu je vzdialený')+' '+num(P.seaDist,P.seaDist<10?1:0)+' km.':''}</div>`;
  document.querySelectorAll('[data-sm]').forEach(b=>b.onclick=()=>{const id=b.dataset.sm;S.seaShow.has(id)?S.seaShow.delete(id):S.seaShow.add(id);seaSave();renderSea()});
  document.querySelectorAll('[data-sen]').forEach(b=>b.onclick=()=>{const v=b.dataset.sen==='1';if(v===on)return;APP.state.marine_enabled=v;setSetting('marine_enabled',v?'true':'false');if(!v){P.seaH=null}renderSea()});
  $('seaNow').onclick=()=>{setCursor('sea',G.pin==null?S.now:null,'pin');$('seaNow').classList.toggle('dim',G.pin==null)};
  $('seaCustomBtn').onclick=()=>customDialog({list:S.seaCustom,cat:Object.fromEntries(Object.entries(SM).map(([k,v])=>[k,[v.label,v.color]])),title:_t('Vlastné morské grafy'),intro:_t('Najviac tri grafy, každý s jednou až štyrmi veličinami.'),edit:_t('Upraviť morský graf'),def:_t('Môj morský graf'),first:'Temperature',rerender:renderSea});
  if(!graphs.length)return;
  const start=dayStart(M.time.find(t=>t>=dayStart(S.now))??M.time[0]),end=M.time[M.time.length-1]+3600,ext=seaExtremes(M.sea_level_height_msl);
  graphs.forEach(g=>{const hasLevel=g.metrics.includes('Level');
    HELP['seaChart_'+g.id]=()=>[g.title,g.metrics.map(m=>hrow(SM[m].color,SM[m].label+' · '+seaUnit(m),SM[m].tip)).join('')+(hasLevel?`<div class="hrow"><svg width="12" height="12"><path d="M6 1l5 9H1z" fill="${SEA_RISE}"/></svg><div><b>${_t('Modelové maximum')}</b></div></div><div class="hrow"><svg width="12" height="12"><path d="M6 11L1 2h10z" fill="${SEA_FALL}"/></svg><div><b>${_t('Modelové minimum')}</b></div></div>`+htext(_t('Kliknutím na položku legendy ju v grafe skryješ alebo zobrazíš.')):'')+
      htext(_t('Hodnoty sú modelované, nie merané. Nie sú určené na navigáciu ani na rozhodnutia o bezpečnosti.'))+htext(_t('Prejdi myšou nad graf pre hodnoty vo všetkých grafoch naraz; kliknutím kurzor ukotvíš, tlačidlo Teraz ho presunie na aktuálny čas.'))];
    const metrics=g.metrics.map(id=>{const m=SM[id];return{id,label:m.label,vals:id==='Temperature'?M.sea_surface_temperature:M[m.key],color:m.color,axis:seaUnit(id),unit:seaUnit(id),dec:id==='Level'?2:1,
      marks:id==='Level'?ext.filter(([,hi])=>!(hi?S.seaHide.has('max'):S.seaHide.has('min'))):null}});
    const zeroAxes=Object.fromEntries([...new Set(metrics.map(m=>m.axis))].map(a=>[a,{zero:g.metrics.filter(id=>seaUnit(id)===a).every(id=>id==='Waves'||id==='Period')}]));
    const el=$('ch_s'+g.id);
    timeChart(el,{title:g.title,times:M.time,start,end,now:S.now,metrics,axes:zeroAxes,isDay:i=>{const j=hourIndex(P.h.time,M.time[i]);return P.h.is_day[j]===1},
      windDir:g.metrics.includes('Waves')?M.wave_direction:null,dirColor:SEA_FALL,group:'sea',legendEl:$('lg_s'+g.id),onPin:()=>$('seaNow').classList.toggle('dim',cursorGroup('sea').pin==null)});
    if(hasLevel){const lg=$('lg_s'+g.id);lg.insertAdjacentHTML('beforeend',[['max',SEA_RISE,'M5 1l4 7H1z',_t('Modelové maximum')],['min',SEA_FALL,'M5 8L1 1h8z',_t('Modelové minimum')]].map(([k,c,d,l])=>`<button class="lg${S.seaHide.has(k)?' off':''}" data-ex="${k}"><svg width="10" height="9"><path d="${d}" fill="${c}"/></svg><span style="color:${c}">${l}</span></button>`).join(''));
      lg.querySelectorAll('[data-ex]').forEach(b=>b.onclick=()=>{const k=b.dataset.ex;S.seaHide.has(k)?S.seaHide.delete(k):S.seaHide.add(k);seaSave();renderSea()})}})}

