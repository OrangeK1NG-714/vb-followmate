'use strict';

const { nextDailyRun } = require('./core');

function delayUntilNextDaily(now, time) {
  return Math.max(0, nextDailyRun(now, time).getTime() - new Date(now == null ? Date.now() : now).getTime());
}

function scheduleDaily(options) {
  const settings = options || {};
  const time = settings.time || '09:00';
  const now = settings.now || (() => new Date());
  const setTimer = settings.setTimeout || setTimeout;
  const clearTimer = settings.clearTimeout || clearTimeout;
  const callback = settings.callback || (() => {});
  let timer;
  let stopped = false;
  const schedule = () => {
    if (stopped) return;
    timer = setTimer(() => { callback(); schedule(); }, delayUntilNextDaily(now(), time));
    if (timer && typeof timer.unref === 'function') timer.unref();
  };
  schedule();
  return () => { stopped = true; if (timer) clearTimer(timer); };
}

module.exports = { delayUntilNextDaily, scheduleDaily };
