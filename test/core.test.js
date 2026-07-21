const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core');

const at = '2026-07-16T12:00:00.000Z';

test('core.js exposes the same API in a browser-like global', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../core'), 'utf8'), sandbox);
  assert.equal(typeof sandbox.FollowMateCore.followStatus, 'function');
  assert.equal(sandbox.FollowMateCore.STAGES.length, 6);
});

test('followStatus computes overdue, due, and ok deterministically', () => {
  const base = { stage: 'quoted', createdAt: '2026-07-10T12:00:00.000Z' };
  assert.deepEqual(core.followStatus({ ...base, lastContact: '2026-07-12T12:00:00.000Z' }, at), {
    status: 'overdue', days: -1, text: '已逾期 1 天未跟进'
  });
  assert.deepEqual(core.followStatus({ ...base, lastContact: '2026-07-13T12:00:00.000Z' }, at), {
    status: 'due', days: 0, text: '今天该跟进'
  });
  assert.equal(core.followStatus({ ...base, lastContact: '2026-07-15T12:00:00.000Z' }, at).status, 'ok');
});

test('parseCSV handles BOM, quoted commas, quotes, and newlines', () => {
  const csv = '\ufeff联系人,公司,邮箱,WhatsApp,国家/时区,阶段,来源,备注\n' +
    'Alice,"ACME, Inc.",alice@example.com,,中国/新加坡,已报价,展会,"line one\nline two"\n' +
    ',ignored,,,,,,,\n';
  const result = core.parseCSV(csv, { now: at, idFactory: () => 'id-1' });
  assert.equal(result.length, 1);
  assert.equal(result[0].company, 'ACME, Inc.');
  assert.equal(result[0].notes, 'line one\nline two');
  assert.equal(result[0].stage, 'quoted');
});

test('validateCustomers reports malformed records and accepts valid data', () => {
  const valid = [{ id: 'a', name: 'Alice', stage: 'new', createdAt: at, lastContact: at, logs: [] }];
  assert.deepEqual(core.validateCustomers(valid), { valid: true, errors: [] });
  const result = core.validateCustomers([{ id: '', name: '', stage: 'wat', createdAt: 'bad' }]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 3);
});

test('escapeHTML protects all user supplied markup', () => {
  assert.equal(core.escapeHTML('<img src=x onerror="x"> & \'x\''), '&lt;img src=x onerror=&quot;x&quot;&gt; &amp; &#39;x&#39;');
});

test('nextDailyRun schedules the next fixed local time', () => {
  const before = new Date(2026, 6, 16, 8, 30);
  const sameDayRun = core.nextDailyRun(before, '09:00');
  assert.equal(sameDayRun.getHours(), 9);
  assert.equal(sameDayRun.getTime() - before.getTime(), 30 * 60 * 1000);

  const after = new Date(2026, 6, 16, 10, 0);
  const nextDayRun = core.nextDailyRun(after, '09:00');
  assert.equal(nextDayRun.getHours(), 9);
  assert.equal(nextDayRun.getTime() - after.getTime(), 23 * 60 * 60 * 1000);
});
