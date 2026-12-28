/* ANI-01, ANI-02. Known dimensions and orientation of the original Relais pair. */
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const src=n=>require('../../src/'+n+'.js');
global.PulseCore=src('core');
const S=src('skeleton'),M=src('mmd-core'),R=src('rig-map'),E=src('motion-edit'),C=src('motion-codec');
const {Stage}=src('stage');
const a=Object.create(Stage.prototype);
const read=name=>new Uint8Array(fs.readFileSync('examples/'+name)).buffer;
const [first,second]=['orbite/Vela.pmx','relais/Aube.pmx'].map(n=>M.parsePmx(read(n),{full:true}));
const motion=M.parseVmd(read('relais/Relais.vmd'),{full:true});
const profiles=[first,second].map(R.profile);
const rows=R.mapping(E.names(motion,'bones'),...profiles);

const identity=[0,0,0,1],zero=[0,0,0];
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(v,s)=>v.map(x=>s*x);
const norm=v=>Math.hypot(...v);
const yaw=28*Math.PI/180,cos=Math.cos(yaw),sin=Math.sin(yaw);
function spin([x,y,z]){
    return [cos*x+sin*z,y,cos*z-sin*x];
}
function sample(model,tracks){
    const bones=model.bones,plan=S.compile(bones);
    const adapter={pmx:model,bones:bones.map(b=>({name:b.name,baseP:sub(b.pos,bones[b.parent]?.pos||zero),baseQ:identity}))};
    const {mul,trs,point}=global.PulseStage.math;
    return function(frame){
        const nodes=a._mmdPose(adapter,tracks,frame).transforms;
        for(let i=0;i<nodes.length;i++)nodes[i].baseP=adapter.bones[i].baseP;
        const enabled=i=>M.keyAt(tracks.ikTracks.get(bones[i].name),frame)?.enabled!==false;
        const stats=S.solve(bones,nodes,plan,{enabled});
        S.solve(bones,nodes,plan,{enabled,after:true,stats});
        const matrices=nodes.map(n=>trs(n.p,n.q));
        const roles=new Map();
        for(const [i,b] of bones.entries()){
            if(b.parent>=0)matrices[i]=mul(matrices[b.parent],matrices[i]);
            const role=R.role(b.name);
            if(role)roles.set(role,matrices[i]);
        }
        return (role,offset=zero)=>point(roles.get(role),offset);
    };
}
function evaluate(tracks){
    const original=sample(first,M.compileMotions([motion])),result=sample(second,tracks);
    const errors={body:0,wrist:0,foot:0,direction:0};
    const roles=['center','pelvis','spine','neck','head',
        ...['left','right'].flatMap(s=>['arm','forearm','wrist','thigh','shin','ankle','footIK'].map(k=>s+'.'+k))];
    for(let i=0;i<=960;i++){
        const source=original(i/4),dst=result(i/4);
        for(const role of roles){
            const base=source(role),actual=dst(role);
            const arm=/(forearm|wrist)$/.test(role);
            const segment=arm?source(role.split('.')[0]+'.arm'):zero;
            const expect=spin(add(scale(segment,.72),scale(sub(base,segment),arm?1.03:.72)));
            const distance=norm(sub(actual,expect));
            const part=arm?'wrist':/(shin|ankle|footIK)$/.test(role)?'foot':'body';
            errors[part]=Math.max(errors[part],distance);
            for(const axis of [[1,0,0],[0,0,1]]){
                const goal=spin(sub(source(role,axis),base));
                const after=sub(dst(role,spin(axis)),actual);
                errors.direction=Math.max(errors.direction,norm(sub(after,goal)));
            }
        }
    }
    return {poses:961,landmarks:roles.length,errors};
}

const D=src('director-core'),A=src('autoshow-core'),Share=src('shared-motion');

test('An oblique global rest orientation and arm length are recovered at 120 Hz, with native VMD reimport',()=>{
    const source=M.compileMotions([motion]);
    const mapped=R.compileFor(source,...profiles);
    assert.ok(rows.every(r=>r.to&&r.neutral&&!r.collision));
    assert.deepEqual([...mapped.ikTracks.keys()],['LeftFootIK','RightFootIK']);
    assert.equal(mapped.ikTracks.get('RightFootIK')[0].name,'RightFootIK');
    assert.equal(source.ikTracks.get('右足ＩＫ')[0].name,'右足ＩＫ');
    assert.equal(mapped.retargeted,12);
    const copy=R.remap(motion,rows);
    copy.model=second.name;
    const bytes=C.writeVmd(copy);
    const file=M.parseVmd(bytes,{full:true});
    const live=evaluate(mapped),baked=evaluate(M.compileMotions([file]));
    for(const result of [live,baked]){
        const {body,wrist,foot,direction}=result.errors;
        assert.ok(Math.max(body,wrist,foot,direction)<.00001,JSON.stringify(result));
    }
    const hash=buffer=>createHash('sha256').update(new Uint8Array(buffer)).digest('hex');
    const info={version:1,bodyRatio:.72,armRatio:1.03,yawDegrees:28,
        source:hash(read('orbite/Vela.pmx')),target:hash(read('relais/Aube.pmx')),
        motion:hash(read('relais/Relais.vmd')),copy:hash(bytes),live,baked};
    if(process.env.PULSE_IK_DIR){
        fs.writeFileSync(join(process.env.PULSE_IK_DIR,'Aube.vmd'),Buffer.from(bytes));
        fs.writeFileSync(join(process.env.PULSE_IK_DIR,'relay.json'),JSON.stringify(info,null,2)+'\n');
    }
});
function ensemble(){
    const files=[first,second].map((m,i)=>({name:m.name+'.pmx',id:m.name,role:'model',
        info:{name:m.name,rig:profiles[i],morphNames:m.morphs.map(k=>k.name),ikNames:m.bones.filter(k=>k.ik).map(k=>k.name)}}));
    files.push({name:'Relais.vmd',id:'move',role:'motion',info:{model:'Vela',motionFeatures:A.motionFeatures(motion)}});
    const scene={mmd:{files},autoShow:{locks:{stage:true},overrides:{stage:true}}};
    return {scene,selection:{rig:'Vela',motion:'move'}};
}
test('An ensemble shares exactly one motion and leaves independent manual settings intact',()=>{
    const {scene,selection}=ensemble();
    const original=JSON.stringify(scene.mmd);
    const details=Share.inspect(scene.mmd.files,selection);
    assert.deepEqual(details.rows.map(r=>r.aliases),[0,12]);
    Share.setup(scene,selection,25);
    for(const slot of D.normalizeDirector(scene.mmdDirector).slots){
        assert.equal(slot.clips[0].rigSource,'Vela.pmx');
        assert.equal(slot.clips[0].motionAssetId,'move');
    }
    assert.deepEqual(scene.autoShow.locks,{stage:true,formations:true,choreography:true});
    assert.equal(original,JSON.stringify(scene.mmd));
    for(const alter of [
        f=>f.pop(),
        f=>f[1].info.ikNames.length=0,
        f=>f[2].info.motionFeatures.boneNames.push('Unknown bone'),
        f=>f[2].info.motionFeatures.boneNames.push('LeftHand'),
        f=>f[2].info.motionFeatures.morphNames.push('Absent'),
        f=>f[2].info.motionFeatures.truncated=true,
        f=>f[0].info.rig.bones[0].localAxes={x:[],z:[]}
    ]){
        const draft=structuredClone(scene);
        alter(draft.mmd.files);
        const snapshot=structuredClone(draft);
        assert.throws(()=>Share.setup(draft,selection,25));
        assert.deepEqual(draft,snapshot);
    }
});
test('IK-only names, user-defined axes and a degenerate reference pose are handled independently',()=>{
    const motionOnly=M.compileMotions([{...motion,bones:motion.bones.filter(k=>!k.name.includes('ＩＫ'))}]);
    const compiled=R.compileFor(motionOnly,...profiles);
    assert.equal(compiled.boneTracks.size,10);
    assert.equal(compiled.ikTracks.get('LeftFootIK')[0].name,'LeftFootIK');
    const rig=localAxes=>({bones:[{name:'head',pos:zero,parent:-1,localAxes}]});
    const rows=R.mapping(['head'],rig({x:[1,0,0],z:[0,0,1]}),rig({x:[0,1,0],z:[0,0,1]}));
    assert.ok(norm(sub(R.rotate(rows[0].frame,[1,0,0]),[0,1,0]))<1e-6);
    const flat={bones:profiles[0].bones.map(b=>({...b,pos:zero}))};
    assert.equal(R.describe(flat).basis,null);
    assert.ok(R.mapping(['頭'],flat,profiles[1])[0].frame.every(Number.isFinite));
    const result=src('motion-analysis').analyze(motion);
    assert.ok(Math.abs(result.periodSeconds-2)<.01);
    assert.deepEqual(result.candidates.map(c=>c.bpm),[60,120,240]);
});
