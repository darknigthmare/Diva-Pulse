'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/stage-handles.js');
const {separate}=globalThis.PulseHandles;

test('Four coincident markers and clustered PMM paths keep 40 px tap areas even on a narrow phone',()=>{
    let seed=104,tests=0;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(const w of [175,180,200,212,227,280,300,390,500,680]){
        for(let i=0;i<2000;i++){
            const h=w/2,x=random()*w,y=random()*h;
            const points=Array.from({length:4},()=>i%4?[x+(random()-.5)*48,y+(random()-.5)*48]:[x,y]);
            const positions=separate(points,w,h);
            assert.equal(positions.length,4);
            for(const [index,[a,b]] of positions.entries()){
                assert.ok(a>=20 && b>=20 && a<=w-20 && b<=h-20);
                for(const [u,v] of positions.slice(index+1))assert.ok(Math.hypot(a-u,b-v)>45.9);
            }
            tests++;
        }
    }
    assert.equal(tests,20000);
});
test('A separated set of handles keeps the original screen coordinates and leaves the source untouched',()=>{
    const points=Object.freeze([[33,85],[130,55],[200,100],[290,50]].map(v=>Object.freeze(v)));
    assert.deepEqual(separate(points,320,160),points);
    const tangent=Object.freeze([[10,10],[10,10]].map(v=>Object.freeze(v)));
    const moved=separate(tangent,200,100);
    assert.deepEqual(moved,separate(tangent,200,100));
    assert.deepEqual(tangent,[[10,10],[10,10]]);
    assert.ok(Math.hypot(moved[1][0]-moved[0][0],moved[1][1]-moved[0][1])>=45.9);
});
