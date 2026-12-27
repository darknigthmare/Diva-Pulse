const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
global.PulseCore=require('../../src/core.js');
const E=require('../../src/motion-edit.js');
const C=require('../../src/motion-codec.js');
const T=require('../../src/motion-route.js');
const M=require('../../src/mmd-core.js');
const sample=Object.create(require('../../src/stage.js').Stage.prototype);
const models=['orbite/Vela.pmx','orbite/Kilo.pmd','relais/Aube.pmx'].map(file=>
    (file.endsWith('pmx')?M.parsePmx:M.parsePmd)(new Uint8Array(fs.readFileSync('examples/'+file)).buffer,{full:true}));
const write=(k,bytes)=>{if(process.env.PULSE_TRAVEL_DIR)fs.writeFileSync(path.join(process.env.PULSE_TRAVEL_DIR,k),bytes);};
const key=(name,frame,x,z,yaw=0,y=0)=>({name,frame,pos:[x,y,z],rot:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)]});
function take(m){
    const [center,root]=T.anchors(m).map(b=>b.name);
    const hi=key(root,60,4,0,1.1,1.7);
    C.setCurve(hi,1,[13,75,64,114]);
    C.setCurve(hi,3,[47,13,115,98]);
    return {...E.empty(m.name),bones:[key(root,0,0,0),hi,key(center,0,0,0),
        key(center,22,.35,.8),key(center,45,.4,1.2),key(m.name==='Aube'?'LeftFootIK':'左足ＩＫ',31,0,0)],
        morphs:[{name:'あ',frame:0,weight:.15},{name:'あ',frame:60,weight:.9}],
        cameras:[{frame:580}],lights:[{frame:2}],shadows:[{frame:5}],stance:[{from:0,to:10}],attachments:[{id:1}]};
}
const reread=(state,name)=>{
    const bytes=C.writeVmd(E.split(state).actor);
    if(name)write(name,new Uint8Array(bytes));
    return M.parseVmd(bytes,{full:true});
};
// Independent geometric check in world coordinates. No route functions or
// skeleton transforms are used in this reference for the two yaw-only joints.
function read(state,[center,root]){
    const c=E.track(state,'bones',center),r=E.track(state,'bones',root);
    return frame=>{
        const {pos:[x,y,z],rot:q}=sample._mmdSample(r,frame);
        const {pos:[dx,,dz]}=sample._mmdSample(c,frame);
        const yaw=2*Math.atan2(q[1],q[3]),co=Math.cos(yaw),si=Math.sin(yaw);
        return [x+co*dx+si*dz,z+co*dz-si*dx,y,yaw];
    };
}
const distance=([x,z],[a,b])=>Math.hypot(x-a,z-b);
test('PMX and PMD routes, stationary actor, loop and external trajectory at 120 Hz after a real VMD round trip',()=>{
    const report=[];
    for(const m of models){
        const src=take(m),snapshot=structuredClone(src);
        const labels=T.anchors(m).map(b=>b.name),before=read(src,labels);
        const route=T.measure(src,m,sample);
        assert.equal(route.frames,60);
        assert.equal(route.anchor,labels[0]);
        for(let i=0;i<=60;i++)assert.ok(distance(before(i),route.points[i])<1e-8);
        const link=T.validate(JSON.parse(JSON.stringify(route)));
        assert.deepEqual(link,route);
        write('travel-'+m.name+'.pulsetrajectory.json',JSON.stringify(route));
        const stationary=E.rootMotion(src,'stationary',sample,m);
        const restored=E.rootMotion(stationary,'restore',sample,m,{route:link});
        const loop=E.rootMotion(src,'loop',sample,m);
        const complete=E.closePose(loop,8,sample);
        for(const [mode,active] of Object.entries({stationary,restored,loop,complete})){
            const output=reread(active,'travel-'+m.name+'-'+mode+'.vmd');
            const after=read(output,labels);
            const measured={model:m.name,mode,frames:60,at120Hz:241,startToEnd:distance(after(0),after(60)),error:0,subframe:0,y:0,yaw:0};
            const end=before(60);
            for(let quarter=240;quarter>=0;quarter--){
                const t=quarter*.25,p=after(t),ref=before(t);
                if(mode==='complete'&&t>52)continue;
                const target=mode==='stationary'?[0,0]:mode==='restored'?ref:
                    [ref[0]-end[0]*t/60,ref[1]-end[1]*t/60];
                const k=quarter%4?'subframe':'error';
                measured[k]=Math.max(measured[k],distance(p,target));
                measured.y=Math.max(measured.y,Math.abs(p[2]-ref[2]));
                measured.yaw=Math.max(measured.yaw,Math.abs(p[3]-ref[3]));
            }
            if(mode==='complete'){
                assert.deepEqual(after(0),after(60));
                assert.equal(output.morphs[0].weight,output.morphs.at(-1).weight);
                measured.at120Hz=209;
            }
            const details=JSON.stringify(measured);
            if(mode!=='restored')assert.ok(measured.startToEnd<1e-6,details);
            assert.ok(measured.error<1e-6&&measured.subframe<.003,details);
            assert.ok(measured.y<.0005&&measured.yaw<.0003,details);
            report.push(measured);
            for(const k of ['cameras','shadows','lights','displays','attachments','stance'])
                assert.equal(active[k],src[k]);
        }
        assert.deepEqual(src,snapshot);
    }
    write('travel.json',JSON.stringify(report,null,2)+'\n');
});
test('Separate IK roots follow the pelvis shift once, including sparse controls and unanimated toe chains',()=>{
    const rig=structuredClone(models[0]),b=rig.bones;
    const left=b.find(o=>o.name==='左足ＩＫ'),right=b.find(o=>o.name==='右足ＩＫ');
    left.parent=-1;
    right.parent=b.length;
    b.push({name:'Outer',parent:-1,flags:4,pos:[1,0,0]},
        {name:'RightToeIK',parent:b.indexOf(right),flags:4,pos:[2,0,0]});
    const raw=take(rig),source=read(raw,T.anchors(rig).map(o=>o.name));
    const done=reread(T.apply(raw,rig,sample,'stationary'));
    assert.equal(E.track(done,'bones',right.name).length,0);
    for(const name of [left.name,'Outer']){
        const keys=E.track(done,'bones',name);
        assert.equal(keys.length,61);
        for(let f=0;f<=60;f++){
            const [x,z]=source(f),[ax,,az]=keys[f].pos;
            assert.ok(Math.hypot(x+ax,z+az)<1e-6);
        }
    }
});
test('Choose a model root or the pelvis, protect the origin, reject a foreign or incomplete path before edits',()=>{
    const m=models[0],src=take(m),anchor='全ての親';
    const route=T.measure(src,m,sample,anchor);
    assert.deepEqual(route.points.at(-1),[4,0]);
    const frozen=T.apply(src,m,sample,'stationary',{anchor});
    assert.equal(T.summary(T.measure(frozen,m,sample,anchor)).distance,0);
    assert.ok(T.summary(T.measure(frozen,m,sample)).gap>1.26);
    assert.equal(T.apply(frozen,m,sample,'stationary',{anchor}),frozen);
    for(const bad of [{version:2},{fps:24},{space:'world'},{frames:999999},{anchor:''},{points:[]},
        ...[[1,0],[Infinity,0],[0,'0'],[NaN,0],[0,0,0],null].map(first=>({points:[first,...route.points.slice(1)]}))])
        assert.throws(()=>T.validate({...route,...bad}),/invalide/);
    assert.throws(()=>T.apply(frozen,m,sample,'restore',{route}),/durée/);
    const short={...route,frames:59,points:route.points.slice(0,60)};
    assert.throws(()=>T.apply(frozen,m,sample,'restore',{anchor,route:short}),/durée/);
    const rig=structuredClone(m);
    rig.bones[0].flags&=~4;
    assert.throws(()=>T.apply(src,rig,sample,'stationary'),/translation/);
    rig.bones[0].grant={};
    assert.throws(()=>T.apply(src,rig,sample,'stationary'),/héritage/);
    const huge=take(m);huge.bones[1].frame=216001;
    assert.throws(()=>T.measure(huge,m,sample),/216/);
    assert.throws(()=>T.measure(E.empty(),m,sample),/danse/);
});
test('Endpoint-only IK resets are still a discontinuity when the player wraps before the last image',()=>{
    const src=take(models[0]);
    const command=(frame,on)=>({frame,visible:on,ik:[{name:'左足ＩＫ',enabled:on}]});
    assert.deepEqual(T.switchGap(src),{visibility:false,altered:[]});
    src.displays=[command(53,false),command(60,true)];
    assert.deepEqual(T.switchGap(src),{visibility:true,altered:['左足ＩＫ']});
    src.displays[1].frame=59;
    assert.deepEqual(T.switchGap(src),{visibility:false,altered:[]});
    src.displays.push(command(60,false));
    assert.deepEqual(T.switchGap(src),{visibility:true,altered:['左足ＩＫ']});
});
