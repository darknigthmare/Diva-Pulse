'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../src/core.js');
require('../../src/academy.js');

test('Academy starts with the first lesson and skips only earned medals', () => {
    assert.deepEqual(C.academyPath(), { completed: 0, total: 6, next: C.LESSONS[0] });
    const progress = { pulse: { completed: true }, alternation: { accuracy: 100 },
        slides: { completed: true }, foreign: { completed: true } };
    const before = structuredClone(progress);
    const path = C.academyPath(progress);
    assert.equal(path.completed, 2);
    assert.equal(path.next.id, 'alternation');
    assert.deepEqual(progress, before);
});

test('Academy completion has an explicit terminal state without locking lessons', () => {
    const progress = Object.fromEntries(C.LESSONS.map(lesson => [lesson.id, { completed: true }]));
    assert.deepEqual(C.academyPath(progress), { completed: 6, total: 6, next: null });
    assert.equal(C.LESSONS.length, 6);
    assert.ok(C.LESSONS.every(lesson => C.academyChart(lesson).notes.length > 0));
});

test('The pause guide includes only techniques present in the chart', () => {
    assert.deepEqual(C.academySkills(null), []);
    assert.deepEqual(C.academySkills({ notes: [] }), []);
    const one = C.validateChart({ notes: [{ time: 1, lane: 2 }] });
    assert.deepEqual(C.academySkills(one).map(lesson => lesson.id), ['pulse']);
    const mixed = C.validateChart({ notes: [
        { time: 1, lane: 0, type: 'hold', duration: 1 }, { time: 1, lane: 1 },
        { time: 2, lane: 4, type: 'slide' }, { time: 2.25, lane: 4, type: 'chain' },
    ] });
    const before = structuredClone(mixed);
    assert.deepEqual(C.academySkills(mixed).map(lesson => lesson.id),
        ['pulse', 'alternation', 'chords', 'holds', 'slides']);
    assert.deepEqual(mixed, before);
});

test('Guide distinguishes alternation from simultaneous chords and detects a chain alone', () => {
    const alternating = C.validateChart({ notes: [{ time: 1, lane: 0 }, { time: 2, lane: 1 }] });
    assert.deepEqual(C.academySkills(alternating).map(lesson => lesson.id), ['pulse', 'alternation']);
    const chain = C.validateChart({ notes: [{ time: 1, lane: 5, type: 'chain', duration: .25 }] });
    assert.deepEqual(C.academySkills(chain).map(lesson => lesson.id), ['pulse', 'slides']);
});
