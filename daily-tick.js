'use strict';

function buildDueNotification(summary) {
  const overdue = Number(summary && summary.overdue) || 0;
  const due = Number(summary && summary.due) || 0;
  const total = overdue + due;
  if (!total) return null;

  const parts = [];
  if (overdue) parts.push(`${overdue} 个已逾期`);
  if (due) parts.push(`${due} 个今天到期`);
  return {
    title: 'FollowMate · 今日跟进提醒',
    body: `你有 ${total} 个客户需要跟进(${parts.join('、')})。别让订单溜走!`,
  };
}

function runDailyTick({
  customers,
  summarizeDue,
  showSystemNotification,
  signalRenderer,
}) {
  const summary = summarizeDue(customers);
  const notification = buildDueNotification(summary);
  if (notification) showSystemNotification(notification);
  signalRenderer(summary);
  return { summary, notification };
}

module.exports = { buildDueNotification, runDailyTick };
