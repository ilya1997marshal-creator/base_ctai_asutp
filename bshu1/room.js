import * as THREE from './three.js';
import {spots, wallPoints, outline} from './stations.mjs';

// One metre on the plan spans 47.25 drawing units. Up is -z.
const X = x => (x - 1152) / 47.25;
const Z = z => (z - 607) / 47.25;
const PI = Math.PI;

export function createHall() {
    const scene = new THREE.Scene();
    const point = (x,y,z) => new THREE.Vector3(x,y,z);
    const model = new THREE.Group();
    const movingWall = new THREE.Group();
    const targets = new Map(), glows = new Map();
    scene.add(model, movingWall);
    const colors = {
        metal:0x9caec0, ivory:0xe6edf2, panel:0xcbd6df, dark:0x28394d, black:0x142232,
        ink:0x122031, blue:0x469bf2, cyan:0x72ddfc, frost:0xc5d5e0, blueGrey:0x53789d
    };
    const flat = new THREE.MeshStandardMaterial({roughness:.72, metalness:.1});
    const lamp = new THREE.MeshBasicMaterial();
    const geom = new Map();
    const batches = new Map();
    const shadowLayer = new Set();
    const idMatrix = new THREE.Matrix4();
    function saved(key, make) {
        if (!geom.has(key)) geom.set(key,make());
        return geom.get(key);
    }
    // Chamfered corners give the desks and chairs a visible edge at every scale.
    function chamfer(w,h,d,r) {
        return saved([w,h,d,r].join(','),()=>{
            const g = new THREE.BoxGeometry(w,h,d,5,5,5);
            const p=g.attributes.position, n=g.attributes.normal;
            const ext=[w/2,h/2,d/2], normal=new THREE.Vector3();
            for(let i=0;i<p.count;i++){
                const v = [p.getX(i),p.getY(i),p.getZ(i)];
                const side=v.map((a,j)=> Math.round(5*Math.abs(a)/ext[j]));
                normal.fromArray(v.map((a,j)=>Math.sign(a)*((side[j]-1)/4))).normalize();
                n.setXYZ(i,normal.x,normal.y,normal.z);
                const u=v.map((a,j)=>Math.sign(a)*(ext[j]-r)+normal.getComponent(j)*r);
                p.setXYZ(i,...u);
            }
            return g;
        });
    }
    const unitBox = new THREE.BoxGeometry();
    const unitPlane = new THREE.PlaneGeometry();
    const mat=(parent,x,y,z,ry=0,rx=0,rz=0)=>{
        const m=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz,'YXZ'));
        m.setPosition(x,y,z);
        return m.premultiply(parent);
    };
    let wall=false;
    function piece(geo,material,color,matrix,noShadow=false){
        const key=[geo.uuid,material.uuid,wall,noShadow].join('.');
        if(!batches.has(key)) batches.set(key,{geo,material,wall,noShadow,parts:[]});
        batches.get(key).parts.push([matrix,color]);
    }
    function box(parent,x,y,z,w,h,d,c,round=0,material=flat){
        const t=mat(parent,x,y,z);
        if(round) piece(chamfer(w,h,d,Math.min(round,w*.49,h*.49,d*.49)),material,c,t);
        else piece(unitBox,material,c,t.scale(point(w,h,d)));
    }
    function tube(parent,x,y,z,r,h,c,steps=12){
        const g=saved('tube'+steps,()=>new THREE.CylinderGeometry(1,1,1,steps));
        piece(g,flat,c,mat(parent,x,y,z).scale(point(r,h,r)));
    }
    function plane(parent,x,y,z,w,h,material,floor=false,color=0xffffff){
        const t=mat(parent,x,y,z,0,floor ? -PI/2:0).scale(point(w,h,1));
        piece(unitPlane,material,color,t,true);
    }
    function paint(w,h,draw){
        const el=document.createElement('canvas');
        el.width=w;el.height=h;
        draw(el.getContext('2d'),w,h);
        const tex=new THREE.CanvasTexture(el);
        tex.colorSpace=THREE.SRGBColorSpace;
        tex.anisotropy=4;
        return tex;
    }
    const textureMaterial=(texture, extra={})=>new THREE.MeshBasicMaterial({map:texture,...extra});
    const softTexture = paint(128,128,(g)=>{
        const grad=g.createRadialGradient(64,64,0,64,64,64);
        grad.addColorStop(0,'rgba(0,12,29,.92)');
        grad.addColorStop(.52,'rgba(0,12,29,.56)');
        grad.addColorStop(1,'rgba(0,12,29,0)');
        g.fillStyle=grad;g.fillRect(0,0,128,128);
    });
    const contact=textureMaterial(softTexture,{transparent:true,opacity:.54,depthWrite:false});
    const faint=textureMaterial(softTexture,{transparent:true,opacity:.24,depthWrite:false});
    function shade(p,x,z,w,d,light=false,y=.012){
        plane(p,x,y,z,w,d,light?faint:contact,true);
    }
    const screenMats = Array.from({length:6},(_,index)=>{
        const quiet = index===5;
        const tex=paint(512,288,(g,w,h)=>{
            const accent=quiet?'#91a7bc':index%2?'#52e3da':'#69bbff';
            const line=quiet?'#6e889d':'#65a5d6';
            g.fillStyle=quiet?'#2d4258':'#0a2645'; g.fillRect(0,0,w,h);
            g.fillStyle=quiet?'#4b6379':'#184e7b';g.fillRect(0,0,w,29);
            g.fillStyle=accent;g.fillRect(11,10,57,8);
            g.fillStyle='#cee7fa';g.fillRect(76,11,45,6);
            for(let i=0;i<5;i++) g.fillRect(410+i*19,11,8,7);
            for (let k=0;k<4;k++){
                g.fillStyle=quiet?'#395269':'#11385e';g.fillRect(10+125*k,38,116,43);
                g.fillStyle=k===3?'#a0b6c8':accent;g.fillRect(17+125*k,45,27,6);
                g.fillStyle='#bef1ff';g.fillRect(17+125*k,59,48,13);
            }
            g.lineWidth=1.5;g.strokeStyle=quiet?'#425d72':'#20517c';
            for(let i=0;i<20;i++){g.beginPath();g.moveTo(12+i*17,96);g.lineTo(12+i*17,266);g.stroke()}
            for(let i=0;i<=10;i++){g.beginPath();g.moveTo(10,96+i*17);g.lineTo(337,96+i*17);g.stroke()}
            if(index%2===0){
                for(let k=0;k<3;k++){
                    g.beginPath();g.lineWidth=3.5;g.strokeStyle=[accent,'#4e9bed','#ddbd79'][k];
                    for(let i=0;i<330;i+=3)g.lineTo(i+10,132+k*44+Math.sin(i/15+k+index)*9+Math.cos(i/36+index+k)*18+Math.sin(i*.22)*4);
                    g.stroke();
                }
            }else{
                for(let i=0;i<3;i++){
                    g.strokeStyle=line;g.lineWidth=5;g.beginPath();
                    g.moveTo(12,120+i*56);g.lineTo(108,120+i*56);g.lineTo(108,144+i*40);g.lineTo(315,144+i*40);g.stroke();
                    g.fillStyle=accent;g.fillRect(42+i*12,105+i*56,22,32);
                    g.fillStyle='#a5d2f3';g.fillRect(236+i*13,136+i*40,33,16);
                }
                g.fillStyle='#2079a0';g.fillRect(136,116,66,119);
                g.fillStyle=accent;g.fillRect(143,168,52,60);
            }
            for(let i=0;i<6;i++) {
                g.fillStyle=quiet?'#667e8f':'#244c70';g.fillRect(355,102+i*28,138,10);
                g.fillStyle=i%2 ? accent:line;g.fillRect(355,102+i*28,39+(i*37+index*5)%94,10);
            }
        });
        return textureMaterial(tex);
    });
    const keys=textureMaterial(paint(240,78,g=>{
        g.fillStyle='#222d3e';g.fillRect(0,0,240,78);
        g.fillStyle='#8197a9';
        for(let i=0;i<18;i++)for(let j=0;j<5;j++)g.fillRect(4+i*13,5+j*14,10,10);
        g.fillStyle='#9fb5c6';g.fillRect(54,61,72,10);
    }));
    const at=(x,z,ry=0)=>mat(idMatrix,X(x),0,Z(z),ry);
    const sideCol=0x94aabd;
    const rightCol=0x899aa9;
    const bounds=outline.map(([x,z])=>point(X(x),0,Z(z)));
    function makeSlab(y,h,color,round){
        const shape=new THREE.Shape(outline.map(([x,z])=>new THREE.Vector2(X(x),-Z(z))));
        const geo=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:true,bevelThickness:round,bevelSize:round,bevelSegments:2});
        geo.rotateX(-PI/2);
        const obj=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.84}));
        obj.position.y=y;obj.receiveShadow=true;scene.add(obj);
        return obj;
    }
    makeSlab(-.45,.16,0x26394e,.047);
    makeSlab(-.265,.032,0x70a5d0,.018);
    const deck=makeSlab(-.216,.185,0xffffff,.03);
    const tile=paint(256,256,(g,w,h)=>{
        g.fillStyle='#a5b5c3';g.fillRect(0,0,w,h);
        g.fillStyle='#566f85';g.fillRect(0,0,w,3);g.fillRect(0,0,3,h);
        g.fillStyle='#c5d1df';g.fillRect(0,3,w,2);g.fillRect(3,0,2,h);
    });
    tile.wrapT=tile.wrapS=THREE.RepeatWrapping;tile.repeat.set(1.25,1.25);
    deck.material.map=tile;
    const glowShadow=textureMaterial(softTexture,{transparent:true,opacity:.65,depthWrite:false});
    plane(idMatrix,.3,-.56,.15,36,9.5,glowShadow,true);
    for(let i=0;i<10;i++)shade(idMatrix,-11.6+2.8*i,.2,9,8,true,-.54);
    function span(pair,end){
        const [ax,az]=pair,[bx,bz]=end;
        return [at((bx+ax)/2,(bz+az)/2,-Math.atan2(bz-az,bx-ax)), Math.hypot(bx-ax,bz-az)/47.25];
    }
    function parapet(pair,end,h=.39,top=true){
        const [p,w]=span(pair,end);
        box(p,0,h/2,0,w,h,.115,sideCol);
        box(p,0,.052,0,w,.102,.136,colors.dark);
        if(top)box(p,0,h,0,w+.006,.04,.14,colors.ivory,.009);
        shade(p,0,0,w*1.6,.38,true);
    }
    for (const [a,b,h] of [
        [[516,474],[716,474],1.46],[[516,474],[516,615],.62],[[645,474],[645,521],1.12],
        [[516,615],[646,615],.21],[[645,670],[645,735],.46],[[645,735],[1035,735],.21],
        [[1293,735],[1675,735],.21],[[1612,474],[1867,474],1.37],
        [[1675,474],[1675,735],.94],[[1867,474],[1867,735],.35],[[1675,735],[1801,735],.23],[[1851,735],[1867,735],.23]
    ])parapet(a,b,h);
    // Two steps at the sides of the curved display wall, and the central threshold.
    wall=true;
    for(const mirror of [1,-1]){
        const p=at(mirror===1?768:1554,498,mirror*.36);
        for(let n=0;n<5;n++)box(p,(n-2)*.255*mirror,.05+n*.065,0,.264,.098+n*.13,.68,colors.metal,.018);
    }
    wall=false;
    for (const x of [1035,1293])box(at(x,742),0,.14,0,.12,.28,.4,colors.panel,.017);
    box(at(1164,745),0,.015,0,5.28,.03,.19,colors.dark);
    for(let i=0;i<wallPoints.length-1;i++){
        const [p,w]=span(wallPoints[i],wallPoints[i+1]);
        const left=wallPoints[i][0]<1152;
        parapet(wallPoints[i],wallPoints[i+1],.32,false);
        const pieces=Math.max(1,Math.round(w/1.1));
        wall=true;
        box(p,0,1.51,-.008,w+.018,2.52,.118,0x647b93);
        for(let n=0;n<pieces;n++){
            const u=w/pieces;
            box(p,(n+.5)*u-w/2,1.54,.034,u-.014,2.355,.105,left?0xd5dfe6:0xb4c3ce,.019);
        }
        box(p,0,2.782,0,w+.025,.085,.202,colors.ivory,.012);
        box(p,0,2.627,.093,w+.023,.072,.022,left?0x76ceff:0x899daf,0,lamp);
        box(p,0,.345,.082,w+.012,.13,.048,colors.blueGrey);
        wall=false;
        shade(p,0,.12,w*1.6,.5,true);
    }
    function lettering(text,x,z,angle,dim){
        const texture=paint(512,180,(g,w,h)=>{
            g.font='bold 112px "Golos Text", Arial';
            g.textAlign='center';g.textBaseline='middle';
            g.fillStyle=dim?'#566a7e':'#254a69';g.fillText(text,w/2,h/2);
        });
        wall=true;
        plane(at(x,z,angle),0,1.87,.132,1.94,.69,textureMaterial(texture,{transparent:true,depthWrite:false}));
        wall=false;
    }
    lettering('ЭБ 1',841,510,.332,false);
    lettering('ЭБ 2',1483,522,-.309,true);
    function hit(id,p,y,w,h,d,piny=y+h/2){
        const b=new THREE.Box3(point(-w/2,y-h/2,-d/2),point(w/2,y+h/2,d/2));
        targets.set(id,{pin:point(0,piny,0).applyMatrix4(p),base:point(0,0,0).applyMatrix4(p),
            inv:p.clone().invert(),local:p,box:b});
    }
    function glow(id,p,y,w,h,d){
        const g=new THREE.Group();
        const material=new THREE.MeshBasicMaterial({color:0x63d4ff});
        const isTV=id===41;
        const rim=new THREE.Mesh(chamfer(w,h,d,.025),material);
        rim.position.y=y;g.add(rim);
        if(!isTV){
            const edge=new THREE.Mesh(new THREE.RingGeometry(.58,.608,52),material);
            edge.rotation.x=-PI/2;edge.position.set(0,.026,.64);g.add(edge);
        }
        g.applyMatrix4(p);g.visible=false;
        scene.add(g);glows.set(id,g);
    }
    function televisions(cx,dim){
        wall=true;
        for(const side of [-1,1]){
            const p=at(cx+side*35,dim?(side>0?489:483):side<0?485:482,
                dim?(side>0?-.134:-.01):(side<0?.12:.009));
            const x=0, y=1.995;
            box(p,x,y,-.066,1.31,.72,.127,colors.dark,.028);
            box(p,x,y,0,1.46,.86,.104,dim?0x465564:0x142232,.028);
            plane(p,x,y,.054,1.396,.788,screenMats[dim?5:(side<0?1:0)]);
            box(p,x+.59,y-.412,.055,.048,.009,.006,dim?0xbeccd4:0x5ef6c2,0,lamp);
        }
        wall=false;
    }
    const tv=spots.find(s=>s.id===41);
    televisions(tv.x,false);
    televisions(1301,true);
    hit(tv.id,at(tv.x,tv.z),1.99,2.97,.94,.33,2.45);
    glow(tv.id,at(tv.x,tv.z),2.475,2.906,.048,.05);
    function chair(p,active){
        const shell=active?0x223751:0x405264, fabric=active?0x375d82:0x566879;
        shade(p,0,0,.95,.9);
        for(let i=0;i<5;i++){
            const leg=mat(p,0,0,0,i*PI*.4);
            box(leg,0,.114,.13,.043,.039,.266,colors.black,.009);
            const axle=mat(leg,0,.071,.252,0,0,PI/2);
            tube(axle,0,0,0,.047,.052,colors.ink,8);
        }
        tube(p,0,.227,0,.035,.28,colors.metal);
        tube(p,0,.16,0,.063,.17,colors.black);
        box(p,0,.369,.05,.22,.07,.29,colors.ink,.02);
        box(p,0,.424,0,.486,.086,.454,shell,.039);
        box(p,0,.474,0,.476,.066,.451,fabric,.031);
        const back=mat(p,0,.759,.204,0,.132);
        box(back,0,0,0,.467,.552,.099,shell,.048);
        box(back,0,.012,-.037,.429,.484,.085,fabric,.039);
        box(back,0,.065,.037,.365,.316,.044,fabric,.016);
        box(back,0,-.196,.057,.086,.318,.053,colors.dark,.023);
        box(back,0,-.075,.064,.308,.038,.06,colors.black,.012);
        for(const s of [-1,1]){
            box(p,s*.257,.52,.025,.032,.272,.048,shell,.009);
            box(p,s*.257,.644,-.005,.071,.043,.221,colors.ink,.018);
        }
    }
    function monitor(p,k,dim,small=false){
        const w=small?.375:.556, h=small?.23:.34;
        if(!small){
            box(p,0,.81,.005,.235,.025,.142,colors.dark,.011);
            box(p,0,.922,-.028,.052,.247,.043,colors.dark,.01);
        }
        const pos=mat(p,0,small?.917:1.101,0,0,small?-.25:-.085);
        box(pos,0,0,0,w,h,.036,dim?0x273b4d:colors.ink,.015);
        if(!small)box(pos,0,-.014,-.023,.185,.125,.032,colors.dark,.009);
        plane(pos,0,.003,.0186,w-.027,h-.033,screenMats[dim?5:k%5]);
        box(pos,w*.378,-h*.5+.009,.019,.016,.005,.002,0xb7e6ff,0,lamp);
    }
    function desk(p,id,number,dim=false,printer=false){
        const color=dim?0x98aaba:colors.panel;
        const trim=dim?0x657a8f:0x365679;
        shade(p,0,.027,1.71,1.23);
        for(const side of [-1,1]){
            box(p,side*.538,.369,-.045,.074,.676,.552,color,.014);
            box(p,side*.538,.049,-.015,.103,.071,.62,trim,.012);
        }
        box(p,0,.43,-.286,1.081,.491,.058,color);
        box(p,0,.706,0,1.171,.066,.707,trim,.014);
        box(p,0,.763,0,1.197,.084,.75,dim?0xb9c7d0:colors.ivory,.024);
        box(p,0,.747,.376,1.11,.02,.006,dim?0x657687:colors.blue,0,lamp);
        if(number===2){
            for(const sign of [-1,1])monitor(mat(p,sign*.282,0,-.145,-sign*.102),id+(sign===1?1:0),dim);
        }else monitor(mat(p,0,0,-.122),id,dim,number===0);
        if(number===0)box(p,0,.811,.005,.387,.019,.243,colors.metal,.009);
        box(p,-.016,.817,number?.151:.002,number?.402:.331,.028,.135,colors.dark,.009);
        plane(p,-.016,.832,number?.151:.002,number?.385:.306,.121,keys,true);
        box(p,.294,.817,.149,.061,.033,.1,colors.dark,.016);
        const swivel = mat(p,0,0,.684,dim?-.045:((id%3)-1)*.063);
        chair(swivel,!dim);
        if(!dim){
            hit(id,p,.67,1.197,1.35,.86,1.305);
            glow(id,p,.741,1.201,.08,.781);
        }
        if(printer){
            box(p,.897,.385,0,.574,.762,.674,colors.panel,.021);
            box(p,.89,.928,-.01,.44,.302,.44,0xd3dce2,.029);
            box(p,.89,.981,.212,.382,.078,.016,colors.dark);
            box(p,.89,1.08,-.028,.292,.012,.26,colors.dark);
        }
    }
    spots.filter(s=>s.id!==41).forEach(s=>desk(at(s.x,s.z,s.angle),s.id,s.screens));
    for(const x of [1220,1277,1334])desk(at(x,564),0,2,true);
    for(const x of [1579,1636])desk(at(x,713,PI),0,1,true);
    desk(at(1724,498),0,2,true,true);
    // Indicative sloping auxiliary panels, without operational markings.
    function panel(p,w,quiet=false){
        const base=quiet?0x8597a8:0x9ab0c2;
        shade(p,0,0,w*1.6,1.3);
        box(p,0,.081,0,w-.06,.16,.675,colors.dark,.014);
        box(p,0,.47,0,w-.01,.718,.712,base,.019);
        box(p,0,.532,.351,w-.13,.537,.026,colors.frost,.009);
        box(p,0,.873,-.292,w-.019,.433,.15,colors.panel,.017);
        const face=mat(p,0,.905,0,0,.34);
        box(face,0,0,0,w-.014,.113,.817,base,.016);
        box(face,0,.061,-.053,w-.098,.018,.535,colors.dark,.009);
        for (let i=0;i<Math.floor(w*6);i++){
            const x=(i-(Math.floor(w*6)-1)/2)*.124;
            box(face,x,.075,-.167,.078,.012,.104,quiet?0x8296a6:0x77b8df,0,lamp);
            tube(face,x,.09,.037,.032,.043,(i===1&&!quiet)?0xd8a656:colors.metal,8);
        }
    }
    for(const mirrored of [false,true]){
        const row=mirrored?at(1494,599,-.292):at(829,600,.267);
        const widths=mirrored?[1.1,.8,.8,.8]:[.8,.8,.6,1.1];
        let edge=mirrored?-1.75:-1.65;
        for (const width of widths){panel(mat(row,edge+width/2,0,0),width,mirrored);edge+=width}
        const p=at(mirrored?1400:962,677);
        for(const j of [0,1]){
            const w=j?.6:1.1;
            const q=mat(p,(mirrored?-1:1)*(j?.52:-.33),0,j?-.12:0);
            shade(q,0,0,w*1.55,1.14);
            box(q,0,.076,0,w-.053,.144,.62,colors.dark);
            box(q,0,.58,0,w-.012,1.026,j?.61:.795,mirrored?0x98aaba:0xbcccd8,.022);
            box(q,0,1.115,0,w-.012,.067,j?.62:.813,colors.panel,.013);
            box(q,0,.602,.4-(j?.094:0),w-.105,.854,.025,mirrored?0x889daf:0x99aebe,.014);
            box(q,-w*.31,.619,.425-(j?.094:0),.026,.156,.016,colors.dark);
            for(let k=0;k<4;k++)box(q,0,.74+k*.045,-.4+(j?.093:0),w*.52,.012,.011,sideCol);
        }
    }
    // Batch the repeated parts so orbiting does not cause a draw call per key or wheel.
    for(const batch of batches.values()){
        const {geo,material,parts,wall:back,noShadow}=batch;
        const obj=new THREE.InstancedMesh(geo,material,parts.length);
        parts.forEach(([m,c],i)=>{obj.setMatrixAt(i,m);obj.setColorAt(i,new THREE.Color(c))});
        obj.receiveShadow=obj.castShadow=!noShadow&&material===flat;
        if(obj.castShadow&&back)shadowLayer.add(obj);
        (back?movingWall:model).add(obj);
    }
    const hemi=new THREE.HemisphereLight(0xe4efff,0x9eabbf,1.85);
    const keyLight=new THREE.DirectionalLight(0xfff4e3,2.35);
    keyLight.position.set(-5.4,15,7.2);
    keyLight.castShadow=true;
    keyLight.shadow.mapSize.set(2048,2048);
    Object.assign(keyLight.shadow.camera,{left:-16,right:16,top:15,bottom:-15,near:.5,far:34});
    keyLight.shadow.camera.updateProjectionMatrix();keyLight.shadow.normalBias=.018;keyLight.shadow.bias=-.00015;
    const accent=new THREE.DirectionalLight(0x9fccff,1.2);
    accent.position.set(1,4,-7);
    scene.add(hemi,keyLight,accent);
    const limits=bounds.concat(wallPoints.map(([x,z])=>point(X(x),2.88,Z(z))),
        [point(X(516),1.54,Z(473)),point(X(1868),1.54,Z(473)),point(X(516),-.5,Z(615)),point(X(1868),-.5,Z(736))]);
    function pick(ray){
        let best=Infinity, id=0;
        const point=new THREE.Vector3();
        for (const [i,t] of targets){
            // From behind the wall, the monitors are visible through its cutaway.
            if(i===tv.id&&!movingWall.visible)continue;
            const hit=ray.clone().applyMatrix4(t.inv).intersectBox(t.box,point);
            if(hit){
                const dist=hit.applyMatrix4(t.local).distanceTo(ray.origin);
                if(dist<best){best=dist;id=i}
            }
        }
        return id;
    }
    return {scene,targets,limits,pick,point,
        highlight(id){
            for(const [key,glow] of glows)glow.visible=key===id;
        },
        view(yaw,tilt,renderer,focus){
            const show= Math.cos(yaw)>-.03 || tilt>1.46 || focus===41;
            if(show!==movingWall.visible){
                movingWall.visible=show;
                renderer.shadowMap.needsUpdate=true;
            }
            for(const o of shadowLayer)o.castShadow=show;
        }
    };
}
