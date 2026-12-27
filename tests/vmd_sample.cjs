/* Exercise the exact VMD decoder and samplers used on stage. No engine math
   is shared with the Python fixture and reference in vmd_sampling.py. */
'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
global.PulseCore=require('../src/core.js');
const M=require('../src/mmd-core.js');
const E=require('../src/motion-edit.js');
const Codec=require('../src/motion-codec.js');
const {Stage,math}=require('../src/stage.js');
const s=Object.create(Stage.prototype);
const {motion,frames}=JSON.parse(fs.readFileSync(0,'utf-8'));
const source=M.parseVmd(Uint8Array.from(Buffer.from(motion,'base64')).buffer,{full:true});
const tracks=M.compileMotions([source]);
const arm=tracks.boneTracks.get('左腕'),smile=tracks.morphTracks.get('笑い');
const duplicates=M.compileMotions([{...source,bones:[{...arm[0],pos:[9,9,9]},...source.bones,
    {...arm[2],pos:[45,45,45]}]}]);
assert.deepEqual(duplicates.boneTracks.get('左腕')[0],arm[0]);
assert.deepEqual(duplicates.boneTracks.get('左腕')[2].pos,[45,45,45]);
assert.equal(duplicates.boneTracks.get('左腕').length,arm.length);
const rows=frames.map(t=>{
    const b=s._mmdSample(arm,t),c=s._mmdSample(tracks.cameraTracks,t,'camera');
    const light=M.keyAt(tracks.lightTracks,t,true),shadow=M.keyAt(tracks.shadowTracks,t,true);
    const pose=math.mmdCameraPose(math.I(),c);
    const ik=name=>M.keyAt(tracks.ikTracks.get(name),t)?.enabled??true;
    const draft=E.at(source,'shadows','',t,s);
    assert.equal(shadow.distance,draft.distance);
    assert.equal(shadow.mode,draft.mode);
    return {
        bone:b.pos,rotation:b.rot,morph:[s._mmdSample(smile,t,'morph').weight],
        target:c.pos,euler:c.rot,camera:[c.distance,c.fov],eye:pose.eye,up:pose.up,
        projection:[pose.orthographic,pose.fov],light:light.color,direction:light.direction,
        shadow:[shadow.distance],
        switches:[c.perspective,shadow.mode,M.keyAt(tracks.displayTracks,t)?.visible??true,ik('左足ＩＫ'),ik('右足ＩＫ')]
    };
});
const again=M.parseVmd(Codec.writeVmd(source),{full:true});
for(const key of ['motionCount','morphCount','cameraCount','lightCount','shadowCount','displayCount','ikCount'])
    assert.equal(again[key],source[key]);
process.stdout.write(JSON.stringify({version:source.version,rows}));
