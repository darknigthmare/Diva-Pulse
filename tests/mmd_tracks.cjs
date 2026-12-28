/* VMD 1 and 2, sparse scene keys and text poses. No third-party assets. */
const assert=require('node:assert/strict');
const M=require('../src/mmd-core.js');
const D=require('../src/director-core.js');
const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
function fixture(version=1){
    const data=[];
    function fixed(s,n){const b=Buffer.alloc(n); b.write(s);data.push(b);}
    function u(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);data.push(b);}
    function f(...values){for(const x of values){const b=Buffer.alloc(4);b.writeFloatLE(x);data.push(b);}}
    fixed('Vocaloid Motion Data '+(version===1?'file':'0002'),30);
    fixed('Face Robot',version===1?10:20);
    u(1);fixed('root',15);u(0);f(.1,0,0,0,0,0,1);fixed('',64);
    u(0);u(0);
    u(2);u(30);f(.25,1,.75,-1,-1,1);u(0);f(.75,0,.25,1,-1,1);
    u(2);u(0);data.push(Buffer.from([0]));f(.1);u(20);data.push(Buffer.from([2]));f(.01);
    u(3);
    for(const frame of [10,20,60]){
        u(frame);data.push(Buffer.from([frame===10?0:1]));
        u(frame===20?0:1);
        if(frame!==20){fixed('follower',20);data.push(Buffer.from([frame===60?1:0]));}
    }
    return Buffer.concat(data);
}
const pose='Vocaloid Pose Data file\r\nrobot.pmx; // Bone99{\r\n1;\r\nBone0{root // name\r\n0, +2e-2, -3; // position\r\n0,0,0,1;\r\n}\r\nMorph0{Talk\r\n.625; // group\r\n}';
if(process.argv.includes('--fixtures')){
    console.log(JSON.stringify({motion:fixture().toString('base64'),pose,
        model:require('./v25-fixtures.cjs').pmx().toString('base64')}));
}else{
    const test=require('node:test');
    for(const version of [1,2])test('VMD '+version+' exact header, all sections and bounds',()=>{
        const b=fixture(version),m=M.parseVmd(bytes(b),{full:true});
        assert.equal(m.version,version);assert.equal(m.model,'Face Robot');
        assert.equal(m.bones[0].name,'root');assert.equal(m.duration,2);
        assert.deepEqual([m.lightCount,m.shadowCount,m.displayCount,m.ikCount],[2,2,3,2]);
        assert.equal(m.shadows[1].mode,2);
        assert.equal(M.parseVmd(bytes(b)).maxFrame,60);
        const short=M.parseVmd(bytes(b.subarray(0,(version===1?44:54)+111)),{full:true});
        assert.deepEqual(short.cameras,[]);assert.deepEqual(short.morphs,[]);
        for(const cut of [1,20,21,32,55,78])assert.throws(()=>M.parseVmd(bytes(b.subarray(0,-cut))),/VMD/);
        b.writeUInt32LE(0xffffffff,b.length-25);
        assert.throws(()=>M.parseVmd(bytes(b)),/IK/);
    });
    test('VMD seek, interpolation, independent IK switches and looping',()=>{
        const motion=M.compileMotions([M.parseVmd(bytes(fixture()),{full:true})]);
        assert.equal(D.motionFrame(motion,2.5,true),15);
        assert.deepEqual(M.keyAt(motion.lightTracks,15,true).color,[.5,.5,.5]);
        assert.deepEqual(M.keyAt(motion.lightTracks,15,true).direction,[0,-1,-1]);
        assert.equal(M.keyAt(motion.displayTracks,12).visible,false);
        assert.equal(M.keyAt(motion.displayTracks,20).visible,true);
        const track=motion.ikTracks.get('follower');
        assert.equal(M.keyAt(track,65).enabled,true);
        assert.equal(M.keyAt(track,30).enabled,false);
        assert.equal(M.keyAt(track,0),null);
        assert.equal(M.role({kind:'vmd',lightCount:2}),'camera');
        assert.equal(M.role({kind:'vmd',cameraCount:2,morphCount:2}),'motion');
    });
    test('An added light track preserves existing cameras and replaces only its own channel',()=>{
        const list=[{id:'lighting'},{id:'camera'},{id:'older'}];
        const meta=new Map(list.map((a,i)=>[a.id,{role:'camera',info:{cameraCount:i,lightCount:1}}]));
        assert.deepEqual(M.sceneFiles(list,meta),list.slice(0,2));
        const first={frame:0,color:[1,0,0]},camera={frame:90,fov:32};
        const rig=M.withRig({lightTracks:[{}],_maxFrame:3},[
            {lightTracks:[first]},{cameraTracks:[camera],lightTracks:[{}]}]);
        assert.equal(rig.cameraTracks[0],camera);
        assert.equal(rig.lightTracks[0],first);
        assert.equal(rig._maxFrame,undefined);
    });
    test('VPD comments, UTF-16, bone and group morph',()=>{
        const text=M.decodeVpdBytes(Buffer.from('\ufeff'+pose,'utf16le'));
        const r=M.parseVpd(text,{full:true});
        assert.equal(r.bones,1);assert.deepEqual(r.entries[0].pos,[0,.02,3]);
        assert.deepEqual(r.morphs,[{name:'Talk',weight:.625}]);
        for(const bad of [pose.replace('.625','1e400'),pose.replace('0,0,0,1','0,0,0,0'),pose.slice(0,-1)])
            assert.throws(()=>M.parseVpd(bad,{full:true}),/VPD/);
    });
}
