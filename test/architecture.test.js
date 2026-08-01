const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const headings = [
  '## 产品与边界',
  '## 目录职责',
  '## 依赖方向',
  '## 禁止事项',
  '## 当前迁移热点',
  '## 验证',
];

test('architecture contract discovers every renderer script from index.html', () => {
  const architecture = fs.readFileSync('ARCHITECTURE.md', 'utf8');
  headings.forEach(heading => assert.match(architecture, new RegExp(heading)));

  const html = fs.readFileSync('index.html', 'utf8');
  const rendererScripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gu)]
    .map(match => match[1]);
  assert.deepEqual(rendererScripts, ['core.js', 'customer-data.js', 'app.js']);
  for (const file of rendererScripts) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      source,
      /(?:require\(\s*|from\s+)['"](?:electron|node:|fs|path|child_process)/u,
      file
    );
  }
});
