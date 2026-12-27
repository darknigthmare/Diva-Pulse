const assert=require('node:assert/strict');
const test=require('node:test');
const C=require('../../src/segment-contact.js');
const P=require('../../src/secondary-physics.js');
const F=require('../v27-fixtures.cjs');
const near=(x,y,e=1e-6)=>assert.ok(Math.abs(x-y)<e,x+' != '+y);
function point(p,old=p,weight=1){return {p,old,weight};}
function stats(){
    const s={contacts:0,layerContacts:0,selfContacts:0,sweptContacts:0};
    C.reset(s);
    return s;
}
function cross(y=.1,end=-.12){
    return [point([-1,end,0],[-1,y,0]),point([1,end,0],[1,y,0]),
        point([0,0,-1]),point([0,0,1])];
}
test('A fast crossing invisible to vertex/face tests preserves both mass centres together',()=>{
    const pts=cross(),s=stats(),hit=C.contact(...pts,.04,s);
    near(hit.time,.06/.22);near(hit.s,.5);near(hit.t,.5);
    assert.ok(C.project(...pts,hit));
    near(pts[0].p[1]-pts[2].p[1],.04);
    near(pts.reduce((a,p)=>a+p.p[1],0),-.24);
    assert.equal(s.edgeSweeps,1);
});
test('Pinned edge has zero response. The opposing hem remains on its original side',()=>{
    const pts=cross(-.12,.12);
    pts[2].weight=pts[3].weight=0;
    const anchors=structuredClone(pts.slice(2));
    const hit=C.contact(...pts,.05,stats());
    C.project(...pts,hit);
    near(pts[0].p[1],-.05);near(pts[1].p[1],-.05);
    assert.deepEqual(anchors,pts.slice(2));
    for(const p of pts)p.weight=0;
    assert.equal(C.project(...pts,hit),false);
});
test('Grazing, receding, translating, skew, collapsing and parallel segments',()=>{
    const pts=cross(.049,.041);
    assert.equal(C.contact(...pts,.04,stats()),null);
    assert.equal(C.contact(...cross(.04,.31),.04,stats()),null);
    const miss=cross();miss[2].p=miss[2].old=[0,0,.2];
    assert.equal(C.contact(...miss,.04,stats()),null);
    const parallel=[point([-1,-.18,0],[-1,.1,0]),point([1,-.18,0],[1,.1,0]),
        point([-.8,0,0]),point([.8,0,0])];
    const hit=C.contact(...parallel,.04,stats());
    near(hit.s,.5);near(hit.t,.5);near(hit.time,.06/.28);
    parallel[0].p=[-.6,-.21,.2];parallel[1].p=[.52,-.1,-.25];
    const skew=C.contact(...parallel,.04,stats());
    assert.ok(skew&&skew.time>0&&skew.time<1);
    const pin=[0,0,0];
    const collapsed=C.nearest(pin,pin,pin,pin);
    assert.equal(collapsed.distance,0);
    const reverse=parallel.map(p=>point(p.p.map(v=>v+3),p.old.map(v=>v+3)));
    near(C.contact(...reverse,.04,stats()).time,skew.time);
});
test('Bounded contact workload uses endpoint projection when the continuous budget is exhausted',()=>{
    const s=stats();
    for(let i=0;i<C.budgets.sweeps+1;i++)C.contact(...cross(.1,.02),.04,s);
    assert.ok(s.edgeSweepBudgetReached);
    const last=C.contact(...cross(.1,.02),.04,s);
    assert.equal(last.time,1);
    for(let i=0;i<C.budgets.tests;i++)C.contact(...cross(),.04,s);
    assert.ok(s.edgeBudgetReached);assert.equal(s.edgeTests,C.budgets.tests);
    C.reset(s);
    assert.equal(s.edgeSweeps,0);assert.equal(s.edgeBudgetReached,false);
});
const bones=[{name:'base',parent:-1,pos:[0,0,0]}];
const pose=[{p:[0,0,0],q:[0,0,0,1]}];
function sheet(vertical,pinned,offset,mask=65535){
    const tri=vertical?[[0,0,-1],[0,0,1],[.05,0,1]]:[[-1,.1,0],[1,.1,0],[1,.1,.05]];
    const points=tri.map((initial,i)=>({initial,bone:0,pinned,type:0,index:offset+i,
        influences:[{factor:1,bone:0,bind:initial}]}));
    return {points,triangles:points.map(p=>p.index),first:offset*3,end:offset*3+9,margin:.02,
        stiffness:0,damping:0,group:0,mask,mass:1};
}
function world(sheets,bodies=[],options={}){
    const w=new P.World({cloths:sheets,bodies,joints:[]},bones,{gravity:0,iterations:2,...options});
    w.update(0,pose);
    if(w.cloth)for(const p of w.cloth.points)p.v=[0,-14,0];
    return w;
}
test('Two actual cloth layers cannot pass through one another edge first. Collision masks and seek respected',()=>{
    for(const [mask,enabled] of [[65535,true],[0,true],[65535,false]]){
        const w=world([sheet(false,false,0),sheet(true,true,3,mask)],[],{collisions:enabled});
        w.update(1/60,pose);
        const hit=mask!==0&&enabled;
        assert.equal(w.stats.edgeImpacts>0,hit);
        const y=w.cloth.points[0].p[1]+w.cloth.points[1].p[1];
        assert.ok(hit?y>=.079:y<0);
        const before=structuredClone(w.cloth.points.map(p=>p.p));
        w.update(1/60,pose);assert.deepEqual(before,w.cloth.points.map(p=>p.p));
        w.update(0,pose);assert.equal(w.stats.edgeContacts,0);
        w.dispose();assert.equal(w.edges.length,0);
    }
});
test('Swept capsule and sphere collisions with fabric or a second strand',()=>{
    for(const shape of [0,2]){
        const fixed={...F.bodies()[0],bone:-1,position:[0,0,0],rotation:[Math.PI/2,0,0],shape,size:[.02,1.5,0]};
        const cloth=world([sheet(false,false,0)],[fixed]);
        cloth.update(1/60,pose);
        assert.ok(cloth.stats.edgeBodyContacts>0);
        const strand={...F.bodies()[1],position:[0,.16,0],rotation:[0,0,Math.PI/2],shape:2,size:[.03,1.85,0],bone:-1};
        const w=world([],[strand,fixed]);
        w.items[0].v=[0,-24,0];
        w.update(1/60,pose);
        near(w.items[0].p[1],.05);
        assert.equal(w.stats.strandImpacts,1);
    }
});

test('Coincident edges receive a reproducible perpendicular response, shared motion costs no sweep',()=>{
    for(const direction of [[1,0,0],[0,1,0],[0,0,1],[.7,.32,.5]]){
        const p=Array.from({length:4},(_,i)=>point(direction.map(x=>(i%2?x:-x)+2),direction.map(x=>i%2?x:-x)));
        const s=stats(),hit=C.contact(...p,.08,s);
        assert.equal(s.edgeSweeps,0);
        near(hit.normal.reduce((a,x,i)=>a+x*direction[i],0),0);
        near(hit.depth,.08);near(hit.s,.5);near(hit.t,.5);
        assert.ok(C.project(...p,hit));
        near(C.nearest(...p.map(o=>o.p)).distance,.08);
    }
});
test('Three-axis swept bounds agree with exhaustive interval overlap across 32-bit boundaries',()=>{
    const layer={data:{margin:0}};
    let seed=2178;
    const random=()=>((seed=Math.imul(seed,48271)>>>0)%6);
    const vec=()=>[random(),random(),random()];
    for(const n of [1,3,31,32,33,64,65,161,361]){
        const work=C.workspace(n);
        for(let it=0;it<2;it++){
            const edges=Array.from({length:n},()=>C.edge(point(vec(),vec()),point(vec(),vec()),layer));
            const masks=C.candidates(edges,work);
            for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
                const a=edges[i],b=edges[j];
                const expected=a.lo.every((x,k)=>x<=b.hi[k]&&a.hi[k]>=b.lo[k]);
                assert.equal(!!(masks[work.words*i+(j>>>5)]&(1<<(j&31))),expected);
            }
        }
    }
});
test('Oriented boxes stop thin strands crossing between samples, even if the box moves',()=>{
    const box={...F.bodies()[0],bone:0,position:[0,0,0],rotation:[0,0,Math.PI/2],shape:1,size:[.02,.16,.1]};
    const strand={...F.bodies()[1],position:[0,.16,0],rotation:[0,0,Math.PI/2],shape:2,size:[.03,1.85,0],bone:-1};
    for(const moving of [false,true]){
        const w=world([],[strand,box]);
        const end=moving?[{p:[0,.4,0],q:[0,0,0,1]}]:pose;
        if(!moving)w.items[0].v=[0,-24,0];
        w.update(1/60,end);
        near(w.items[0].p[1],moving?.45:.05);
        assert.equal(w.stats.strandImpacts,1);
    }
    const w=world([],[{...strand,position:[0,.16,.31]},box]);
    w.items[0].v=[0,-24,0];
    w.update(1/60,pose);
    // Half a step of analytic damping precedes the free displacement.
    near(w.items[0].p[1],.16-.4*Math.sqrt(1-w.settings.damping)*Math.pow(1-strand.linearDamping,1/120));
    assert.equal(w.stats.strandImpacts,0);
});
test('Separated diagonal seams preserve continuous tests for the actual crossing',()=>{
    const s=stats();
    for(let i=0;i<1500;i++){
        const d=.08+i/3000;
        // The bounding boxes overlap on every axis. The endpoints move
        // rapidly along the diagonal, with only 1 cm of closing speed.
        const first=[point([.2,.19+d,0],[0,d,0]),point([1.2,1.19+d,0],[1,1+d,0])];
        const second=[point([0,0,0]),point([1,1,0])];
        assert.equal(C.contact(...first,...second,.04,s),null);
    }
    assert.equal(s.edgeTests,1500);
    assert.equal(s.edgeSweeps,0);
    assert.ok(!s.edgeSweepBudgetReached);
    const r=C.contact(...cross(),.04,s);
    near(r.time,.06/.22);
    assert.equal(s.edgeSweeps,1);
    const sustained=C.contact(...cross(.03,-.20),.04,s);
    assert.equal(sustained.time,0);
    assert.equal(s.edgeSweeps,1);
});
