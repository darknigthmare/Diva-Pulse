/* ANI-03. Check what is actually recovered after writing a native VMD. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const {join}=require('node:path');
const src=n=>require('../../src/'+n+'.js');
global.PulseCore=src('core');
const S=src('skeleton'),M=src('mmd-core'),P=src('pmm'),A=src('mmd-project'),E=src('motion-edit'),C=src('motion-codec');
const {Stage}=src('stage');
const F=src('foot-plant');
const stage=Object.create(Stage.prototype);
const read=name=>new Uint8Array(fs.readFileSync('examples/orbite/'+name)).buffer;
function orb(i=0){
  const scene=P.parseProject(read('Orbite.pmm'));
  const model=i?M.parsePmd(read('Kilo.pmd'),{full:true}):M.parsePmx(read('Vela.pmx'),{full:true});
  const motion=M.parseVmd(A.nativeMotion(scene.models[i],i).buffer,{full:true});
  return {model,motion};
}

const identity=[0,0,0,1],zero=[0,0,0];
const sub=(v,w)=>v.map((x,j)=>x-w[j]);
const distance=(v,w)=>Math.hypot(...sub(v,w));
function playback(model,vmd){
    const tracks=M.compileMotions([vmd]);
    const {bones}=model,plan=S.compile(bones);
    const adapter={
        pmx:model,bones:bones.map(b=>({name:b.name,baseP:sub(b.pos,bones[b.parent]?.pos||zero),baseQ:identity})),
    };
    return function(frame){
        const nodes=stage._mmdPose(adapter,tracks,frame).transforms;
        for(let i=0;i<nodes.length;i++)nodes[i].baseP=adapter.bones[i].baseP;
        const enabled=i=>M.keyAt(tracks.ikTracks.get(bones[i].name),frame)?.enabled!==false;
        const stats=S.solve(bones,nodes,plan,{enabled});
        S.solve(bones,nodes,plan,{enabled,after:true,stats});
        // Compose a local point all the way to model space using the
        // actual rendering matrices, independently of the contact editor.
        const {mul,trs,point}=global.PulseStage.math;
        return function(index,p=zero){
            let t=trs(nodes[index].p,nodes[index].q,[1,1,1]);
            for(index=bones[index].parent;index>=0;index=bones[index].parent){
                const k=nodes[index];
                t=mul(trs(k.p,k.q,[1,1,1]),t);
            }
            return point(t,p);
        };
    };
}
function inspect(model,motion,{from,to,feet}){
    const play=playback(model,motion);
    const toes=feet.map(({name})=>model.bones.find(t=>t.name===name).ik.target);
    const base=play(from);
    const ground=toes.flatMap(i=>[[i,zero],[i,[.1,-.82,.33]],[i,[-.3,-.88,-1.7]]])
        .map(([i,v])=>({i,v,start:base(i,v)}));
    const set=[];
    for(let n=0;n<=(to-from)*4;n++){
        const frame=from+n/4,pose=play(frame);
        let ankle=0,sole=0;
        for(const {i,v,start} of ground){
            const d=distance(pose(i,v),start);
            if(v===zero)ankle=Math.max(ankle,d);else sole=Math.max(sole,d);
        }
        set.push({frame,ankle,sole});
    }
    const peak=a=>({ankle:Math.max(...a.map(v=>v.ankle)),sole:Math.max(...a.map(v=>v.sole))});
    return {poses:set.length,frame:peak(set.filter(k=>Number.isInteger(k.frame))),
        quarter:peak(set),worst:set.sort((a,b)=>b.sole-a.sole)[0]};
}

const encode=state=>new Uint8Array(C.writeVmd(state));
const decoded=bytes=>M.parseVmd(bytes.buffer,{full:true});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function traveling(motion,x=.66){
    const base=motion.bones.find(t=>t.name==='全ての親');
    const end={...base,frame:240,pos:[x,.056,.17],rot:S.fromEuler([-.03,.15,.02])};
    const mid={...base,frame:120,pos:[x*.38,-.01,-.11],rot:S.fromEuler([.01,-.12,-.03])};
    C.setCurve(end,3,[22,8,90,120]);
    return {...motion,bones:[...motion.bones,mid,end]};
}
test('Both planted soles survive a VMD round trip, with and without travel of the root',()=>{
    const report={version:1,source:'examples/orbite/Orbite.pmm',sha256:sha(new Uint8Array(read('Orbite.pmm'))),
        stepFrames:.25,channels:['left','right'],tracks:[]};
    for(const i of [0,1]){
        const {model,motion}=orb(i);
        const first=E.detectContacts(motion)[0];
        for(const [label,source,opts] of [
            ['suggested',motion,first],
            ['hold',motion,{...first,from:0,to:239,both:true}],
            ['travel',traveling(motion),{...first,from:9,to:201,both:true}]
        ]){
            const original=sha(encode(source));
            const plant=F.plant(source,model,stage,opts);
            const bytes=encode(plant.state),file=decoded(bytes);
            const pose=inspect(model,file,plant.report);
            const info={model:model.name,label,original,saved:sha(bytes),bytes:bytes.byteLength,
                ...plant.report,actual:pose};
            report.tracks.push(info);
            console.log(model.name,label,JSON.stringify(pose),plant.report.unreached);
            assert.equal(sha(encode(source)),original);
            assert.ok(plant.report.before>.08&&plant.report.maxPelvis<=.350001);
            assert.equal(plant.report.unreached,0);
            assert.ok(pose.frame.ankle<.000011&&pose.frame.sole<.000011);
            assert.ok(pose.quarter.ankle<.00025&&pose.quarter.sole<.008);
            for(const k of ['morphs','displays','cameras','shadows','lights'])
                assert.equal(plant.state[k],source[k]);
            const baked=M.compileMotions([file]);
            const prior=M.compileMotions([source]);
            const root='全ての親';
            for(const key of prior.boneTracks.get(root)){
                const sample=stage._mmdSample(baked.boneTracks.get(root),key.frame,'bone');
                assert.ok(distance(key.pos,sample.pos)<.00001);
                assert.ok(distance(key.rot,sample.rot)<.00001);
            }
            if(process.env.PULSE_IK_DIR)
                fs.writeFileSync(join(process.env.PULSE_IK_DIR,model.name+'-'+label+'.vmd'),bytes);
        }
    }
    if(process.env.PULSE_IK_DIR)
        fs.writeFileSync(join(process.env.PULSE_IK_DIR,'stance.json'),JSON.stringify(report,null,2)+'\n');
});
test('A stance is reversible, respects manual IK switches and refuses unsupported input before publication',()=>{
    const {motion,model}=orb();
    const first=E.detectContacts(motion)[0];
    const draft=new E.Session(motion);
    const planted=F.plant(draft.current,model,stage,first);
    draft.apply(planted.state);
    assert.ok(draft.dirty);
    draft.back();assert.equal(draft.current,motion);
    draft.forward();assert.equal(draft.current,planted.state);
    const disabled={...motion,displays:[...motion.displays,{frame:25,visible:true,ik:[{name:first.name,enabled:false}]}]};
    const switched=sha(encode(disabled));
    assert.throws(()=>F.plant(disabled,model,stage,first),/IK désactivée.*25/);
    assert.equal(switched,sha(encode(disabled)));
    for(const selection of [{to:452},{to:1.9},{from:-1},{name:'頭'}])
        assert.throws(()=>F.plant(motion,model,stage,{...first,...selection}));
    const noIK={...model,bones:model.bones.map(b=>({...b,ik:null}))};
    assert.throws(()=>F.plant(motion,noIK,stage,first),/Recible/);
    const noBend=F.plant(motion,model,stage,{...first,pelvis:false});
    assert.ok(noBend.report.unreached>0&&noBend.report.after>.09);
    assert.equal(noBend.report.corrections,0);
});
test('A distant root cannot stretch an ankle and the pelvis adjustment is explicitly capped',()=>{
    const {motion,model}=orb(1);
    const first=E.detectContacts(motion)[0],far=traveling(motion,21);
    const {report}=F.plant(far,model,stage,{...first,both:true,to:240});
    assert.ok(report.unreached>0);
    assert.ok(report.firstMiss>0&&report.firstMiss<240);
    assert.ok(Math.abs(report.maxPelvis-.35)<1e-8);
    assert.ok(report.after>10);
});
test('Split Bézier curves protect the poses immediately before and after the edit',()=>{
    const {model,motion}=orb();
    const foot=E.detectContacts(motion)[0].name;
    const tracks=M.compileMotions([motion]);
    const old=tracks.boneTracks.get(foot)[0];
    const end={name:foot,frame:150,pos:[-.7,.45,.15],rot:S.fromEuler([-.3,.5,.1])};
    for(let i=0;i<4;i++)C.setCurve(end,i,[21,72,48,119]);
    const base={...motion,bones:[...motion.bones.filter(k=>k.name!==foot),old,end]};
    const {state}=F.plant(base,model,stage,{name:foot,from:37,to:86,pelvis:false,sole:false});
    const file=decoded(encode(state));
    const a=E.track(base,'bones',foot),b=E.track(file,'bones',foot);
    for(let j=0;j<=150;j++){
        if(j>=37&&j<=86)continue;
        const x=stage._mmdSample(a,j,'bone'),y=stage._mmdSample(b,j,'bone');
        const bound=(j===36||j===87)?.000002:.015;
        assert.ok(distance(x.pos,y.pos)<bound&&distance(x.rot,y.rot)<bound,JSON.stringify({j,x,y}));
    }
    assert.equal(b.filter(k=>k.frame>=37&&k.frame<=86).length,50);
});

test('Named ranges are edit history, never inserted into VMD channels or evidence of current support',()=>{
    const {motion}=orb();
    const draft=new E.Session({...motion,stance:[]});
    const range={...E.detectContacts(motion)[0],label:' Bridge ',both:true,pelvis:false,sole:true};
    draft.apply(F.annotate(draft.current,range));
    assert.deepEqual(draft.changes,{actor:true,scene:false});
    assert.equal(draft.current.stance[0].label,'Bridge');
    assert.equal(sha(encode(draft.current)),sha(encode(motion)));
    draft.back();assert.equal(draft.dirty,false);
    draft.forward();assert.equal(draft.current.stance.length,1);
    assert.throws(()=>F.annotate(draft.current,{...range,name:'左足ＩＫ'}),/déjà/);
    for(const variant of [{from:-2},{label:'a'.repeat(49)},{to:450},{name:''},{sole:'yes'},{label:'a\nb'}])
        assert.throws(()=>F.annotate(draft.current,{...range,...variant},0),/incorrect/);
    assert.throws(()=>F.ranges({version:2,ranges:[range]}),/reconnus/);
    const updated=F.annotate(draft.current,{...range,label:'A',from:10},0);
    assert.equal(updated.stance[0].label,'A');
    assert.equal(draft.current.stance[0].from,0);
    const altered=src('rig-map').remap(updated,[{from:range.name,to:'RightFootIK',ratio:1,
        frame:identity,correction:identity}],{partial:true});
    assert.equal(altered.stance[0].name,'RightFootIK');
    assert.equal(updated.stance[0].name,range.name);
    assert.deepEqual(F.annotate(updated,null,0).stance,[]);
    assert.throws(()=>F.annotate(updated,null,2),/repère/);
});
