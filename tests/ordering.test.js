const test = require('node:test');
const assert = require('node:assert/strict');
const Ordering = require('../ordering.js');

test('normalizeOrder accepts only a complete permutation and returns a copy', () => {
    assert.deepEqual(Ordering.normalizeOrder(undefined, 5), [0, 1, 2, 3, 4]);
    assert.deepEqual(Ordering.normalizeOrder([0, 0, 1, 2, 3], 5), [0, 1, 2, 3, 4]);
    assert.deepEqual(Ordering.normalizeOrder([0, 1, 2, 3], 5), [0, 1, 2, 3, 4]);
    assert.deepEqual(Ordering.normalizeOrder([0, 1, 2, 3, 5], 5), [0, 1, 2, 3, 4]);
    const raw = [2, 0, 3, 4, 1];
    const copy = Ordering.normalizeOrder(raw, 5);
    assert.deepEqual(copy, raw);
    assert.notEqual(copy, raw);
});

test('moveItem moves a card and shifts the others without mutating the source', () => {
    const source = [0, 1, 2, 3, 4];
    assert.deepEqual(Ordering.moveItem(source, 2, 0), [2, 0, 1, 3, 4]);
    assert.deepEqual(Ordering.moveItem(source, 2, 4), [0, 1, 3, 4, 2]);
    assert.deepEqual(source, [0, 1, 2, 3, 4]);
    assert.deepEqual(Ordering.moveItem(source, 2, 2), source);
    assert.deepEqual(Ordering.moveItem(source, -1, 2), source);
    assert.deepEqual(Ordering.moveItem(source, 2, 9), source);
});

test('isCorrectOrder requires the exact confirmed sequence, not a set of steps', () => {
    assert.equal(Ordering.isCorrectOrder([2, 0, 3, 4, 1], [2, 0, 3, 4, 1]), true);
    assert.equal(Ordering.isCorrectOrder([2, 0, 3, 1, 4], [2, 0, 3, 4, 1]), false);
    assert.equal(Ordering.isCorrectOrder([2, 0, 3, 4], [2, 0, 3, 4, 1]), false);
});
