// Perun Weather 6 – desktop design mockup. Core: scales and colours of the Android app 1.5.0, glyphs, symbols,
// formatting, tooltips and help, data loading (Open-Meteo live, bundled snapshot as fallback).
'use strict';
const $=id=>document.getElementById(id);
const DEC=LANG==='en'?'.':',';
const C={bg:'#323E4F',panel:'#202833',edge:'#4B586C',text:'#E8EAF0',muted:'#BBC4D2',blue:'#4FC3F7',grey:'#5B6577',badge:'#111A24',
  alt:'#2A3543',line:'#18212C',green:'#88DCA1',gold:'#FFD166'};
const NaNv=v=>v==null||!Number.isFinite(v);
const ok=v=>v!=null&&Number.isFinite(v);

// ---------- numbers ----------
const num=(v,d=0)=>{if(!ok(v))return'—';let s=Math.abs(v).toFixed(d);if(+s===0)return(0).toFixed(d).replace('.',DEC);return(v<0?'-':'')+s.replace('.',DEC)};
// ---------- units (WeatherUnits.kt): data stay in °C, km/h, hPa, mm and cm; convert only for display ----------
const UNITS={temp:'c',wind:'kmh',pres:'hpa',prec:'mm'};
const W_DIV={kmh:1,ms:3.6,mph:1.609344,kn:1.852},W_SYM={kmh:'km/h',ms:'m/s',mph:'mph',kn:'kn'};
const P_DIV={hpa:1,mmhg:1.33322387415,inhg:33.8638866667},P_SYM={hpa:'hPa',mmhg:'mmHg',inhg:'inHg'};
const cT=v=>ok(v)&&UNITS.temp==='f'?v*1.8+32:v,cTd=v=>ok(v)&&UNITS.temp==='f'?v*1.8:v;
const cW=v=>ok(v)?v/W_DIV[UNITS.wind]:v,cP=v=>ok(v)?v/P_DIV[UNITS.pres]:v;
const cR=v=>ok(v)&&UNITS.prec==='in'?v/25.4:v,cS=v=>ok(v)&&UNITS.prec==='in'?v/2.54:v;
const uT=()=>UNITS.temp==='f'?'°F':'°C',uW=()=>W_SYM[UNITS.wind],uP=()=>P_SYM[UNITS.pres],uR=()=>UNITS.prec==='in'?'in':'mm',uS=()=>UNITS.prec==='in'?'in':'cm',uRh=()=>uR()+'/h';
const dW=()=>UNITS.wind==='ms'?1:0,dP=()=>UNITS.pres==='inhg'?2:0,dR=(d=1)=>UNITS.prec==='in'?d+1:d;
const fW=v=>num(cW(v),dW()),fP=v=>num(cP(v),dP()),fR=(v,d=1)=>num(cR(v),dR(d)),fS=(v,d=1)=>num(cS(v),dR(d));
const fPt=v=>num(cP(v),UNITS.pres==='inhg'?2:1); // pressure change
const deg=v=>num(cT(v))+'°';

// ---------- semantic scales (OverviewArt.kt, ForecastScreen.kt) ----------
const rgb=(r,g,b)=>'#'+[r,g,b].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
function tempDotColor(t){if(!ok(t))return C.grey;const s=[[-40,110,30,160],[-25,70,60,200],[-10,60,140,220],[0,90,190,210],[10,110,190,110],[20,210,200,70],[28,235,150,50],[35,230,80,60],[45,170,30,60]];
  const c=Math.max(-40,Math.min(45,t));let lo=s[0],hi=s[s.length-1];for(let i=0;i<s.length-1;i++)if(c>=s[i][0]&&c<=s[i+1][0]){lo=s[i];hi=s[i+1];break}
  const f=(c-lo[0])/((hi[0]-lo[0])||1);return rgb(lo[1]+(hi[1]-lo[1])*f,lo[2]+(hi[2]-lo[2])*f,lo[3]+(hi[3]-lo[3])*f)}
const UVB=[[11,'#998CFF'],[10,'#B54CFF'],[9,'#FF0099'],[8,'#D8001D'],[7,'#E82C0E'],[6,'#F85900'],[5,'#F88700'],[4,'#F8B600'],[3,'#F7E400'],[2,'#A0CE00'],[0,'#4EB400']];
const uvColor=v=>!ok(v)||v<0?C.grey:UVB.find(b=>v>=b[0])[1];
const uvLabel=v=>!ok(v)?_t('Údaj nedostupný'):v<3?_t('Nízka'):v<6?_t('Mierna'):v<8?_t('Vysoká'):v<11?_t('Veľmi vysoká'):_t('Extrémna');
const AQIB=[[20,'#50F0E6',_t('Dobrá')],[40,'#50CCAA',_t('Prijateľná')],[60,'#F0E641',_t('Mierna')],[80,'#FF5050',_t('Zlá')],[100,'#960032',_t('Veľmi zlá')],[1e9,'#7D2181',_t('Extrémne zlá')]];
const aqiBand=v=>!ok(v)||v<0?null:AQIB.find(b=>v<=b[0]);
// Air quality screen uses its own six colours (AirQualityScreen.kt) with the European AQI bands.
const AQC=['#50D7B7','#9CCC65','#FFCA28','#FF8A65','#EF5350','#AB47BC'];
// Detail scale (Android AirPreferences: perun_air_detail scale European|UnitedStates, gasUnit Micrograms|Ppb).
const AQUS=()=>APP.state.aqi_scale==='us',AQKEY=()=>AQUS()?'us_aqi':'european_aqi';
const aqLevel=v=>{if(!ok(v)||v<0)return -1;const L=AQUS()?[50,100,150,200,300]:[20,40,60,80,100],k=L.findIndex(x=>v<=x);return k<0?5:k};
const aqColor=v=>{const l=aqLevel(v);return l<0?'#8294AD':AQC[l]};
const aqLabel=l=>(AQUS()?[_t('Dobrá'),_t('Mierna'),_t('Nezdravá pre citlivé skupiny'),_t('Nezdravá'),_t('Veľmi nezdravá'),_t('Nebezpečná')]:[_t('Dobrá'),_t('Prijateľná'),_t('Mierna'),_t('Zlá'),_t('Veľmi zlá'),_t('Extrémne zlá')])[l]||'';
const PPB=()=>APP.state.gas_unit==='ppb';
const GASF={nitrogen_dioxide:.5314,ozone:.5094,sulphur_dioxide:.3816,carbon_monoxide:.000873};
const gasConv=(k,v)=>!PPB()||!ok(v)?v:v*(GASF[k]||1);
const gasUnit=k=>!PPB()?'µg/m³':k==='carbon_monoxide'?'ppm':k in GASF?'ppb':'µg/m³';
const gasDec=(k,v)=>PPB()&&k==='carbon_monoxide'?2:v<10?1:0;
const windAlert=k=>!ok(k)||k<50?null:k<62?'#FDD835':k<89?'#FB8C00':'#E53935';
const BFT_L=[0,1.1,5.8,12.2,19.8,28.8,38.9,50,61.9,74.9,88.2,102.6,117.7];
const BFT_C=['#6270B7','#39619F','#4994A9','#4D8D7C','#53A553','#359E35','#A69D50','#A0645C','#AF5088','#754A92','#45698D','#5B9098','#7D44A5'];
const BFT_N=[_t('Bezvetrie'),_t('Vánok'),_t('Slabý vietor'),_t('Mierny vietor'),_t('Dosť čerstvý vietor'),_t('Čerstvý vietor'),_t('Silný vietor'),_t('Prudký vietor'),_t('Búrlivý vietor'),_t('Víchrica'),_t('Silná víchrica'),_t('Mohutná víchrica'),_t('Orkán')];
const bft=k=>{if(!ok(k)||k<0)return-1;let i=0;for(let j=0;j<BFT_L.length;j++)if(k>=BFT_L[j])i=j;return i};
const fw=k=>{const i=bft(k);return i<0?C.muted:BFT_C[i]};
function humidityBand(h,dew){if(!ok(h))return null;if(h<30)return{c:'#E6C27A',n:_t('Suchý vzduch')};if(!ok(dew))return null;if(dew>=21)return{c:'#FF6B6B',n:_t('Dusno')};if(dew>=16)return{c:'#FFB74D',n:_t('Vlhká')};return{c:'#66D17A',n:_t('Príjemná')}}
function pressureBand(d){if(!ok(d))return{c:C.grey,n:_t('Údaj nedostupný')};if(d>=3)return{c:'#1E6FD9',n:_t('Rýchlo stúpa')};if(d>=1)return{c:'#4FC3F7',n:_t('Stúpa')};if(d<=-3)return{c:'#FF6B6B',n:_t('Rýchlo klesá')};if(d<=-1)return{c:'#FFB74D',n:_t('Klesá')};return{c:'#66D17A',n:_t('Stabilný')}}
function visibilityBand(m){if(!ok(m))return null;const k=m/1000;if(k>=10)return{c:'#66D17A',n:_t('Dobrá')};if(k>=4)return{c:'#FFD166',n:_t('Znížená')};if(k>=1)return{c:'#FB8C00',n:_t('Zlá')};return{c:'#E53935',n:_t('Hmla')}}
const cloudName=x=>!ok(x)?_t('Údaj nedostupný'):x<12.5?_t('Jasno'):x<37.5?_t('Prevažne jasno'):x<62.5?_t('Polooblačno'):x<87.5?_t('Prevažne oblačno'):_t('Zamračené');
const cloudGrey=x=>{if(!ok(x))return C.grey;const g=Math.max(0,Math.min(243,Math.round(190-x*.9)));return rgb(g,g,g)};
function precipType(r,s,sn){const wet=r>0||s>0;return wet&&sn>0?'#B388FF':sn>0?'#E8EAF0':r>0?C.blue:s>0?'#2196C9':null}
const precipName=(r,s,sn)=>{const wet=r>0||s>0;return wet&&sn>0?_t('Dážď so snehom'):sn>0?_t('Sneh'):r>0?_t('Dážď'):s>0?_t('Prehánky'):_t('Bez zrážok')};
function probColor(p){if(!ok(p))return C.grey;const v=Math.round(35+.65*p),ch=(a,b)=>Math.round(a+(b-a)*v/100);return rgb(ch(48,79),ch(56,195),ch(69,247))}
const POLLEN=[['alder_pollen',_t('Jelša'),50,200,'PlantAlder'],['birch_pollen',_t('Breza'),50,400,'PlantBirch'],['grass_pollen',_t('Tráva'),20,50,'PlantGrass'],['mugwort_pollen',_t('Palina'),20,50,'PlantMugwort'],['olive_pollen',_t('Oliva'),50,200,'PlantOlive'],['ragweed_pollen',_t('Ambrózia'),10,50,'PlantRagweed']];
const POLLEN_C=['#66D17A','#FFB74D','#FF6B6B'],POLLEN_N=[_t('Nízka'),_t('Zvýšená'),_t('Vysoká')];
const pollenLevel=(p,v)=>!ok(v)?-1:v>=p[3]?2:v>=p[2]?1:0;
const ALERT_C={neutral:'#5B6577',yellow:'#FDD835',orange:'#FB8C00',red:'#E53935'};
const ALERT_N={neutral:_t('Neutrálna'),yellow:_t('Žltá'),orange:_t('Oranžová'),red:_t('Červená')};
const ALERT_S={neutral:['#2A3446','#4B586C'],yellow:['#302C25','#806C42'],orange:['#33271C','#A0622A'],red:['#341F22','#A8393D']};
const CARD=LANG==='en'?['N','NE','E','SE','S','SW','W','NW']:['S','SV','V','JV','J','JZ','Z','SZ'];
const cardinal=d=>!ok(d)?'—':CARD[Math.round(((d%360)+360)%360/45)%8];
const CODE=c=>c<0||!ok(c)?_t('Stav nie je dostupný'):c==0?_t('Jasno'):c<=2?_t('Polojasno'):c==3?_t('Zamračené'):c==45||c==48?_t('Hmla'):c>=95?_t('Búrka'):[71,73,75,77,85,86].includes(c)?_t('Sneženie'):c>=80?_t('Prehánky'):c>=61?_t('Dážď'):c>=51?_t('Mrholenie'):_t('Stav nie je dostupný');

// ---------- glyphs (PerunGlyphs.kt drawn as SVG) ----------
function glyph(name,color,size=24,o={}){const g=GL[name];if(!g)return'';const [k,layers]=g;const line=1.75*k;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="gl ${o.cls||''}" aria-hidden="true">${layers.map(l=>{const c=l.m?(o.muted||color):color;
    const tr=l.t&&o.turn?` transform="rotate(${o.turn} 12 12)"`:'';
    return l.f?`<path d="${l.d}" fill="${c}"${tr}/>`:`<path d="${l.d}" fill="none" stroke="${c}" stroke-width="${line*(l.w||1)}" stroke-linecap="round" stroke-linejoin="round"${tr}/>`}).join('')}</svg>`}
const hazard=(name,color,size=22)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${HZ[name]||HZ.Generic}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// Pencil of the source editor (LocationSourcePencil).
const pencil=(size=22,color='currentColor')=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="M4 16L16 4l4 4L8 20H4zM14 6l4 4" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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
// UTC offset of the place at time t (its time zone with daylight saving time), as java.time ZoneId in Android.
function tzOff(t){if(!P||!P.tz)return P?P.off:OFF;try{const f=tzOff.f&&tzOff.z===P.tz?tzOff.f:(tzOff.z=P.tz,tzOff.f=new Intl.DateTimeFormat('en-US',{timeZone:P.tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}));
  const q=Object.fromEntries(f.formatToParts(new Date(t*1000)).map(x=>[x.type,x.value]));return Math.round((Date.UTC(+q.year,q.month-1,+q.day,+q.hour%24,+q.minute,+q.second)/1000-Math.floor(t))/60)*60}catch(e){return P.off}}
const lt=t=>new Date((t+OFF)*1000);
const two=n=>String(n).padStart(2,'0');
const hhmm=t=>{const d=lt(t);return two(d.getUTCHours())+':'+two(d.getUTCMinutes())};
const hourOf=t=>lt(t).getUTCHours();
const WD=[_t('nedeľa'),_t('pondelok'),_t('utorok'),_t('streda'),_t('štvrtok'),_t('piatok'),_t('sobota')],WS=[_t('ne'),_t('po'),_t('ut'),_t('st'),_t('št'),_t('pi'),_t('so')];
const MO=[_t('januára'),_t('februára'),_t('marca'),_t('apríla'),_t('mája'),_t('júna'),_t('júla'),_t('augusta'),_t('septembra'),_t('októbra'),_t('novembra'),_t('decembra')];
const dKey=t=>{const d=lt(t);return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate()};
const MS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const dmy=t=>{const d=lt(t);return LANG==='en'?d.getUTCDate()+' '+MS[d.getUTCMonth()]:d.getUTCDate()+'. '+(d.getUTCMonth()+1)+'.'};
const dayStart=t=>{const d=lt(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())/1000-OFF};
function dayName(t,now){const a=dayStart(t),b=dayStart(now);if(a===b)return _t('Dnes');if(Math.round((a-b)/86400)===1)return _t('Zajtra');const w=WD[lt(t).getUTCDay()];return w[0].toUpperCase()+w.slice(1)}
const longDate=t=>{const d=lt(t);return WD[d.getUTCDay()]+' '+d.getUTCDate()+(LANG==='en'?' ':'. ')+MO[d.getUTCMonth()]};

// ---------- tooltips (hover) and help (click) – desktop form of tap / long press ----------
const tipEl=()=>$('tip');
let tipTimer;
function showTip(target,html){const t=tipEl();t.innerHTML=html;t.hidden=false;const r=target.getBoundingClientRect(),w=t.offsetWidth,h=t.offsetHeight;
  let x=r.left+r.width/2-w/2,y=r.top-h-8;if(y<6)y=r.bottom+8;x=Math.max(6,Math.min(innerWidth-w-6,x));t.style.left=x+'px';t.style.top=y+'px'}
const hideTip=()=>{tipEl().hidden=true};
document.addEventListener('mouseover',e=>{const d=e.target.closest('[data-tip]');if(d){clearTimeout(tipTimer);showTip(d,d.dataset.tip)}});
document.addEventListener('mouseout',e=>{const d=e.target.closest('[data-tip]');if(d&&!d.contains(e.relatedTarget))tipTimer=setTimeout(hideTip,80)});
document.addEventListener('click',e=>{const d=e.target.closest('[data-help]');if(d){e.stopPropagation();hideTip();openHelp(d.dataset.help)}});
// Re-renders a screen without moving it: the scroll positions of the main area survive the new HTML.
// A question in the style of the app instead of the browser's confirm() (Android AlertDialog): resolves true for OK.
function askConfirm(title,text,ok=_t('Odstrániť'),cancel=_t('Zrušiť')){return new Promise(res=>{let d=document.getElementById('askDlg');
  if(!d){d=document.createElement('dialog');d.id='askDlg';d.className='help ask';document.body.appendChild(d)}
  d.innerHTML=`<h3>${esc(title)}</h3>${text?`<p>${esc(text)}</p>`:''}<div class="askBtns"><button class="pill" data-a="0">${esc(cancel)}</button><button class="pill danger" data-a="1">${esc(ok)}</button></div>`;
  let done=false;const close=v=>{if(done)return;done=true;if(d.open)d.close();res(v)};
  d.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>close(b.dataset.a==='1'));d.oncancel=e=>{e.preventDefault();close(false)};
  d.onclick=e=>{if(e.target===d)close(false)};d.showModal();d.querySelector('[data-a="1"]').focus()})}
const keepScroll=f=>{const els=[...document.querySelectorAll('.main,.dayList')],t=els.map(e=>e.scrollTop);f();const n=[...document.querySelectorAll('.main,.dayList')];n.forEach((e,i)=>{if(t[i]!=null)e.scrollTop=t[i]})};
const idot=(color,tip,help,ring=false)=>`<button class="idot" data-tip="${esc(tip)}" data-help="${help}" aria-label="${_t('Informácie')}: ${esc(tip)}"><i style="${ring?`border:1.6px solid ${color}`:`background:${color}`}"></i></button>`;
const INFO_SVG='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="7.6" r="1.25" fill="currentColor"/><path d="M12 10.8v6.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
const info=(tip,help)=>`<button class="iinfo" data-tip="${esc(tip)}" data-help="${help}" aria-label="${_t('Informácie')}">${INFO_SVG}</button>`;
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const hrow=(c,t,s='')=>`<div class="hrow"><i style="background:${c}"></i><div><b>${t}</b>${s?`<span>${s}</span>`:''}</div></div>`;
const htext=s=>`<p class="htext">${s}</p>`;
const HELP={}; // filled in screens.js
function openHelp(key){const h=HELP[key];if(!h)return;const [title,body]=typeof h==='function'?h():h;$('helpTitle').textContent=title;$('helpBody').innerHTML=body;$('help').classList.remove('wide');$('help').showModal()}

// ---------- data ----------
const KEYS='temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,uv_index,relative_humidity_2m,dew_point_2m,visibility,pressure_msl,snowfall,rain,showers,weather_code,is_day';
const AIRK='european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,european_aqi_pm2_5,european_aqi_pm10,european_aqi_nitrogen_dioxide,european_aqi_ozone,european_aqi_sulphur_dioxide,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen';
const ENSK='temperature_2m,apparent_temperature,precipitation,wind_speed_10m,wind_gusts_10m,cloud_cover,uv_index,relative_humidity_2m,dew_point_2m,visibility,pressure_msl';
const pct=(a,p)=>{a=a.filter(ok).sort((x,y)=>x-y);if(!a.length)return null;const k=(a.length-1)*p/100,f=Math.floor(k),c=Math.min(f+1,a.length-1);return a[f]+(a[c]-a[f])*(k-f)};
// Ensemble envelope percentiles from the settings (Android LongEnvelopePreferences: perun_long_forecast envelopeLower/Upper).
const envLo=()=>{const s=APP.state;return Number.isInteger(s.envelope_lower)?s.envelope_lower:10},envHi=()=>{const s=APP.state;return Number.isInteger(s.envelope_upper)?s.envelope_upper:90};
const envText=t=>t.replace(/P10/g,'P'+envLo()).replace(/P90/g,'P'+envHi());
// Members are kept, so a change of the percentiles does not need a new download.
function ensBands(p){const m=p.ensM;if(!m)return null;const k=envLo()+'-'+envHi();if(p.ens&&p.ensK===k)return p.ens;const out={time:m.time};
  Object.entries(m.v).forEach(([v,mem])=>{const lo=[],me=[],hi=[];m.time.forEach((_,i)=>{const xs=mem.map(a=>a[i]);lo.push(pct(xs,envLo()));me.push(pct(xs,50));hi.push(pct(xs,envHi()))});out[v]=[lo,me,hi]});
  p.ens=out;p.ensK=k;return out}
// Ensemble of the place (LongEnsembleData.kt): the model chosen in its sources or picked by the family of the
// forecast model; one request per quantity, three at a time, so that a quantity the ensemble lacks does not fail all.
async function loadEnsemble(p){const src=curSources(),model=resolveEnsemble(src.weatherModel,src.ensembleModel);
  if(p.ensM!==undefined&&p.ensModel===model)return p.ensM?ensBands(p):null;p.ensModel=model;p.ens=null;
  const q=`latitude=${p.lat}&longitude=${p.lon}&timezone=auto&timeformat=unixtime&forecast_days=16&models=${encodeURIComponent(model)}`,keys=ENSK.split(','),v={};let time=null,failed=[];
  const one=async k=>{try{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);const r=await fetch(`https://ensemble-api.open-meteo.com/v1/ensemble?${q}&hourly=${k}`,{signal:c.signal});clearTimeout(t);
      const j=await r.json();if(j.error||!j.hourly)throw 0;const h=j.hourly;const mem=Object.keys(h).filter(x=>x===k||x.startsWith(k+'_member')).map(x=>h[x]).filter(a=>a.some(ok));
      if(mem.length>=2){v[k]=mem;time=time||h.time}}catch(e){failed.push(k)}};
  const queue=[...keys];await Promise.all([0,1,2].map(async()=>{while(queue.length)await one(queue.shift())}));
  p.ensM=time?{time,v}:null;p.ensFailed=failed;return p.ensM?ensBands(p):null}

// ---------- astronomy (Sun and Moon positions; algorithms after SunCalc, V. Agafonkin, BSD-2) ----------
// Sun and Moon as in Android (SunMoonMath.kt, SunMoonScreen.kt): low-precision geometric positions,
// sunrise and sunset at -0.833° in 5 min steps, moonrise and moonset in 10 min steps, phase from the elongation.
const AS=(()=>{const R=Math.PI/180,nm=v=>((v%360)+360)%360,sin=Math.sin,cos=Math.cos;
  const altitude=(ra,dec,jd,lat,lon)=>{const t=(jd-2451545)/36525,sid=nm(280.46061837+360.98564736629*(jd-2451545)+.000387933*t*t-t*t*t/38710000+lon),h=nm(sid-ra),hr=(h>180?h-360:h)*R;
    return Math.asin(Math.max(-1,Math.min(1,sin(lat*R)*sin(dec*R)+cos(lat*R)*cos(dec*R)*cos(hr))))/R};
  const pos=(time,lat,lon)=>{const jd=time/86400+2440587.5,t=(jd-2451545)/36525,eps=23.439281*R,mean=nm(357.52911+35999.05029*t)*R;
    const sl=nm(280.46646+36000.76983*t+(1.914602-.004817*t)*sin(mean)+.019993*sin(2*mean))*R,sra=nm(Math.atan2(cos(eps)*sin(sl),cos(sl))/R),sdec=Math.asin(sin(eps)*sin(sl))/R;
    const lp=nm(218.3164477+481267.88123421*t),d=nm(297.8501921+445267.1114034*t)*R,m=nm(357.5291092+35999.0502909*t)*R,p=nm(134.9633964+477198.8675055*t)*R,f=nm(93.2720950+483202.0175233*t)*R;
    const ml=lp+6.289*sin(p)-1.274*sin(2*d-p)+.658*sin(2*d)-.186*sin(m)-.059*sin(2*p-2*d)-.057*sin(p-2*d+m)+.053*sin(p+2*d)+.046*sin(2*d-m)+.041*sin(p-m)-.035*sin(d)-.031*sin(p+m);
    const mb=(5.128*sin(f)+.281*sin(p+f)-.278*sin(f-p)-.173*sin(2*d-f)+.055*sin(2*d+f-p)+.046*sin(2*d-f-p)+.033*sin(f+2*p))*R,lr=nm(ml)*R;
    const mra=nm(Math.atan2(sin(lr)*cos(eps)-Math.tan(mb)*sin(eps),cos(lr))/R),mdec=Math.asin(sin(mb)*cos(eps)+cos(mb)*sin(eps)*sin(lr))/R,el=nm(ml-nm(280.4665+36000.7698*t));
    return{sun:altitude(sra,sdec,jd,lat,lon),moon:altitude(mra,mdec,jd,lat,lon),illum:(1-cos(el*R))/2*100,phase:Math.floor(el/45+.5)%8}};
  const sunAlt=(t,lat,lon)=>pos(t,lat,lon).sun,moonAlt=(t,lat,lon)=>pos(t,lat,lon).moon;
  // skySunDay: crossings of -0.833° with linear interpolation; seconds of daylight, 86400 polar day, 0 polar night, -1 unknown.
  const sunDay=(d0,d1,lat,lon)=>{let pt=d0,pv=sunAlt(d0,lat,lon)+.833,up=pv>=0,dn=pv<0,rise=null,set=null;
    for(let t=d0+300;t<=d1;t+=300){const v=sunAlt(t,lat,lon)+.833;if(v>=0)up=true;else dn=true;const c=()=>pt+Math.trunc(-pv/(v-pv)*(t-pt));
      if(pv<0&&v>=0&&rise==null)rise=c();if(pv>=0&&v<0&&set==null)set=c();pv=v;pt=t}
    return{up:rise,dn:set,len:rise!=null&&set!=null&&set>rise?set-rise:!dn?86400:!up?0:-1}};
  // moonEvents: the first step at or above the horizon after one below, and the reverse; no interpolation.
  const moonEvents=(d0,d1,lat,lon)=>{let pv=moonAlt(d0,lat,lon),rise=null,set=null;for(let t=d0+600;t<d1;t+=600){const v=moonAlt(t,lat,lon);if(pv<0&&v>=0&&rise==null)rise=t;if(pv>=0&&v<0&&set==null)set=t;pv=v}return{up:rise,dn:set}};
  const moonUp=(d0,d1,lat,lon)=>{let pt=d0,pv=moonAlt(d0,lat,lon),tot=0;for(let t=d0+600;t<=d1;t+=600){const v=moonAlt(t,lat,lon),st=t-pt;tot+=pv>=0&&v>=0?st:pv<0&&v<0?0:pv>=0?pv/(pv-v)*st:v/(v-pv)*st;pv=v;pt=t}return Math.round(tot)};
  // Phase of a day from its local noon; waxing when the illumination grows over the 24 h around noon.
  const moonDay=(noon,lat,lon)=>{const p=pos(noon,lat,lon),ch=pos(noon+43200,lat,lon).illum-pos(noon-43200,lat,lon).illum;return{frac:Math.max(0,Math.min(100,Math.round(p.illum)))/100,idx:p.phase,waxing:ch>=0}};
  return{pos,sunAlt,moonAlt,sunDay,moonEvents,moonUp,moonDay}})();
// Daylight between start and end as [sunrise, sunset] spans: the Sun above -0.833°, found in 5-minute steps with
// linear interpolation (AirQualityScreen.kt daylight), so the band follows the real sunrise and sunset, not whole hours.
const _daylight=new Map();
function daylight(start,end,lat=P&&P.lat,lon=P&&P.lon){if(!ok(start)||!ok(end)||!ok(lat)||!ok(lon)||end<=start)return null;
  const key=start+','+end+','+lat+','+lon;if(_daylight.has(key))return _daylight.get(key);
  const out=[];let pt=start,pv=AS.sunAlt(start,lat,lon)+.833,a=pv>=0?start:null;
  for(let t=start+300;;t+=300){const tt=Math.min(t,end),v=AS.sunAlt(tt,lat,lon)+.833;
    if((pv<0)!==(v<0)){const c=pt+(-pv/(v-pv))*(tt-pt);if(v>=0)a=c;else{out.push([a,c]);a=null}}
    pt=tt;pv=v;if(tt>=end)break}
  if(a!=null)out.push([a,end]);if(_daylight.size>200)_daylight.clear();_daylight.set(key,out);return out}
