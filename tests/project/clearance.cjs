/* Ground projection and real entrance timing, independently of the renderer. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/core.js');
for(const f of ['creator','live-core','precision-core','automap-core','v10-core','director-core'])
    require('../../src/'+f+'.js');
const P=require('../../src/stage-path.js'),V=global.PulseV10Core;
const A=require('../../src/autoshow-core.js'),F=require('../../src/stage-framing.js');
const near=(x,y,eps=1e-8)=>assert.ok(Math.abs(x-y)<eps,x+' differs from '+y);
function pair(t,d=1.0195){
    const a={time:2,positions:[[0,0,0],[0,0,d+8*t*t]]};
    const b={time:4,positions:[[0,0,0],[0,0,d+8*(1-t)*(1-t)]],path:{offsets:[[0,0,0],[0,0,-2]],version:1}};
    return [a,b];
}
test('Quadratic minima at times missed by a 40-chord approximation, including the actual director clock',()=>{
    for(let i=0;i<1000;i++){
        const t=(i+.5)/1000,[a,b]=pair(t);
        const [hit]=P.crossings(a,b);
        near(hit.distance,1.0195);near(hit.fraction,t);
        assert.equal(P.crossings(a,b,1.0194).length,0);
        const start=V.transitionStart(a,b);
        const time=start+(b.time-start)*P.timeFraction(hit.fraction);
        const [u,v]=V.formationAt([a,b],time,2,1);
        near(Math.hypot(u[0]-v[0],u[2]-v[2]),hit.distance);
    }
});
test('Two passes through the origin, tangency, equal velocities and visibility changes',()=>{
    const [a,b]=pair(.5,-.5);
    near(P.clearance(a,b,0,1).distance,0);
    const [c,d]=pair(.5,0);
    near(P.clearance(c,d,0,1).fraction,.5);
    const p={positions:[[5,0,4],[5,1,7]]};
    const q={positions:[[9,0,-4],[9,4,-1]],path:{offsets:[[1,0,1],[1,0,1]]}};
    const result=P.encounters(p,q);
    assert.deepEqual(result,[{i:0,j:1,distance:3,fraction:0}]);
    a.visible=[true,false];
    const hit=P.encounters(a,b)[0];
    near(hit.fraction,1);near(hit.distance,1.5);
    b.visible=[false,true];
    assert.deepEqual(P.encounters(a,b),[]);
});
test('All local minima are considered on 2,048 arbitrary path pairs in both travel directions',()=>{
    let n=331;
    const value=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/(2**28)-8;};
    const vectors=()=>[[value(),0,value()],[value(),0,value()]];
    for(let i=0;i<2048;i++){
        const a={positions:vectors()},b={positions:vectors(),path:{version:1,offsets:vectors()}};
        const {distance:d,fraction:t}=P.clearance(a,b,0,1);
        const errorAt=u=>{
            const x=P.at(a,b,0,u),y=P.at(a,b,1,u);
            return Math.hypot(x[0]-y[0],x[2]-y[2]);
        };
        near(errorAt(t),d);
        near(P.clearance(b,{...a,path:b.path},1,0).distance,d);
        for(let k=0;k<=128;k++)assert.ok(d<=errorAt(k/128)+1e-10);
    }
});
test('The visible lead follows the centre line across swaps while all original keys stay intact',()=>{
    const roles=['intro','verse','build','chorus','solo','break','outro'];
    const chart=C.validateChart({id:'lead',difficulty:'HARD',notes:[],bpm:120,
        sections:roles.map((role,i)=>({role,label:role,from:4*i,to:4*i+4}))});
    let shifted=0,all=0;
    for(let count=2;count<=4;count++){
        const files=Array.from({length:count},(_,i)=>({id:'model-'+i,role:'model',name:'test'}));
        const s={id:'cast-'+count,duration:28,charts:[chart],scene:{mmd:{id:'cast',files}}};
        for(let seed=0;seed<8;seed++){
            const plan=A.generate(s,{seed}),snapshot=JSON.stringify(plan);
            for(let i=1;i<roles.length;i++){
                const end=plan.formations[i],start=V.transitionStart(plan.formations[i-1],end);
                for(let k=0;k<=100;k++){
                    const time=start+(end.time-start)*k/100;
                    const {form,positions}=A.sample(plan,time,{skipCamera:true});
                    const visible=positions.filter((p,j)=>form.visible[j]);
                    const min=Math.min(...visible.map(p=>Math.abs(p[0])));
                    assert.equal(form.visible[form.lead],true);
                    near(Math.abs(positions[form.lead][0]),min);
                    if(form.lead!==A.at(plan.formations,time).lead)shifted++;
                    all++;
                }
            }
            assert.equal(JSON.stringify(plan),snapshot);
        }
    }
    assert.equal(all,14544);
    assert.ok(shifted>1000);
    assert.equal(F.centre([[0,0,0],[.5,0,1]],{visible:[false,true],lead:0}),1);
    assert.equal(F.centre([[0,0,0]],{visible:[false],lead:0}),-1);
});
