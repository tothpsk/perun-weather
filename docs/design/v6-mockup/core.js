// Perun Weather 6 – desktop design mockup. Core: scales and colours of the Android app 1.5.0, glyphs, symbols,
// formatting, tooltips and help, data loading (Open-Meteo live, bundled snapshot as fallback).
'use strict';
const $=id=>document.getElementById(id);
const C={bg:'#323E4F',panel:'#202833',edge:'#4B586C',text:'#E8EAF0',muted:'#BBC4D2',blue:'#4FC3F7',grey:'#5B6577',badge:'#111A24',
  alt:'#2A3543',line:'#18212C',green:'#88DCA1',gold:'#FFD166'};
const NaNv=v=>v==null||!Number.isFinite(v);
const ok=v=>v!=null&&Number.isFinite(v);

// ---------- numbers ----------
const num=(v,d=0)=>{if(!ok(v))return'—';let s=Math.abs(v).toFixed(d);if(+s===0)return(0).toFixed(d).replace('.',',');return(v<0?'−':'')+s.replace('.',',')};
const deg=v=>num(v)+'°';

// ---------- semantic scales (OverviewArt.kt, ForecastScreen.kt) ----------
const rgb=(r,g,b)=>'#'+[r,g,b].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
function tempDotColor(t){if(!ok(t))return C.grey;const s=[[-40,110,30,160],[-25,70,60,200],[-10,60,140,220],[0,90,190,210],[10,110,190,110],[20,210,200,70],[28,235,150,50],[35,230,80,60],[45,170,30,60]];
  const c=Math.max(-40,Math.min(45,t));let lo=s[0],hi=s[s.length-1];for(let i=0;i<s.length-1;i++)if(c>=s[i][0]&&c<=s[i+1][0]){lo=s[i];hi=s[i+1];break}
  const f=(c-lo[0])/((hi[0]-lo[0])||1);return rgb(lo[1]+(hi[1]-lo[1])*f,lo[2]+(hi[2]-lo[2])*f,lo[3]+(hi[3]-lo[3])*f)}
const UVB=[[11,'#998CFF'],[10,'#B54CFF'],[9,'#FF0099'],[8,'#D8001D'],[7,'#E82C0E'],[6,'#F85900'],[5,'#F88700'],[4,'#F8B600'],[3,'#F7E400'],[2,'#A0CE00'],[0,'#4EB400']];
const uvColor=v=>!ok(v)||v<0?C.grey:UVB.find(b=>v>=b[0])[1];
const uvLabel=v=>!ok(v)?'Údaj nedostupný':v<3?'Nízka':v<6?'Mierna':v<8?'Vysoká':v<11?'Veľmi vysoká':'Extrémna';
const AQIB=[[20,'#50F0E6','Dobrá'],[40,'#50CCAA','Prijateľná'],[60,'#F0E641','Mierna'],[80,'#FF5050','Zlá'],[100,'#960032','Veľmi zlá'],[1e9,'#7D2181','Extrémne zlá']];
const aqiBand=v=>!ok(v)||v<0?null:AQIB.find(b=>v<=b[0]);
// Air quality screen uses its own six colours (AirQualityScreen.kt) with the European AQI bands.
const AQC=['#50D7B7','#9CCC65','#FFCA28','#FF8A65','#EF5350','#AB47BC'];
const aqLevel=v=>!ok(v)||v<0?-1:v<=20?0:v<=40?1:v<=60?2:v<=80?3:v<=100?4:5;
const aqColor=v=>{const l=aqLevel(v);return l<0?'#8294AD':AQC[l]};
const windAlert=k=>!ok(k)||k<50?null:k<62?'#FDD835':k<89?'#FB8C00':'#E53935';
const BFT_L=[0,1.1,5.8,12.2,19.8,28.8,38.9,50,61.9,74.9,88.2,102.6,117.7];
const BFT_C=['#6270B7','#39619F','#4994A9','#4D8D7C','#53A553','#359E35','#A69D50','#A0645C','#AF5088','#754A92','#45698D','#5B9098','#7D44A5'];
const BFT_N=['Bezvetrie','Vánok','Slabý vietor','Mierny vietor','Dosť čerstvý vietor','Čerstvý vietor','Silný vietor','Prudký vietor','Búrlivý vietor','Víchrica','Silná víchrica','Mohutná víchrica','Orkán'];
const bft=k=>{if(!ok(k)||k<0)return-1;let i=0;for(let j=0;j<BFT_L.length;j++)if(k>=BFT_L[j])i=j;return i};
const fw=k=>{const i=bft(k);return i<0?C.muted:BFT_C[i]};
function humidityBand(h,dew){if(!ok(h))return null;if(h<30)return{c:'#E6C27A',n:'Suchý vzduch'};if(!ok(dew))return null;if(dew>=21)return{c:'#FF6B6B',n:'Dusno'};if(dew>=16)return{c:'#FFB74D',n:'Vlhká'};return{c:'#66D17A',n:'Príjemná'}}
function pressureBand(d){if(!ok(d))return{c:C.grey,n:'Údaj nedostupný'};if(d>=3)return{c:'#1E6FD9',n:'Rýchlo stúpa'};if(d>=1)return{c:'#4FC3F7',n:'Stúpa'};if(d<=-3)return{c:'#FF6B6B',n:'Rýchlo klesá'};if(d<=-1)return{c:'#FFB74D',n:'Klesá'};return{c:'#66D17A',n:'Stabilný'}}
function visibilityBand(m){if(!ok(m))return null;const k=m/1000;if(k>=10)return{c:'#66D17A',n:'Dobrá'};if(k>=4)return{c:'#FFD166',n:'Znížená'};if(k>=1)return{c:'#FB8C00',n:'Zlá'};return{c:'#E53935',n:'Hmla'}}
const cloudName=x=>!ok(x)?'Údaj nedostupný':x<12.5?'Jasno':x<37.5?'Prevažne jasno':x<62.5?'Polooblačno':x<87.5?'Prevažne oblačno':'Zamračené';
const cloudGrey=x=>{if(!ok(x))return C.grey;const g=Math.max(0,Math.min(243,Math.round(190-x*.9)));return rgb(g,g,g)};
function precipType(r,s,sn){const wet=r>0||s>0;return wet&&sn>0?'#B388FF':sn>0?'#E8EAF0':r>0?C.blue:s>0?'#2196C9':null}
const precipName=(r,s,sn)=>{const wet=r>0||s>0;return wet&&sn>0?'Dážď so snehom':sn>0?'Sneh':r>0?'Dážď':s>0?'Prehánky':'Bez zrážok'};
function probColor(p){if(!ok(p))return C.grey;const v=Math.round(35+.65*p),ch=(a,b)=>Math.round(a+(b-a)*v/100);return rgb(ch(48,79),ch(56,195),ch(69,247))}
const POLLEN=[['alder_pollen','Jelša',50,200,'PlantAlder'],['birch_pollen','Breza',50,400,'PlantBirch'],['grass_pollen','Tráva',20,50,'PlantGrass'],['mugwort_pollen','Palina',20,50,'PlantMugwort'],['olive_pollen','Oliva',50,200,'PlantOlive'],['ragweed_pollen','Ambrózia',10,50,'PlantRagweed']];
const POLLEN_C=['#66D17A','#FFB74D','#FF6B6B'],POLLEN_N=['Nízka','Zvýšená','Vysoká'];
const pollenLevel=(p,v)=>!ok(v)?-1:v>=p[3]?2:v>=p[2]?1:0;
const ALERT_C={yellow:'#FDD835',orange:'#FB8C00',red:'#E53935'};
const ALERT_N={yellow:'Žltá',orange:'Oranžová',red:'Červená'};
const ALERT_S={yellow:['#302C25','#806C42'],orange:['#33271C','#A0622A'],red:['#341F22','#A8393D']};
const cardinal=d=>!ok(d)?'—':['S','SV','V','JV','J','JZ','Z','SZ'][Math.round(((d%360)+360)%360/45)%8];
const CODE=c=>c<0||!ok(c)?'Stav nie je dostupný':c==0?'Jasno':c<=2?'Polojasno':c==3?'Zamračené':c==45||c==48?'Hmla':c>=95?'Búrka':[71,73,75,77,85,86].includes(c)?'Sneženie':c>=80?'Prehánky':c>=61?'Dážď':c>=51?'Mrholenie':'Stav nie je dostupný';

// ---------- glyphs (PerunGlyphs.kt drawn as SVG) ----------
function glyph(name,color,size=24,o={}){const g=GL[name];if(!g)return'';const [k,layers]=g;const line=1.75*k;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="gl ${o.cls||''}" aria-hidden="true">${layers.map(l=>{const c=l.m?(o.muted||color):color;
    const tr=l.t&&o.turn?` transform="rotate(${o.turn} 12 12)"`:'';
    return l.f?`<path d="${l.d}" fill="${c}"${tr}/>`:`<path d="${l.d}" fill="none" stroke="${c}" stroke-width="${line*(l.w||1)}" stroke-linecap="round" stroke-linejoin="round"${tr}/>`}).join('')}</svg>`}
const hazard=(name,color,size=22)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${HZ[name]||HZ.Generic}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const nav=(name,size=24,color='currentColor')=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${NAV[name]}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// Wind arrow (TkDirectionArrow): points where the wind blows to; north is up.
function arrow(dir,color,size=40){if(!ok(dir))return'';const a=(dir+180)*Math.PI/180,vx=Math.sin(a),vy=-Math.cos(a),st=Math.max(size*1.75/24,1),h=(size-st)/2,c=size/2;
  const tx=c+vx*h,ty=c+vy*h,bx=tx-vx*h*4/7,by=ty-vy*h*4/7,sx=-vy*h*3/7,sy=vx*h*3/7;
  return `<svg width="${size}" height="${size}" aria-hidden="true"><g stroke="${color}" stroke-width="${st}" stroke-linecap="round" fill="none"><path d="M${c-vx*h} ${c-vy*h}L${tx} ${ty}M${tx} ${ty}L${bx+sx} ${by+sy}M${tx} ${ty}L${bx-sx} ${by-sy}"/></g></svg>`}
// Outline filled from below (TkFillGraphic): cloud cover, precipitation, humidity.
const BOUNDS={Cloud:[2.87,6.06,21.12,17.95],Rain:[5.61,2.88,18.39,21.13]};
let fid=0;
function fillGraphic(g,frac,color,long=40,label=null){const b=BOUNDS[g],bw=b[2]-b[0],bh=b[3]-b[1],line=long*1.75/24,s=(long-line)/Math.max(bw,bh);
  const W=s*bw+line,H=s*bh+line,k=s,f=Math.max(0,Math.min(1,ok(frac)?frac:0)),lvl=b[3]-f*bh,id='fg'+(fid++),d=GL[g][1][0].d;
  const lum=parseInt(color.slice(1,3),16)*.299+parseInt(color.slice(3,5),16)*.587+parseInt(color.slice(5,7),16)*.114>128;
  const lab=label?`<text x="12" y="${g==='Rain'?16.2:13}" text-anchor="middle" font-size="8" font-weight="700" fill="#E8EAF0" clip-path="url(#${id}t)">${label}</text><text x="12" y="${g==='Rain'?16.2:13}" text-anchor="middle" font-size="8" font-weight="700" fill="${lum?'#101820':'#fff'}" clip-path="url(#${id}b)">${label}</text>`:'';
  return `<svg width="${W.toFixed(1)}" height="${H.toFixed(1)}" aria-hidden="true"><defs><clipPath id="${id}"><path d="${d}"/></clipPath><clipPath id="${id}t"><rect x="0" y="0" width="24" height="${lvl}"/></clipPath><clipPath id="${id}b"><rect x="0" y="${lvl}" width="24" height="24"/></clipPath></defs>
  <g transform="translate(${line/2-b[0]*k} ${line/2-b[1]*k}) scale(${k})"><path d="${d}" fill="#1A1D24"/><rect x="${b[0]-1}" y="${lvl}" width="${bw+2}" height="${b[3]+1-lvl}" fill="${color}" clip-path="url(#${id})"/>
  <path d="${d}" fill="none" stroke="${C.muted}" stroke-width="${line/k}" stroke-linejoin="round"/>${lab}</g></svg>`}
// UV and AQI scale (TkScaleGraphic): icon over a gradient scale with the value marked.
function scaleGraphic(air,value,max,colorAt,tint){const stops=Array.from({length:13},(_,i)=>`<stop offset="${i/12}" stop-color="${colorAt(max*i/12)}"/>`).join(''),id='sg'+(fid++);
  const x=ok(value)?Math.max(5,Math.min(59,value/max*64)):null;
  const top=air?`<svg width="34" height="26" viewBox="3 3.5 19 17.5"><g fill="${tint}"><circle cx="6" cy="16" r="3"/><circle cx="13" cy="8" r="4.5"/><circle cx="19" cy="17" r="2.5"/><circle cx="11" cy="19" r="2"/><circle cx="20" cy="6" r="2"/></g></svg>`:glyph('Uv',tint,26);
  return `<div class="scaleG">${top}<svg width="64" height="10"><defs><linearGradient id="${id}">${stops}</linearGradient></defs><rect width="64" height="10" rx="5" fill="url(#${id})"/>${x!=null?`<circle cx="${x}" cy="5" r="5" fill="#fff"/><circle cx="${x}" cy="5" r="3.5" fill="${colorAt(value)}"/>`:''}</svg></div>`}
// Day arc of the Sun (TkSunArc).
function sunArc(rise,set,now){const w=64,h=40,base=h-3.3,r=Math.min(w/2-5.5,base-8.3),cx=w/2,th=40*1.75/24;let o=`<svg width="${w}" height="${h}" aria-hidden="true"><path d="M${cx-r} ${base}A${r} ${r} 0 0 1 ${cx+r} ${base}" fill="none" stroke="#ffffff33" stroke-width="${th}" stroke-linecap="round"/><line x1="${cx-r-5.5}" x2="${cx+r+5.5}" y1="${base}" y2="${base}" stroke="#BBC4D2" stroke-width="1.3" stroke-linecap="round"/><circle cx="${cx-r}" cy="${base}" r="2.7" fill="#66D17A"/><circle cx="${cx+r}" cy="${base}" r="2.7" fill="#FF8F6B"/>`;
  if(rise&&set&&now>=rise&&now<=set){const f=(now-rise)/(set-rise),a=Math.PI*(1-f),px=cx+r*Math.cos(a),py=base-r*Math.sin(a);o+=`<path d="M${cx-r} ${base}A${r} ${r} 0 0 1 ${px} ${py}" fill="none" stroke="#FFD166" stroke-width="${th}" stroke-linecap="round"/><circle cx="${px}" cy="${py}" r="${Math.max(3.8,r*.13)*1.9}" fill="#FFD16655"/><circle cx="${px}" cy="${py}" r="${Math.max(3.8,r*.13)}" fill="#FFD166"/>`}
  return o+'</svg>'}
// Moon disc with its lit part (MoonGraphic).
function moonDisc(frac,waxing,size=26){const r=size/2-1.2,c=size/2,rx=Math.abs(1-2*frac)*r;
  const lit=frac<.01?'':frac>.99?`<circle cx="${c}" cy="${c}" r="${r}" fill="#DCE3F0"/>`:`<path d="M${c} ${c-r}A${r} ${r} 0 0 ${waxing?1:0} ${c} ${c+r}A${rx} ${r} 0 0 ${(frac>.5)===waxing?1:0} ${c} ${c-r}Z" fill="#DCE3F0"/>`;
  return `<svg width="${size}" height="${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="#2B3550"/>${lit}<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#8C9BB2" stroke-width="1.2"/></svg>`}

// ---------- weather symbols (OverviewArt.kt WeatherSymbol, 100 grid) ----------
const SY={rays:'M50 8v10m0 64v10M8 50h10m64 0h10M20 20l7 7m46 46l7 7M20 80l7-7m46-46l7-7',moon:'M70 15A38 38 0 1 0 85 72 34 34 0 0 1 70 15',
  cloud:'M23 73a18 18 0 0 1-2-36 27 27 0 0 1 51-5 21 21 0 0 1 7 41Z',drops:'M28 75l-5 12m28-12l-5 12m28-12l-5 12',bolt:'M52 60L35 83h15l-6 16 26-27H54l8-12Z',fog:'M12 82h75M18 92h63'};
const kindOf=c=>c==0?'clear':c<=2?'part':c==3?'cloud':c==45||c==48?'fog':c>=95?'storm':[71,73,75,77,85,86].includes(c)?'snow':c>=51?'rain':'cloud';
function sym(code,size=28,day=true,anim=false){if(!ok(code)||code<0)return `<span style="display:inline-block;width:${size}px"></span>`;const k=kindOf(code),a=anim?' anim':'';
  const sun=`<g class="sunG"><path class="rays" d="${SY.rays}" stroke="#FFD166" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="50" r="23" fill="#FFD166"/></g>`,moon=`<path d="${SY.moon}" fill="#D2DEF5"/>`;
  const cl=(tx=0,ty=0)=>`<path class="drift" d="${SY.cloud}" fill="#CBD7E7" transform="translate(${tx} ${ty})"/>`;
  let b='';switch(k){case'clear':b=day?sun:moon;break;case'part':b=`<g transform="scale(.75)">${day?sun:moon}</g><g transform="translate(15 20) scale(.85 .8)"><path class="drift" d="${SY.cloud}" fill="#CBD7E7"/></g>`;break;
    case'cloud':b=cl();break;case'rain':b=cl(0,-12)+`<path class="fall" d="${SY.drops}" stroke="#70D0FF" stroke-width="5" stroke-linecap="round"/>`;break;
    case'snow':b=cl()+`<g fill="#E8EAF0" class="flakes"><circle cx="27" cy="88" r="4"/><circle cx="50" cy="91" r="4"/><circle cx="73" cy="88" r="4"/></g>`;break;
    case'storm':b=cl()+`<path class="flash" d="${SY.bolt}" fill="#FFD166"/>`;break;case'fog':b=cl()+`<path d="${SY.fog}" stroke="#CBD7E7" stroke-width="4" stroke-linecap="round"/>`}
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="wsym${a}" role="img" aria-label="${CODE(code)}"><title>${CODE(code)}</title>${b}</svg>`}

// ---------- Perun logo (ic_launcher) ----------
const LOGO=(s=44)=>`<svg width="${s}" height="${s}" viewBox="0 0 108 108" aria-label="Perun Weather"><defs><linearGradient id="lgBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A4668"/><stop offset="1" stop-color="#171A22"/></linearGradient><linearGradient id="lgBolt" x1="0" y1="16" x2="0" y2="108" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFE45C"/><stop offset="1" stop-color="#FB8C00"/></linearGradient></defs><rect width="108" height="108" rx="26" fill="url(#lgBg)"/><g transform="translate(14.32 14.32) scale(.62)"><path d="M66 26 H78 A18 18 0 0 1 78 62 H58" fill="none" stroke="#EEF2F8" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 16 L34 64 H50 L42 108 L76 56 H60 L70 16 Z" fill="url(#lgBolt)" stroke="#171A22" stroke-width="3.5" stroke-linejoin="round"/></g></svg>`;

// ---------- time (local time of the place: UTC getters on shifted epoch) ----------
let OFF=3600;
const lt=t=>new Date((t+OFF)*1000);
const two=n=>String(n).padStart(2,'0');
const hhmm=t=>{const d=lt(t);return two(d.getUTCHours())+':'+two(d.getUTCMinutes())};
const hourOf=t=>lt(t).getUTCHours();
const WD=['nedeľa','pondelok','utorok','streda','štvrtok','piatok','sobota'],WS=['ne','po','ut','st','št','pi','so'];
const MO=['januára','februára','marca','apríla','mája','júna','júla','augusta','septembra','októbra','novembra','decembra'];
const dKey=t=>{const d=lt(t);return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate()};
const dmy=t=>{const d=lt(t);return d.getUTCDate()+'. '+(d.getUTCMonth()+1)+'.'};
const dayStart=t=>{const d=lt(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())/1000-OFF};
function dayName(t,now){const a=dayStart(t),b=dayStart(now);if(a===b)return'Dnes';if(Math.round((a-b)/86400)===1)return'Zajtra';const w=WD[lt(t).getUTCDay()];return w[0].toUpperCase()+w.slice(1)}
const longDate=t=>{const d=lt(t);return WD[d.getUTCDay()]+' '+d.getUTCDate()+'. '+MO[d.getUTCMonth()]};

// ---------- tooltips (hover) and help (click) – desktop form of tap / long press ----------
const tipEl=()=>$('tip');
let tipTimer;
function showTip(target,html){const t=tipEl();t.innerHTML=html;t.hidden=false;const r=target.getBoundingClientRect(),w=t.offsetWidth,h=t.offsetHeight;
  let x=r.left+r.width/2-w/2,y=r.top-h-8;if(y<6)y=r.bottom+8;x=Math.max(6,Math.min(innerWidth-w-6,x));t.style.left=x+'px';t.style.top=y+'px'}
const hideTip=()=>{tipEl().hidden=true};
document.addEventListener('mouseover',e=>{const d=e.target.closest('[data-tip]');if(d){clearTimeout(tipTimer);showTip(d,d.dataset.tip)}});
document.addEventListener('mouseout',e=>{const d=e.target.closest('[data-tip]');if(d&&!d.contains(e.relatedTarget))tipTimer=setTimeout(hideTip,80)});
document.addEventListener('click',e=>{const d=e.target.closest('[data-help]');if(d){e.stopPropagation();hideTip();openHelp(d.dataset.help)}});
const idot=(color,tip,help,ring=false)=>`<button class="idot" data-tip="${esc(tip)}" data-help="${help}" aria-label="Informácie: ${esc(tip)}"><i style="${ring?`border:1.6px solid ${color}`:`background:${color}`}"></i></button>`;
const info=(tip,help)=>`<button class="iinfo" data-tip="${esc(tip)}" data-help="${help}" aria-label="Informácie">ⓘ</button>`;
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const hrow=(c,t,s='')=>`<div class="hrow"><i style="background:${c}"></i><div><b>${t}</b>${s?`<span>${s}</span>`:''}</div></div>`;
const htext=s=>`<p class="htext">${s}</p>`;
const HELP={}; // filled in screens.js
function openHelp(key){const h=HELP[key];if(!h)return;const [title,body]=typeof h==='function'?h():h;$('helpTitle').textContent=title;$('helpBody').innerHTML=body;$('help').showModal()}

// ---------- data ----------
const KEYS='temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,uv_index,relative_humidity_2m,dew_point_2m,visibility,pressure_msl,snowfall,rain,showers,weather_code,is_day';
const AIRK='european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,european_aqi_pm2_5,european_aqi_pm10,european_aqi_nitrogen_dioxide,european_aqi_ozone,european_aqi_sulphur_dioxide,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen';
const ENSK='temperature_2m,apparent_temperature,precipitation,wind_speed_10m,wind_gusts_10m,cloud_cover,uv_index,relative_humidity_2m,dew_point_2m,visibility,pressure_msl';
const PLACES=[
  {id:'bratislava',name:'Bratislava',country:'Slovensko',lat:48.1486,lon:17.1077},
  {id:'brno',name:'Brno',country:'Česko',lat:49.1951,lon:16.6068},
  {id:'strbske',name:'Štrbské Pleso',country:'Slovensko',lat:49.1194,lon:20.0614},
  {id:'portoroz',name:'Portorož',country:'Slovinsko',lat:45.5153,lon:13.5683,sea:true},
  {id:'udine',name:'Udine',country:'Taliansko',lat:46.0711,lon:13.2346}];
async function getJSON(url,fallback,timeout=4500){
  try{const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);const r=await fetch(url,{signal:c.signal});clearTimeout(t);const j=await r.json();if(j.error||!r.ok)throw new Error(j.reason||r.status);return[j,'live']}
  catch(e){if(!fallback)return[null,'none'];try{const r=await fetch(fallback);return[await r.json(),'snapshot']}catch(e2){return[null,'none']}}}
const pct=(a,p)=>{a=a.filter(ok).sort((x,y)=>x-y);if(!a.length)return null;const k=(a.length-1)*p/100,f=Math.floor(k),c=Math.min(f+1,a.length-1);return a[f]+(a[c]-a[f])*(k-f)};
async function loadPlace(p){if(p.h)return p;const q=`latitude=${p.lat}&longitude=${p.lon}&timezone=auto&timeformat=unixtime`;
  const [[f,src],[a],[s]]=await Promise.all([getJSON(`https://api.open-meteo.com/v1/forecast?${q}&forecast_days=16&past_days=1&hourly=${KEYS}&minutely_15=precipitation,rain,snowfall&forecast_minutely_15=12`,`fixtures/${p.id}.json`),
    getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&forecast_days=5&past_days=1&hourly=${AIRK}`,`fixtures/${p.id}-air.json`),
    p.sea?getJSON(`https://marine-api.open-meteo.com/v1/marine?${q}&forecast_days=8&past_days=1&hourly=wave_height,wave_direction,wave_period,sea_surface_temperature,sea_level_height_msl`,`fixtures/${p.id}-sea.json`):Promise.resolve([null])]);
  p.src=src;p.off=f?f.utc_offset_seconds:3600;p.h=f?f.hourly:null;p.m15=f&&f.minutely_15?f.minutely_15:null;p.air=a?a.hourly:null;p.seaH=s?s.hourly:null;
  if(p.h){// pressure trend over 3 h, as forecastTrend
    const t=p.h.time,pr=p.h.pressure_msl;p.h.pressure_trend=t.map((_,i)=>i>=3&&ok(pr[i])&&ok(pr[i-3])?pr[i]-pr[i-3]:null)}
  return p}
async function loadEnsemble(p){if(p.ens!==undefined)return p.ens;const q=`latitude=${p.lat}&longitude=${p.lon}&timezone=auto&timeformat=unixtime`;
  try{const c=new AbortController(),t=setTimeout(()=>c.abort(),15000);const r=await fetch(`https://ensemble-api.open-meteo.com/v1/ensemble?${q}&models=ecmwf_ifs025_ensemble&forecast_days=16&hourly=${ENSK}`,{signal:c.signal});clearTimeout(t);const j=await r.json();if(j.error)throw 0;
    const h=j.hourly,out={time:h.time};ENSK.split(',').forEach(v=>{const mem=Object.keys(h).filter(k=>k===v||k.startsWith(v+'_member')).map(k=>h[k]);if(!mem.length)return;
      const lo=[],me=[],hi=[];h.time.forEach((_,i)=>{const xs=mem.map(m=>m[i]);lo.push(pct(xs,10));me.push(pct(xs,50));hi.push(pct(xs,90))});out[v]=[lo,me,hi]});p.ens=out}
  catch(e){try{p.ens=await (await fetch(`fixtures/${p.id}-ens.json`)).json()}catch(e2){p.ens=null}}
  return p.ens}
let ALERTS_FIX=null;
async function officialAlerts(p){if(!ALERTS_FIX){try{ALERTS_FIX=await (await fetch('fixtures/alerts.json')).json()}catch(e){ALERTS_FIX={}}}
  return (ALERTS_FIX[p.id]||[]).map(a=>({...a,start:Date.parse(a.start)/1000,end:Date.parse(a.end)/1000,official:true}))}
// Local estimates from the forecast (AlertModel.kt): thunderstorm, gusts, precipitation, heat, cold.
function localAlerts(p,now){const h=p.h,out=[],i0=h.time.findIndex(t=>t>=now-3600);if(i0<0)return out;
  const win=(n,test,mk)=>{for(let i=i0;i<Math.min(h.time.length,i0+n);i++)if(test(i)){let j=i;while(j+1<h.time.length&&j+1<i0+n&&test(j+1))j++;out.push({...mk(i,j),start:h.time[i],end:h.time[j]+3600,official:false});return}};
  win(6,i=>[95,96,99].includes(h.weather_code[i]),()=>({hz:'Storm',lv:'red',name:'Búrky',text:'Model predpovedá búrku.'}));
  win(12,i=>h.wind_gusts_10m[i]>=60,(i,j)=>({hz:'Wind',lv:'orange',name:'Vietor',text:'Nárazy vetra do '+num(Math.max(...h.wind_gusts_10m.slice(i,j+1)))+' km/h.'}));
  win(6,i=>h.precipitation[i]>=10,()=>({hz:'Rain',lv:'orange',name:'Dážď',text:'Hodinový úhrn zrážok od 10 mm.'}));
  win(24,i=>h.temperature_2m[i]>=35,()=>({hz:'Heat',lv:'yellow',name:'Vysoké teploty',text:'Teplota od 35 °C.'}));
  win(24,i=>h.temperature_2m[i]<=-15,()=>({hz:'Cold',lv:'yellow',name:'Nízke teploty',text:'Teplota do −15 °C.'}));
  return out}

// ---------- astronomy (Sun and Moon positions; algorithms after SunCalc, V. Agafonkin, BSD-2) ----------
const AS=(()=>{const rad=Math.PI/180,e=rad*23.4397,toDays=ms=>ms/864e5-.5+2440588-2451545;
  const ra=(l,b)=>Math.atan2(Math.sin(l)*Math.cos(e)-Math.tan(b)*Math.sin(e),Math.cos(l)),dec=(l,b)=>Math.asin(Math.sin(b)*Math.cos(e)+Math.cos(b)*Math.sin(e)*Math.sin(l));
  const alt=(H,phi,d)=>Math.asin(Math.sin(phi)*Math.sin(d)+Math.cos(phi)*Math.cos(d)*Math.cos(H)),sid=(d,lw)=>rad*(280.16+360.9856235*d)-lw;
  const sunC=d=>{const M=rad*(357.5291+.98560028*d),L=M+rad*(1.9148*Math.sin(M)+.02*Math.sin(2*M)+.0003*Math.sin(3*M))+rad*102.9372+Math.PI;return{dec:dec(L,0),ra:ra(L,0)}};
  const moonC=d=>{const L=rad*(218.316+13.176396*d),M=rad*(134.963+13.064993*d),F=rad*(93.272+13.22935*d),l=L+rad*6.289*Math.sin(M),b=rad*5.128*Math.sin(F);return{ra:ra(l,b),dec:dec(l,b),dist:385001-20905*Math.cos(M)}};
  const sunAlt=(t,lat,lon)=>{const d=toDays(t*1000),c=sunC(d);return alt(sid(d,-lon*rad)-c.ra,lat*rad,c.dec)/rad};
  const moonAlt=(t,lat,lon)=>{const d=toDays(t*1000),c=moonC(d);return alt(sid(d,-lon*rad)-c.ra,lat*rad,c.dec)/rad};
  const illum=t=>{const d=toDays(t*1000),s=sunC(d),m=moonC(d),sd=149598000,phi=Math.acos(Math.sin(s.dec)*Math.sin(m.dec)+Math.cos(s.dec)*Math.cos(m.dec)*Math.cos(s.ra-m.ra)),
    inc=Math.atan2(sd*Math.sin(phi),m.dist-sd*Math.cos(phi)),ang=Math.atan2(Math.cos(s.dec)*Math.sin(s.ra-m.ra),Math.sin(s.dec)*Math.cos(m.dec)-Math.cos(s.dec)*Math.sin(m.dec)*Math.cos(s.ra-m.ra));
    return{frac:(1+Math.cos(inc))/2,phase:.5+.5*inc*(ang<0?-1:1)/Math.PI}};
  // Crossings of a threshold within [a,b) in 5 min steps, linear interpolation.
  const cross=(f,a,b,h)=>{const up=[],dn=[];let p=f(a)-h;for(let t=a+300;t<=b;t+=300){const v=f(t)-h;if(p<0&&v>=0)up.push(t-300+300*(-p)/(v-p));if(p>=0&&v<0)dn.push(t-300+300*p/(p-v));p=v}return{up:up[0]||null,dn:dn[0]||null}};
  const peak=(f,a,b)=>{let bt=a,bv=-99;for(let t=a;t<=b;t+=120){const v=f(t);if(v>bv){bv=v;bt=t}}return[bt,bv]};
  return{sunAlt,moonAlt,illum,cross,peak}})();
