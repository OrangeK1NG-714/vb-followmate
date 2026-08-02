'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { runDailyTick } = require('../daily-tick');

test('one daily tick has one main-owned system notification and one renderer signal', () => {
  const notifications = [];
  const rendererSignals = [];

  const result = runDailyTick({
    customers: [{ id: 'fixture-customer' }],
    summarizeDue: () => ({ overdue: 1, due: 2 }),
    showSystemNotification: notification => notifications.push(notification),
    signalRenderer: summary => rendererSignals.push(summary),
  });

  assert.equal(notifications.length, 1);
  assert.deepEqual(notifications[0], {
    title: 'FollowMate · 今日跟进提醒',
    body: '你有 3 个客户需要跟进(1 个已逾期、2 个今天到期)。别让订单溜走!',
  });
  assert.deepEqual(rendererSignals, [{ overdue: 1, due: 2 }]);
  assert.deepEqual(result.summary, { overdue: 1, due: 2 });
});

test('a tick without due customers only asks the renderer to refresh', () => {
  let notificationCount = 0;
  let rendererSignalCount = 0;

  const result = runDailyTick({
    customers: [],
    summarizeDue: () => ({ overdue: 0, due: 0 }),
    showSystemNotification: () => { notificationCount += 1; },
    signalRenderer: () => { rendererSignalCount += 1; },
  });

  assert.equal(notificationCount, 0);
  assert.equal(rendererSignalCount, 1);
  assert.equal(result.notification, null);
});

test('renderer bridge cannot request a second system notification', () => {
  const root = path.resolve(__dirname, '..');
  const renderer = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');

  assert.doesNotMatch(renderer, /followmateAPI\.notify/);
  assert.doesNotMatch(preload, /ipcRenderer\.invoke\(['"]notify['"]/);
  assert.match(renderer, /onDailyCheck\(\(\) => \{ refresh\(\); promptToday\(\); \}\)/);
});
