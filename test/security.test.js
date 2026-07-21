const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('renderer keeps a restrictive CSP and no unsafe navigation primitives', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.doesNotMatch(html, /target\s*=\s*["']_blank/i);
  assert.match(app, /escapeHTML|esc\(/);
});

test('electron boundary exposes only explicit safe actions', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.match(preload, /contextIsolation/);
  assert.match(preload, /openBackups/);
  assert.doesNotMatch(preload, /remote|eval\s*\(/);
});
