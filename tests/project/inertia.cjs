const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../../src/skeleton');
const P=require('../../src/secondary-physics');
const F=require('../v27-fixtures.cjs');
const near=(x,y,e=1e-8)=>assert.ok(Math.abs(x-y)<e,x+' != '+y);
function body(shape,size,config={}){
    return {...F.bodies()[1],position:[0,0,0],bone:-1,linearDamping:0,angularDamping:0,shape,size,...config};
}
function world(bodies,joints=[],settings={}){
    const w=new P.World({bodies,joints},[],{enabled:true,collisions:false,damping:0,...settings});
    w.update(0,[]);
    return w;
}

test('Body-space tensors recover principal box moments in a rotated frame',()=>{
    const b=body(1,[1,2,3],{rotation:[0,0,Math.PI/2],mass:1.5});
    const v=world([b]).items[0];
    near(P.math.response(v,[1,0,0])[0],2/10);
    near(P.math.response(v,[0,1,0])[1],2/13);
    near(P.math.response(v,[0,0,1])[2],2/5);
    assert.deepEqual(P.math.inverseInertia({...b,mode:0}),[0,0,0]);
    const cylinder=P.math.inverseInertia(body(2,[1,0,0]));
    for(const a of cylinder)near(a,1/.4);
});
test('Parabolic flight and uniform spin at 7, 24 and 120 fps, independent of solver iterations',()=>{
    for(const fps of [7,24,120])for(const iterations of [2,12]){
        const w=world([body(0,[.4,0,0])],[],{iterations});
        const rigid=w.items[0];
        rigid.v=[1,3,-2];rigid.w=[0,0,.4];
        for(let i=1;i<=fps*3;i++){
            w.update(i/fps,[]);
            const t=w.stats.steps/60;
            near(rigid.p[0],t);near(rigid.p[1],3*t-4.9*t*t);near(rigid.p[2],-2*t);
            near(rigid.v[1],3-9.8*t);
            near(S.toEuler(rigid.q)[2],.4*t);
        }
    }
});
test('Elastic impulses are independent of projection count and remain finite at the PMX ceiling',()=>{
    const results=[];
    const pin=body(0,[.1,0,0],{mode:0}),moving=body(0,[.5,0,0]);
    const joint={...F.joints()[0],position:[0,0,0],linear:{min:[-2,0,0],max:[2,0,0]}};
    for(const k of [3,1e7])for(const iterations of [2,6,12]){
        const w=world([pin,moving],[{...joint,springPosition:[k,0,0],springRotation:[0,0,.1*k]}],
            {iterations,gravity:0});
        const b=w.items[1];b.v=[.3,0,0];b.w=[0,0,.3];
        let peak=0;
        for(let i=1;i<=180;i++){
            w.update(i/60,[]);
            peak=Math.max(peak,Math.abs(b.p[0]),Math.abs(S.toEuler(b.q)[2]));
        }
        assert.ok(peak<.2);
        if(k===3){
            const value=Math.sin(Math.sqrt(k)*3)*.3/Math.sqrt(k);
            near(b.p[0],value,.0001);near(S.toEuler(b.q)[2],value,.0001);
            results.push([b.p[0],S.toEuler(b.q)[2]]);
        }
    }
    assert.deepEqual(results[0],results[2]);
});
test('Long holds, hidden tab gaps, oversampling and recovery keep the physics clock bounded',()=>{
    const w=world([body(0,[.4,0,0])]);
    w.update(.83,[]);const frozen=structuredClone(w.items[0].p);
    for(let i=0;i<60;i++)w.update(.83,[]);
    assert.deepEqual(w.items[0].p,frozen);
    assert.ok(w.stats.backlogSeconds>.6&&w.stats.backlogSeconds<=1);
    w.update(1.7,[]);
    assert.equal(w.stats.overloadResets,1);assert.match(w.stats.reason,/surcharge/);
    w.update(901,[]);assert.match(w.stats.reason,/saut/);
    assert.equal(w.stats.backlogSeconds,0);
    for(let i=1;i<=130;i++)w.update(901+i*.00001,[]);
    assert.equal(w.stats.overloadResets,2);assert.match(w.stats.reason,/poses/);
    assert.ok(w.frames.length<128);
    w.update(901.5,[]);
    assert.ok(w.stats.stepsThisFrame<=12&&w.items.every(b=>b.p.every(Number.isFinite)));
    w.update(0,[]);assert.match(w.stats.reason,/retour/);
});
