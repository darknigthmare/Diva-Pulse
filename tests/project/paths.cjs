const test=require('node:test');
const assert=require('node:assert/strict');
global.PulseCore=require('../../src/core.js');
const P=require('../../src/stage-path.js');
const V=require('../../src/v10-core.js');
const D=require('../../src/director-core.js');
const E=require('../../src/director-workflow.js');

test('Director camera and lights use outgoing handles. Linear and smooth remain unchanged',()=>{
    const k={easing:'bezier',curve:{version:1,points:[.25,.875,.75,.875]},time:0};
    const d=D.normalizeDirector({cameraTrack:[{...k,yaw:350},{time:2,yaw:10}],
        lightTrack:[{...k,intensity:0},{time:2,intensity:2}],duration:6,count:1});
    // At u=.5 x=.5 and y=(3*.875+3*.875+1)/8
    assert.equal(D.sampleTrack(d.cameraTrack,1).yaw,365.625);
    assert.equal(D.sampleTrack(d.lightTrack,1,'light').intensity,1.5625);
    for(const easing of ['linear','smooth','step']){
        const track=D.normalizeTrack([{time:0,yaw:0,easing},{time:4,yaw:80}]);
        assert.equal(D.sampleTrack(track,1).yaw,{linear:20,smooth:12.5,step:0}[easing]);
    }
    const restored=D.normalizeDirector(JSON.parse(JSON.stringify(d)));
    for(let i=0;i<200;i++){
        assert.deepEqual(D.sampleTrack(restored.cameraTrack,i*.01),D.sampleTrack(d.cameraTrack,i*.01));
        assert.deepEqual(D.sampleTrack(restored.lightTrack,i*.01,'light'),D.sampleTrack(d.lightTrack,i*.01,'light'));
    }
});
test('Reject incompatible handle schemas and unsafe coords',()=>{
    for(const v of [null,{version:2,points:[0,0,1,1]},{version:1,points:[0,NaN,1,1]},{version:1,points:[0,0,-1,1]}])
        assert.throws(()=>D.normalizeTrack([{time:0,easing:'bezier',curve:v}]),/Courbe/);
    for(const path of [null,{version:4,offsets:[]},{version:1,offsets:[[9,0,1]]},{version:1,offsets:[[0,1,Infinity]]}])
        assert.throws(()=>D.normalizeDirector({formations:[{time:0,path}]}));
});
test('Continuous swept near-miss detection, automatic detours and four-person playback',()=>{
    for(let n=2;n<=4;n++){
        const start=V.positions(n,1.75);
        const d=D.normalizeDirector({count:n,duration:12,formations:[
            {time:0,positions:start},{time:5,positions:start.slice().reverse(),lead:n-1}]});
        const [a,b]=d.formations,snapshot=JSON.stringify(d);
        assert.equal(P.crossings(a,b)[0].distance,0);
        const path=P.avoid(a,b);
        assert.deepEqual(path,P.avoid(a,b));assert.equal(JSON.stringify(d),snapshot);
        const safe=D.normalizeDirector({...d,formations:[a,{...b,path}]});
        assert.deepEqual(P.crossings(...safe.formations),[]);
        const reloaded=D.normalizeDirector(JSON.parse(JSON.stringify(safe)));
        assert.deepEqual(reloaded,safe);assert.equal(reloaded.formations[1].lead,n-1);
        for(let i=0;i<=200;i++){
            const positions=V.formationAt(reloaded.formations,4+i/200,n,1.75);
            for(let j=0;j<n;j++)for(let k=0;k<j;k++){
                const v=positions[j],w=positions[k];
                assert.ok(Math.hypot(v[0]-w[0],v[2]-w[2])>=1.02);
            }
        }
    }
});
test('A path cannot repair overlapping endpoints. Hidden dancers do not block empty areas',()=>{
    const a={positions:[[0,0,0],[0,0,0]]};
    assert.throws(()=>P.avoid(a,a),/départ/);
    assert.deepEqual(P.crossings({...a,visible:[false,true]},{...a,visible:[false,true]}),[]);
});
