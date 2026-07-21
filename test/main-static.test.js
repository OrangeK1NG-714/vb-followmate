const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('release metadata and icon resources are present', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.build.mac.icon);
  assert.ok(pkg.build.win.icon);
  assert.ok(pkg.scripts.release);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'build', 'icon.svg')));
});
