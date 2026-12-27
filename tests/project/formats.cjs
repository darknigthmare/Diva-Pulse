/* Independent samples for VMD curves and motion/PMM/DirectX interoperability. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
global.PulseCore=require('../../src/core.js');
const M=require('../../src/mmd-core.js');
const K=require('../../src/mmd-compat.js');
const X=require('../../src/directx-mesh.js');
const Codec=require('../../src/motion-codec.js');
const PMM=require('../../src/pmm.js');
const Project=require('../../src/mmd-project.js');
const {Stage,math}=require('../../src/stage.js');
const S=Object.create(Stage.prototype);
const ab=bytes=>new Uint8Array(bytes).buffer;
const read=name=>ab(fs.readFileSync('examples/orbite/'+name));
const text=t=>new TextEncoder().encode(t).buffer;
const near=(x,y,tol=1e-6)=>assert.ok(Math.abs(x-y)<tol,'Expected '+y+', got '+x);
const artifact=code=>ab(execFileSync('python3',['-c',
    'from tools.orbit_pack import Robot,project;import sys;sys.stdout.buffer.write('+code+')']));
const data=read('Orbite.pmm');

test('Published original models, reference counts and file provenance are reproducible',()=>{
    const source=JSON.parse(fs.readFileSync('examples/orbite/ORIGINE.json'));
    for(const [name,info] of Object.entries(source.files)){
        assert.equal(createHash('sha256').update(new Uint8Array(read(name))).digest('hex'),info.sha256);
    }
    const a=M.parsePmx(read('Vela.pmx'),{full:true}),b=M.parsePmd(read('Kilo.pmd'),{full:true});
    assert.equal(a.vertexCount,11920);assert.equal(b.vertexCount,4266);
    assert.ok(a.weightTypes.includes(3)&&a.weightTypes.includes(4));
    for(const m of [a,b]){
        K.validateModel(m);
        assert.equal(m.physics.bodies.length,2);
        assert.equal(m.physics.joints.length,1);
        assert.equal(m.bones.filter(b=>b.ik).length,2);
        assert.equal(m.morphs.length,7);
    }
});

test('PMM 2 model names, out-of-order key links, Japanese strings, camera, shadow, IK and prop',()=>{
    const p=PMM.parseProject(data);
    assert.deepEqual(p.models.map(m=>m.path),['Vela.pmx','Kilo.pmd']);
    assert.equal(p.cameras.length,3);assert.equal(p.lights.length,3);
    assert.equal(p.shadows[0].mode,1);near(p.gravity[0].acceleration,9.8);
    assert.equal(p.maxFrame,240);assert.equal(p.loop,true);
    assert.equal(p.models[0].boneNames[p.accessories[0].animation[2].bone],'右手首');
    near(p.accessories[0].animation[1].opacity,.8);
    for(const [i,m] of p.models.entries()){
        assert.equal(m.bones.length,169);assert.equal(m.morphs.length,17);
        const motion=M.parseVmd(Project.nativeMotion(m,i).buffer,{full:true});
        const tracks=M.compileMotions([motion]);
        const center=tracks.boneTracks.get('センター');
        assert.equal(center.length,17);
        near(center[0].pos[0],i?5.2:-5.2);near(center[2].pos[0],i?4.68:-4.68);
        assert.equal(tracks.morphTracks.get('まばたき').find(k=>k.frame===57).weight,1);
        assert.equal(tracks.ikTracks.size,2);
    }
});

test('PMM 1 needs a local PMD and counts its base shape before the seven dynamic morphs',async()=>{
    const input=artifact('project([Robot(False)],1)');
    assert.throws(()=>PMM.parseProject(input),/PMD/);
    const file=new File([input],'Kilo.pmm');
    const parts=await Project.prepare([file,...['Kilo.pmd','Signal.x'].map(n=>new File([read(n)],n))]);
    assert.equal(parts.special.pmm,1);
    const m=M.parseVmd(await parts.files.find(f=>f.name==='PMM-1.vmd').arrayBuffer(),{full:true});
    assert.equal(m.morphs.length,18);
    assert.equal(m.morphs[0].name,'base');
    assert.equal(m.morphs[1].name,'あ');
    assert.equal(m.morphs.find(k=>k.frame===57).name,'まばたき');
    assert.equal(m.motionCount,169);
});

test('PMM rejects truncation, corrupt linked tracks, duplicates and ambiguous external references',async()=>{
    for(const n of [0,29,60,1010,9204,data.byteLength-4])
        assert.throws(()=>PMM.parseProject(data.slice(0,n)),/PMM/);
    assert.throws(()=>PMM.parseProject(artifact('project([Robot()],2,corrupt=True)')),/cyclique/);
    const p=new File([data],'Test.pmm');
    await assert.rejects(Project.prepare([p,p]),/seul/);
    await assert.rejects(Project.prepare([p]),/Vela.pmx/);
    await assert.rejects(Project.prepare([p,new File([],'a/vela.pmx'),new File([],'B/Vela.PMX')]),/Plusieurs/);
    const huge=data.slice(0);new DataView(huge).setInt32(323,0x7fffffff,true);
    assert.throws(()=>PMM.parseProject(huge));
});

test('PMM long names use reversible local aliases without cutting a multibyte character',()=>{
    const name='ダンス左腕回転調整用',k={name,frame:44,pos:[0,1.5,-2],rot:[0,0,0,1]};
    assert.throws(()=>Codec.writeVmd({bones:[k]}),/octets/);
    const converted=Project.nativeMotion({bones:[{...k}],morphs:[],displays:[]},0);
    const restored=Project.restoreNames(M.parseVmd(converted.buffer,{full:true}),converted);
    assert.equal(restored.bones[0].name,name);
    assert.throws(()=>Codec.sjis('🎤'),/codage/);
});

test('VMD 2 full binary round trip preserves six families, Z, rotation, sparse IK and raw curves',()=>{
    const model=PMM.parseProject(data);
    const bone={name:'左腕',frame:88,pos:[1,2,-3],rot:[.5,-.5,.5,.5]};
    Codec.setCurve(bone,3,[4,112,43,123]);
    const vmd=Codec.writeVmd({...model,bones:[bone],displays:model.models[0].displays,morphs:model.models[0].morphs});
    const parsed=M.parseVmd(vmd,{full:true});
    assert.deepEqual(Codec.writeVmd(parsed),vmd);
    assert.deepEqual(parsed.bones[0].rot,bone.rot);
    assert.deepEqual(Codec.curve(parsed.bones[0],3),[4,112,43,123]);
    assert.deepEqual(Codec.curve(parsed.cameras[1],5,true),[20,20,107,107]);
    assert.equal(parsed.displays[0].ik[1].name,'右足ＩＫ');
    assert.throws(()=>Codec.setCurve(bone,0,[0,1,2,128]),/127/);
    assert.throws(()=>Codec.writeVmd({bones:[{...bone,rot:[0,0,0,0]}]}),/nul/);
    assert.throws(()=>M.parseVmd(vmd.slice(0,-1)),/VMD/);
});

// Sample the parametric curve at known u before asking the implementation
// to invert x. Includes stationary tangents and an almost flat middle.
test('Ten VMD Bezier channels and singular tangents match parametric samples',()=>{
    const evalAt=(a,b,u)=>3*(1-u)**2*u*a/127+3*(1-u)*u*u*b/127+u**3;
    const curves=[[0,127,0,103],[127,0,127,22],[127,95,0,69],[11,61,24,101],[57,113,80,98],[0,0,127,127]];
    for(const camera of [false,true]){
        const key={};
        for(let i=0;i<(camera?6:4);i++)Codec.setCurve(key,i,curves[i],camera);
        for(let i=0;i<(camera?6:4);i++){
            const [a,b,c,d]=curves[i];
            if(camera)assert.deepEqual([...key.interp.slice(4*i,4*i+4)],[a,c,b,d]);
            for(const u of [0,.001,.02,.15,.25,.49,.5,.51,.72,.95,.999,1]){
                const x=evalAt(a,c,u),y=evalAt(b,d,u);
                near(S._mmdCurve(key.interp,i,x,camera?'camera':'bone'),y,2e-6);
            }
        }
    }
});

test('Camera front, bank, orthographic projection and imported light at the midpoint',()=>{
    const cam={pos:[1,2,3],distance:-10,rot:[0,0,Math.PI/2],perspective:false,fov:60};
    const c=math.mmdCameraPose(math.I(),cam);
    assert.deepEqual(c.eye,[1,2,13]);near(c.up[0],-1);near(c.up[1],0);
    const proj=math.cameraProjection(c,2);
    near(proj[0],Math.sqrt(3)/20);near(proj[5],Math.sqrt(3)/10);assert.equal(proj[15],1);
    cam.perspective=true;assert.equal(math.cameraProjection(math.mmdCameraPose(math.I(),cam),2)[15],0);
    const scene=M.parseVmd(Codec.writeVmd(PMM.parseProject(data)),{full:true});
    const lights=M.compileMotions([scene]).lightTracks;
    const light=M.keyAt(lights,60,true);
    near(light.color[0],.845);near(light.direction[2],-.89);
});

test('Text DirectX handles hierarchical scale, translation, UVs and a referenced material',()=>{
    const source=String.raw`xof 0303txt 0032
    template Mesh { <3D82AB44-62DA-11cf-AB39-0020AF71E433> DWORD nVertices; }
    Material Satin { 1;0.25;0.5;.7;;8;.2;.1;0;;0;0;0;; TextureFilename { "textures\帽子 01.png"; } }
    Frame Parent {FrameTransformMatrix {1,0,0,0,0,1,0,0,0,0,1,0,3,-4,1,1;;}
      Frame Child {FrameTransformMatrix {2,0,0,0,0,1,0,0,0,0,3,0,0,0,0,1;;}
       Mesh Face {4;0;0;0;,1;0;0;,1;1;0;,0;1;0;;1;4;0,1,2,3;;
         MeshNormals {1;1;1;0;;1;4;0,0,0,0;;}
         MeshTextureCoords {4;0;0;,1;0;,1;1;,0;1;;}
         MeshMaterialList {1;1;0;;{Satin}}
       }
      }
    }`;
    const mesh=X.parseX(text(source)),m=M.parsePmx(X.rigidPmx(mesh,'Satin'),{full:true});
    K.validateModel(m);
    assert.deepEqual([...m.positions.slice(6,9)],[5,-3,-1]);
    near(m.normals[0],1/Math.sqrt(5));near(m.normals[1],2/Math.sqrt(5));
    assert.deepEqual([...m.uv.slice(4,6)],[1,0]);
    assert.equal(m.textures[0],'textures/帽子 01.png');
    assert.equal(m.indices.length,6);near(m.materials[0].diffuse[3],.7);
});

function binaryX(bits){
    const data=[Buffer.from('xof 0302bin 00'+bits)];
    function u16(n){const b=Buffer.alloc(2);b.writeUInt16LE(n);data.push(b);}
    function u32(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);data.push(b);}
    u16(1);u32(4);data.push(Buffer.from('Mesh'));u16(10);u16(3);u32(3);
    u16(7);u32(9);
    for(const n of [0,0,0,2,0,0,0,3,0]){
        const b=Buffer.alloc(bits/8);if(bits===32)b.writeFloatLE(n);else b.writeDoubleLE(n);data.push(b);
    }
    u16(6);u32(5);
    for(const n of [1,3,0,1,2])u32(n);
    u16(11);
    return ab(Buffer.concat(data));
}
test('DirectX binary 32/64 and truncated or oversized payloads',()=>{
    for(const bits of [32,64]){
        const data=binaryX(bits);
        const mesh=X.parseX(data);
        assert.equal(mesh.triangles,1);assert.deepEqual(mesh.vertices[2].p,[0,3,0]);
        for(let i=0;i<data.byteLength;i++)assert.throws(()=>X.parseX(data.slice(0,i)),/DirectX/);
    }
    for(const bad of ['xof 0303tzip0032','xof 0303txt 0032 Mesh { 350001; }',
            'xof 0303txt 0032 Mesh { 3; 1;2;3; 2;1;0; 1;1;0; 1;3;0,1,6; }',
            'xof 0303txt 0032 ' + 'Frame {'.repeat(60)])
        assert.throws(()=>X.parseX(text(bad)),/DirectX/);
    const ref=X.parseX(read('Signal.x'));assert.equal(ref.triangles,252);
    assert.equal(ref.materials.length,2);
});
test('EMM is a closed list of data tokens. Paths, contents and scripts are discarded',()=>{
    const source='[Effect]\nModel=Dir/AutoLuminous.fx\n1=SSAO.FX\nsecret=../mine/Unknown.fx\nlight=run();\nA=Bloom.fx\n';
    const result=Project.effects(text(source));
    assert.deepEqual(result,{active:['autoluminous','ssao','bloom'],skipped:['Unknown.fx']});
    assert.equal(JSON.stringify(result).includes('Dir/'),false);
    assert.throws(()=>Project.effects(new ArrayBuffer(300000)),/EMM/);
});
test('Texture resolver respects NFC, japanese relative paths, case, collisions and traversal',()=>{
    const files=[{name:'Groupe 01/衣装/Étoile.png'},{name:'Groupe 02/衣装/étoile.png'}];
    for(const path of ['衣装/ÉTOILE.Png','衣装\\E\u0301toile.png','./衣装//ÉTOILE.PNG'])
        assert.equal(K.resolveTexture(files,'Groupe 01/演者.pmx',path).file,files[0]);
    assert.equal(K.resolveTexture(files,'Groupe 01/演者.pmx','../Groupe 02/衣装/Étoile.png').file,files[1]);
    const ambiguous=K.resolveTexture(files,'Modèle/糸.pmx','Étoile.png');
    assert.equal(ambiguous.file,null);assert.match(ambiguous.warning,/ambigu/);
    for(const path of ['../../Étoile.png','C:\\Users\\Étoile.png','https://invalid/Étoile.png','/Étoile.png','x\0.png','missing.tga']){
        const r=K.resolveTexture(files,'Sub/m.pmx',path);
        assert.equal(r.file,null);assert.ok(r.warning);
    }
});
test('Oversized TGA and invalid accessory timelines are refused before rendering',()=>{
    const data=read('Tissu.tga');new DataView(data).setUint16(12,32768,true);
    assert.throws(()=>K.parseTGA(data),/limite/);
    const prop=PMM.parseProject(read('Orbite.pmm')).accessories[0];
    const keys=prop.animation.map(k=>({...k,slot:0,bone:'右手首'}));
    assert.equal(Project.attachment({animation:keys}),keys);
    for(const mutation of [{frame:-2},{frame:120},{pos:[0,Infinity,0]},{slot:8},{scale:NaN}])
        assert.throws(()=>Project.attachment({animation:[{...keys[0],...mutation},...keys.slice(1)]}),/accessoire/);
});
