const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTelemetry, normalizeEndpoint } = require('../telemetry');

function tmpSettings() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'followmate-tel-'));
  return path.join(dir, 'telemetry.json');
}

test('默认关闭：未开启时不发送任何数据', async () => {
  let calls = 0;
  const t = createTelemetry({
    settingsFile: tmpSettings(),
    endpoint: 'http://localhost:9/api/collect',
    fetchImpl: async () => { calls += 1; return { ok: true }; },
  });
  assert.equal(t.isEnabled(), false);
  assert.equal(await t.reportLaunch(), false);
  assert.equal(await t.send('open'), false);
  assert.equal(calls, 0);
});

test('即使开启，未配置端点也不发送', async () => {
  let calls = 0;
  const t = createTelemetry({
    settingsFile: tmpSettings(),
    endpoint: '',
    fetchImpl: async () => { calls += 1; return { ok: true }; },
  });
  t.setEnabled(true);
  assert.equal(await t.send('open'), false);
  assert.equal(calls, 0);
});

test('开启后发送 followmate 匿名事件并持久化 anonId', async () => {
  const file = tmpSettings();
  const sent = [];
  const t = createTelemetry({
    settingsFile: file,
    endpoint: 'http://localhost:9/api/collect',
    fetchImpl: async (url, opts) => { sent.push(JSON.parse(opts.body)); return { ok: true }; },
  });
  t.setEnabled(true);
  assert.equal(await t.send('open'), true);
  assert.equal(sent[0].project, 'followmate');
  assert.equal(sent[0].event, 'open');
  assert.ok(sent[0].anonId.startsWith('fm-'));

  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.enabled, true);
  assert.equal(saved.anonId, sent[0].anonId, 'anonId 落盘，重启后复用');
});

test('anonId 不含机器信息，只是随机值；跨实例保持稳定', async () => {
  const file = tmpSettings();
  const t1 = createTelemetry({ settingsFile: file, endpoint: 'x' });
  t1.setEnabled(true);
  const id1 = t1.ensureAnonId();
  const t2 = createTelemetry({ settingsFile: file, endpoint: 'x' });
  assert.equal(t2.ensureAnonId(), id1, '从已保存设置读回同一 id');
  assert.equal(id1.includes(os.hostname()), false);
});

test('每天最多一次 active，每次启动一次 open', async () => {
  const file = tmpSettings();
  const sent = [];
  let clock = Date.parse('2026-07-20T10:00:00');
  const t = createTelemetry({
    settingsFile: file,
    endpoint: 'http://localhost:9/api/collect',
    fetchImpl: async (url, opts) => { sent.push(JSON.parse(opts.body).event); return { ok: true }; },
    now: () => clock,
  });
  t.setEnabled(true);
  await t.reportLaunch();               // open + active (first day)
  await t.reportLaunch();               // open only (same day)
  clock = Date.parse('2026-07-21T10:00:00');
  await t.reportLaunch();               // open + active (new day)
  assert.deepEqual(sent, ['open', 'active', 'open', 'open', 'active']);
});

test('只允许 HTTPS 或本机 HTTP 统计地址', () => {
  assert.equal(normalizeEndpoint('https://metrics.example.com/api/collect'), 'https://metrics.example.com/api/collect');
  assert.equal(normalizeEndpoint('http://localhost:8787/api/collect'), 'http://localhost:8787/api/collect');
  assert.equal(normalizeEndpoint('http://metrics.example.com/api/collect'), '');
  assert.equal(normalizeEndpoint('file:///tmp/collect'), '');
});

test('统计请求限制事件、禁止重定向并携带超时信号', async () => {
  const calls = [];
  const telemetry = createTelemetry({
    settingsFile: tmpSettings(),
    endpoint: 'https://metrics.example.com/api/collect',
    fetchImpl: async (_url, options) => { calls.push(options); return { ok: true }; }
  });
  telemetry.setEnabled(true);
  assert.equal(await telemetry.send('unexpected'), false);
  assert.equal(await telemetry.send('open'), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect, 'error');
  assert.equal(calls[0].credentials, 'omit');
  assert.ok(calls[0].signal instanceof AbortSignal);
});
