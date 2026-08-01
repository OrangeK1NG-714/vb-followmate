(function exposeCustomerData(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FollowMateCustomerData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createModule() {
  'use strict';

  function createCustomerDataPort({
    electronApi = null,
    storage,
    storeKey,
    validateCustomers,
  }) {
    if (!storeKey || typeof validateCustomers !== 'function') {
      throw new TypeError('storeKey and validateCustomers are required');
    }
    if (!electronApi && (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function')) {
      throw new TypeError('browser storage adapter is required');
    }

    async function load() {
      const data = electronApi
        ? await electronApi.loadData()
        : JSON.parse(storage.getItem(storeKey) || '[]');
      const validation = validateCustomers(data);
      return validation.valid ? data : [];
    }

    async function save(customers) {
      const validation = validateCustomers(customers);
      if (!validation.valid) throw new Error(validation.errors.join('；'));

      if (electronApi) {
        const result = await electronApi.saveData(customers);
        if (!result || !result.ok) {
          throw new Error(result && result.error ? result.error : '保存失败');
        }
      } else {
        storage.setItem(storeKey, JSON.stringify(customers));
      }
    }

    return Object.freeze({ load, save });
  }

  return Object.freeze({ createCustomerDataPort });
});
