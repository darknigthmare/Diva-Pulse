/* Independent forward calculations for constrained two-link arms and legs. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
global.PulseCore=require('../../src/core.js');
const S=require('../../src/skeleton.js');
const M=require('../../src/mmd-core.js');
const P=require('../../src/pmm.js');
const A=require('../../src/mmd-project.js');
const {Stage}=require('../../src/stage.js');
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(v,s)=>v.map(x=>s*x);
const norm=v=>Math.hypot(...v);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const rotate=(q,v)=>add(v,scale(cross(q,add(cross(q,v),scale(v,q[3]))),2));
const identity=[0,0,0,1];
const z=[0,0,0];
const normalize=v=>scale(v,1/norm(v));
function point(bones,pose,i){
    let p=z;
    while(i>=0){
        p=add(pose[i].p,rotate(pose[i].q,p));
        i=bones[i].parent;
    }
    return p;
}
function forward(v,axis,t){
    const c=Math.cos(t),s=Math.sin(t);
    return add(scale(v,c),add(scale(cross(axis,v),s),scale(axis,(1-c)*dot(v,axis))));
}
function random(seed){
    let n=seed;
    return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
const read=name=>new Uint8Array(fs.readFileSync('examples/orbite/'+name)).buffer;

test('2,048 known reachable two-link poses with oblique hinges, opposing signs and unequal segments',()=>{
    const rng=random(827),vec=()=>[rng()-.5,rng()-.5,rng()-.5];
    let worst=0;
    for(let i=0;i<2048;i++){
        const axis=normalize(vec()),side=normalize(cross(axis,vec()));
        const hi=i%2?2.45:-.02,lo=i%2?.02:-2.45;
        const a=add(vec(),[0,-.8-rng()*3,0]),b=add(vec(),[0,-.6-rng()*2,0]);
        const actual=lo+(hi-lo)*rng();
        const dest=forward(add(a,forward(b,axis,actual)),normalize(vec()),(rng()-.5)*5);
        const chain={target:2,loops:64,limit:.4,links:[
            {bone:1,limited:true,min:[lo,0,0],max:[hi,0,0]}, {bone:0}
        ]};
        const bones=[{name:'joint',parent:-1,pos:z},{name:'hinge',parent:0,pos:a,localAxes:{x:axis,z:side}},
            {name:'tip',parent:1,pos:add(a,b)},{name:'target',pos:dest,parent:-1,ik:chain}];
        const pose=[z,a,b,dest].map(p=>({p,q:identity,baseP:p}));
        const stats=S.solve(bones,pose,S.compile(bones));
        const d=norm(sub(point(bones,pose,2),dest));
        const q=pose[1].q,angle=2*Math.atan2(dot(axis,q),q[3]);
        assert.ok(angle>=lo-1e-6&&angle<=hi+1e-6&&norm(cross(axis,q))<1e-7);
        assert.ok(d<.00011&&stats.steps<=128,JSON.stringify({d,stats,i}));
        worst=Math.max(worst,d);
    }
    assert.ok(worst<.00011);
});

test('Authored angle budget remains binding even with a known geometric solution',()=>{
    const arm={target:2,limit:.05,loops:1,links:[
        {bone:1,limited:true,min:[0,0,0],max:[2.6,0,0]},{bone:0}]};
    const bones=[{pos:z,parent:-1},{pos:[0,-1,0],parent:0},{pos:[0,-2,0],parent:1},
        {pos:[0,-.7,0],parent:-1,ik:arm}];
    const pose=bones.map(b=>({p:sub(b.pos,bones[b.parent]?.pos||z),q:identity}));
    const stats=S.solve(bones,pose,S.compile(bones));
    assert.equal(stats.chains[0].passes,1);
    assert.equal(stats.chains[0].converged,false);
    assert.equal(stats.chains[0].outOfReach,false);
    for(const n of pose)assert.ok(2*Math.acos(n.q[3])<=arm.limit+1e-6);
});

test('All 960 ankle targets in Orbite compared with an independent forward sweep of each legal arc',()=>{
    const scene=P.parseProject(read('Orbite.pmm')),stage=Object.create(Stage.prototype);
    const report={version:1,frames:240,threshold:.0001,models:[]};
    for(const [i,name] of ['Vela.pmx','Kilo.pmd'].entries()){
        const bytes=read(name),pmx=(i?M.parsePmd:M.parsePmx)(bytes,{full:true});
        const motion=M.compileMotions([M.parseVmd(A.nativeMotion(scene.models[i],i).buffer,{full:true})]);
        const {bones}=pmx;
        const model={pmx,bones:bones.map(b=>({name:b.name,
            baseP:sub(b.pos,bones[b.parent]?.pos||z),baseQ:identity}))};
        const plan=S.compile(bones),arcs=new Map();
        for(const [index,b] of bones.entries())if(b.ik){
            const ik=b.ik,knee=ik.links[0],ankle=model.bones[ik.target].baseP;
            const a=model.bones[knee.bone].baseP;
            const lo=i?0:knee.min[0],hi=i?Math.PI-.0001:knee.max[0];
            // The PMD rest bend places one extremum inside the allowed arc.
            // Bracket both extremes on the grid, then refine by subdivision.
            const radius=t=>norm(add(a,forward(ankle,[1,0,0],t)));
            const step=(hi-lo)/4096;
            function extreme(sign){
                let best=lo;
                for(let j=1;j<=4096;j++){
                    const angle=lo+step*j;
                    if(sign*radius(angle)>sign*radius(best))best=angle;
                }
                let left=Math.max(lo,best-step),right=Math.min(hi,best+step);
                for(let k=0;k<50;k++){
                    const x=(left*2+right)/3,y=(left+right*2)/3;
                    if(sign*radius(x)<sign*radius(y))left=x;
                    else right=y;
                }
                const mid=(left+right)/2;
                return sign*radius(best)>sign*radius(mid)?radius(best):radius(mid);
            }
            const min=extreme(-1),max=extreme(1);
            arcs.set(index,{min,max,lo,hi});
        }
        let reached=0,unreachable=0,total=0,maxGap=0,extra=0,passes=0;
        for(let frame=0;frame<report.frames;frame++){
            const pose=stage._mmdPose(model,motion,frame).transforms;
            const stats=S.solve(bones,pose,plan);
            assert.equal(stats.chains.length,2);
            for(const chain of stats.chains){
                const ik=bones[chain.bone].ik,base=ik.links[1].bone,knee=ik.links[0].bone;
                const {min,max,lo,hi}=arcs.get(chain.bone);
                const root=point(bones,pose,base),target=point(bones,pose,chain.bone);
                const actual=point(bones,pose,ik.target);
                const d=norm(sub(target,root)),gap=norm(sub(actual,target));
                const nearest=Math.max(0,d-max,min-d);
                const q=pose[knee].q,angle=2*Math.atan2(q[0],q[3]);
                assert.ok(angle>=lo-1e-6&&angle<=hi+1e-6);
                assert.ok(Math.abs(gap-nearest)<report.threshold);
                assert.equal(chain.outOfReach,nearest>report.threshold);
                if(nearest>report.threshold)unreachable++;
                else if(gap<=report.threshold)reached++;
                total+=gap;maxGap=Math.max(maxGap,gap);extra=Math.max(extra,Math.abs(gap-nearest));
                passes+=chain.passes;
            }
        }
        assert.equal(reached+unreachable,480);
        assert.ok(reached>420&&unreachable>15);
        report.models.push({name,sha256:createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),
            reached,unreachable,meanResidual:total/480,maxResidual:maxGap,worstErrorOverMinimum:extra,
            meanPasses:passes/480});
    }
    if(process.env.PULSE_IK_DIR)
        fs.writeFileSync(join(process.env.PULSE_IK_DIR,'limb-poses.json'),JSON.stringify(report,null,2)+'\n');
});
