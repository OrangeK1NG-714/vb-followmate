'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createCustomerDataPort } = require('../customer-data');

function validateCustomers(customers) {
  return Array.isArray(customers)
    ? { valid: true, errors: [] }
    : { valid: false, errors: ['客户数据必须是数组'] };
}

test('browser data port preserves the existing JSON storage format', async () => {
  const values = new Map([['customers', JSON.stringify([{ id: 'fixture' }])]]);
  const port = createCustomerDataPort({
    storage: {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
    },
    storeKey: 'customers',
    validateCustomers,
  });

  assert.deepEqual(await port.load(), [{ id: 'fixture' }]);
  await port.save([{ id: 'updated' }]);
  assert.equal(values.get('customers'), JSON.stringify([{ id: 'updated' }]));
});

test('electron data port delegates through the restricted preload API', async () => {
  const calls = [];
  const port = createCustomerDataPort({
    electronApi: {
      loadData: async () => [{ id: 'fixture' }],
      saveData: async customers => {
        calls.push(customers);
        return { ok: true };
      },
    },
    storeKey: 'customers',
    validateCustomers,
  });

  assert.deepEqual(await port.load(), [{ id: 'fixture' }]);
  await port.save([{ id: 'updated' }]);
  assert.deepEqual(calls, [[{ id: 'updated' }]]);
});

test('data port rejects invalid data and adapter save failures', async () => {
  const invalidPort = createCustomerDataPort({
    storage: { getItem: () => null, setItem: () => {} },
    storeKey: 'customers',
    validateCustomers,
  });
  await assert.rejects(invalidPort.save({}), /客户数据必须是数组/);

  const failedElectronPort = createCustomerDataPort({
    electronApi: {
      loadData: async () => [],
      saveData: async () => ({ ok: false, error: 'disk unavailable' }),
    },
    storeKey: 'customers',
    validateCustomers,
  });
  await assert.rejects(failedElectronPort.save([]), /disk unavailable/);
});
