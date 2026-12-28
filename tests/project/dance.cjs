/* ANI-10. Original charts, articulated PMX and PMD, 30 Hz export and live playback. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const C=require('../../src/automap-core.js');
require('../../src/v10-core.js');
require('../../src/creator.js');
const D=require('../../src/director-core.js');
const A=require('../../src/autoshow-core.js');
const O=require('../../src/original-score.js');
const Charts=require('../../src/album-charts.js');
const M=require('../../src/mmd-core.js');
const S=require('../../src/skeleton.js');
const R=require('../../src/rig-map.js');
const Dance=require('../../src/dance-routine.js');
const {Stage}=require('../../src/stage.js');
const pi=Math.PI;
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=v=>Math.hypot(...v);
const near=(x,v,tol=1e-6)=>assert.ok(Math.abs(x-v)<tol,x+' vs '+v);
const pose=(bones,index)=>bones.findIndex(b=>R.role(b.name)===index);
function model(name){
    const path='examples/'+(name==='Aube'?'relais/':'orbite/')+name;
    const pmx=name!=='Kilo',src=fs.readFileSync(path+(pmx?'.pmx':'.pmd'));
    return (pmx?M.parsePmx:M.parsePmd)(Uint8Array.from(src).buffer,{full:true});
}
function clip(style,beats=8,phase=0,swing=false,crowd=false,energy=.8){
    return {start:0,end:90,loop:true,rate:1,motionStart:0,musicalClock:true,
        proceduralStyle:style,proceduralEnergy:energy,
        danceCycle:{version:1,beats,phase,crowd,swing}};
}
const all=['Vela','Aube','Kilo'].map(model);
const scores=O.album.map(track=>{
    const score=O.compose(track.id);
    return {id:track.id,duration:score.duration,charts:Charts.arrange(score),
        release:{id:'cartes-de-nuit',track:track.id,version:1},
        scene:{mmd:{id:'test',ik:true,files:all.map(m=>({id:m.name,role:'model',name:m.name}))}}};
});
test('Three contrasting songs generate distinct editable cycles on the actual written meters',()=>{
    const output=new Set();
    for(const song of scores){
        const p=A.generate(song),again=A.generate(song);
        assert.deepEqual(p,again);
        const first=p.director.slots[0],cycle=first.clips[0].danceCycle;
        assert.equal(cycle.beats,song.id==='verre'?6:8);
        assert.equal(cycle.swing,song.id==='quai');
        assert.equal(cycle.crowd,true);
        const seq=first.clips.map(c=>c.proceduralStyle);
        assert.ok(new Set(seq).size>=3,song.id+': '+seq);
        output.add(seq.join(','));
        for(const [j,slot] of p.director.slots.entries())for(const [i,c] of slot.clips.entries()){
            assert.equal(c.danceCycle.phase,p.danceTracks[j][i].phase);
            assert.equal(c.proceduralEnergy,p.danceTracks[j][i].energy);
        }
        const edited=A.editPhrase(p,1,{dancer:1,style:'spin',energy:.72,phase:-.75});
        const entry=edited.director.slots[1].clips[1];
        assert.equal(entry.danceCycle.phase,-.75);assert.equal(entry.proceduralEnergy,.72);
        assert.equal(entry.proceduralStyle,'spin');assert.equal(edited.locks.choreography,true);
        const prepared=A.prepare({...song,scene:{...song.scene,autoShow:edited}},{seed:943,regenerate:true});
        assert.deepEqual(prepared.scene.autoShow.director.slots,edited.director.slots);
        assert.deepEqual(p,again);
    }
    assert.equal(output.size,3);
});
test('Invalid data cannot enter a dance cycle and a locked authored VMD remains protected',()=>{
    const c=clip('step');
    for(const key of [{version:2},{beats:0},{swing:1},{phase:Infinity},{phase:16.5},{crowd:'false'}])
        assert.throws(()=>D.normalizeClip({...c,danceCycle:{...c.danceCycle,...key}}),/Cycle/);
    const plan=A.generate(scores[0]);
    const old=structuredClone(plan);
    for(const slot of old.director.slots)for(const item of slot.clips)delete item.danceCycle;
    assert.deepEqual(A.validate(old),old);
    const fixed=plan.director.slots[0].clips[0];
    delete fixed.danceCycle;fixed.motionAssetId='choreo';
    assert.throws(()=>A.editPhrase(plan,0,{dancer:0,energy:.5}),/VMD/);
    assert.throws(()=>A.editPhrase(old,0,{dancer:1,phase:17}),/Phase/);
    const other=structuredClone(old);
    other.overrides.choreography=true;
    assert.throws(()=>A.editPhrase(other,1,{dancer:0,phase:1}),/manuelle/);
});
test('Canonical phase follows tempo ramps and wraps backwards at the same instant throughout a fade',()=>{
    const stage=Object.create(Stage.prototype),p=A.generate(scores[1]);
    stage.autoShowPlan=p;
    const a=clip('wave',8,-.25),b=clip('step',8,-.75);
    a.motion=b.motion={procedural:true};
    a.end=4;b.start=4;b.transition=.5;
    for(const time of [0,.001,4,4.125,4.75,16,32,49,10,4.125]){
        const v=stage._motionSamples(D.clipState([a,b],time),time,{});
        const beat=C.timeToBeat(p.rhythm,time)-p.rhythm.originBeat;
        const wrapped=k=>((beat-k)%8+8)%8;
        near(v.current.local*2,wrapped(time>=4?.75:.25));
        if(time>=4&&time<4.5)near(v.previous.local*2,wrapped(.25));
    }
});
function evaluate(bones,plan,keys){
    const nodes=bones.map(b=>{
        const offset=sub(b.pos,bones[b.parent]?.pos||[0,0,0]);
        const k=keys.get(b.name);
        return {baseP:offset,p:offset.map((v,i)=>v+(k?.pos[i]||0)),q:k?.rot||[0,0,0,1]};
    });
    const stats=S.solve(bones,nodes,plan);
    S.solve(bones,nodes,plan,{after:true,stats});
    return {nodes,stats,get:S.poseReader(bones,nodes,stats).get};
}
function sweep(source){
    const rig=Dance.bind(source),bones=source.bones,plan=S.compile(bones);
    const feet=['left','right'].map(side=>['ankle','footIK','shin','wrist'].map(p=>pose(bones,side+'.'+p)));
    assert.ok(feet.flat().every(i=>i>=0));
    const metrics={frames:0,chains:0,maxIK:0,maxSlip:0,tilt:0,clap:1e6,air:0,jump:0};
    const motifs=new Set();
    for(let i=0;i<A.STYLES.length;i++){
        const style=A.STYLES[i],item=clip(style,i%2?6:8,0,i===2,false);
        const m=rig(item);
        assert.equal(m.matchedBones,18);
        assert.deepEqual(m.sampleDance(0),m.sampleDance(m._maxFrame));
        const values=[];let last;
        for(let k=0;k<=m._maxFrame*2;k++){
            const t=k*.5,keys=m.sampleDance(t);
            const {get,stats}=evaluate(bones,plan,keys);
            assert.ok(!stats.limited&&stats.chains.length===2);
            metrics.frames++;metrics.chains+=stats.chains.length;
            metrics.maxIK=Math.max(metrics.maxIK,...stats.chains.map(q=>q.residual));
            const wrists=feet.map(f=>get(f[3]).p);
            if(last)for(let j=0;j<2;j++)metrics.jump=Math.max(metrics.jump,norm(sub(last[j],wrists[j])));
            if(style==='clap')metrics.clap=Math.min(metrics.clap,norm(sub(wrists[0],wrists[1])));
            values.push(...wrists[0].map(x=>+x.toFixed(5)));
            last=wrists;
            let up=0;
            for(const [ankle,ik] of feet){
                const foot=get(ankle),command=keys.get(bones[ik].name);
                if(command.pos[1]>.0001)up++;
                else if(style!=='spin')metrics.maxSlip=Math.max(metrics.maxSlip,norm(sub(foot.p,bones[ankle].pos)));
                const vertical=S.rotate(foot.q,[0,1,0]);
                metrics.tilt=Math.max(metrics.tilt,norm(sub(vertical,[0,1,0])));
                for(const key of keys.values())near(norm(key.rot),1,1e-9);
            }
            metrics.air+=+(up===2);
        }
        motifs.add(C.hashText(JSON.stringify(values)));
    }
    console.log(source.name,metrics);
    assert.equal(motifs.size,7);
    assert.equal(metrics.air,0);
    assert.ok(metrics.clap>.85&&metrics.clap<1.6);
    assert.ok(metrics.maxSlip<.0002);
    assert.ok(metrics.tilt<.0002);
    assert.ok(metrics.maxIK<.0002);
    assert.ok(metrics.jump<1.1);
    return metrics;
}
for(const source of all)test(source.name+' planted feet, continuous wrists and seven independent phrases',()=>sweep(source));

test('The downloadable 30 Hz loop bakes the offset into native bone keys and returns to the first pose',()=>{
    for(const [i,m] of all.entries()){
        const c=clip('wave',i===1?6:8,-.25*i,i===0);
        const expected=Dance.bind(m)(c);
        const bytes=Dance.exportMotion(m,c);
        const parsed=M.parseVmd(Uint8Array.from(new Uint8Array(bytes)).buffer,{full:true});
        const motion=M.compileMotions([parsed]);
        const end=c.danceCycle.beats*15;
        assert.equal(parsed.bones.length,18*(end+1));
        for(let f=0;f<=end;f++){
            const state=expected.sampleDance(f+c.danceCycle.phase*15);
            for(const [name,keys] of motion.boneTracks){
                const entry=state.get(name);
                assert.ok(entry,name);
                const k=keys[f];assert.equal(k.frame,f);
                near(norm(sub(k.pos,entry.pos)),0);near(norm(sub(k.rot,entry.rot)),0);
                if(!f){assert.deepEqual(k.pos,keys.at(-1).pos);assert.deepEqual(k.rot,keys.at(-1).rot);}
            }
        }
        if(process.env.PULSE_DANCE_DIR)fs.writeFileSync(process.env.PULSE_DANCE_DIR+'/'+m.name+'.vmd',new Uint8Array(bytes));
    }
});

test('Optional casting of a frozen original clip preserves all five tracks and acts on one draft only',()=>{
    const Live=require('../../src/album-live.js');
    for(const song of scores){
        const score=O.compose(song.id);
        const plain={...song,scene:{cast:score.track.cast}};
        const saved=Live.clip(plain,score),before=structuredClone(saved);
        const source={...song,scene:{...song.scene,autoShow:saved}};
        const p=A.castGestures(source,saved);
        assert.equal(p.mode,'manual');
        assert.equal(p.director.count,saved.count);
        for(const kind of ['stageTrack','lightTrack','cameraTrack','formations','danceTracks','sections','locks'])
            assert.deepEqual(p[kind],saved[kind]);
        for(const [j,lane] of p.director.slots.entries())for(const [i,c] of lane.clips.entries()){
            const gesture=saved.danceTracks[j][i];
            assert.equal(c.danceCycle.phase,gesture.phase);
            assert.equal(c.danceCycle.swing,song.id==='quai');
            assert.equal(c.danceCycle.beats,song.id==='verre'?6:8);
            assert.equal(c.proceduralEnergy,gesture.energy);
            assert.equal(c.proceduralStyle,gesture.style);
        }
        assert.deepEqual(before,saved);
        assert.throws(()=>A.castGestures(source,p),/Director/);
        const director={...source,scene:{...source.scene,mmdDirector:{}}};
        assert.throws(()=>A.castGestures(director,saved),/Director/);
        const withMotion=structuredClone(source);
        withMotion.scene.mmd.files.push({role:'motion',id:'authored'});
        assert.throws(()=>A.castGestures(withMotion,saved),/mouvement/);
    }
});
test('Supports transfer through double stance during a fade and are independent of direction',()=>{
    for(const a of [-1,0,.4,.7])for(const b of [-.6,0,.4,.85]){
        const left={shift:[.1,.2,.3],lift:a},right={shift:[-.1,.5,-.7],lift:b};
        let peak=0,last;
        for(let i=0;i<=200;i++){
            const t=i/200,mixed=Dance.blendSupport(left,right,t),rev=Dance.blendSupport(right,left,1-t);
            near(norm(sub(mixed.shift,rev.shift)),0);
            near(mixed.lift,rev.lift);
            if(i===0)near(mixed.lift,a);
            if(i===200)near(mixed.lift,b);
            if(i)peak=Math.max(peak,Math.abs(mixed.lift-last));
            last=mixed.lift;
        }
        assert.ok(peak<.025);
    }
});
test('A normalized rest heading faces the audience without overriding an individual VMD',()=>{
    const song=structuredClone(scores[0]);
    for(const [i,f] of song.scene.mmd.files.entries())f.info={rig:R.profile(all[i])};
    const p=A.generate(song);
    near(p.director.slots[0].rotationY,0);
    near(p.director.slots[1].rotationY,-28,1e-4);
    const facing=S.fromEuler([0,p.director.slots[1].rotationY*pi/180,0]);
    const axis=R.describe(R.profile(all[1])).basis;
    near(norm(sub(S.rotate(S.multiply(facing,axis),[0,0,1]),[0,0,1])),0);
    near(p.director.slots[2].rotationY,0);
    assert.ok(p.director.slots.every(s=>s.scale===.86));
    song.scene.mmd.files.push({id:'m',name:'Relais.vmd',role:'motion'});
    assert.ok(A.generate(song).director.slots.every(s=>s.scale===1&&s.rotationY===0));
});

test('An unarticulated prop cannot masquerade as an animated MMD lead',()=>{
    const source={bones:[{name:'Root',pos:[0,0,0],parent:-1},{name:'Center',pos:[0,1,0],parent:0}]};
    assert.equal(Dance.bind(source).matchedBones,0);
    assert.throws(()=>Dance.exportMotion(source,clip('pose')),/Aucun os/);
});
test('A 512-clip Director holds only three materialized motions and always reproduces evicted keys',()=>{
    const bind=Dance.bind(all[0]);
    const clips=Array.from({length:512},(_,i)=>bind(clip('step',8,-.25,false,true,(i+1)/512)));
    assert.ok(clips.every(c=>c.matchedBones===18));
    const first=clips[0].boneTracks;
    assert.equal(first,clips[0].boneTracks);
    for(const c of clips.slice(-3))assert.equal(c.boneTracks.size,18);
    assert.notEqual(clips[0].boneTracks,first);
    assert.deepEqual(clips[0].boneTracks,first);
});
