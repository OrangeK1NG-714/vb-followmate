const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDataStore } = require('../storage');

const customers = [{ id: 'a', name: 'Alice', stage: 'new', createdAt: new Date().toISOString(), lastContact: new Date().toISOString(), logs: [] }];

test('data store writes atomically and keeps rolling backups', async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'followmate-'));
  const store = createDataStore({ dataFile: path.join(dir, 'customers.json'), backupDir: path.join(dir, 'backups'), maxBackups: 3 });
  await store.save(customers);
  await store.save([{ ...customers[0], company: 'one' }]);
  await store.save([{ ...customers[0], company: 'two' }]);
  await store.save([{ ...customers[0], company: 'three' }]);
  const backups = (await fs.promises.readdir(path.join(dir, 'backups'))).filter(name => name.endsWith('.json'));
  assert.equal(backups.length, 3);
  assert.equal((await store.load())[0].company, 'three');
});

test('data store recovers latest valid backup when primary JSON is corrupt', async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'followmate-'));
  const dataFile = path.join(dir, 'customers.json');
  const store = createDataStore({ dataFile, backupDir: path.join(dir, 'backups') });
  await store.save(customers);
  await store.save([{ ...customers[0], company: 'recoverable' }]);
  await fs.promises.writeFile(dataFile, '{broken', 'utf8');
  const loaded = await store.load();
  assert.equal(loaded[0].company, 'recoverable');
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(dataFile, 'utf8')));
});
