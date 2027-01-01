/* Check the analytic shot correction against the same Float32 projection sent to WebGL. */
const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/core.js');
const F=require('../../src/stage-framing.js'),B=require('../../src/camera-bounds.js');
const S=require('../../src/stage.js').math;
const near=(x,y,eps=1e-6)=>assert.ok(Math.abs(x-y)<eps,x+' differs from '+y);
function checkCorners(cam,aspect,items){
    const vp=S.mul(S.cameraProjection(cam,aspect,cam.far),S.lookAt(cam.eye,cam.target,cam.up));
    for(const {centre,half} of items)for(let mask=0;mask<=7;mask++){
        const [x,y,z]=centre.map((v,k)=>v+half[k]*(mask&(1<<k)?1:-1));
        const get=k=>vp[k]*x+vp[k+4]*y+vp[k+8]*z+vp[k+12];
        const w=get(3);
        assert.ok(w>0&&Math.abs(get(0))<.94005*w&&Math.abs(get(1))<.94005*w&&Math.abs(get(2))<w);
    }
}
test('10,000 seeded moving ensembles in 1:4 to 4:1 windows fit the rendered camera and do not intersect near-plane props',()=>{
    let n=101;
    const rnd=k=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return k*n/(2**32);};
    for(let i=0;i<10000;i++){
        const aspect=.25+rnd(3.75),count=1+i%4;
        const cam=F.fit({target:[rnd(3)-1.5,1.5,rnd(2)-1],yaw:rnd(48)-24,pitch:6+rnd(20),
            distance:rnd(4)+6,fov:rnd(40)+20},[],aspect);
        const actors=Array.from({length:count},()=>({centre:[rnd(30)-15,rnd(10)-4,rnd(24)-14],
            half:[rnd(1.7)+.4,rnd(2.4)+.5,rnd(1.2)+.3]}));
        const free=B.fit(cam,actors,[],aspect);
        const prop={centre:free.eye.slice(),half:[.4,1,.6]};
        const safe=B.fit(cam,actors,[prop],aspect);
        assert.ok(safe.eye[1]>=1.2499&&safe.eye[2]>=3.9999);
        const atLens=safe.eye.every((n,k)=>Math.abs(n-prop.centre[k])<prop.half[k]+.1);
        assert.equal(atLens,false);
        checkCorners(safe,aspect,actors);
    }
});
test('Travelling soloists keep their size. The unaltered shot is returned when nothing clips',()=>{
    const cam={eye:[0,1.5,8],target:[0,1.5,0],fov:.76};
    const nearCentre={centre:[0,1.5,0],half:[1,1.5,.4]};
    assert.equal(B.fit(cam,[nearCentre],[],1),cam);
    const far={...nearCentre,centre:[16,1.5,0]};
    for(const aspect of [1,1.5,2]){
        const moved=B.fit(cam,[far],[],aspect);
        assert.ok(moved.eye[0]>10);
        near(moved.eye[2],8);
        checkCorners(moved,aspect,[far]);
    }
});
test('A rotating parent covers the horizontal displacement of the child without doubling the root across shared clips',()=>{
    const pose=(pos,rot=[0,0,0,1])=>({pos,rot});
    const motion={boneTracks:new Map([['Root',[pose([1,0,2],[0,Math.SQRT1_2,0,Math.SQRT1_2])]],
        ['Hips',[pose([3,2,4])]],['Hand_L',[pose([10,0,0])]]])};
    const model={pmx:{bones:[{name:'Root',parent:-1},{name:'Hips',parent:0},{name:'Hand_L',parent:1}]},
        directorClips:[{motion},{motion}],baseScale:[1,1,1]};
    assert.deepEqual(B.travel(model),{lo:[-5,0,-5],hi:[6,2,7]});
    const rotated=B.travel(model,{scale:.5,rotationY:90});
    near(rotated.lo[2],-3);near(rotated.hi[0],3.5);
    near(rotated.lo[0],-2.5);near(rotated.hi[2],2.5);
});
test('World-space bounds use actual bone transforms, ignore unused joints, and skip hidden actors',()=>{
    const mesh={bones:[{pos:[0,0,0]},{pos:[3,0,0]},{pos:[0,0,0]}],
        weights:[1,0,0,0,.7,.3,0,0],joints:[0,0,0,0,0,1,0,0],positions:[0,1,2,4,0,0]};
    const model={cameraBounds:B.bind(mesh),root:{world:S.I(),s:[.5,.5,.5]},morphReach:.4,
        bones:mesh.bones.map((_,i)=>({world:S.trs([10*i,0,0],[0,0,0,1],[1,1,1])}))};
    const box=B.worldBox(model);
    assert.equal(model.cameraBounds.used.length,2);
    near(box.centre[0],5.5);near(box.half[0],5.5+.2+.024);
    assert.equal(box,B.worldBox(model));
    model.root.hidden=true;
    assert.equal(B.worldBox(model),null);
});

test('Authored roll and orthographic lenses fit four envelopes without changing their source camera',()=>{
    const actors=[-7,-2,3,9].map((x,i)=>({centre:[x,1+i*.7,i*1.3],half:[.8,1.8,.5]}));
    for(const angle of [0,.5,1.2,2.1])for(const aspect of [.4,1,1.8])for(const ortho of [0,.6]){
        const cam={eye:[1,3,7],target:[0,1.5,0],up:[Math.sin(angle),Math.cos(angle),0],fov:.64,orthographic:ortho};
        const original=JSON.stringify(cam),safe=B.fit(cam,actors,[],aspect);
        assert.equal(JSON.stringify(cam),original);
        assert.deepEqual(safe.up,cam.up);
        assert.equal(!!safe.orthographic,!!ortho);
        checkCorners(safe,aspect,actors);
    }
});

test('Orthographic safety increases its lens span and clears a prop at the lens',()=>{
    const actor={centre:[0,1.5,0],half:[1,1.5,.4]};
    const cam={eye:[0,1.5,8],target:[0,1.5,0],up:[0,1,0],fov:.64,orthographic:.2};
    const prop={centre:[0,1.5,8],half:[.5,.5,.5]};
    const safe=B.fit(cam,[actor],[prop],.5);
    assert.ok(safe.orthographic>=2/.94);
    assert.ok(safe.eye[2]>=8.85);
    checkCorners(safe,.5,[actor]);
});
