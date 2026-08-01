#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const required = ['main.js', 'preload.js', 'index.html', 'app.js', 'core.js', 'customer-data.js', 'daily-tick.js', 'storage.js', 'scheduler.js', 'build/icon.svg'];
const missing = required.filter(file => !fs.existsSync(path.join(root, file)));
if (missing.length) { console.error(`发布检查失败，缺少：${missing.join(', ')}`); process.exit(1); }
if (packageJson.build.mac.icon !== 'build/icon.icns' || packageJson.build.win.icon !== 'build/icon.ico') {
  console.error('发布检查失败，平台图标元数据未配置'); process.exit(1);
}
if (process.argv.includes('--source-only')) { console.log('发布源检查通过（尚未验证安装包）'); process.exit(0); }

const releaseDir = path.join(root, 'release');
const artifacts = fs.existsSync(releaseDir) ? fs.readdirSync(releaseDir).filter(file => /\.dmg$/i.test(file)) : [];
if (!artifacts.length) { console.error('发布检查失败：release/ 中没有 DMG（未签名构建也应生成 DMG）'); process.exit(1); }
for (const artifact of artifacts) {
  const file = path.join(releaseDir, artifact);
  if (fs.statSync(file).size < 1024) { console.error(`发布检查失败：${artifact} 文件过小`); process.exit(1); }
  if (process.platform === 'darwin') {
    try { execFileSync('hdiutil', ['imageinfo', file], { stdio: 'ignore' }); }
    catch (_) { console.error(`发布检查失败：${artifact} 不是有效 DMG`); process.exit(1); }
  }
}
console.log(`发布包验证通过：${artifacts.join(', ')}`);
