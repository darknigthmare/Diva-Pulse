'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../../src/calibration.js');
const fresh=()=>({start:.6,taps:[],indices:new Set()});

test('Two first beats for listening, no duplicate clicks or mixed input paths',()=>{
    const s=fresh();
    for(const delta of [-.01,0,.49,.5,20,NaN])assert.equal(desk.sample(s,s.start+delta,'key'),'outside');
    assert.equal(desk.sample(s,1.601,'key'),'tap');
    assert.equal(desk.sample(s,1.603,'key'),'repeat');
    assert.equal(desk.sample(s,2.1,'pad'),'mixed');
    assert.equal(desk.sample(s,2.1,'key'),'tap');
    assert.equal(desk.sample(s,s.start+19.5,'key'),'tap');
    assert.deepEqual([...s.indices],[2,3,39]);
});
test('Median and median absolute deviation remain stable with one very early or late tap',()=>{
    const set=[-210,6,6,7,9,10,10,160];
    assert.deepEqual(desk.measure(set),{offset:8,dispersion:2,ready:true});
    assert.deepEqual(desk.measure(set.map(n=>-n)),{offset:-8,dispersion:2,ready:true});
    assert.deepEqual(desk.measure([]),{offset:0,dispersion:0,ready:false});
    assert.throws(()=>desk.prepare({},{taps:set.slice(1)},'A'),/huit/);
});
test('Applying a setting never overwrites a profile or expands the stored input surface',()=>{
    const s=fresh(),settings={outputClock:true,inputOffset:14};
    for(let i=2;i<10;i++)desk.sample(s,s.start+i*.5-.035,'midi');
    const changes=desk.prepare(settings,s,' Casque ');
    assert.deepEqual(settings,{outputClock:true,inputOffset:14});
    assert.deepEqual(changes,{inputOffset:-35,calibrations:{version:1,
        items:[{name:'Casque',source:'midi',offset:-35,outputClock:true,dispersion:0,count:8}]}});
    assert.deepEqual(desk.prepare(changes,s,' '),{inputOffset:-35});
    assert.throws(()=>desk.prepare(changes,s,'casque'),/déjà/);
    const p=changes.calibrations.items[0];
    for(const invalid of [{name:''},{name:'a\nb'},{name:'x'.repeat(37)},{offset:-251},{source:'x'},
        {count:80},{dispersion:251},{outputClock:0}]){
        assert.equal(desk.valid({version:1,items:[{...p,...invalid}]}),false);
    }
    assert.equal(desk.valid({version:2,items:[]}),false);
    assert.equal(desk.valid({version:1,items:[p,p]}),false);
    for(let i=1;i<8;i++)Object.assign(changes,desk.prepare(changes,s,'Sortie '+i));
    assert.throws(()=>desk.prepare(changes,s,'Neuvième'),/Huit/);
});
