// Order of the Nearby events list as in Perun Weather for Android 1.6.1 (EventSort.kt, AlertEvents.kt): Time (newest first),
// Distance (nearest first), Strength / Count (largest first, always grouped) and Alphabetically (by the card title), a
// direction toggle and "Group by type". Ties go newest first in both directions; items without a value (an earthquake
// without a magnitude, a place not known yet) stay last in both directions. The order is remembered in ui.events as
// eventsSort, eventsGroup and eventsReversed (Android perun_events) and goes into the settings backup.
'use strict';

const EV_SORTS=['newest','nearest','strength','az'];
/** The default direction of the values: newest and largest first are descending, nearest and A-Z ascending. */
const EV_ASC={newest:false,nearest:true,strength:false,az:true};
/** The kinds of the list in the order of the grouped list (a disaster comes with GDACS). */
const EV_KINDS=['q','s','f','d'];

Object.entries({'Zoradiť':'Sort by','Sila / počet':'Strength / Count','Abecedne':'Alphabetically','podľa typu':'by type',
  'Zoskupiť podľa typu':'Group by type','Obrátiť poradie':'Reverse order','Najnovšie prvé':'Newest first','Najstaršie prvé':'Oldest first',
  'Najbližšie prvé':'Nearest first','Najvzdialenejšie prvé':'Farthest first','Najsilnejšie prvé':'Strongest first','Najslabšie prvé':'Weakest first',
  'Od A po Z':'A to Z','Od Z po A':'Z to A','Sila sa porovnáva len v rámci typu':'Strength compares within a type only',
  'Zoradenie zoznamu: $1':'List order: $1','Búrky':'Storms','Čas':'Time','Vzdialenosť':'Distance'})
  .forEach(([k,v])=>{if(!(k in EN))EN[k]=v});

// ---------- the order (EventOrder) ----------
function evOrder(){const e=nbUi();return {sort:EV_SORTS.includes(e.eventsSort)?e.eventsSort:'newest',grouped:e.eventsGroup===true,reversed:e.eventsReversed===true}}
const evGroups=o=>o.grouped||o.sort==='strength';
/** The direction of the values: true is ascending (oldest, nearest, weakest, A first). */
const evAscending=o=>EV_ASC[o.sort]!==o.reversed;
/** Another sort starts in its default direction; Strength turns grouping on and keeps it on afterwards. */
const evChoose=(o,s)=>({sort:s,grouped:o.grouped||s==='strength',reversed:s===o.sort?o.reversed:false});
const evToggleGroup=o=>o.sort==='strength'?o:{...o,grouped:!o.grouped};
function evWrite(o){nbWrite({eventsSort:o.sort,eventsGroup:o.grouped,eventsReversed:o.reversed})}

// ---------- the sort ----------
const evKm=e=>e.kind==='s'||e.kind==='f'?e.nearestKm:e.dist;
/** Magnitude, strike count or detection count; null for an earthquake without a magnitude. */
const evStrength=e=>e.kind==='s'||e.kind==='f'?e.count:e.kind==='d'?e.level+1:e.mag;
/** The card title; null while the place of a storm or a fire is not known yet. */
function evTitle(e){const p=placeOf(e);if(e.kind==='d')return gdTitle(e,p);return e.kind==='s'?(p?stormTitle(p):null):e.kind==='f'?(p?fireTitle(p):null):quakeTitle(e,p)}
/** The list in the chosen order, as [{kind, items}]: one block without a kind, or one block per type when grouped (empty types left out). */
function evSort(items,o){
  const col=new Intl.Collator(LANG==='en'?'en':'sk',{sensitivity:'accent'});
  const titles=o.sort==='az'?new Map(items.map(e=>[e.id,(evTitle(e)||'').trim()||null])):null;
  const miss=e=>o.sort==='nearest'?!Number.isFinite(evKm(e)):o.sort==='strength'?!Number.isFinite(evStrength(e)):o.sort==='az'?titles.get(e.id)==null:false;
  const asc=evAscending(o);
  const cmp=(a,b)=>{const ma=miss(a),mb=miss(b);if(ma!==mb)return ma?1:-1;
    if(!ma){const d=o.sort==='az'?col.compare(titles.get(a.id),titles.get(b.id)):o.sort==='nearest'?evKm(a)-evKm(b):o.sort==='strength'?evStrength(a)-evStrength(b):a.time-b.time;
      if(d)return asc?d:-d}
    return b.time-a.time||(a.id<b.id?-1:a.id>b.id?1:0)};
  if(!evGroups(o))return items.length?[{kind:null,items:[...items].sort(cmp)}]:[];
  return EV_KINDS.map(k=>({kind:k,items:items.filter(e=>(e.kind||'q')===k).sort(cmp)})).filter(g=>g.items.length)}

// ---------- the list headings ----------
const EV_HEAD={q:()=>[_t('Zemetrasenia'),quakeMark],s:()=>[_t('Búrky'),boltMark],f:()=>[_t('Požiare'),flameMark],d:()=>[_t('Katastrofy'),disasterMark]};
/** A small heading of a type with its icon and the count (grouped list). */
function evHeading(g){const h=EV_HEAD[g.kind];if(!h)return '';const [name,mark]=h();
  return `<div class="evGroupH">${mark('#9AA6B7',16)}<b>${esc(name)}</b><span>${g.items.length}</span></div>`}

// ---------- the sort bar next to the title ----------
const EV_LABEL={newest:'Čas',nearest:'Vzdialenosť',strength:'Sila / počet',az:'Abecedne'};
const EV_DIR={newest:['Najnovšie prvé','Najstaršie prvé'],nearest:['Najbližšie prvé','Najvzdialenejšie prvé'],strength:['Najsilnejšie prvé','Najslabšie prvé'],az:['Od A po Z','Od Z po A']};
const evSummary=o=>[_t(EV_LABEL[o.sort]),o.grouped||o.sort==='strength'?_t('podľa typu'):null].filter(Boolean).join(' · ');
const evDirection=o=>_t(EV_DIR[o.sort][o.reversed?1:0]);
// The icon of Android (PerunGlyphs.kt Sort and SortUp): three bars getting shorter and an arrow, up for ascending and down for descending.
const EV_ARROW={up:'<path d="M3 6h10M3 12h7.5M3 18h5"/><path d="M17.5 20V4M14 7.5L17.5 4 21 7.5"/>',down:'<path d="M3 6h10M3 12h7.5M3 18h5"/><path d="M17.5 4v16M14 16.5L17.5 20 21 16.5"/>'};
function evBarHtml(){const o=evOrder(),dir=evDirection(o),rev=_t('Obrátiť poradie')+': '+dir;
  const item=(k)=>`<button class="evItem" role="menuitemradio" aria-checked="${o.sort===k}" data-evsort="${k}"><span class="evRadio${o.sort===k?' on':''}"></span>${esc(_t(EV_LABEL[k]))}</button>`;
  const locked=o.sort==='strength';
  return `<span class="evBar"><button class="evSum" id="evSum" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(_t('Zoradenie zoznamu: $1').replace('$1',evSummary(o)))}">${esc(evSummary(o))}</button>`+
    `<button class="evDir" id="evDir" aria-label="${esc(rev)}" data-tip="${esc(rev)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#BBC4D2" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${evAscending(o)?EV_ARROW.up:EV_ARROW.down}</svg></button>`+
    `<div class="evMenu" id="evMenu" role="menu" hidden><div class="evMenuT">${esc(_t('Zoradiť'))}</div>${EV_SORTS.map(item).join('')}<hr>`+
    `<button class="evItem${locked?' off':''}" role="menuitemcheckbox" aria-checked="${evGroups(o)}" data-evgroup${locked?' disabled':''}><span class="evCheck${evGroups(o)?' on':''}"></span><span>${esc(_t('Zoskupiť podľa typu'))}${locked?`<small>${esc(_t('Sila sa porovnáva len v rámci typu'))}</small>`:''}</span></button></div></span>`}
let EV_CLOSE=false;
function evMenu(open){const m=$('evMenu'),b=$('evSum');if(!m||!b)return;m.hidden=!open;b.setAttribute('aria-expanded',open?'true':'false')}
/** The sort bar lives in the head of the card; the choices write the order and draw the tab again. */
function evBind(){const sum=$('evSum'),dir=$('evDir'),m=$('evMenu');if(!sum||!m)return;
  if(!EV_CLOSE){EV_CLOSE=true;document.addEventListener('click',ev=>{if(!ev.target.closest('.evBar'))evMenu(false)});document.addEventListener('keydown',ev=>{if(ev.key==='Escape')evMenu(false)})}
  sum.onclick=ev=>{ev.stopPropagation();evMenu(m.hidden)};
  dir.onclick=()=>{const o=evOrder();hideTip();evWrite({...o,reversed:!o.reversed});keepScroll(renderAlerts)};
  m.querySelectorAll('[data-evsort]').forEach(b=>b.onclick=()=>{evWrite(evChoose(evOrder(),b.dataset.evsort));evMenu(false);keepScroll(renderAlerts)});
  const g=m.querySelector('[data-evgroup]');if(g)g.onclick=()=>{if(g.disabled)return;evWrite(evToggleGroup(evOrder()));evMenu(false);keepScroll(renderAlerts)}}

// ---------- style ----------
(function(){const s=document.createElement('style');s.textContent=`
.nbHeadSort{position:relative;display:flex;align-items:center;gap:8px}
.nbHeadSort>span:first-child{flex:1;min-width:0}
/* The 36 px buttons of the order sit on the title without making its row higher: the title stands where "Prehľad výstrah" stands. */
.evBar{position:absolute;right:0;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:2px}
.evSum{background:none;border:0;color:#9AA6B7;font:inherit;font-size:13px;font-weight:400;min-height:36px;padding:0 8px;border-radius:8px;cursor:pointer}
.evSum:hover,.evDir:hover{background:rgba(255,255,255,.07)}
.evDir{background:none;border:0;color:#9AA6B7;width:36px;height:36px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.evMenu{position:absolute;right:0;top:100%;z-index:40;min-width:250px;background:#202833;border:1px solid #4B586C;border-radius:12px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.45)}
.evMenu[hidden]{display:none}
.evMenuT{font-size:12px;color:#9AA6B7;padding:6px 10px 4px}
.evMenu hr{border:0;border-top:1px solid #4B586C;margin:6px 4px}
.evItem{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:none;border:0;color:#E8EAF0;font:inherit;font-size:14px;padding:8px 10px;border-radius:8px;cursor:pointer}
.evItem:hover:not([disabled]){background:rgba(255,255,255,.07)}
.evItem small{display:block;font-size:12px;color:#9AA6B7}
.evItem.off{color:#9AA6B7;cursor:default}
.evRadio,.evCheck{flex:none;width:16px;height:16px;border:2px solid #9AA6B7;box-sizing:border-box}
.evRadio{border-radius:50%}.evCheck{border-radius:4px}
.evRadio.on{border-color:#4FC3F7;background:radial-gradient(#4FC3F7 45%,transparent 50%)}
.evCheck.on{border-color:#4FC3F7;background:#4FC3F7}
.evItem.off .evCheck.on{background:rgba(79,195,247,.45);border-color:rgba(79,195,247,.45)}
.evGroupH{display:flex;align-items:center;gap:6px;margin:12px 4px 4px;font-size:12px;color:#9AA6B7}
.evGroupH:first-child{margin-top:2px}
.evGroupH b{font-weight:600}
.evGroupH span{margin-left:2px;opacity:.8}
`;document.head.appendChild(s)})();
