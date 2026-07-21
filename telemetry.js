'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ALLOWED_EVENTS = new Set(['open', 'active']);

function normalizeEndpoint(value) {
  try {
    const url = new URL(typeof value === 'string' ? value.trim() : '');
    const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

// FollowMate anonymous usage telemetry.
//
// Privacy first — this is DEFAULT OFF and desktop-sensitive:
//   * Nothing is ever sent unless the user explicitly enables it AND a
//     collection endpoint is configured.
//   * The only payload is { project, event, anonId } — a random opaque id
//     generated locally on first opt-in. No customer data, hostname, machine
//     id, or any PII ever leaves the machine.
//   * A disabled or unconfigured telemetry instance is a silent no-op.

function createTelemetry({
  settingsFile,
  endpoint = '',
  fetchImpl,
  logger = console,
  now = () => Date.now(),
  timeoutMs = 5_000
} = {}) {
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const target = normalizeEndpoint(endpoint);
  let settings = readSettings();

  function readSettings() {
    try {
      const raw = fs.readFileSync(settingsFile, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed.enabled === true,
        anonId: typeof parsed.anonId === 'string' ? parsed.anonId : '',
        lastActiveDay: typeof parsed.lastActiveDay === 'string' ? parsed.lastActiveDay : ''
      };
    } catch (_error) {
      return { enabled: false, anonId: '', lastActiveDay: '' };
    }
  }

  function writeSettings() {
    try {
      fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
      fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch (error) {
      logger.error?.('保存统计设置失败:', error?.message);
    }
  }

  function ensureAnonId() {
    if (!settings.anonId) {
      settings.anonId = 'fm-' + crypto.randomBytes(12).toString('hex');
      writeSettings();
    }
    return settings.anonId;
  }

  function isEnabled() {
    return settings.enabled === true;
  }

  function setEnabled(value) {
    settings.enabled = value === true;
    if (settings.enabled) ensureAnonId();
    writeSettings();
    return settings.enabled;
  }

  function dayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function send(event) {
    if (!settings.enabled || !target || !doFetch || !ALLOWED_EVENTS.has(event)) return false;
    const body = JSON.stringify({ project: 'followmate', event, anonId: ensureAnonId() });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    timeout.unref?.();
    try {
      const res = await doFetch(target, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal
      });
      return res && res.ok !== false;
    } catch (error) {
      logger.debug?.('telemetry send failed', error?.message);
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  // Emit an "open" on every launch, and at most one "active" per calendar day.
  async function reportLaunch() {
    if (!settings.enabled) return false;
    const today = dayKey(now());
    const isNewDay = settings.lastActiveDay !== today;
    await send('open');
    if (isNewDay) {
      settings.lastActiveDay = today;
      writeSettings();
      await send('active');
    }
    return true;
  }

  return { isEnabled, setEnabled, reportLaunch, send, ensureAnonId };
}

module.exports = { createTelemetry, normalizeEndpoint };
