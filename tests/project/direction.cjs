/* ART-02 / ART-05. Time sampling, light ratios and exact camera clearances. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../../src/stage-direction.js');
const H=require('../../src/concert-house.js');
const L=require('../../src/stage-layout.js');

function close(a,b,tolerance=1e-8){
    assert.equal(a.length,b.length);
    for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<tolerance,[a,b]);
}

const shots=Object.entries(D.PROGRAMS);
test('The three venues have independent colour, timing, light ratio, and camera paths',()=>{
    assert.equal(D.sample('local',H.LOOKS.local,1),null);
    assert.equal(D.sample('invalid',{},0),null);
    const distinct=new Set(),ratios=new Set();
    for(const [id,p] of shots){
        const palette=H.LOOKS[id],duration=4*p.bars;
        const sample=t=>D.sample(id,palette,t);
        assert.deepEqual(sample(0),sample(duration));
        assert.deepEqual(sample(0),sample(NaN));
        assert.deepEqual(sample(-.5),sample(duration-.5));
        assert.deepEqual(sample(0),D.sample(id,palette,1000,true));
        assert.notDeepEqual(sample(0).key,sample(duration/2).key);
        ratios.add(p.fill[1]/p.fill[0]);
        distinct.add(JSON.stringify(p.framing));
        assert.ok(p.fill[0]>0&&p.fill[0]<p.fill[1]&&p.fill[1]<=1);
        assert.equal(sample(0).gain,palette.gain);
        const frozen=sample(3.75);
        for(let frame=0;frame<duration*60;frame++){
            const t=frame/60, first=sample(t),second=sample(t+1/60);
            assert.ok(first.gain>0&&first.source[1]<0&&first.source[2]<0);
            close(first.key,second.key,.003);
            close(first.source,second.source,.003);
            close(first.wash,second.wash,.05);
            const previous=D.camera(first.framing,16/9,1.65);
            const next=D.camera(second.framing,16/9,1.65);
            close(previous.eye,next.eye,.05);
            close(previous.target,next.target,.005);
        }
        assert.deepEqual(sample(3.75),frozen);
    }
    assert.equal(ratios.size,3);
    assert.equal(distinct.size,3);
});

test('A complete orbit covers all azimuths and stays within the camera range even on a phone',()=>{
    for(const aspect of [16/9,1,390/844,320/740])for(const span of [0,.9,1.65,2.475]){
        const directions=new Set();
        for(let degree=0;degree<360;degree++){
            const t=degree*64/360,o=D.circle(t,aspect,span),p=D.circle(t-64,aspect,span);
            close(o.eye,p.eye);
            const [x,y,z]=o.eye;
            const distance=Math.hypot(x,z);
            assert.ok(y>2.5&&y<4&&distance>=8.899&&distance<50);
            assert.ok((distance-span*Math.abs(x/distance))*.285*aspect>=span+.95-1e-8);
            const azimuth=(Math.round(Math.atan2(x,z)*180/Math.PI)+360)%360;
            assert.equal(azimuth,degree);
            directions.add(azimuth);
        }
        assert.equal(directions.size,360);
    }
});

test('Camera withdrawal handles thin, parallel, diagonal and reverse-facing obstacles',()=>{
    const wall=[-4.1,.1,-4.4,4.1,5.6,-3.3],lead=[0,1.4,0];
    assert.equal(L.crosses(wall,[0,3,-8],lead),true);
    assert.equal(L.crosses(wall,[0,3,8],lead),false);
    assert.equal(L.crosses(wall,[0,3,-3.5],lead),true);
    assert.equal(L.crosses(wall,[0,3,-8],[0,2,-6.8]),false);
    assert.equal(L.crosses(wall,[8,3,-4.1],[-8,2,-4.1]),true);
    assert.equal(L.crosses(wall,[0,25,-8],lead),false);
    assert.equal(L.crosses(wall,[7,3,-8],[7,2,1]),false);
    assert.equal(L.crosses([1,0,1,1,1,1],[4,2,4],lead),true);
    const parts=[{hidden:true},{hidden:false}];
    const stage={eye:[7,3,-8],obstacles:[{bounds:wall,hidden:false,parts}]};
    L.protect(stage,[[7,1.2,0],[0,1,0]]);
    assert.equal(stage.screenedSets,1);
    assert.deepEqual(parts.map(m=>m.screened),[true,true]);
    L.protect(stage,null);
    assert.equal(stage.screenedSets,0);
    assert.deepEqual(parts.map(m=>m.screened),[false,false]);
    assert.deepEqual(parts.map(m=>m.hidden),[true,false]);
});
