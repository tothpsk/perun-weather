// Day and night map of the Sun and Moon screen as in Perun Weather for Android 1.7.0 (SunMoonScreen.kt, SunMoonMap.kt, SunMoonMath.world):
// the world from Natural Earth (land.js, 1:110m, public domain), the night where the Sun is more than 0.833° below the horizon, the places
// under the Sun and the Moon and the selected place. A drag moves through time (a screen width is a day), the step buttons choose 15 minutes,
// 1 hour, 1 day or 7 days, "Teraz" returns to the present. Everything is computed on the device, as the rest of the screen.
'use strict';

const SKY_STEPS=['15 min','1 h','1 d','7 d'];
const SKY_MIN=Date.UTC(1950,0,1)/864e5,SKY_MAX=Date.UTC(2100,11,31)/864e5;
Object.entries({'Mapa dňa a noci':'Day and night map','Údaje mapy: Natural Earth':'Map data: Natural Earth','Predchádzajúci krok':'Previous step','Nasledujúci krok':'Next step',
  'Zobraziť mapu':'Show the map','Zobraziť graf':'Show the chart',
  'Ťahaním po mape sa posúvaš v čase, šírka mapy je jeden deň. Tlačidlami so šípkami vyberáš krok 15 minút, 1 hodina, 1 deň alebo 7 dní; krok platí aj pre šípky pri dátume. Tlačidlo Teraz vráti čas na súčasnosť.':
  'Drag the map to move through time; the width of the map is one day. The arrow buttons choose the step: 15 minutes, 1 hour, 1 day or 7 days; the step also applies to the arrows by the date. Now returns the time to the present.',
  'Noc je tam, kde je Slnko viac ako 0,833° pod obzorom. Slnko a Mesiac stoja nad miestom, nad ktorým sú práve v zenite; červená špendlíková značka je zvolená lokalita. Polohy sa počítajú v aplikácii, nie sú to merania.':
  'Night is where the Sun is more than 0.833° below the horizon. The Sun and the Moon mark the places where they are at the zenith; the red pin is the selected place. The positions are computed in the app, they are not measurements.'
  }).forEach(([k,v])=>{if(!(k in EN))EN[k]=v});

// The place on the Earth under the Sun and under the Moon (SunMoonMath.world): the same coordinates as AS.pos, as longitude and latitude.
function skyWorld(t){const R=Math.PI/180,nm=v=>((v%360)+360)%360,sin=Math.sin,cos=Math.cos,jd=t/86400+2440587.5,c=(jd-2451545)/36525,eps=23.439281*R,mean=nm(357.52911+35999.05029*c)*R;
  const sl=nm(280.46646+36000.76983*c+(1.914602-.004817*c)*sin(mean)+.019993*sin(2*mean))*R,sra=nm(Math.atan2(cos(eps)*sin(sl),cos(sl))/R),sdec=Math.asin(sin(eps)*sin(sl))/R;
  const lp=nm(218.3164477+481267.88123421*c),d=nm(297.8501921+445267.1114034*c)*R,m=nm(357.5291092+35999.0502909*c)*R,p=nm(134.9633964+477198.8675055*c)*R,f=nm(93.2720950+483202.0175233*c)*R;
  const ml=lp+6.289*sin(p)-1.274*sin(2*d-p)+.658*sin(2*d)-.186*sin(m)-.059*sin(2*p-2*d)-.057*sin(p-2*d+m)+.053*sin(p+2*d)+.046*sin(2*d-m)+.041*sin(p-m)-.035*sin(d)-.031*sin(p+m);
  const mb=(5.128*sin(f)+.281*sin(p+f)-.278*sin(f-p)-.173*sin(2*d-f)+.055*sin(2*d+f-p)+.046*sin(2*d-f-p)+.033*sin(f+2*p))*R,lr=nm(ml)*R;
  const mra=nm(Math.atan2(sin(lr)*cos(eps)-Math.tan(mb)*sin(eps),cos(lr))/R),mdec=Math.asin(sin(mb)*cos(eps)+cos(mb)*sin(eps)*sin(lr))/R,el=nm(ml-nm(280.4665+36000.7698*c));
  const sid=nm(280.46061837+360.98564736629*(jd-2451545)+.000387933*c*c-c*c*c/38710000),lon=ra=>nm(ra-sid+180)-180;
  return{sunLat:sdec,sunLon:lon(sra),moonLat:mdec,moonLon:lon(mra),waxing:el<180}}
/** The night as one path in the 360 x 180 units of the map: the daylight reaches half[i] of the width either side of the longitude of the Sun. */
function skyNightPath(w){const dec=w.sunLat*Math.PI/180,limit=Math.sin(-.833*Math.PI/180),center=(w.sunLon+180)/360,half=[];
  for(let i=0;i<=720;i++){const lat=(90-i*.25)*Math.PI/180;half.push(Math.acos(Math.max(-1,Math.min(1,(limit-Math.sin(lat)*Math.sin(dec))/(Math.cos(lat)*Math.cos(dec)))))/(2*Math.PI))}
  let d='';for(const k of [-1,0]){const edge=(i,right,first)=>{const f=center+k+(right?1-half[i]:half[i]),x=(360*Math.max(0,Math.min(1,f))).toFixed(2),y=(i/4).toFixed(2);return (first?'M':'L')+x+' '+y};
    for(let i=0;i<=720;i++)d+=edge(i,false,i===0);for(let i=720;i>=0;i--)d+=edge(i,true,false);d+='Z'}
  return d}

// ---------- the time of the map ----------
const skyDayOf=t=>Math.floor((t+tzOff(t))/86400);
/** The moment of the map: the chosen one, otherwise the time of day of now on the shown day. */
function skyInstant(){const now=Date.now()/1000;if(S.skyT!=null)return S.skyT;const d=S.skyDay*86400-tzOff(S.skyDay*86400+43200-P.off),tod=(((now+tzOff(now))%86400)+86400)%86400;return d+tod}
function skySetT(t){const lo=SKY_MIN*86400,hi=(SKY_MAX+1)*86400-1;t=Math.max(lo,Math.min(hi,t));S.skyT=t;S.skyDay=skyDayOf(t)}
/** n steps on: a calendar day keeps the clock time across a change of the summer time. */
function skyStepped(t,n){const k=S.skyStep==null?2:S.skyStep;if(k<2)return t+n*(k===0?900:3600);const t1=t+n*(k===2?1:7)*86400;return t1-(tzOff(t1)-tzOff(t))}
function skyShift(n){if(!S.skyMap){S.skyDay+=n;renderSky();return}skySetT(skyStepped(skyInstant(),n));renderSky()}
/** A new day (the arrows, the date field) keeps the time of day of a chosen moment. */
function skyDayTo(v){if(S.skyMap&&S.skyT!=null){const t1=S.skyT+(v-S.skyDay)*86400;S.skyT=t1-(tzOff(t1)-tzOff(S.skyT));S.skyDay=skyDayOf(S.skyT)}else S.skyDay=v}

// ---------- the drawing ----------
const SKY_PIN='M18 46C15 42 2 28 2 18a16 16 0 0 1 32 0c0 10-13 24-16 28Z';
function skySunMark(){return `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="9" fill="#FFD166" fill-opacity=".333"/><circle cx="9" cy="9" r="5" fill="#FFD166"/></svg>`}
function skyWorldHtml(t){const w=skyWorld(t),la=P.lat,lo=P.lon,illum=Math.max(0,Math.min(100,Math.round(AS.pos(t,la,lo).illum)))/100,
    x=lon=>(lon+180)/360*100,y=lat=>(90-lat)/180*100,grid='rgba(255,255,255,.24)';
  const lines=[.25,.5,.75].map(f=>`<line x1="${360*f}" y1="0" x2="${360*f}" y2="180" stroke="${grid}" stroke-width="${f===.5?.6:.35}" vector-effect="non-scaling-stroke"/>`).join('')+
    [-66.56,-23.44,0,23.44,66.56].map(l=>`<line x1="0" y1="${90-l}" x2="360" y2="${90-l}" stroke="${grid}" stroke-width=".5" ${l===0?'':'stroke-dasharray="3 2"'} vector-effect="non-scaling-stroke"/>`).join('');
  const land=typeof NE_LAND_D==='string'?`<path d="${NE_LAND_D}" fill="#608579" fill-rule="evenodd"/><path d="${NE_LAND_D}" fill="none" stroke="#93adab" stroke-width=".6" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>`:'';
  const at=(k,lon,lat,html,dy=-50)=>`<div class="skM" style="left:${x(lon)+k*100}%;top:${y(lat)}%;transform:translate(-50%,${dy}%)">${html}</div>`;
  let marks='';for(const k of [-1,0,1]){marks+=at(k,w.sunLon,w.sunLat,skySunMark())+at(k,w.moonLon,w.moonLat,moonDisc(illum,w.waxing!==(la<0),18))+at(k,lo,la,`<svg width="13.5" height="18" viewBox="0 0 36 48" aria-hidden="true"><path d="${SKY_PIN}" fill="#E53935" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="18" cy="18" r="6" fill="#fff"/></svg>`,-96)}
  return `<svg class="bg" viewBox="0 0 360 180" preserveAspectRatio="none" aria-hidden="true"><rect width="360" height="180" fill="#172b40"/>${land}${lines}<path d="${skyNightPath(w)}" fill="rgba(8,13,32,.69)" fill-rule="nonzero"/></svg>${marks}`}
function skyMapCard(d){const t=skyInstant(),k=S.skyStep==null?2:S.skyStep;
  HELP.skyMap=[_t('Mapa dňa a noci'),htext(_t('Ťahaním po mape sa posúvaš v čase, šírka mapy je jeden deň. Tlačidlami so šípkami vyberáš krok 15 minút, 1 hodina, 1 deň alebo 7 dní; krok platí aj pre šípky pri dátume. Tlačidlo Teraz vráti čas na súčasnosť.'))+
    htext(_t('Noc je tam, kde je Slnko viac ako 0,833° pod obzorom. Slnko a Mesiac stoja nad miestom, nad ktorým sú práve v zenite; červená špendlíková značka je zvolená lokalita. Polohy sa počítajú v aplikácii, nie sú to merania.'))];
  return `<div class="card skMapCard"><div class="skMapHead"><b>${_t('Mapa dňa a noci')}</b><div class="skStep"><button id="skStepPrev" aria-label="${_t('Predchádzajúci krok')}">${nav('Back',17,C.blue)}</button><span>${SKY_STEPS[k]}</span><button class="flip" id="skStepNext" aria-label="${_t('Nasledujúci krok')}">${nav('Back',17,C.blue)}</button></div><span class="skTime" id="skTime">${hhmm(t)}</span></div>
   <div class="skWorld" id="skWorld" role="img" aria-label="${_t('Mapa dňa a noci')}">${skyWorldHtml(t)}</div>
   <div class="skMapFoot">${info(_t('Údaje mapy: Natural Earth'),'skyMap')}</div></div>`}
/** The handlers of the map card: the step buttons and the drag; a drag across midnight shows the next day. */
function skyMapInit(){const nx=v=>{S.skyStep=((S.skyStep==null?2:S.skyStep)+v+SKY_STEPS.length)%SKY_STEPS.length;const sp=document.querySelector('.skStep span');if(sp)sp.textContent=SKY_STEPS[S.skyStep]};
  $('skStepPrev').onclick=()=>nx(-1);$('skStepNext').onclick=()=>nx(1);
  const w=$('skWorld');w.onpointerdown=e=>{e.preventDefault();let lx=e.clientX;
    const mv=ev=>{const el=$('skWorld');if(!el)return;const W=Math.max(1,el.getBoundingClientRect().width),dx=ev.clientX-lx;lx=ev.clientX;const before=S.skyDay;skySetT(skyInstant()-dx*86400/W);
      if(S.skyDay!==before){renderSky();return}el.innerHTML=skyWorldHtml(S.skyT);const tt=$('skTime');if(tt)tt.textContent=hhmm(S.skyT)};
    const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up)};
    window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up)};
}
function skyBindMode(){const m=$('skMode');if(m)m.onclick=()=>{S.skyMap=!S.skyMap;renderSky()}}
/** The chart as high as the map card (in Android both fill the same window): the card of the map is a 2 px frame, 8 px of padding above and below, a 28 px
 *  header, a gap of 9 px (as the switch is from the edge of the card), the map of the proportions 2:1 and a 28 px foot with the info button. */
const skyMapCardHeight=w=>2+16+28+9+Math.round((w-26)/2)+28;
/** The chart takes what is left of that height under its own header; skyAdj is the difference measured once (skyFitChart), if the layout adds anything. */
function skyChartHeight(){const el=$('skyCh'),c=el&&el.closest('.card');if(!c)return 320;const over=c.offsetHeight-el.offsetHeight;return Math.max(240,skyMapCardHeight(c.offsetWidth)-over+(S.skyAdj||0))}
/** After the chart is drawn: when its card is not as high as the card of the map, the chart is drawn once more with the difference taken off. */
function skyFitChart(){const el=$('skyCh'),c=el&&el.closest('.card');if(!c)return;const d=Math.round(c.offsetHeight-skyMapCardHeight(c.offsetWidth));
  if(d&&!S._skyFit){S._skyFit=true;S.skyAdj=(S.skyAdj||0)-d;renderSky()}else S._skyFit=false}
