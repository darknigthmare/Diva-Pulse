const test = require('node:test');
const assert = require('node:assert/strict');
const {SceneBudget} = require('../src/stage.js');

test('An isolated stall or idle tab does not cost a quality tier', () => {
    const b = new SceneBudget();
    let t = 0;
    for (const delta of [0, 115, 16, 16, 16, 1100, 16, 16]) b.observe(t+=delta, true, true);
    assert.equal(b.level, 0);
    assert.equal(b.count, 6);
    assert.deepEqual(b.percentiles(), [16,115,115]);
    for (let i=0; i<240; i++) b.observe(t+=33, false, true);
    assert.equal(b.level, 0);
    assert.equal(b.count, 120);
    assert.deepEqual(b.percentiles(), [33,33,33]);
});

test('Sustained pressure lowers two tiers, recovery is slower and fixed quality wins', () => {
    const b = new SceneBudget();
    let t = 0;
    const run = (frames, step) => {
        for(let i=0;i<frames;i++) b.observe(t+=step, true, true);
    };
    run(8,50);
    assert.equal(b.level, 0);
    run(1,50);
    assert.equal(b.level, 1);
    run(24,50);
    assert.equal(b.level, 2);
    run(89,17);
    assert.equal(b.level, 2);
    run(1,17);
    assert.equal(b.level, 1);
    run(90,17);
    assert.equal(b.level, 0);
    run(16,60);
    assert.equal(b.level, 2);
    b.observe(t+=60, true, false);
    assert.equal(b.level, 0);
});
