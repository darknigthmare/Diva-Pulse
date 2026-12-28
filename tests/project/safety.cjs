const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/core.js');
require('../../src/creator.js');
const R=require('../../src/backup-reminder.js');

test('An external copy is due at the exact local interval, not when the file is requested',()=>{
    const day=86400000,t0=1700000000000;
    const schedule={days:7, since:t0, exported:t0+day};
    assert.equal(R.due(schedule,t0+day*7-1),false);
    assert.equal(R.due(schedule,t0+day*7),true);
    assert.equal(R.due({...schedule,checked:t0+day},t0+day*7),false);
    for(const days of [0,null,'14',-1,31,Infinity]) assert.equal(R.due({...schedule,days},t0+day*50),false);
});

test('Plain charts, supported sources and legacy replays still load',()=>{
    const chart={title:'Répétition',notes:[{id:'one',time:1,lane:1}]};
    for (const version of [undefined,1,2,3,4]){
        const c=C.validateChart({...chart,format:'DIVA-PULSE',version});
        assert.equal(c.version,4);
        assert.equal(c.notes[0].id,'one');
    }
    const take={format:'DIVA-PULSE-REPLAY',inputs:[],chart};
    assert.equal(C.validateReplay(take).version,1);
    for(const version of [0,5,'1',null,Infinity]){
        assert.throws(()=>C.validateChart({...chart,version}),/Version de partition/);
        assert.throws(()=>C.validateReplay({...take,version}),/Version de replay/);
    }
    assert.throws(()=>C.validateChart({...chart,format:'DIVA-PULSE-REPLAY'}),/Format de partition/);
});
