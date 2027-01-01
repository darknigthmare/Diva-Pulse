/* Three.js bridge contracts. Real math/material classes, no browser or synthetic GPU claim. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
let T;
test.before(async()=>{T=await import('three');});
const Skin=require('../../src/skinning.js');
const Resources=require('../../src/scene-resources.js');
const Bridge=require('../../src/three-stage.js');
const I=()=>new T.Matrix4().toArray();
const translation=(x,y,z)=>new T.Matrix4().makeTranslation(x,y,z).toArray();
const close=(a,b)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<1e-5,`component ${i}: ${a[i]} expected ${b[i]}`);};

class TestRenderer{
    constructor({canvas,context}){
        this.canvas=canvas;this.context=context;this.width=canvas.width;this.height=canvas.height;
        this.capabilities={maxTextureSize:8192,getMaxAnisotropy:()=>8};
        this.shadowMap={};this.debug={};this.resets=0;this.disposals=0;
        this.info={render:{calls:0,triangles:0},reset(){this.render.calls=this.render.triangles=0;}};
    }
    setPixelRatio(){}
    resetState(){this.resets++;}
    setRenderTarget(){}
    setViewport(){}
    setScissorTest(){}
    setClearColor(){}
    getSize(v){return v.set(this.width,this.height);}
    setSize(w,h){this.width=w;this.height=h;}
    render(scene,camera){
        if(this.failure)throw Error(this.failure);
        this.scene=scene;this.camera=camera;
        scene.traverse(n=>{
            if(!n.isMesh||!n.visible)return;
            const physical=n.material.isMeshPhysicalMaterial;
            const source=T.ShaderLib[physical?'physical':'basic'];
            const shader={vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,uniforms:{}};
            n.material.onBeforeCompile(shader,this);n.userData.compiled=shader;
            this.info.render.calls++;this.info.render.triangles+=n.geometry.index.count/3*(n.isInstancedMesh?n.count:1);
            if(n.castShadow&&this.shadowMap.enabled){
                const shader={vertexShader:T.ShaderLib.depth.vertexShader,fragmentShader:T.ShaderLib.depth.fragmentShader,uniforms:{}};
                n.customDepthMaterial.onBeforeCompile(shader,this);n.userData.compiledDepth=shader;
                n.onBeforeShadow();this.info.render.calls++;
            }
        });
    }
    dispose(){this.disposals++;}
}
function setup(){
    globalThis.PulseThree={...T,WebGLRenderer:TestRenderer};
    globalThis.PulseResources=Resources;
    const stage={canvas:{width:640,height:360},gl:{isContextLost:()=>false,getContextAttributes:()=>({antialias:true})},
        contextGeneration:0,frame:1,quality:2,lights:true,target:[0,1.3,0],textureSources:new WeakMap()};
    return {stage,renderer:new Bridge.Renderer(stage)};
}
function geo(){
    return {positions:new Float32Array([0,0,0,1,0,0,0,1,0]),normals:new Float32Array([0,0,1,0,0,1,0,0,1]),
        uv:new Float32Array([0,.1,1,.2,0,.8]),indices:new Uint32Array([0,1,2]),count:3};
}
const mesh=(g=geo())=>({geo:g,renderGeo:g,world:I(),color:[.8,.7,.6,1],glow:0});
const camera=()=>{
    const c=new T.PerspectiveCamera(45,16/9,.1,150);
    c.position.set(1,2,6);c.rotation.set(-.2,.15,.4);c.updateMatrixWorld(true);
    return {vp:new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse).toArray(),
        viewMatrix:c.matrixWorldInverse.toArray(),width:640,height:360,firstActor:0,level:0};
};
function skinNode(){
    const n=mesh();
    n.geo.joints=new Float32Array(12);n.geo.weights=new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0]);
    n.geo.skinTypes=new Float32Array([0,3,4]);
    n.geo.sdefC=new Float32Array(9);n.geo.sdefR0=new Float32Array(9);n.geo.sdefR1=new Float32Array(9);
    n.skin={joints:[{world:translation(0,2,0)}],inverse:[I()],mmd:true};
    n.surface={specPower:24,textureMul:[1,1,1,1],textureAdd:[0,0,0,0]};n.cull=true;
    return n;
}

test('Camera factors preserve perspective, orthographic projection and authored roll',()=>{
    setup();
    for(const c of [new T.PerspectiveCamera(51,1.7,.1,130),new T.OrthographicCamera(-4,4,3,-3,.1,130)]){
        c.position.set(3,2,7);c.rotation.set(-.21,.34,.57);c.updateMatrixWorld(true);
        const vp=new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
        const m=Bridge.cameraMatrices(vp.elements,c.matrixWorldInverse.elements);
        close(m.projection,c.projectionMatrix.elements);close(m.world,c.matrixWorld.elements);
        close(new T.Matrix4().fromArray(m.projection).multiply(new T.Matrix4().fromArray(m.view)).elements,vp.elements);
    }
});

test('Palette removes node world exactly once and detects scale, shear and reflection',()=>{
    setup();
    const world=new T.Matrix4().makeTranslation(3,0,-1).scale(new T.Vector3(2,2,2));
    const joint=world.clone().multiply(new T.Matrix4().makeTranslation(0,3,0));
    const n={world:world.toArray(),skin:{joints:[{world:joint.toArray()}],inverse:[translation(0,-1,0)],mmd:true}};
    const p=Bridge.buildPalette(n);
    close(p.data,translation(0,2,0));assert.equal(p.rigid,true);
    close(new T.Vector3(0,1,0).applyMatrix4(new T.Matrix4().fromArray(p.data)).applyMatrix4(world).toArray(),[3,6,-1]);
    for(const affine of [new T.Matrix4().makeScale(1,2,1),new T.Matrix4().set(1,.4,0,0,0,1,0,0,0,0,1,0,0,0,0,1),new T.Matrix4().makeScale(-1,1,1)]){
        const node={world:I(),skin:{joints:[{world:affine.toArray()}],inverse:[I()]}};
        assert.equal(Bridge.buildPalette(node).rigid,false);
    }
});

test('GPU BDEF/SDEF/QDEF shader and shadow shader use the same palette without CPU deformation',()=>{
    const {stage,renderer}=setup(),n=skinNode();
    const original=Skin.deform;Skin.deform=()=>assert.fail('The Three backend must not skin vertices on the CPU');
    try{
        assert.equal(renderer.render([n],camera()),true);
        const record=renderer.meshes.get(n),shader=record.mesh.userData.compiled,depth=record.mesh.userData.compiledDepth;
        for(const s of [shader,depth]){
            assert.ok(s.vertexShader.includes(Skin.glsl));
            assert.match(s.vertexShader,/advancedSkin\(pulseP,pulseN\)/);
            assert.match(s.vertexShader,/vec3 transformed = vec3\( pulseP \)/);
            assert.match(s.vertexShader,/texelFetch\(uPulseBones,ivec2\(3,j\),0\)/);
            assert.equal(s.uniforms.uPulseBones,record.uniforms.uPulseBones);
        }
        assert.match(shader.vertexShader,/objectNormal = vec3\( pulseN \)/);
        assert.match(depth.fragmentShader,/diffuseColor.a\*uPulseOpacity<uPulseAlphaCutoff/);
        assert.equal(depth.uniforms.uPulseAlphaCutoff.value,.5);
        const palette=shader.uniforms.uPulseBones.value;
        assert.equal(palette.type,T.FloatType);assert.equal(palette.image.width,4);assert.equal(palette.image.height,1);
        assert.equal(shader.uniforms.uRigidPalette.value,true);
        n.skin.joints[0].world=new T.Matrix4().makeScale(1,1.5,1).toArray();stage.frame++;
        assert.equal(renderer.render([n],camera()),true);assert.equal(shader.uniforms.uRigidPalette.value,false);
        assert.equal(n.skin.rigid,false,'The model diagnostic follows the palette actually used by Three.js');
        const d=renderer.diagnostics();assert.equal(d.gpuSkinnedMeshes,1);assert.equal(d.sdefVertices,1);assert.equal(d.qdefVertices,1);
        assert.equal(d.nonRigidPalettes,1);assert.equal(d.shadowSize,2048);assert.equal(d.shadowDraws,1);
    }finally{Skin.deform=original;renderer.dispose();}
});

test('MMD winding is copied while morph positions and UV remain the source streams',()=>{
    const {stage,renderer}=setup(),n=skinNode();
    const positions=new Float32Array(n.geo.positions);positions[1]=.3;
    const uv=new Float32Array(n.geo.uv);uv[1]=.5;
    const model={pmx:{},parts:[n],geos:[n.geo],renderPositions:positions,renderNormals:n.geo.normals,renderSurface:{uv}};
    stage.custom=model;
    assert.equal(renderer.render([n],camera()),true);
    const geometry=renderer.meshes.get(n).mesh.geometry;
    assert.deepEqual(Array.from(n.geo.indices),[0,1,2]);assert.deepEqual(Array.from(geometry.index.array),[0,2,1]);
    assert.equal(geometry.attributes.position.array,positions);assert.equal(geometry.attributes.uv.array,uv);
    assert.equal(renderer.meshes.get(n).material.side,T.FrontSide);
    const version=geometry.attributes.position.version;positions[1]=.6;stage.frame++;
    assert.equal(renderer.render([n],camera()),true);assert.ok(geometry.attributes.position.version>version);
    close([geometry.attributes.position.array[1]],[.6]);
    renderer.dispose();
});

test('Texture sources preserve native row order, MMD UV inversion and GLB data color spaces',()=>{
    const {stage,renderer}=setup(),a=skinNode(),b=mesh();
    const color={},packed={},normal={};
    stage.textureSources.set(color,{data:new Uint8Array(8),width:1,height:2});
    stage.textureSources.set(packed,{data:new Uint8Array(4),w:1,h:1});
    stage.textureSources.set(normal,{data:new Uint8Array([128,128,255,255]),width:1,height:1});
    a.texture=color;a.alphaTexture=true;
    b.material=3;b.texture=color;b.metalMap=packed;b.normalMap=normal;b.normalScale=.4;b.pbr=[.6,.7];
    assert.equal(renderer.render([a,b],camera()),true);
    const ma=renderer.meshes.get(a).material,mb=renderer.meshes.get(b).material;
    assert.equal(ma.map.flipY,false);assert.equal(ma.map.colorSpace,T.SRGBColorSpace);
    close(new T.Vector2(.2,.3).applyMatrix3(ma.map.matrix).toArray(),[.2,.7]);
    close(new T.Vector2(.2,.3).applyMatrix3(mb.map.matrix).toArray(),[.2,.3]);
    assert.notEqual(ma.map,mb.map);assert.equal(mb.metalnessMap.colorSpace,T.NoColorSpace);
    assert.equal(mb.normalMap.colorSpace,T.NoColorSpace);assert.equal(mb.roughnessMap,mb.metalnessMap);
    close(mb.normalScale.toArray(),[.4,.4]);assert.equal(mb.roughness,.6);assert.equal(mb.metalness,.7);
    const layer=renderer.meshes.get(a).layer;
    assert.equal(ma.transparent,false);assert.equal(ma.alphaTest,.98);assert.equal(layer.material.transparent,true);
    assert.equal(layer.material.depthWrite,false);assert.match(layer.userData.compiled.fragmentShader,/diffuseColor.a>=.98/);
    assert.equal(renderer.diagnostics().texturedMeshes,2);
    renderer.dispose();
});

test('Canvas sources update on their version and selective release leaves other models intact',()=>{
    const {stage,renderer}=setup(),a=mesh(),b=mesh(),na={},nb={},image={width:4,height:2};
    const source={image,width:4,height:2,version:1};
    stage.textureSources.set(na,source);stage.textureSources.set(nb,{data:new Uint8Array(4),width:1,height:1});
    a.texture=na;b.texture=nb;
    assert.equal(renderer.render([a,b],camera()),true);
    const ta=renderer.meshes.get(a).material.map,tb=renderer.meshes.get(b).material.map,version=ta.version;
    assert.equal(renderer.render([a,b],camera()),true);assert.equal(ta.version,version);
    source.version++;assert.equal(renderer.render([a,b],camera()),true);assert.ok(ta.version>version);
    let disposed=0;ta.addEventListener('dispose',()=>disposed++);
    renderer.releaseTextures([na]);assert.equal(disposed,1);assert.equal(renderer.textures.has(nb),true);
    assert.equal(renderer.render([b],camera()),true);assert.equal(renderer.meshes.get(b).material.map,tb);
    renderer.dispose();
});

test('Explicit MMD PBR presets use supplied linear maps and independent roughness channels',()=>{
    const {renderer}=setup(),n=skinNode();
    n.materialPBR={preset:'fabric',roughness:.73,metalness:.12,normalScale:1.5,normalY:'directx',
        normalSource:{pulseMaterialSource:true,data:new Uint8Array([128,200,255,255]),width:1,height:1},
        roughnessSource:{pulseMaterialSource:true,data:new Uint8Array([10,180,30,255]),width:1,height:1}};
    assert.equal(renderer.render([n],camera()),true);
    const material=renderer.meshes.get(n).material;
    assert.equal(material.roughness,.73);assert.equal(material.metalness,.12);assert.equal(material.sheen,.22);
    assert.equal(material.normalMap.colorSpace,T.NoColorSpace);assert.equal(material.roughnessMap.colorSpace,T.NoColorSpace);
    assert.equal(material.metalnessMap,null);close(material.normalScale.toArray(),[1.5,-1.5]);
    close(new T.Vector2(.2,.3).applyMatrix3(material.roughnessMap.matrix).toArray(),[.2,.7]);
    const rough=material.roughnessMap;let disposed=0;rough.addEventListener('dispose',()=>disposed++);
    delete n.materialPBR;assert.equal(renderer.render([n],camera()),true);
    assert.equal(material.normalMap,null);assert.equal(material.roughnessMap,null);assert.equal(disposed,1);
    renderer.dispose();
});

test('GLB OPAQUE ignores alpha, MASK uses its authored cutoff, BLEND preserves texture coverage',()=>{
    const {stage,renderer}=setup(),n=mesh(),native={};
    n.material=3;n.texture=native;n.color=[1,1,1,.2];
    stage.textureSources.set(native,{data:new Uint8Array([255,255,255,128]),width:1,height:1});
    for(const [mode,cutoff,expected] of [
        ['OPAQUE',.5,{opacity:1,transparent:false,alphaTest:0,depthWrite:true,shadowCutoff:0}],
        ['MASK',.35,{opacity:.2,transparent:false,alphaTest:.35,depthWrite:true,shadowCutoff:.35}],
        ['MASK',1.25,{opacity:.2,transparent:false,alphaTest:1.25,depthWrite:true,shadowCutoff:1.25}],
        ['BLEND',.5,{opacity:.2,transparent:true,alphaTest:0,depthWrite:false,shadowCutoff:.5}],
    ]){
        n.alphaMode=mode;n.alphaCutoff=cutoff;stage.frame++;
        assert.equal(renderer.render([n],camera()),true);
        const r=renderer.meshes.get(n),m=r.material;
        for(const key of ['opacity','transparent','alphaTest','depthWrite'])assert.equal(m[key],expected[key],mode+' '+key);
        assert.equal(r.uniforms.uPulseOpacity.value,expected.opacity);
        assert.equal(r.mesh.userData.compiledDepth.uniforms.uPulseAlphaCutoff.value,expected.shadowCutoff);
        assert.equal(r.layer,undefined);
    }
    n.color[3]=1;n.alphaMode='BLEND';stage.frame++;
    renderer.render([n],camera());assert.equal(renderer.meshes.get(n).material.transparent,true);
    n.alphaMode='OPAQUE';stage.frame++;renderer.render([n],camera());
    assert.equal(renderer.meshes.get(n).material.transparent,false);
    renderer.dispose();
});

test('Pending blob decode falls back, resamples once and cannot resurrect after release',async()=>{
    const {stage,renderer}=setup(),n=mesh(),native={};n.texture=native;
    let resolve,closed=0,resampled=0;
    const bitmap={width:8,height:4,close(){closed++;}};
    const resized={width:4,height:2,close(){closed++;}};
    globalThis.PulseResources={bitmap:()=>new Promise(r=>{resolve=r;}),resample:async(image,target)=>{
        assert.equal(image,bitmap);assert.deepEqual(target,{w:4,h:2,lod:1});resampled++;return resized;
    }};
    stage.textureSources.set(native,{blob:new Blob(['fixture']),width:4,height:2});
    assert.equal(renderer.render([n],camera()),false);assert.equal(renderer.diagnostics().fallback,'textures-pending');
    assert.equal(renderer.diagnostics().pendingTextures,1);
    resolve(bitmap);await new Promise(r=>setImmediate(r));
    assert.equal(resampled,1);assert.equal(closed,1);assert.equal(renderer.render([n],camera()),true);
    assert.equal(renderer.meshes.get(n).material.map.image,resized);
    renderer.releaseTextures([native]);assert.equal(closed,2);
    assert.equal(renderer.render([n],camera()),false);renderer.releaseTextures([native]);
    resolve(bitmap);await new Promise(r=>setImmediate(r));
    assert.equal(renderer.textures.has(native),false);assert.equal(closed,4);
    renderer.dispose();globalThis.PulseResources=Resources;
});

test('Native scenery batches become actual InstancedMesh with independent color and glow',()=>{
    const {stage,renderer}=setup(),g=geo(),batch={},a=mesh(g),b=mesh(g);
    a.instanceBatch=b.instanceBatch=batch;a.glow=.2;b.glow=1.1;b.world=translation(2,0,0);
    assert.equal(renderer.render([a,b],camera()),true);
    const group=renderer.groups.get(batch);
    assert.ok(group.mesh.isInstancedMesh);assert.equal(group.mesh.count,2);assert.equal(renderer.meshes.size,0);
    const matrix=new T.Matrix4();group.mesh.getMatrixAt(1,matrix);close(matrix.elements,b.world);
    close(group.glow.array,[.2,1.1]);assert.match(group.mesh.userData.compiled.fragmentShader,/vPulseGlow/);
    assert.equal(renderer.diagnostics().instances,2);assert.equal(renderer.diagnostics().instanceDraws,1);
    b.renderGeo=geo();stage.frame++;
    assert.equal(renderer.render([a,b],camera()),true);assert.equal(renderer.groups.size,0);assert.equal(renderer.meshes.size,2);
    renderer.dispose();
});

test('MMD receipts keep expression data and count source surfaces once per Stage frame',()=>{
    const {stage,renderer}=setup(),a=skinNode(),b=skinNode();
    a.color=[1,1,1,1];b.color=[1,1,1,.8];
    a.receipt=b.receipt={frame:null,surfaces:0,triangles:0,litSurfaces:0,activeExpressions:['blink']};
    assert.equal(renderer.render([a,b],camera()),true);
    assert.equal(a.receipt.surfaces,2);assert.equal(a.receipt.triangles,2);assert.equal(a.receipt.litSurfaces,2);
    assert.deepEqual(a.receipt.activeExpressions,['blink']);
    renderer.render([a,b],camera());assert.equal(a.receipt.surfaces,2);
    stage.frame++;renderer.render([a],camera());assert.equal(a.receipt.surfaces,1);
    renderer.dispose();
});

test('Cloth and lost contexts fall back explicitly, stale caches and owned resources are released',()=>{
    const {stage,renderer}=setup(),n=skinNode();stage.custom={parts:[n],geos:[n.geo],clothActive:true};
    assert.equal(renderer.render([n],camera()),false);assert.equal(renderer.diagnostics().fallback,'cloth-native');
    stage.custom.clothActive=false;assert.equal(renderer.render([n],camera()),true);
    const record=renderer.meshes.get(n);let materials=0,geometries=0,palettes=0;
    record.material.addEventListener('dispose',()=>materials++);record.mesh.geometry.addEventListener('dispose',()=>geometries++);
    record.uniforms.uPulseBones.value.addEventListener('dispose',()=>palettes++);
    assert.equal(renderer.render([],camera()),true);
    assert.equal(materials,1);assert.equal(geometries,1);assert.equal(palettes,1);assert.equal(renderer.diagnostics().geometryBytes,0);
    stage.contextGeneration++;assert.equal(renderer.render([n],camera()),false);assert.equal(renderer.diagnostics().fallback,'context-lost');
    renderer.dispose();renderer.dispose();assert.equal(renderer.renderer.disposals,1);
    const fresh=setup();fresh.renderer.renderer.failure='driver error';
    assert.equal(fresh.renderer.render([mesh()],camera()),false);assert.equal(fresh.renderer.diagnostics().error,'driver error');
    fresh.renderer.dispose();
});

test('A later cloth fallback purges every model cache while retaining the shared renderer',()=>{
    const {stage,renderer}=setup(),n=skinNode(),g=geo(),batch={},a=mesh(g),b=mesh(g),native={};
    a.instanceBatch=b.instanceBatch=batch;n.texture=native;
    stage.textureSources.set(native,{data:new Uint8Array([255,255,255,255]),width:1,height:1});
    stage.custom={parts:[n],geos:[n.geo],clothActive:false};
    assert.equal(renderer.render([n,a,b],camera()),true);
    const record=renderer.meshes.get(n),engine=renderer.renderer;
    let textureDisposals=0,paletteDisposals=0,geometryDisposals=0;
    record.material.map.addEventListener('dispose',()=>textureDisposals++);
    record.uniforms.uPulseBones.value.addEventListener('dispose',()=>paletteDisposals++);
    record.mesh.geometry.addEventListener('dispose',()=>geometryDisposals++);
    for(const cache of ['meshes','groups','geometries','attributes','textures','palettes'])assert.ok(renderer[cache].size>0,cache);
    stage.custom.clothActive=true;stage.frame++;
    assert.equal(renderer.render([n],camera()),false);assert.equal(renderer.diagnostics().fallback,'cloth-native');
    for(const cache of ['meshes','groups','geometries','attributes','textures','palettes'])assert.equal(renderer[cache].size,0,cache);
    assert.equal(textureDisposals,1);assert.equal(paletteDisposals,1);assert.equal(geometryDisposals,1);
    assert.equal(renderer.renderer,engine);assert.equal(engine.disposals,0);assert.equal(renderer.diagnostics().shadowSize,0);
    assert.equal(renderer.render([n],camera()),false);assert.equal(textureDisposals,1);
    stage.custom.clothActive=false;stage.frame++;
    assert.equal(renderer.render([n],camera()),true);assert.equal(renderer.renderer,engine);
    renderer.dispose();
});
