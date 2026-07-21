const test = require('node:test');
const assert = require('node:assert/strict');
const { delayUntilNextDaily } = require('../scheduler');

test('daily scheduler delay is the next local fixed time', () => {
  assert.equal(delayUntilNextDaily(new Date(2026, 6, 16, 8, 30), '09:00'), 30 * 60 * 1000);
  assert.equal(delayUntilNextDaily(new Date(2026, 6, 16, 10, 0), '09:00'), 23 * 60 * 60 * 1000);
});
