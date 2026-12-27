const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/core.js');
for(const f of ['creator','live-core','precision-core','automap-core','v10-core','director-core'])
    require('../../src/'+f+'.js');
const F=require('../../src/stage-framing.js'),P=require('../../src/stage-path.js');
const A=require('../../src/autoshow-core.js'),M=require('../../src/stage.js').math;

function song(index){
    const demo=C.DEMOS[index],seconds=28;
    const sections=['intro','verse','build','chorus','solo','break','outro'].map((role,i)=>
        ({id:String(i),role,label:role,from:4*i,to:4*i+4}));
    const chart=C.validateChart({id:'lab',bpm:demo.bpm,difficulty:'HARD',notes:[],sections});
    const files=Array.from({length:4},(_,i)=>({id:'robot'+i,role:'model',name:'cast'+i,info:{boneNames:['head','spine']}}));
    return {duration:seconds,id:demo.id,title:demo.title,charts:[chart],bpm:demo.bpm,scene:{mmd:{id:'test',files}}};
}

test('All 1,450 ordered lead changes and mirrored variants keep clearance and stay inside the platform',()=>{
    const kinds=['solo','arc','diamond','line','duo-front'];
    let n=0;
    for(const mirror of [false,true])for(let count=2;count<=4;count++){
        const visible=Array(count).fill(true);
        for(const a of kinds)for(const b of kinds)for(let lead=0;lead<count;lead++)for(let dest=0;dest<count;dest++){
            const start={...F.formation(null,{count,lead,kind:a,mirror}),visible};
            const end=F.formation(start,{count,lead:dest,kind:b,visible,mirror});
            assert.equal(end.positions[dest][0],0);
            assert.deepEqual(P.crossings(start,end,F.gap),[]);
            F.bounds([start,end],p=>assert.ok(Math.abs(p[0])<2.9&&Math.abs(p[2])<2.3,p.join()));
            n++;
        }
    }
    assert.equal(n,1450);
});
function inFrame(cam,point,aspect,scale=1){
    const vp=M.mul(M.cameraProjection(cam,aspect),M.lookAt(cam.eye,cam.target));
    for(const x of [-.98,.98])for(const y of [-.1,3.54])for(const z of [-.52,.52]){
        const v=point.map((c,i)=>c+scale*[x,y,z][i]);
        const p=[0,1,2,3].map(i=>vp[i]*v[0]+vp[i+4]*v[1]+vp[i+8]*v[2]+vp[i+12]);
        assert.ok(p[3]>0&&Math.abs(p[0]/p[3])<=.941&&Math.abs(p[1]/p[3])<=.941&&Math.abs(p[2])<p[3]);
    }
}
test('Real projection fits performer volumes throughout the show including portrait, calm mode and every moving path',()=>{
    const phrases=new Set();
    for(let i=0;i<3;i++){
        const s=song(i),p=A.generate(s,{seed:3+i});
        const restored=A.validate(JSON.parse(JSON.stringify(p)));
        assert.deepEqual(restored.formations,p.formations);
        const snapshot=JSON.stringify(restored);
        phrases.add(JSON.stringify(p.danceTracks));
        for(const aspect of [9/21,1,21/9]){
            const reduced=A.sample(restored,0,{aspect,reduceMotion:true}).camera;
            for(let frame=0;frame<=s.duration*12;frame++){
                const k=A.sample(restored,frame/12,{aspect});
                assert.ok(k.camera.eye[2]>=4-1e-6&&k.camera.eye[1]>1.24);
                for(const [j,point] of k.positions.entries())if(k.form.visible[j]){
                    inFrame(k.camera,point,aspect);
                    inFrame(reduced,point,aspect);
                }
            }
        }
        assert.equal(JSON.stringify(restored),snapshot);
    }
    assert.equal(phrases.size,3);
});
test('Manually spaced and scaled Director uses its actual formation to frame an automatic shot',()=>{
    const p=A.generate(song(0));
    const config=p.director;
    p.overrides.formations=true;
    config.formations[0].positions[2]=[4.2,1.3,-1];
    config.slots[2].scale=1.6;
    const show=A.sample(p,0,{aspect:.5,config});
    inFrame(show.camera,[4.2,1.3,-1],.5,1.6);
});
test('A 100 ms transition starts at the outgoing key without a jump',()=>{
    const a={time:1,positions:[[0,0,0]]};
    const b={time:1.1,positions:[[2,1,1]],path:{version:1,offsets:[[0,0,1]]}};
    const sample=t=>global.PulseV10Core.formationAt([a,b],t,1,1)[0];
    assert.deepEqual(sample(1),a.positions[0]);
    assert.deepEqual(sample(1.1),b.positions[0]);
    assert.ok(sample(1.001)[0]<.001);
    assert.deepEqual(sample(1.05),[1,.5,1.5]);
});
