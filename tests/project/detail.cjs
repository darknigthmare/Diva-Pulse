/* PER-01/02, MMD-16: resource counts, topology and CPU-side LOD eligibility. */
const test=require('node:test');
const assert=require('node:assert/strict');
const L=require('../../src/mesh-lod.js'),R=require('../../src/scene-resources.js');

function grid(n=32){
    const count=n*n,positions=new Float32Array(count*3),normals=new Float32Array(count*3);
    const uv=new Float32Array(count*2),weightTypes=new Uint8Array(count),joints=new Float32Array(count*4);
    const ids=[];
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        const a=i*n+j;
        positions[3*a]=uv[2*a]=j/(n-1);
        positions[3*a+1]=uv[2*a+1]=i/(n-1);
        normals[3*a+2]=1;
        if(i&&j)ids.push(a-n-1,a-n,a,a-n-1,a,a-1);
    }
    const indices=Uint32Array.from(ids);
    return {positions,normals,uv,weightTypes,joints,indices,vertexCount:count,materials:[
        {indexStart:0,indexCount:indices.length,diffuse:[1,1,1,1]}]};
}
function edgeCount(indices){
    const edges=new Map();
    for(let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
        const a=indices[i+k],b=indices[i+(k+1)%3],key=Math.min(a,b)*1000000+Math.max(a,b);
        edges.set(key,(edges.get(key)||0)+1);
    }
    return edges;
}
test('Simplification preserves orientation, manifold edges, seams and protected deformation vertices',()=>{
    const size=105,m=grid(size),n=m.vertexCount,p=m.positions;
    const source=m.indices.slice(),point=Math.floor(n/2);
    m.morphs=[{type:1,items:[{index:point}]},{type:3,items:[{index:point+50}]}];
    m.physics={cloths:[{runs:[[900,1410]]}]};
    for(let i=0;i<size;i++){
        m.weightTypes[1000+i]=3;
        m.joints[(1450+i)*4]=1;
    }
    const topo=L.topology(m),mid=topo.simplify(source,1),low=topo.simplify(mid,2);
    assert.deepEqual(m.indices,source);
    assert.ok(mid.length<source.length*.9&&low.length<mid.length);
    assert.deepEqual(topo.simplify(source,1),mid);
    for(const level of [mid,low]){
        const v=new Set(level);
        for(let i=0;i<size;i++){
            for(const a of [i,n-1-i,i*size,i*size+size-1,1000+i,1450+i])assert.ok(v.has(a));
        }
        for(let a=300;a<470;a++)assert.ok(v.has(a));
        assert.ok(v.has(point)&&v.has(point+50));
        for(let i=0;i<level.length;i+=3){
            const a=level[i]*3,b=level[i+1]*3,c=level[i+2]*3;
            assert.ok((p[b]-p[a])*(p[c+1]-p[a+1])>(p[c]-p[a])*(p[b+1]-p[a+1]));
        }
        const edges=edgeCount(level);
        assert.equal([...edges.values()].filter(x=>x===1).length,4*(size-1));
        assert.ok([...edges.values()].every(x=>x<=2));
    }
});
test('Small, transparent, cancelled or fully articulated surfaces keep their original indices',async()=>{
    assert.deepEqual(await L.prepare(grid()),[]);
    const big=grid(156);
    assert.deepEqual(await L.prepare(big,()=>false),[]);
    big.materials[0].diffuse[3]=.4;
    assert.deepEqual(await L.prepare(big),[[]]);
    big.materials[0].diffuse[3]=1;
    big.weightTypes.fill(4);
    assert.deepEqual(await L.prepare(big),[[]]);
});
test('Mip chains include the final texel, respect long narrow maps and reduce for the available budget',()=>{
    assert.equal(R.mipBytes(8,1),60);
    assert.equal(R.mipBytes(5,3),4*(15+2+1));
    assert.equal(R.mipBytes(5,3,false),60);
    const b=R.mipBytes(512,256);
    assert.deepEqual(R.fit(4096,2048,1024,b),{w:512,h:256,bytes:b,lod:3});
    assert.deepEqual(R.fit(256,128,512,256*128*4,false),{w:256,h:128,bytes:131072,lod:0});
    assert.equal(R.fit(256,64,512,3),null);
    for(const n of [0,-1,Infinity,65536])assert.throws(()=>R.mipBytes(n,1),/Dimensions/);
});
test('Counts shared vertex buffers only once and independent material indices individually',()=>{
    const a=new Float32Array(360);
    const root={positions:a,bufferBytes:1440};
    const part={positions:a,indices:new Uint32Array(60),bufferBytes:240,sharedVertexBuffers:true};
    const actor={geos:[root,part],bones:[1,2],pmx:{positions:a,physics:{bodies:[1]}},triangles:20,textureBytes:4096};
    const c=R.census([actor,null,actor]);
    assert.deepEqual([c.vertices,c.triangles,c.dynamics,c.geometryBytes,c.cpuArrays,c.textureBytes],
        [120,20,1,1680,1680,4096]);
});
test('Pressure floor precedes scene display and reflects device class',()=>{
    const desktop=R.profile(false,8),compact=R.profile(true),light=R.profile(false,2);
    const cast=Array(4).fill({stats:{vertices:94428,triangles:170596},physics:{bodies:6}});
    assert.equal(R.forecast(cast,desktop).minimum,1);
    assert.equal(R.forecast(cast,compact).minimum,2);
    assert.equal(R.forecast(cast.slice(0,1),desktop).minimum,0);
    assert.equal(R.pressure({textureBytes:light.textureLimit},light).minimum,1);
    assert.equal(R.pressure({dynamics:34},light).minimum,2);
    assert.equal(R.lower('unknown',2),'unknown');
    assert.equal(R.lower('sphere',0),'sphere');
    assert.equal(R.lower('sphere',2),'pebble');
});

test('GPU fences never block the game, recover after a stalled device and remain bounded',()=>{
    let count=0,flush=0,status=1;
    const gl={TIMEOUT_EXPIRED:1,WAIT_FAILED:2,CONDITION_SATISFIED:3,
        fenceSync(){count++;return {}},flush(){flush++},deleteSync(){count--},
        clientWaitSync(token,flags,ms){assert.equal(ms,0);assert.equal(flags,0);return status}};
    const gate=new R.FrameGate(gl);
    assert.ok(gate.begin(0,true));gate.end(0);
    for(let i=1;i<=30;i++)assert.equal(gate.begin(i*16,true),false);
    assert.equal(gate.skipped,30);
    assert.equal(flush,1);
    status=3;
    assert.ok(gate.begin(510,true));gate.end(510);
    assert.equal(count,1);
    status=1;
    assert.ok(gate.begin(1510,true));assert.equal(gate.forced,1);
    gate.end(1600);assert.ok(gate.begin(1610,false));assert.equal(count,0);
    gate.end(1700);gate.clear();gate.clear();assert.equal(count,0);
});
