'use strict';

const assert = require('assert/strict');
const core = require('../lotto-learning-core');
const strategy = require('../lotto-strategy-core');
const { buildLearningDraws } = require('./fixtures/learning-fixture');

// These literal rows are the frozen research template, NOT calculated by the generator.
const expectedTemplate = [
  [1, 2, 3, 4, 11, 27], [5, 6, 7, 9, 13, 16], [8, 10, 12, 18, 20, 24],
  [14, 15, 19, 21, 29, 34], [17, 22, 23, 33, 35, 37], [26, 28, 30, 32, 36, 37],
  [1, 3, 5, 23, 25, 31], [2, 4, 6, 7, 14, 24], [8, 9, 10, 13, 32, 34],
  [11, 12, 20, 21, 28, 36], [18, 22, 26, 27, 29, 33], [15, 16, 17, 24, 25, 30],
  [2, 6, 11, 19, 31, 35], [1, 3, 7, 8, 19, 26],
];

function geometry(lines) {
  assert.equal(lines.length, 14);
  const counts = new Map(); const triples = new Set();
  for (const [i, line] of lines.entries()) {
    assert.equal(line.comboNum, i + 1);
    assert.equal(new Set(line.numbers).size, 6);
    assert.deepEqual(line.numbers, line.numbers.slice().sort((a, b) => a - b));
    for (const n of line.numbers) {
      assert.ok(Number.isInteger(n) && n >= 1 && n <= 37);
      counts.set(n, (counts.get(n) || 0) + 1);
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 6; c++) {
      triples.add([line.numbers[a], line.numbers[b], line.numbers[c]].join(','));
    }
    for (const other of lines.slice(i + 1)) {
      assert.ok(line.numbers.filter(n => other.numbers.includes(n)).length <= 2);
    }
  }
  assert.equal(counts.size, 37);
  assert.ok(Math.max(...counts.values()) <= 3);
  assert.equal(triples.size, 280);
  assert.equal(new Set(lines.map(line => line.numbers.join(','))).size, 14);
  assert.deepEqual(lines.map(line => line.strong).sort((a, b) => a - b), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
}

assert.equal(typeof core.generateBalancedPolicyForm, 'function', 'New learner generator must exist');
const rows = buildLearningDraws(941);
const before = structuredClone(rows);
const flat = rows.slice(0, 700).map(row => ({ ...row, numbers: [1, 2, 3, 4, 5, 6], strong: 7 }));
const flatForm = core.generateBalancedPolicyForm(flat, 3699, 100);
assert.deepEqual(flatForm.map(line => line.numbers), expectedTemplate, 'Frequency ties use ascending numbers and the frozen template');
assert.deepEqual(flatForm.map(line => line.strong), [7, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6]);

for (const window of [100, 200, 500]) {
  for (const cutoff of [3699, 3719, 3800, 3939]) {
    const form = core.generateBalancedPolicyForm(rows, cutoff, window);
    geometry(form);
    assert.deepEqual(form.map(line => line.strong), core.generatePolicyForm(rows, cutoff, window).map(line => line.strong));
    assert.deepEqual(core.generateBalancedPolicyForm(rows.filter(row => row.drawNumber <= cutoff), cutoff, window), form);
    const changedOutside = rows.map(row => row.drawNumber > cutoff || row.drawNumber <= cutoff - window
      ? { ...row, numbers: [2, 3, 4, 5, 6, 7], strong: row.drawNumber > cutoff ? 8 : 7 } : row);
    assert.deepEqual(core.generateBalancedPolicyForm(changedOutside, cutoff, window), form, 'Future and out-of-window results cannot leak');
    form[0].numbers[0] = 99;
    geometry(core.generateBalancedPolicyForm(rows, cutoff, window));
  }
}
const changedPast = flat.map(row => ({ ...row, numbers: [32, 33, 34, 35, 36, 37] }));
assert.notDeepEqual(core.generateBalancedPolicyForm(changedPast, 3699, 100).map(line => line.numbers), expectedTemplate);
assert.deepEqual(rows, before);

const originalGenerate = strategy.generateBaselineForms;
try {
  strategy.generateBaselineForms = () => { throw new Error('Expensive baseline generation must not be required to map the balanced template'); };
  assert.deepEqual(core.generateBalancedPolicyForm(flat, 3699, 100), flatForm);
} finally { strategy.generateBaselineForms = originalGenerate; }

const arms = core.buildArms(rows, 3699, 100, 'balanced-test', 'live');
const futureStrongEight = rows.map(row => row.drawNumber > 3699 ? { ...row, strong: 8 } : row);
assert.deepEqual(core.buildArms(futureStrongEight, 3699, 100, 'balanced-test', 'live'), arms,
  'The exported arm builder must apply its cutoff before selecting the modern suffix');
assert.deepEqual(arms.learner, core.generateBalancedPolicyForm(rows, 3699, 100));
assert.deepEqual(arms.random, core.generateRandomForm(`${core.PROTOCOL_VERSION}|live|balanced-test|3700|random`));
assert.throws(() => core.generateBalancedPolicyForm(rows, 3699, 20), error => error.code === 'INVALID_WINDOW');
assert.throws(() => core.generateBalancedPolicyForm(rows, 9999, 100), error => error.code === 'INVALID_CUTOFF');
assert.throws(() => core.generateBalancedPolicyForm(rows.slice(0, 99), 3098, 100), error => error.code === 'INSUFFICIENT_HISTORY');
// Four ordinary hits spread as 2+2 across rows are not a successful draw.
assert.equal(core.scoreArm([
  { comboNum: 1, numbers: [1, 2, 20, 21, 22, 23], strong: 1 },
  { comboNum: 2, numbers: [3, 4, 24, 25, 26, 27], strong: 1 },
], { numbers: [1, 2, 3, 4, 5, 6], strong: 1 }).win3Plus, 0);
console.log('PASS balanced research-template parity, geometry, cutoff isolation, strong rotation, pure mapping and 3+ endpoint');
