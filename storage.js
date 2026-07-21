'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateCustomers } = require('./core');

function safeStamp(date) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function atomicWrite(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  let descriptor;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(descriptor, content, 'utf8');
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    try {
      fs.renameSync(temporary, filePath);
    } catch (error) {
      if (!['EEXIST', 'EPERM', 'ENOTEMPTY'].includes(error.code) || !fs.existsSync(filePath)) throw error;
      const previous = `${filePath}.previous-${process.pid}-${Date.now()}`;
      fs.renameSync(filePath, previous);
      try {
        fs.renameSync(temporary, filePath);
      } catch (replaceError) {
        fs.renameSync(previous, filePath);
        throw replaceError;
      }
      fs.unlinkSync(previous);
    }
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function parseAndValidate(content) {
  const customers = JSON.parse(content);
  const validation = validateCustomers(customers);
  if (!validation.valid) throw new Error(validation.errors.join('；'));
  return customers;
}

function createDataStore(options) {
  const dataFile = options.dataFile;
  const backupDir = options.backupDir || path.join(path.dirname(dataFile), 'backups');
  const maxBackups = Math.max(3, Number(options.maxBackups) || 10);
  let sequence = 0;

  function backupName() {
    sequence = (sequence + 1) % 10000;
    return `customers-${safeStamp(new Date())}-${String(sequence).padStart(4, '0')}.json`;
  }
  function listBackups() {
    if (!fs.existsSync(backupDir)) return [];
    return fs.readdirSync(backupDir)
      .filter(name => /^customers-\d{4}-.*\.json$/.test(name))
      .sort()
      .reverse();
  }
  function pruneBackups() {
    listBackups().slice(maxBackups).forEach(name => fs.unlinkSync(path.join(backupDir, name)));
  }
  function writeBackup(content) {
    fs.mkdirSync(backupDir, { recursive: true });
    atomicWrite(path.join(backupDir, backupName()), content);
    pruneBackups();
  }
  function save(customers) {
    const validation = validateCustomers(customers);
    if (!validation.valid) throw new Error(validation.errors.join('；'));
    const content = `${JSON.stringify(customers, null, 2)}\n`;
    atomicWrite(dataFile, content);
    writeBackup(content);
    return { ok: true };
  }
  function recover() {
    for (const name of listBackups()) {
      const backupPath = path.join(backupDir, name);
      try {
        const content = fs.readFileSync(backupPath, 'utf8');
        const customers = parseAndValidate(content);
        atomicWrite(dataFile, `${JSON.stringify(customers, null, 2)}\n`);
        return customers;
      } catch (error) {
        console.error(`忽略损坏备份 ${name}:`, error.message);
      }
    }
    return [];
  }
  function load() {
    if (!fs.existsSync(dataFile)) return [];
    try {
      return parseAndValidate(fs.readFileSync(dataFile, 'utf8'));
    } catch (error) {
      fs.mkdirSync(backupDir, { recursive: true });
      const corruptPath = path.join(backupDir, `customers-corrupt-${safeStamp(new Date())}.json`);
      try { fs.renameSync(dataFile, corruptPath); } catch (renameError) { console.error('保留损坏数据失败:', renameError); }
      return recover();
    }
  }
  return { dataFile, backupDir, load, save, recover, listBackups };
}

module.exports = { atomicWrite, createDataStore };
