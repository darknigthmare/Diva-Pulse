/* QA-08. A tolerance must admit bounded rounding and reject visible regressions. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { measure, accepts, BUDGET } = require('../../tools/visual_metrics.js');

function frame() {
    return Uint8Array.from({ length: 100 * 100 * 4 }, (_, i) => i % 4 === 3 ? 255 : 96);
}
test('Exact RGBA frames have zero error without masks or resizing', () => {
    assert.deepEqual(measure(frame(), frame(), 100, 100), {
        changed: 0, peak: 0, meanAbsolute: 0, significantPixels: 0,
        significantRatio: 0, alphaPixels: 0, area: null,
    });
    assert.throws(() => measure(frame(), frame().slice(4), 100, 100), /dimensions/);
    assert.throws(() => measure(frame(), frame(), 0, 100), /dimensions/);
});
test('Sparse subpixel rounding fits the published budget but is not called identical', () => {
    const a = frame(), b = frame();
    for (let i = 0; i < b.length; i += 4000) b[i] += 2;
    const result = measure(a, b, 100, 100);
    assert.equal(result.changed, 10);
    assert.equal(result.peak, 2);
    assert.equal(result.significantPixels, 0);
    assert.equal(result.meanAbsolute, 20 / 30000);
    assert.equal(accepts(result), true);
});
test('A faint global shader shift fails the average-error limit', () => {
    const a = frame(), b = frame();
    for (let i = 0; i < b.length; i++) if (i % 4 !== 3) b[i]++;
    const result = measure(a, b, 100, 100);
    assert.equal(result.significantPixels, 0);
    assert.equal(result.meanAbsolute, 1);
    assert.equal(accepts(result), false);
});
test('A small displaced high-contrast UI element fails the area limit', () => {
    const a = frame(), b = frame();
    for (let x = 20; x < 40; x++) b[(40 * 100 + x) * 4] += 100;
    const result = measure(a, b, 100, 100);
    assert.ok(result.meanAbsolute < BUDGET.meanAbsolute);
    assert.equal(result.significantRatio, 0.002);
    assert.deepEqual(result.area, [20, 40, 39, 40]);
    assert.equal(accepts(result), false);
});
test('Transparency changes and invalid measurements never count as GPU rounding', () => {
    const a = frame(), b = frame(); b[3]--;
    assert.equal(accepts(measure(a, b, 100, 100)), false);
    assert.equal(accepts({ meanAbsolute: NaN, significantRatio: 0, alphaPixels: 0 }), false);
    assert.equal(accepts({ meanAbsolute: -1, significantRatio: 0, alphaPixels: 0 }), false);
});
