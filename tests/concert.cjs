const test = require('node:test');
const assert = require('node:assert/strict');
const {SceneBudget} = require('../src/stage.js');
const {resultCue} = require('../src/feedback33.js');

test('DPR rounding stays below each hard pixel cap, including 16:10 retina', () => {
    for(const [w,h] of [[1440,900],[390,844],[1152,768],[1600,900],[320,568],[2560,1080]]){
        for(const touch of [false,true])for(const q of [1.5,2])for(const level of [0,1,2]){
            const [x,y]=SceneBudget.resolution(w,h,2,q,true,touch,level);
            const max=touch ? [921600,331776,147456][level] : [q===2?3686400:2073600,518400,230400][level];
            assert.ok(x*y<=max, [w,h,touch,q,level,x,y]);
            assert.ok(Math.abs((x/y)/(w/h)-1)<.01);
            assert.deepEqual(SceneBudget.resolution(w,h,3,q,false,touch,level),[w*q,h*q]);
        }
    }
});

test('Finish sound selection requires a ranked live clear and keeps the full combo priority', () => {
    const outcome = {mode:'play',eligible:true,result:{cleared:true}};
    assert.equal(resultCue(outcome),'clear');
    outcome.newRecord=true;
    assert.equal(resultCue(outcome),'record');
    outcome.result.fullCombo=true;
    assert.equal(resultCue(outcome),'perfect');
    for(const mode of ['autoplay','replay','practice','pv'])assert.equal(resultCue({...outcome,mode}),null);
    assert.equal(resultCue({...outcome,eligible:false}),null);
    assert.equal(resultCue({...outcome,result:{cleared:false}}),null);
    assert.equal(resultCue(null),null);
});
