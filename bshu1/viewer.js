import {spots, names, findSpots} from './stations.mjs';
import {createPlan} from './plan.js';

const $ = id=> document.getElementById(id);
const q = (selector,root=document)=>Array.from(root.querySelectorAll(selector));
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const clamp = (n,low,high)=>Math.min(high,Math.max(low,n));
const byId = id=>spots.find(s=>s.id===Number(id));
// Plan numbers identify equipment. The desk coordinates determine the order of the labels.
const rows=[0,1].map(group=>spots.filter(s=>s.group===group).sort((a,b)=>a.x-b.x).map(s=>s.id));
const [operators,wallDesks]=rows;
const pinOrder=[41,...rows.flatMap(([left,center,right])=>[center,left,right]),80,81];
const stage=$('stage'), canvas=$('view'), markers=$('markers'), query=$('query');
const host=window.frameElement;
const d2r=Math.PI/180;
const animations=matchMedia('(prefers-reduced-motion: reduce)');
let renderer,cam,hall,frame,transition,selected=0,highlight=0,mode='all',labels=true;
let W=0,H=0,queued=0, list=[],active=-1, planMoved=false;
const markersById=new Map(), slots=new Map();
const pointers=new Map();
let gesture=null;
let THREE,flat,observer,closed=false;

function buildMenu(){
    const groups=['Стол операторов','У стены','ИС и общие экраны'];
    const icons=['desk','chair','laptop'];
    $('groups').innerHTML=groups.map((name,i)=>`<div class="group">
        <h3>${icon(icons[i])}${name}</h3>
        ${spots.filter(s=>Math.min(s.group,2)===i).map(s=>`
        <button type="button" class="place" data-id="${s.id}" title="${s.name} · ${s.code}">
            <span class="num">${s.number}</span>${s.id===41?'ЭКП · 2 телевизора':s.name}<code>${s.code}</code>
        </button>`).join('')}</div>`).join('');
    for (const b of q('.place')){
        const id=Number(b.dataset.id);
        b.onclick=()=>choose(id);
        b.onpointerenter=e=>{if(e.pointerType==='mouse')hover(id,false)};
        b.onpointerleave=()=>hover(0);
        b.onfocus=()=>hover(id,false);
        b.onblur=()=>hover(0);
    }
}
function showResults(){
    list=findSpots(query.value);
    active=query.value.trim()&&list.length?0:-1;
    $('results').innerHTML=list.map((s,i)=>`<button type="button" data-id="${s.id}" class="${i===active?'active':''}"><span class="num">${s.number}</span>${s.name}<code>${s.code}</code></button>`).join('') || '<p>Совпадений нет. Введите название АРМ, номер от 1 до 9 или KKS.</p>';
    for (const b of q('#results button')){
        b.onclick=()=>choose(Number(b.dataset.id));
        b.onpointerenter=e=>{if(e.pointerType==='mouse')hover(Number(b.dataset.id),false)};
        b.onpointerleave=()=>hover(0);
    }
    $('find').classList.add('open'); $('results').hidden=false;
    query.setAttribute('aria-expanded','true');
}
function closeResults(){
    if(!$('find').classList.contains('open'))return;
    $('find').classList.remove('open'); $('results').hidden=true;
    query.setAttribute('aria-expanded','false');
    query.value='';query.blur();
    hover(0);
}
function wireSearch(){
    $('search-toggle').onclick=()=>{showResults();query.focus()};
    query.oninput=query.onfocus=showResults;
    query.onkeydown=e=>{
        if(e.key==='Enter'&&list.length){e.preventDefault();choose(list[Math.max(0,active)].id)}
        if(!['ArrowDown','ArrowUp'].includes(e.key)||!list.length)return;
        e.preventDefault();
        active=active===-1?(e.key==='ArrowDown'?0:list.length-1):(active+(e.key==='ArrowDown'?1:-1)+list.length)%list.length;
        q('#results button').forEach((el,i)=>{
            el.classList.toggle('active',i===active);
            if(i===active)el.scrollIntoView({block:'nearest'});
        });
        hover(list[active].id,false);
    };
    $('cancel').onclick=closeResults;
    document.addEventListener('pointerdown',e=>{if(!e.target.closest('#find'))closeResults()});
    document.addEventListener('focusin',e=>{if(!e.target.closest('#find'))closeResults()});
}
function newPins(){
    for(const s of spots){
        const b=document.createElement('button');
        b.type='button'; b.dataset.id=s.id;
        b.setAttribute('aria-label',`№ ${s.number}. ${s.name}, ${s.code}`);
        b.onpointerenter=e=>{if(!pointers.size&&e.pointerType==='mouse')hover(s.id)};
        b.onpointerleave=()=>hover(0);
        b.onclick=e=>{if(flat||e.detail===0)choose(s.id)};
        markers.appendChild(b);
        const leader=document.createElementNS('http://www.w3.org/2000/svg','g');
        leader.innerHTML='<path/><circle r="2.3"/>';
        $('leaders').appendChild(leader);
        markersById.set(s.id,{b,leader});
    }
    stylePins();
}
function annotatedPlan(){
    return (flat||mode==='top'&&!planMoved&&!selected)&&H>=304&&(W>=670||H>W);
}
function stylePins(){
    stage.classList.toggle('annotated',annotatedPlan());
    for(const s of spots){
        const m=markersById.get(s.id);
        const on=selected===s.id, tv=s.id===41;
        const named=(selected&&!flat||annotatedPlan())&&!tv;
        m.b.className='pin'+(tv?' tv':'')+(on?' selected':'')+(named?' named':'');
        m.b.innerHTML=tv?`${s.number}${icon('two')}${s.code}`:(named?`${s.number}<strong>${s.name}</strong>`:String(s.number));
        m.b.setAttribute('aria-pressed',String(on));
        m.b.hidden=false;
    }
    for(const m of markersById.values()){
        m.w=m.b.offsetWidth;m.h=m.b.offsetHeight;
    }
}
function hover(id,show=true){
    if(highlight===id&&(!id||!$('tip').hidden))return;
    highlight=id;
    for(const [k,m] of markersById)m.b.classList.toggle('hot',k===id);
    q('.place').forEach(b=>b.classList.toggle('hot',Number(b.dataset.id)===id));
    if(hall)hall.highlight(id||selected);
    flat?.highlight(id||selected);
    const p=slots.get(id);
    const tip=$('tip');
    tip.hidden=!(show&&p&&id&&id!==selected&&labels&&!pointers.size);
    if(!tip.hidden){
        const s=byId(id);
        tip.innerHTML=`${s.name}<code>${s.code}</code>`;
        const x=clamp(p.x-tip.offsetWidth/2,6,W-tip.offsetWidth-6);
        const y=p.y>116?p.y-tip.offsetHeight-19:p.y+19;
        tip.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px)`;
    }
    invalidate();
}
function visible(id){
    if(flat||!selected)return true;
    const group=byId(selected).group;
    return byId(id).group===group||([0,3].includes(group)&&[0,3].includes(byId(id).group));
}
function project(v){
    const p=v.clone().project(cam);
    return {x:(1+p.x)*W/2,y:(1-p.y)*H/2};
}
const intersects=(a,b)=>a.l<b.r+3&&a.r>b.l-3&&a.t<b.b+3&&a.b>b.t-3;
function planLabels(){
    const map=new Map();
    const p=id=>flat?flat.project(byId(id).x,byId(id).z):project(hall.targets.get(id).base);
    const half=id=>markersById.get(id).w/2;
    const scale=flat?flat.scale:frame.s;
    if(W<H){
        const floor=flat?W/2:project(hall.point(0,0,0)).x;
        const outside=scale*3.1+12;
        const leftX=id=>Math.max(half(id)+9,floor-outside-half(id));
        const rightX=id=>Math.min(W-half(id)-9,floor+outside+half(id));
        const top=Math.max(77,p(80).y+3);
        const step=clamp(H*.07,32,42);
        map.set(81,{x:leftX(81),y:top});
        map.set(80,{x:rightX(80),y:top});
        const main=Math.max(top+step*3,p(operators[1]).y+12);
        const rear=Math.max(top+step*2,p(wallDesks[1]).y+5);
        map.set(41,{x:rightX(41),y:main-2*step});
        for(let i=0;i<3;i++){
            map.set(operators[i],{x:rightX(operators[i]),y:main+(i-1)*step});
            map.set(wallDesks[i],{x:leftX(wallDesks[i]),y:rear+(i-1)*step});
        }
    }else{
        const upper=flat?flat.project(1192,472).y:project(hall.point(0,0,-2.86)).y;
        const lower=flat?flat.project(1192,736).y:project(hall.point(0,0,2.77)).y;
        const first=Math.max(80,upper-clamp(H*.17,55,120));
        const last=Math.min(H-27,lower+clamp(H*.14,42,90));
        const x80=Math.max(half(80)+17,p(80).x);
        map.set(80,{x:x80,y:first+8});
        map.set(81,{x:Math.max(half(81)+7,p(81).x),y:Math.min(lower-12,p(81).y+42)});
        const spacing=Math.max(118,scale*1.6);
        const tv=p(41).x;
        const main=[Math.max(x80+half(80)+half(operators[0])+12,tv-116),tv+110,tv+110+spacing];
        const back=Math.max(half(wallDesks[0])+153,p(wallDesks[1]).x);
        for(let i=0;i<3;i++){
            map.set(operators[i],{x:main[i],y:first});
            map.set(wallDesks[i],{x:back+(i-1)*132,y:last});
        }
        map.set(41,{x:tv,y:upper-23});
    }
    return map;
}
function groupLabels(){
    const row=[];
    if(!selected)return new Map();
    for(const s of spots){
        if(!visible(s.id)||s.id===41)continue;
        const m=markersById.get(s.id), t=hall.targets.get(s.id);
        const p=project(hall.point(0,.84,.27).applyMatrix4(t.local));
        if(p.x<-5||p.x>W+5||p.y<-4||p.y>H+4)continue;
        const seat=project(hall.point(0,.15,1.07).applyMatrix4(t.local));
        const y=clamp(Math.max(p.y+34,seat.y+18),78,H-78);
        row.push({id:s.id,base:p.x,x:seat.x,y,w:m.w});
    }
    // Keep names in the same left-to-right order as the desks, including the reverse view.
    row.sort((a,b)=>a.base-b.base);
    const gap=W>600?10:5;
    const total=row.reduce((n,r)=>n+r.w,0)+gap*(row.length-1);
    if(total>W-10)return new Map();
    let k=0;
    const center=clamp(row.reduce((n,r)=>n+r.x,0)/Math.max(row.length,1),total/2+6,W-total/2-6);
    let left=6;
    for(const item of row){
        const x=center-total/2+k+item.w/2;
        const ideal=item.base<center?Math.min(item.x,x):Math.max(item.x,x);
        item.x=Math.max(left+item.w/2,ideal);
        left=item.x+item.w/2+gap;
        k+=item.w+gap;
    }
    let right=W-6;
    for(const item of row.reverse()){
        item.x=Math.min(right-item.w/2,item.x);
        right=item.x-item.w/2-gap;
    }
    return new Map(row.map(item=>[item.id,item]));
}
function positionPins(){
    const occupied=[];
    const frameBox=stage.getBoundingClientRect();
    for(const el of [document.querySelector('.modes'),$('flat-notice'),$('tags'),document.querySelector('.magnify'),$('hint')]){
        if(!el.getClientRects().length)continue;
        const rect=el.getBoundingClientRect();
        occupied.push({l:rect.left-frameBox.left-3,r:rect.right-frameBox.left+3,
            t:rect.top-frameBox.top-2,b:rect.bottom-frameBox.top+2});
    }
    const planned=flat||annotatedPlan();
    const row=planned?planLabels():groupLabels();
    const candidates=pinOrder.slice();
    if(selected)candidates.unshift(...candidates.splice(candidates.indexOf(selected),1));
    slots.clear();
    for(const id of candidates){
        const s=byId(id), tag=markersById.get(id);
        const {b,leader,w,h}=tag;
        const target=hall?.targets.get(id);
        const setShow=value=>{b.hidden=!value;leader.style.display=value?'':'none'};
        if(!visible(id)||!labels){setShow(false);continue}
        const top=id===41;
        let p;
        if(flat)p=flat.project(s.x,s.z);
        else{
            const anchor=top?target.pin.clone():hall.point(0,.84,.27).applyMatrix4(target.local);
            if(top&&Math.cos(frame.a)<-.03&&frame.t<1.46)anchor.y=.33;
            p=project(anchor);
        }
        if(p.x<-5||p.x>W+5||p.y<-4||p.y>H+4){setShow(false);continue}
        const r=w/2,v=h/2;
        let dx=0,dy=0;
        if(planned){
            dx=row.get(id).x-p.x;dy=row.get(id).y-p.y;
        }else if(top){
            dy=-Math.min(42,Math.max(23,.37*frame.s+11));
            dx=W<550&&!selected?14:0;
        }else if(row.has(id)){
            dx=row.get(id).x-p.x;dy=row.get(id).y-p.y;
        }else if(selected){
            const aim=project(hall.point(0,.23,1.08).applyMatrix4(target.local));
            dx=aim.x-p.x;
            dy=aim.y-p.y+Math.max(13,v);
            if(frame.t>1.55&&Math.abs(dy)<20)dy+=15;
        }else if(s.group===2){
            dx=-clamp(frame.s*.86,26,52);
            dy=id===80?-23:14;
        }else{
            const aim=project(hall.point(0,.28,s.group===1?-.32:1.04).applyMatrix4(target.local));
            dx=aim.x-p.x;dy=aim.y-p.y+17;
            if(s.group===1) dy+=4;
            dx+=(rows[s.group].indexOf(id)-1)*Math.max(1,28-frame.s*.9);
        }
        let pos;
        let best=Infinity;
        const scale=W<500?13:15;
        for(let ring=0;ring<=7;ring++){
            let hit=false;
            for(let step=0;step<(ring?12:1);step++){
                const theta=(step-3)*Math.PI/6;
                let x=Math.round(clamp(p.x+dx+Math.cos(theta)*scale*ring,r+6,W-r-6));
                let y=Math.round(clamp(p.y+dy+Math.sin(theta)*scale*ring,v+6,H-v-6));
                const rect={l:x-r,r:x+r,t:y-v,b:y+v};
                if(occupied.some(o=>intersects(o,rect)))continue;
                const dist=Math.hypot(x-p.x-dx,y-p.y-dy)+.15*Math.hypot(x-p.x,y-p.y);
                if(dist<best){best=dist;pos={x,y,rect};hit=true}
            }
            if(hit)break;
        }
        if(!pos){setShow(false);continue}
        occupied.push(pos.rect);
        const {x,y}=pos;
        setShow(true);
        b.style.transform=`translate(${Math.round(x-r)}px,${Math.round(y-v)}px)`;
        const ax=p.x.toFixed(1),ay=p.y.toFixed(1);
        leader.children[0].setAttribute('d',`M${ax} ${ay} L${x} ${y}`);
        leader.children[1].setAttribute('cx',ax);leader.children[1].setAttribute('cy',ay);
        slots.set(id,pos);
    }
}
function basis(a,t){
    const sa=Math.sin(a),ca=Math.cos(a),st=Math.sin(t),ct=Math.cos(t);
    return {right:hall.point(ca,0,-sa),up:hall.point(-sa*st,ct,-ca*st),from:hall.point(sa*ct,st,ca*ct)};
}
function boxFor(points,a,t){
    const {right,up}=basis(a,t);
    const u=points.map(p=>p.dot(right)),v=points.map(p=>p.dot(up));
    const l=Math.min(...u),b=Math.min(...v),r=Math.max(...u),h=Math.max(...v);
    return {width:r-l,height:h-b,x:(r+l)/2,y:(b+h)/2};
}
function fit(key){
    const unit=key==='unit',top=key==='top';
    const mini=H<300,portrait=W<H;
    const w=W-(W>900?128:W>600?94:42), h=H-(mini?72:W<600?94:101);
    const t=(top?89.997:unit?54:portrait?53:46)*d2r;
    const limit=unit?hall.limits.filter(v=>v.x<.18):hall.limits.slice();
    if(unit)limit.push(hall.point(.2,0,-2.8),hall.point(.2,2.77,-2.8),hall.point(.2,-.4,3.2));
    let a=top?(portrait?Math.PI/2:0):unit?-.23:-.4;
    if(!top){
        for(let i=unit?9:13;i<=(portrait?78:60);i++){
            const next=(portrait?i:-i)*d2r;
            const projected=boxFor(limit,next,t);
            a=next;
            if(projected.width/projected.height<=w/h)break;
        }
    }
    const bounds=boxFor(limit,a,t);
    const s=Math.max(.5,Math.min(w/bounds.width,h/bounds.height));
    const {right,up,from}=basis(a,t);
    const center=hall.point(unit?-6.65:.69,1,0);
    const c=from.multiplyScalar(center.dot(from)).addScaledVector(right,bounds.x+(portrait?0:8)/s)
        .addScaledVector(up,bounds.y+(mini?15:12)/s);
    return {a,t,c,s};
}
function focus(id){
    const s=byId(id);
    const p=hall.targets.get(id);
    const group=spots.filter(o=>o.group===s.group);
    const center=group.reduce((v,o)=>v.add(hall.targets.get(o.id).base),hall.point(0,0,0)).divideScalar(group.length);
    const ops=s.group===0||s.group===3;
    const top=mode==='top';
    const t=(top?89.997:s.id===41?21:ops?33:39)*d2r;
    const a=top?0:s.angle+(s.id===41?0:ops?-.215:.17);
    const c=center.lerp(p.base,.31);
    const {right,up}=basis(a,t);
    if(ops){
        c.y=s.id===41?1.64:1.06;
        c.z=s.id===41?-2.17:-1.12;
        if(s.id===41)c.x+=.12;
    }else{
        c.y=.62;
        if(s.group===1)c.z-=.36;
        else c.x+=.39;
    }
    const s1=(W-(W<600?35:100))/(s.group===2?3.5:5.1);
    const s2=(H-(H<300?72:100))/(s.id===41?3.56:ops?4.49:3.34);
    const k=Math.max(2,Math.min(s1,s2));
    c.addScaledVector(up,(ops&&s.id!==41?25:6)/k).addScaledVector(right,W>=550?12/k:0);
    return {a,t,c,s:k};
}
function invalidate(){
    if(!closed&&!queued&&(renderer||flat))queued=requestAnimationFrame(draw);
}
function go(to,smooth=true){
    if(!frame||!smooth||animations.matches){
        frame=to;transition=null;
    }else{
        const diff=to.a-frame.a;
        to.a=frame.a+Math.atan2(Math.sin(diff),Math.cos(diff));
        transition={from:frame,to,start:performance.now(),length:560};
    }
    invalidate();
}
function draw(time){
    queued=0;
    if(flat){positionPins();return}
    if(!W||!H||!frame)return;
    if(transition){
        const {from,to,start,length}=transition;
        const raw=clamp((time-start)/length,0,1);
        const k=raw*raw*(3-2*raw);
        frame={a:from.a+(to.a-from.a)*k,t:from.t+(to.t-from.t)*k,c:from.c.clone().lerp(to.c,k),
            s:Math.exp(Math.log(from.s)*(1-k)+Math.log(to.s)*k)};
        if(raw===1){transition=null;frame=to}else invalidate();
    }
    const {a,t,c,s}=frame;
    const {from,up}=basis(a,t);
    cam.left=-W/2/s;cam.right=-cam.left;cam.top=H/2/s;cam.bottom=-cam.top;
    cam.up.copy(up);cam.position.copy(c).addScaledVector(from,50);cam.lookAt(c);
    cam.updateProjectionMatrix();cam.updateMatrixWorld();
    hall.view(a,t,renderer,selected);
    renderer.render(hall.scene,cam);
    positionPins();
    $('busy').hidden=true;
    stage.dataset.view=selected||mode;
}
function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;
    if(w===W&&h===H || !w || !h)return;
    W=w;H=h;
    if(flat){
        flat.resize(W,H);
        stylePins();invalidate();
        return;
    }
    renderer.setPixelRatio(Math.min(2, Math.max(1.35,window.devicePixelRatio||1)));
    renderer.setSize(W,H,false);
    stylePins();
    hover(0);
    go(selected?focus(selected):fit(mode),false);
}
function setMode(key){
    mode=key;
    planMoved=false;
    q('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===key)));
}
function overview(key){
    closeResults();
    selected=0;hover(0);setMode(key);
    $('catalog').hidden=false;$('detail').hidden=true;
    stage.classList.remove('focused');$('hint').hidden=!!flat||key!=='all';
    hall?.highlight(0);
    if(flat){updatePlan();return}
    if(!renderer)return;
    stylePins();
    if(stage.clientHeight!==H)resize();else go(fit(key));
}
function choose(id){
    if(!id)return;
    closeResults();
    const s=byId(id);
    selected=id;hover(0);
    if(mode!=='top')setMode('unit');
    $('catalog').hidden=true;$('detail').hidden=false;
    stage.classList.add('focused');$('hint').hidden=true;
    $('kind').textContent=`${names[s.group]} · № ${s.number}`;
    $('name').textContent=s.name;$('kks').textContent=s.code;$('where').textContent=s.where;
    if(flat){updatePlan();return}
    if(!renderer)return;
    hall.highlight(id);stylePins();
    const old=frame;
    if(stage.clientHeight!==H){resize();frame=old}
    go(focus(id));
}
function cycle(step){
    const i=spots.findIndex(s=>s.id===selected);
    choose(spots[(i+step+spots.length)%spots.length].id);
}
function pick(x,y){
    if(!hall||!frame)return 0;
    const r=new THREE.Raycaster();
    r.setFromCamera({x:x/W*2-1,y:1-y/H*2},cam);
    return hall.pick(r.ray,()=>true);
}
function manualView(){
    $('hint').hidden=true;
    if(annotatedPlan()){planMoved=true;stylePins()}
}
function zoom(factor,x=W/2,y=H/2,animate=false){
    manualView();
    const source=transition&&animate?transition.to:frame;
    const {right,up}=basis(source.a,source.t);
    const s=clamp(source.s*factor,Math.min(W,H)/48,Math.max(240,Math.min(W,H)*.8));
    const delta=1/source.s-1/s;
    const c=source.c.clone().addScaledVector(right,delta*(x-W/2)).addScaledVector(up,delta*(H/2-y));
    go({...source,s,c},animate);
}
function pan(dx,dy){
    manualView();
    const {right,up}=basis(frame.a,frame.t);
    const c=frame.c.clone().addScaledVector(right,-dx/frame.s).addScaledVector(up,dy/frame.s);
    c.clamp(hall.point(-16,-4,-8),hall.point(17,6,8));
    go({...frame,c},false);
}
function orbit(dx,dy){
    manualView();
    go({...frame,a:frame.a-dx*.008,t:clamp(frame.t+dy*.006,.2,Math.PI/2-.00005)},false);
}
function bindGestures(){
    const position=e=>{
        const rect=stage.getBoundingClientRect();
        return {x:e.clientX-rect.x,y:e.clientY-rect.y};
    };
    const pair=()=>{
        const [p,q]=pointers.values();
        return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,len:Math.max(2,Math.hypot(q.x-p.x,q.y-p.y))};
    };
    stage.addEventListener('contextmenu',e=>e.preventDefault());
    stage.addEventListener('pointerdown',e=>{
        if(!renderer||!frame)return;
        if(e.target!==canvas&&!e.target.closest('.pin'))return;
        if(pointers.size>=2)return;
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        const pos=position(e);
        pointers.set(e.pointerId,pos);
        transition=null;
        gesture={start:pos,last:pos,drag:pointers.size>1,pan:e.shiftKey||e.button!==0,
            from:Number(e.target.closest('.pin')?.dataset.id||0)};
        if(pointers.size===2)gesture.pair=pair();
        hover(0);
        canvas.classList.add('grab');
    });
    stage.addEventListener('pointermove',e=>{
        const pos=position(e);
        if(!pointers.has(e.pointerId)){
            if(!pointers.size&&e.target===canvas&&e.pointerType==='mouse'){
                const id=pick(pos.x,pos.y);
                hover(id);canvas.classList.toggle('hit',!!id);
            }
            return;
        }
        pointers.set(e.pointerId,pos);
        if(pointers.size===2){
            const next=pair(),last=gesture.pair;
            zoom(next.len/last.len,next.x,next.y);
            pan(next.x-last.x,next.y-last.y);
            gesture.pair=next;gesture.drag=true;
        }else{
            if(Math.hypot(pos.x-gesture.start.x,pos.y-gesture.start.y)>5)gesture.drag=true;
            if(!gesture.drag)return;
            const dx=pos.x-gesture.last.x,dy=pos.y-gesture.last.y;
            if(gesture.pan)pan(dx,dy);else orbit(dx,dy);
            gesture.last=pos;
        }
    });
    function finish(e){
        if(!pointers.has(e.pointerId))return;
        pointers.delete(e.pointerId);
        if(pointers.size){gesture.last=[...pointers.values()][0];gesture.drag=true;return}
        canvas.classList.remove('grab','hit');
        if(e.type==='pointerup'&&!gesture.drag&&!gesture.pan){
            const id=gesture.from||pick(gesture.start.x,gesture.start.y);
            if(id)choose(id);
        }
        gesture=null;
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,finish);
    canvas.addEventListener('pointerleave',()=>hover(0));
    stage.addEventListener('wheel',e=>{
        if(!renderer||!frame||e.target.closest('.toolbar,.magnify'))return;
        e.preventDefault();const p=position(e);
        zoom(Math.exp(clamp(-e.deltaY*(e.deltaMode===1?.037:.00155),-.58,.58)),p.x,p.y);
        hover(0);
    },{passive:false});
    $('closer').onclick=()=>zoom(1.4,W/2,H/2,true);
    $('farther').onclick=()=>zoom(1/1.4,W/2,H/2,true);
    $('reset').onclick=()=>overview('all');
    q('[data-mode]').forEach(b=>b.onclick=()=>overview(b.dataset.mode));
}
function wireControls(){
    if(host){
        $('leave').hidden=false;
        document.querySelector('.mark').style.display='none';
        $('leave').onclick=()=>host.dispatchEvent(new Event('bshu1-back'));
        if(host.dataset.theme==='light'){
            document.documentElement.classList.add('light');
            $('theme').innerHTML=icon('moon');
        }
    }
    $('tags').onclick=()=>{
        labels=!labels;
        $('tags').setAttribute('aria-pressed',String(labels));
        hover(0);invalidate();
    };
    $('prev').onclick=()=>cycle(-1);$('next').onclick=()=>cycle(1);
    $('dismiss').onclick=()=>overview('all');
    $('theme').onclick=()=>{
        const light=document.documentElement.classList.toggle('light');
        host?.dispatchEvent(new Event('bshu1-theme'));
        $('theme').innerHTML=icon(light?'moon':'sun');
        document.querySelector('meta[name=theme-color]').content=light?'#f9fbfd':'#101318';
    };
    if(!document.fullscreenEnabled)$('full').hidden=true;
    $('full').onclick=async()=>{
        try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
        catch{$('full').hidden=true}
    };
    document.onfullscreenchange=()=>{
        const on=!!document.fullscreenElement,v=on?'Выйти из полноэкранного режима':'Во весь экран';
        $('full').innerHTML=icon(on?'compress':'expand');
        $('full').setAttribute('aria-label',v);$('full').title=v;
    };
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'){
            if(document.fullscreenElement)return;
            e.preventDefault();
            if($('find').classList.contains('open'))closeResults();
            else if(selected)overview('all');
            else host?.dispatchEvent(new Event('bshu1-back'));
            return;
        }
        if(e.target===query||e.ctrlKey||e.altKey||e.metaKey)return;
        if(e.key==='/'){e.preventDefault();showResults();query.focus();return}
        if(!renderer)return;
        const commands={ArrowRight:()=>orbit(-10,0),ArrowLeft:()=>orbit(10,0),
           ArrowUp:()=>orbit(0,9),ArrowDown:()=>orbit(0,-9),
           '+':()=>zoom(1.2),'=':()=>zoom(1.2),'-':()=>zoom(1/1.2),'0':()=>overview('all')};
        if(Object.hasOwn(commands,e.key)){e.preventDefault();commands[e.key]()}
    });
}
function release3D(){
    cancelAnimationFrame(queued);queued=0;
    pointers.clear();gesture=null;transition=null;
    const old=renderer;
    renderer=cam=hall=frame=null;
    if(old){
        old.dispose();
        if(!old.getContext().isContextLost())old.forceContextLoss();
    }
}
function updatePlan(){
    stage.dataset.view=selected||'top';
    flat.highlight(selected);
    stylePins();invalidate();
}
function fallback(){
    if(flat||closed)return;
    release3D();
    canvas.hidden=true;
    q('.magnify,.modes,#hint,#busy').forEach(el=>el.hidden=true);
    $('flat-notice').hidden=false;
    labels=true;$('tags').setAttribute('aria-pressed','true');
    flat=createPlan(canvas,choose);
    W=H=0;resize();updatePlan();
}
async function start(){
    buildMenu();wireSearch();wireControls();
    host?.dispatchEvent(new Event('bshu1-ready'));
    await document.fonts.ready;
    if(closed)return;
    newPins();
    observer=new ResizeObserver(()=>{if(flat||renderer)resize()});
    observer.observe(stage);
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})||canvas.getContext('webgl',{alpha:true,antialias:true});
    if(!gl)return fallback();
    canvas.addEventListener('webglcontextlost',fallback,{once:true});
    const [engine,{createHall}]=await Promise.all([import('./three.js'),import('./room.js')]);
    if(closed||flat)return;
    THREE=engine;
    renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.shadowMap.needsUpdate=true;
    cam=new THREE.OrthographicCamera(-1,1,1,-1,.1,120);
    hall=createHall();
    bindGestures();
    hall.highlight(selected);
    resize();
}
window.addEventListener('pagehide',e=>{
    if(e.persisted)return;
    closed=true;observer?.disconnect();release3D();
});
start().catch(fallback);
