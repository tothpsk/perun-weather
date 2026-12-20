// Perun Weather 6 – own SVG charts (no Plotly). Time chart as LongForecastScreen.kt / MarineScreen.kt,
// day meteogram as ForecastScreen.kt ForecastMeteogram. Hover = cursor (press and drag on Android), click = pin.
'use strict';
const SVGNS='http://www.w3.org/2000/svg';
const at=(svg,x,y)=>svg.replace('<svg ',`<svg x="${x}" y="${y}" `);
const tx=(s,x,y,c=C.muted,o='')=>`<text x="${x}" y="${y}" fill="${c}" font-size="10" ${o}>${s}</text>`;
const textW=(s,fs=10)=>String(s).length*fs*FSK()*.56;
// Chart text size (Settings → Charts and forecast): the labels of every chart grow by the chosen factor; icons stay.
const FSK=()=>({s:1,m:1.15,l:1.3})[(APP.state.ui||{}).chartFont||'m']||1.15;
const scaleFonts=o=>o.replace(/font-size="([\d.]+)"/g,(m,n)=>+n<9?m:`font-size="${+(n*FSK()).toFixed(2)}"`);
// Cursor groups: every chart of a group follows one cursor; a click pins it, the "Teraz" button pins it to now.
const CUR={};
function cursorGroup(g){return CUR[g]||(CUR[g]={hover:null,pin:null,charts:new Set()})}
// One redraw per frame; charts no longer in the page are dropped, so moving the cursor repaints only what is shown.
function setCursor(g,t,kind='hover'){const G=cursorGroup(g);G[kind]=t;if(G.raf)return;G.raf=requestAnimationFrame(()=>{G.raf=0;const v=G.hover??G.pin;G.charts.forEach(f=>{if(f.el&&!f.el.isConnected){G.charts.delete(f);return}f(v)})})}

// Smoothed path as in LongChart: two passes of a 1-2-1 filter, cubic segments clamped to the neighbours.
// The same smoothing as smoothPath on the values, so marks sit on the drawn line.
function smoothVals(v){const o=v.slice();let a=0;while(a<v.length){if(!ok(v[a])){a++;continue}let b=a;while(b+1<v.length&&ok(v[b+1]))b++;const ys=v.slice(a,b+1);
  for(let r=0;r<2;r++){const c=ys.slice();for(let k=1;k<ys.length-1;k++)ys[k]=.25*c[k-1]+.5*c[k]+.25*c[k+1]}ys.forEach((y,k)=>o[a+k]=y);a=b+1}return o}
// Monotone cubic through the points (Android seaCurve): no overshoot, the curve passes through every value.
function monoPath(p){if(p.length<2)return p.length?`M${p[0][0]} ${p[0][1]}`:'';const n=p.length,dl=[],sl=new Array(n).fill(0);for(let i=0;i<n-1;i++)dl.push((p[i+1][1]-p[i][1])/(p[i+1][0]-p[i][0]));
  sl[0]=dl[0];sl[n-1]=dl[n-2];for(let i=1;i<n-1;i++){const a=dl[i-1],b=dl[i];sl[i]=a*b<=0?0:2*a*b/(a+b)}
  for(let i=0;i<n-1;i++){if(dl[i]===0){sl[i]=0;sl[i+1]=0}else{const a=sl[i]/dl[i],b=sl[i+1]/dl[i],l=Math.hypot(a,b);if(l>3){sl[i]=3/l*a*dl[i];sl[i+1]=3/l*b*dl[i]}}}
  let d=`M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;for(let i=0;i<n-1;i++){const [ax,ay]=p[i],[bx,by]=p[i+1],h=(bx-ax)/3;d+=`C${(ax+h).toFixed(1)} ${(ay+sl[i]*h).toFixed(1)} ${(bx-h).toFixed(1)} ${(by-sl[i+1]*h).toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`}return d}
function smoothPath(pts){if(pts.length<2)return'';const ys=pts.map(p=>p[1]);for(let r=0;r<2;r++){const c=ys.slice();for(let k=1;k<ys.length-1;k++)ys[k]=.25*c[k-1]+.5*c[k]+.25*c[k+1]}
  let d=`M${pts[0][0].toFixed(1)} ${ys[0].toFixed(1)}`;for(let k=0;k<pts.length-1;k++){const x1=pts[k][0],x2=pts[k+1][0],y1=ys[k],y2=ys[k+1],y0=ys[Math.max(k-1,0)],y3=ys[Math.min(k+2,pts.length-1)],lo=Math.min(y1,y2),hi=Math.max(y1,y2),cl=v=>Math.max(lo,Math.min(hi,v));
    d+=`C${(x1+(x2-x1)/3).toFixed(1)} ${cl(y1+(y2-y0)/6).toFixed(1)} ${(x2-(x2-x1)/3).toFixed(1)} ${cl(y2-(y3-y1)/6).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`}return d}
function segments(times,vals,step,x,y){const out=[];let seg=[];for(let i=0;i<times.length;i++){const v=vals[i];if(!ok(v)){if(seg.length)out.push(seg);seg=[];continue}
  if(seg.length&&times[i]-times[i-1]!==step){out.push(seg);seg=[]}seg.push([x(times[i]),y(v)])}if(seg.length)out.push(seg);return out}

// ---------- time chart ----------
// cfg: {title,times,step,start,end,now,metrics:[{id,label,vals,color,axis,unit,dec,kind:'line'|'bar'|'area',dash,band:[lo,hi],barColor}],
//       axes:{id:{zero,fixed:[lo,hi],pct,icon}},isDay(i),windDir:[],group,height,tip,help,legend,hourLabels,badgeDate}
function timeChart(el,cfg){
  const hidden=new Set();const G=cursorGroup(cfg.group||'x');
  function render(){
    const W=Math.max(320,el.clientWidth),H=cfg.height||234,step=cfg.step||3600,start=cfg.start??cfg.times[0],end=cfg.end??cfg.times[cfg.times.length-1]+step;
    const shown=cfg.metrics.filter(m=>!hidden.has(m.id));const axes=[...new Set(shown.map(m=>m.axis))];
    const nl=Math.ceil(axes.length/2),nr=Math.floor(axes.length/2);const left=Math.max(1,nl)*40,right=W-(nr?nr*40:14);
    const top=cfg.compact?34:48,bottom=H-20,wd=right-left;const x=t=>left+(t-start)/(end-start)*wd;
    const idx=cfg.times.map((t,i)=>i).filter(i=>cfg.times[i]>=start-step&&cfg.times[i]<=end);
    const sc={};axes.forEach(a=>{const A=(cfg.axes&&cfg.axes[a])||{};if(A.fixed){sc[a]=A.fixed;return}
      const vs=shown.filter(m=>m.axis===a).flatMap(m=>idx.map(i=>m.vals[i]).concat(m.band?idx.flatMap(i=>[m.band[0][i],m.band[1][i]]):[])).filter(ok);
      let lo=A.zero?0:Math.min(...vs),hi=A.pct?100:Math.max(...vs);if(!vs.length){lo=0;hi=1}if(!(hi>lo))hi=lo+1;if(!A.zero&&!A.pct){const p=(hi-lo)*.1;lo-=p;hi+=p}sc[a]=[lo,hi]});
    const y=(m,v)=>{const [lo,hi]=sc[m.axis];return bottom-(v-lo)/(hi-lo)*(bottom-top)};
    let o=`<svg width="${W}" height="${H}" class="tc" role="img" aria-label="${esc(cfg.title||'')}"><defs><clipPath id="cp${el.id}"><rect x="${left}" y="${top}" width="${wd}" height="${bottom-top}"/></clipPath></defs>`;
    o+=`<g clip-path="url(#cp${el.id})">`;
    // Daylight as one band per day (hour rectangles side by side show seams).
    const spans=cfg.daylight||(cfg.isDay?daylight(start,end):null);
    if(spans)spans.forEach(([a,b])=>{o+=`<rect x="${x(a).toFixed(1)}" y="${top}" width="${Math.max(0,x(b)-x(a)).toFixed(1)}" height="${bottom-top}" fill="#FFFFFF0C"/>`});
    else if(cfg.isDay){let a=null,b=null;const flush=()=>{if(a!=null)o+=`<rect x="${x(a).toFixed(1)}" y="${top}" width="${Math.max(0,x(b)-x(a)).toFixed(1)}" height="${bottom-top}" fill="#FFFFFF0C"/>`;a=null};
      idx.forEach(i=>{if(cfg.isDay(i)){if(a==null)a=cfg.times[i];b=cfg.times[i]+step}else flush()});flush()}
    for(let k=0;k<=4;k++){const yy=top+(bottom-top)*k/4;o+=`<line x1="${left}" x2="${right}" y1="${yy}" y2="${yy}" stroke="${C.edge}" stroke-opacity=".5" stroke-width=".5"/>`}
    if(cfg.zeroLine){const m=shown[0],yy=y(m,0);o+=`<line x1="${left}" x2="${right}" y1="${yy}" y2="${yy}" stroke="#BBC4D2" stroke-opacity=".7"/>`}
    shown.forEach(m=>{const col=typeof m.color==='function'?m.color(3):m.color;
      if(m.band){if(m.kind==='bar')idx.forEach(i=>{const a=m.band[0][i],b=m.band[1][i];if(ok(a)&&ok(b)){const y1=y(m,b),y0=y(m,a);o+=`<rect x="${x(cfg.times[i]-step)}" y="${y1}" width="${x(cfg.times[i])-x(cfg.times[i]-step)}" height="${Math.max(0,y0-y1)}" fill="${col}" fill-opacity=".23"/>`}});
        else{let up=[],dn=[];const flush=()=>{if(up.length>1)o+=`<path d="M${up.join('L')}L${dn.reverse().join('L')}Z" fill="${col}" fill-opacity=".23"/>`;up=[];dn=[]};
          idx.forEach(i=>{const a=m.band[0][i],b=m.band[1][i];if(ok(a)&&ok(b)){up.push(x(cfg.times[i]).toFixed(1)+' '+y(m,b).toFixed(1));dn.push(x(cfg.times[i]).toFixed(1)+' '+y(m,a).toFixed(1))}else flush()});flush()}}
      if(m.kind==='bar'){idx.forEach(i=>{const v=m.vals[i];if(ok(v)&&v>0){const a=x(cfg.times[i]-step),b=x(cfg.times[i]),yy=y(m,v);o+=`<rect x="${a+.25}" y="${yy}" width="${Math.max(.5,b-a-.5)}" height="${Math.max(0,bottom-yy)}" fill="${m.barColor?m.barColor(i):col}"/>`}})}
      else{const segs=segments(cfg.times,m.vals,step,x,v=>y(m,v));
        if(m.kind==='area'){const z=y(m,0);segs.forEach(s=>{o+=`<path d="${smoothPath(s)}L${s[s.length-1][0]} ${z}L${s[0][0]} ${z}Z" fill="${col}" fill-opacity=".18"/>`})}
        segs.forEach(s=>{o+=`<path d="${m.step?('M'+s.map(p=>p.join(' ')).join('L')):m.mono?monoPath(s):smoothPath(s)}" fill="none" stroke="${col}" stroke-width="1.8" ${m.dash?'stroke-dasharray="5 3"':''} stroke-linejoin="round"/>`});
        if(m.marks){const sv=m.mono?m.vals:smoothVals(m.vals);m.marks.forEach(([i,high])=>{const xx=x(cfg.times[i]),yy=y(m,sv[i]);if(xx<left||xx>right)return;o+=high?`<path d="M${xx} ${yy-4}l-4 8h8z" fill="#4FC3F7"/>`:`<path d="M${xx} ${yy+4}l-4-8h8z" fill="#FFA45B"/>`})}}});
    o+='</g>';
    // axes: line in the colour of the first quantity of the axis, unit or icon above
    axes.forEach((a,k)=>{const m=shown.find(s=>s.axis===a),c=typeof m.color==='function'?m.color(3):m.color,isL=k%2===0,ax=isL?left-40*Math.floor(k/2):right+40*Math.floor(k/2),A=(cfg.axes&&cfg.axes[a])||{};
      o+=`<line x1="${ax}" x2="${ax}" y1="${top}" y2="${bottom}" stroke="${c}" stroke-opacity=".7" stroke-width=".7"/>`;
      if(A.icon)o+=at(A.icon(c),isL?ax-26:ax+4,top-24);else o+=tx(m.unit,isL?ax-5:ax+5,top-9,c,isL?'text-anchor="end"':'');
      const [lo,hi]=sc[a];for(let j=0;j<=4;j++){const v=hi-(hi-lo)*j/4;o+=tx(A.fmt?A.fmt(v):num(v,m.axisDec??((hi-lo)/4<2||a==='rain'?1:0)),isL?ax-5:ax+5,top+(bottom-top)*j/4+3.5,c,isL?'text-anchor="end"':'')}});
    // days
    let d0=dayStart(start);const perDay=x(start+86400)-x(start);
    for(let d=d0;d<end;d+=86400){const a=Math.max(left,x(d)),b=Math.min(right,x(d+86400));if(b<=a)continue;if(x(d)>=left)o+=`<line x1="${x(d)}" x2="${x(d)}" y1="${top}" y2="${bottom}" stroke="${C.edge}" stroke-opacity=".6" stroke-width=".7"/>`;
      if(cfg.hourLabels){[6,12,18].forEach(hh=>{const xx=x(d+hh*3600);if(xx>left+8&&xx<right-8)o+=tx(two(hh),xx,bottom+13,'#8C9BB2','text-anchor="middle" font-size="9"')})}
      else{const nm=dayName(d+43200,cfg.now),wd=WS[lt(d+43200).getUTCDay()],full=(nm===_t('Dnes')||nm===_t('Zajtra')?nm:wd)+' · '+dmy(d+43200),mid=wd+' '+lt(d+43200).getUTCDate()+'.',s=textW(full)+6<perDay?full:textW(mid)+4<perDay?mid:lt(d+43200).getUTCDate()+'.';
        if(x(d+43200)>=left&&x(d+43200)<=right)o+=tx(s,(a+b)/2,bottom+14,wd===_t('so')||wd===_t('ne')?'#E8EAF0':C.muted,'text-anchor="middle"')}}
    if(cfg.windDir){idx.forEach(i=>{if(hourOf(cfg.times[i])%12!==0)return;const dir=cfg.windDir[i];if(!ok(dir))return;const xx=x(cfg.times[i]);if(xx<left||xx>right)return;const a=(dir+180)*Math.PI/180,vx=Math.sin(a),vy=-Math.cos(a),cx=xx,cy=top-7,tx_=cx+vx*5,ty_=cy+vy*5,sx=-vy*2,sy=vx*2;
      o+=`<path d="M${cx-vx*5} ${cy-vy*5}L${tx_} ${ty_}M${tx_} ${ty_}L${tx_-vx*3+sx} ${ty_-vy*3+sy}M${tx_} ${ty_}L${tx_-vx*3-sx} ${ty_-vy*3-sy}" stroke="${cfg.dirColor||'#66D17A'}" stroke-width="1" fill="none"/>`})}
    if(cfg.extra)o+=cfg.extra({x,y:v=>y(shown[0],v),top,bottom,left,right});
    // now marker (white) and the cursor layer
    const marker=(t,c,s,by)=>{const xx=x(t);if(xx<left-1||xx>right+1)return'';const w=textW(s,9.5)+6,bx=Math.max(left-3,Math.min(right-w+3,xx-w/2));
      return `<line x1="${xx}" x2="${xx}" y1="${top}" y2="${bottom}" stroke="${c}"/><rect x="${bx}" y="${by}" width="${w}" height="${15*FSK()}" rx="3" fill="${C.badge}"/><text x="${bx+3}" y="${by+11*FSK()}" fill="${c}" font-size="9.5">${s}</text><line x1="${xx}" x2="${xx}" y1="${by+15}" y2="${top}" stroke="${c}" stroke-width=".7"/>`};
    if(cfg.now&&cfg.now>=start&&cfg.now<=end)o+=marker(cfg.now,C.text,_t('Teraz ')+hhmm(cfg.now),0);
    o+=`<g class="cur"></g><rect class="hit" x="${left}" y="${top}" width="${wd}" height="${bottom-top}" fill="transparent"/></svg>`;
    el.innerHTML=scaleFonts(o);const svg=el.querySelector('svg'),cur=svg.querySelector('.cur'),hit=svg.querySelector('.hit');
    const draw=t=>{if(t==null){cur.innerHTML='';return}let bi=-1,bd=1e12;idx.forEach(i=>{const d=Math.abs(cfg.times[i]-t);if(d<bd){bd=d;bi=i}});if(bi<0||bd>step*1.5){cur.innerHTML='';return}
      const tt=cfg.times[bi],xx=x(tt);let s=marker(tt,C.blue,cfg.badgeTime?hhmm(tt):dmy(tt)+' '+hhmm(tt),cfg.compact?17:20);let prev=-1e9;
      shown.map(m=>{const v=m.vals[bi];if(!ok(v))return null;const lv=m.kind!=='bar'&&!m.step&&!m.mono?(m._sv||(m._sv=smoothVals(m.vals)))[bi]:v;return [m,v,Math.max(top,Math.min(bottom,y(m,ok(lv)?lv:v)))]}).filter(Boolean).sort((a,b)=>a[2]-b[2]).forEach(([m,v,yy])=>{
        const c=typeof m.color==='function'?m.color(v):m.color,lab=(m.fmt?m.fmt(v,bi):num(v,m.dec??1)+(m.unit?' '+m.unit:'')),w=textW(lab,9.5)+6,h=15*FSK(),cy=Math.max(Math.max(top,Math.min(bottom-h,yy-h/2)),prev+2);prev=cy+h;
        const cx=xx+6+w<=right?xx+6:xx-6-w;s+=`<circle cx="${xx}" cy="${yy}" r="3" fill="${c}"/><rect x="${cx}" y="${cy}" width="${w}" height="${h}" rx="3" fill="${C.badge}" stroke="${c}"/><text x="${cx+3}" y="${cy+11*FSK()}" fill="${c}" font-size="9.5">${lab}</text>`});
      cur.innerHTML=scaleFonts(s)};
    draw.el=el;G.charts.add(draw);el._draw=draw;draw(G.hover??G.pin);
    const tAt=e=>{const b=svg.getBoundingClientRect();return start+((e.clientX-b.left-left)/wd)*(end-start)};
    hit.onmousemove=e=>setCursor(cfg.group||'x',tAt(e));hit.onmouseleave=()=>setCursor(cfg.group||'x',null);
    hit.onclick=e=>{const g=cursorGroup(cfg.group||'x'),t=tAt(e);setCursor(cfg.group||'x',g.pin!=null&&Math.abs(g.pin-t)<step?null:t,'pin');if(cfg.onPin)cfg.onPin()};
  }
  // legend only for more than one quantity; a click hides or shows a quantity (at least one stays)
  if(cfg.legendEl){if(cfg.metrics.length>1){cfg.legendEl.innerHTML=cfg.metrics.map(m=>{const c=typeof m.color==='function'?m.color(3):m.color;return `<button class="lg" data-id="${m.id}"><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke="${c}" stroke-width="2" ${m.dash?'stroke-dasharray="3 2"':''}/></svg><span style="color:${c}">${m.label}</span></button>`}).join('');
    cfg.legendEl.querySelectorAll('.lg').forEach(b=>b.onclick=()=>{const id=b.dataset.id;if(hidden.has(id))hidden.delete(id);else if(cfg.metrics.length-hidden.size>1)hidden.add(id);b.classList.toggle('off',hidden.has(id));G.charts.delete(el._draw);render()})}else cfg.legendEl.innerHTML=''}
  render();el._render=()=>{G.charts.delete(el._draw);render()};return el}

// ---------- day meteogram ----------
// rows: [{icon:color=>svg,label,kind:'line'|'bar'|'dir',vals,color(i),fmt(i,chosen),zero,minSpan,every3:true,noLabels}]
// next: index of the first hour of the next day (at day.end), when known: the curves run on to it (without its dot)
// and the cursor can reach it as 24:00 (ForecastMeteogram and AqExpandedDay, Android 1.6.0).
function meteogram(el,cfg){let sel=null;
  function render(){const W=Math.max(420,el.clientWidth),rh=cfg.rowH||44,rows=cfg.rows,left=40,right=W-12,wd=right-left,
      // cursor value: from the line to the right; near the right edge it flips to the left of the line
      selX=(xx,w)=>xx+w>right?Math.max(left+2,xx-w-4):Math.max(left+2,xx),top=cfg.symbols?68:44,bottom=top+rows.length*rh,H=bottom+26;
    const {start,end,idx}=cfg.day,times=cfg.times,x=t=>left+(t-start)/(end-start)*wd;const now=cfg.now;
    const nx=cfg.next!=null&&times[cfg.next]===end?cfg.next:null,pts=nx!=null?idx.concat([nx]):idx;
    let o=`<svg width="${W}" height="${H}" class="mg" role="img" aria-label="${esc(cfg.title||_t('Hodinový prehľad'))}">`;
    const spans=cfg.daylight||(cfg.isDay?daylight(start,end):null);
    const dayRects=(y,h,fill)=>spans?spans.map(([a,b])=>`<rect x="${x(a).toFixed(1)}" y="${y}" width="${Math.max(0,x(b)-x(a)).toFixed(1)}" height="${h}" fill="${fill}"/>`).join('')
      :cfg.isDay?idx.filter(i=>cfg.isDay(i)).map(i=>`<rect x="${x(times[i])}" y="${y}" width="${x(Math.min(times[i]+3600,end))-x(times[i])+.3}" height="${h}" fill="${fill}"/>`).join(''):'';
    if(cfg.symbols){o+=`<rect x="${left}" y="40" width="${wd}" height="28" fill="#202833"/>`+dayRects(40,28,'#25303C');
      idx.forEach(i=>{if(hourOf(times[i])%3===1)o+=at(sym(cfg.symbols[i],24,cfg.isDay(i)),x(times[i])+(x(times[i]+3600)-x(times[i]))/2-12,42)})}
    rows.forEach((r,ri)=>{const y0=top+ri*rh,y1=y0+rh;o+=`<rect x="0" y="${y0}" width="${W}" height="${rh}" fill="${ri%2?C.alt:C.panel}"/>`;
      o+=dayRects(y0,rh,'#FFFFFF06');
      o+=`<rect x="0" y="${y0}" width="${W}" height="1" fill="${C.line}"/>`;
      o+=`<g class="rowIcon" data-tip="${esc(r.label)}">${at(r.icon('#FFFFFF'),9,y0+rh/2-11)}<rect x="0" y="${y0}" width="${left-2}" height="${rh}" fill="transparent"/></g>`;
      const vs=(r.kind==='bar'||r.kind==='dir'?idx:pts).map(i=>r.vals[i]).filter(ok);let lo=r.zero?0:Math.min(...vs),hi=Math.max(...vs);if(!vs.length){lo=0;hi=1}
      if(r.minSpan&&hi-lo<r.minSpan){const m=(hi+lo)/2;lo=m-r.minSpan/2;hi=m+r.minSpan/2}if(r.max!=null)hi=Math.max(hi,r.max);if(!(hi>lo))hi=lo+1;
      const base=(r.kind==='bar'&&r.snowMarks)?15:r.marks?(r.markSize||12)+3:3,y=v=>y1-base-(v-lo)/(hi-lo)*Math.max(1,rh-base-16);
      if(r.kind==='bar'){const bw=(x(start+3600)-x(start))*.7,b0=y(0);idx.forEach(i=>{const v=r.vals[i];if(ok(v)&&v>0){const l=Math.max(left,x(times[i])-bw/2),rr=Math.min(right,x(times[i])+bw/2),yy=Math.min(y(v),b0-1);o+=`<rect x="${l}" y="${yy}" width="${Math.max(0,rr-l)}" height="${b0-yy}" fill="${r.color(i)}"/>`}})}
      else if(r.kind!=='dir'){let p=null;idx.forEach(i=>{const v=r.vals[i];if(ok(v)){if(p!=null&&times[i]-times[p]===3600)o+=`<line x1="${x(times[p])}" y1="${y(r.vals[p])}" x2="${x(times[i])}" y2="${y(v)}" stroke="${r.color(i)}" stroke-width="1.4"/>`;o+=`<circle cx="${x(times[i])}" cy="${y(v)}" r="1.3" fill="${r.color(i)}"/>`;p=i}else p=null});
        // 23:00 to 24:00: on to the first hour of the next day, without its dot.
        if(nx!=null&&p!=null&&times[nx]-times[p]===3600&&ok(r.vals[nx]))o+=`<line x1="${x(times[p])}" y1="${y(r.vals[p])}" x2="${x(times[nx])}" y2="${y(r.vals[nx])}" stroke="${r.color(nx)}" stroke-width="1.4"/>`}
      // small marks under the row (the aurora under the hours of the Kp row with a chance), as the snow marks of the precipitation row
      if(r.marks){const ms=r.markSize||12;r.marks.forEach(i=>{const xx=x(times[i]);if(xx>=left&&xx<=right)o+=at(r.markIcon,(xx-ms/2).toFixed(1),(y1-ms-2).toFixed(1))})}
      // labels every 3 h, the selected hour in RainBlue; labels never overlap the selected one
      const selI=sel!=null?pts.find(i=>times[i]===sel):null;const chosen=selI!=null?r.fmt(selI,true):null,cw=chosen?textW(chosen,10):0,cx=selI!=null?selX(x(times[selI]),cw):null;let lastEnd=-1e9;
      // The first hour of the next day (24:00) gets its value only at the cursor.
      pts.forEach(i=>{const isSel=i===selI;if(!(isSel||(hourOf(times[i])%3===0&&times[i]<end)))return;if(r.noLabels&&!isSel)return;const s=isSel?chosen:r.fmt(i,false);if(s==null)return;const w=textW(s,9.5),a=isSel?cx:Math.min(x(times[i]),right-w);
        if(!isSel&&cx!=null&&a<cx+cw+3&&a+w>cx-3)return;if(!isSel&&a<=lastEnd+3)return;
        if(r.kind==='dir'&&ok(r.vals[i])){const ang=(r.vals[i]+180)*Math.PI/180,vx=Math.sin(ang),vy=-Math.cos(ang),c0x=Math.max(left+6,Math.min(right-6,x(times[i]))),c0y=y0+rh/2,tpx=c0x+vx*7,tpy=c0y+vy*7,bx=tpx-vx*4,by=tpy-vy*4,sx=-vy*3,sy=vx*3;
          o+=`<path d="M${c0x-vx*7} ${c0y-vy*7}L${tpx} ${tpy}M${tpx} ${tpy}L${bx+sx} ${by+sy}M${tpx} ${tpy}L${bx-sx} ${by-sy}" stroke="${isSel?C.blue:C.green}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;if(isSel)o+=tx(s,a,y0+11,C.blue,'font-size="9.5" class="selLab"')}
        else o+=tx(s,a,y0+12,isSel?C.blue:r.color(i),isSel?'font-size="9.5" class="selLab"':'font-size="9.5"');lastEnd=a+w})});
    for(let k=0;k<=8;k++){const xx=x(start+k*3*3600);o+=`<line x1="${xx}" x2="${xx}" y1="40" y2="${bottom}" stroke="${C.edge}" stroke-opacity=".23" stroke-width=".5"/>`}
    o+=`<rect x="0" y="${bottom}" width="${W}" height="1" fill="${C.line}"/>`;
    for(let k=0;k<=4;k++){const xx=x(start+k*6*3600);o+=tx(k===4?'24:00':two(k*6)+':00',Math.min(right-28,Math.max(left,xx-14)),bottom+16,C.muted)}
    const marker=(t,c,s,by)=>{const xx=x(t),w=textW(s,9.5)+6,bx=Math.max(left,Math.min(right-w,xx-w/2));return `<line x1="${xx}" x2="${xx}" y1="${by+15}" y2="${bottom}" stroke="${c}"/><g class="mk" data-x="${xx}"><rect x="${bx}" y="${by}" width="${w}" height="${15*FSK()}" rx="3" fill="${C.badge}"/><text x="${bx+3}" y="${by+11*FSK()}" fill="${c}" font-size="9.5">${s}</text></g>`};
    if(now>=start&&now<end)o+=marker(now,'#FFFFFF',_t('Teraz ')+hhmm(now),2);
    if(sel!=null)o+=marker(sel,C.blue,sel>=end?'24:00':hhmm(sel),20);
    o+=`<rect class="hit" x="${left}" y="40" width="${wd}" height="${bottom-40}" fill="transparent"/></svg>`;el.innerHTML=scaleFonts(o);
    const svg=el.querySelector('svg'),hit=svg.querySelector('.hit');
    // Fix the estimated text widths with real ones so cursor labels and badges stay inside the plot.
    if(sel!=null){const sx=x(sel);svg.querySelectorAll('text.selLab').forEach(t=>{let w=0;try{w=t.getComputedTextLength()}catch(e){}if(w)t.setAttribute('x',selX(sx,w))})}
    svg.querySelectorAll('g.mk').forEach(g=>{const t=g.querySelector('text'),r=g.querySelector('rect');let w=0;try{w=t.getComputedTextLength()+6}catch(e){}if(!w)return;const bx=Math.max(left,Math.min(right-w,+g.dataset.x-w/2));r.setAttribute('x',bx);r.setAttribute('width',w);t.setAttribute('x',bx+3)});
    const pick=e=>{const b=svg.getBoundingClientRect(),t=start+(e.clientX-b.left-left)/wd*(end-start);let bi=pts[0],bd=1e12;pts.forEach(i=>{const d=Math.abs(times[i]-t);if(d<bd){bd=d;bi=i}});return times[bi]};
    hit.onmousemove=e=>{const t=pick(e);if(t!==sel){sel=t;render()}};hit.onmouseleave=()=>{sel=el._pin??null;render()};hit.onclick=e=>{el._pin=el._pin===pick(e)?null:pick(e)}}
  render();el._render=render;return el}
