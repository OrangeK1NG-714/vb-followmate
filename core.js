(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FollowMateCore = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STAGES = [
    { key: 'new', label: '新询盘', followDays: 1 },
    { key: 'quoted', label: '已报价', followDays: 3 },
    { key: 'sample', label: '寄样中', followDays: 7 },
    { key: 'nego', label: '谈判中', followDays: 2 },
    { key: 'order', label: '已下单', followDays: 14 },
    { key: 'cold', label: '暂搁置', followDays: 30 },
  ];
  const SOURCES = ['阿里国际站', '展会', 'Google开发', '领英', '老客户推荐', '官网询盘', '其他'];
  const TIMEZONES = [
    { label: '美国东部 (纽约)', offset: -5 }, { label: '美国西部 (洛杉矶)', offset: -8 },
    { label: '英国 (伦敦)', offset: 0 }, { label: '德国/法国/意大利', offset: 1 },
    { label: '俄罗斯 (莫斯科)', offset: 3 }, { label: '阿联酋 (迪拜)', offset: 4 },
    { label: '印度', offset: 5.5 }, { label: '中国/新加坡', offset: 8 },
    { label: '日本/韩国', offset: 9 }, { label: '澳大利亚东部 (悉尼)', offset: 11 },
    { label: '巴西 (圣保罗)', offset: -3 },
  ];
  const LOG_TYPES = ['邮件', '电话', 'WhatsApp', '报价', '寄样', '会议', '备注'];
  const CSV_COLUMNS = [
    { key: 'name', label: '联系人' }, { key: 'company', label: '公司' },
    { key: 'email', label: '邮箱' }, { key: 'whatsapp', label: 'WhatsApp' },
    { key: 'country', label: '国家/时区' }, { key: 'stage', label: '阶段' },
    { key: 'source', label: '来源' }, { key: 'notes', label: '备注' },
  ];
  const DAY_MS = 86400000;
  const MAX_CUSTOMERS = 100000;
  const MAX_FIELD_LENGTH = 10000;

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function stageLabel(key) {
    const stage = STAGES.find(item => item.key === key);
    return stage ? stage.label : key || '';
  }
  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, match => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[match]));
  }
  function followStatus(customer, now) {
    const stage = STAGES.find(item => item.key === customer.stage) || STAGES[0];
    const current = now == null ? Date.now() : (now instanceof Date ? now.getTime() : new Date(now).getTime());
    const lastDate = new Date(customer.lastContact || customer.createdAt);
    const last = Number.isNaN(lastDate.getTime()) ? current : lastDate.getTime();
    const daysSince = Math.floor((current - last) / DAY_MS);
    const remaining = stage.followDays - daysSince;
    if (remaining < 0) return { status: 'overdue', days: remaining, text: `已逾期 ${-remaining} 天未跟进` };
    if (remaining === 0) return { status: 'due', days: 0, text: '今天该跟进' };
    return { status: 'ok', days: remaining, text: `${remaining} 天后跟进` };
  }
  function localTimeOf(offset, now) {
    if (offset === undefined || offset === null || offset === '') return null;
    const current = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    const utcMs = current.getTime() + current.getTimezoneOffset() * 60000;
    const local = new Date(utcMs + Number(offset) * 3600000);
    const hh = String(local.getHours()).padStart(2, '0');
    const mm = String(local.getMinutes()).padStart(2, '0');
    return { time: `${hh}:${mm}`, working: local.getHours() >= 9 && local.getHours() < 18, date: local };
  }
  function nextDailyRun(now, time) {
    const current = now instanceof Date ? new Date(now) : new Date(now == null ? Date.now() : now);
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || '09:00');
    if (!match) throw new Error('时间必须是 HH:MM');
    const run = new Date(current);
    run.setHours(Number(match[1]), Number(match[2]), 0, 0);
    if (run <= current) run.setDate(run.getDate() + 1);
    return run;
  }
  function validateCustomer(customer, index) {
    const errors = [];
    const prefix = `客户 ${index + 1}`;
    if (!customer || typeof customer !== 'object' || Array.isArray(customer)) return [`${prefix}必须是对象`];
    if (typeof customer.id !== 'string' || !customer.id.trim() || customer.id.length > 200) errors.push(`${prefix}缺少有效 id`);
    if (typeof customer.name !== 'string' || !customer.name.trim() || customer.name.length > MAX_FIELD_LENGTH) errors.push(`${prefix}缺少联系人姓名`);
    if (!STAGES.some(stage => stage.key === customer.stage)) errors.push(`${prefix}阶段无效`);
    if (typeof customer.createdAt !== 'string' || Number.isNaN(new Date(customer.createdAt).getTime())) errors.push(`${prefix}创建时间无效`);
    if (customer.lastContact != null && (typeof customer.lastContact !== 'string' || Number.isNaN(new Date(customer.lastContact).getTime()))) errors.push(`${prefix}最近联系时间无效`);
    for (const field of ['company', 'email', 'whatsapp', 'source', 'notes']) {
      if (customer[field] != null && (typeof customer[field] !== 'string' || customer[field].length > MAX_FIELD_LENGTH)) errors.push(`${prefix}${field}字段无效`);
    }
    if (customer.tzOffset != null && (typeof customer.tzOffset !== 'number' || !Number.isFinite(customer.tzOffset))) errors.push(`${prefix}时区无效`);
    if (customer.logs != null && !Array.isArray(customer.logs)) errors.push(`${prefix}跟进记录必须是数组`);
    if (Array.isArray(customer.logs)) customer.logs.forEach((log, logIndex) => {
      if (!log || typeof log !== 'object' || typeof log.text !== 'string' || typeof log.type !== 'string' || log.text.length > MAX_FIELD_LENGTH) errors.push(`${prefix}第 ${logIndex + 1} 条跟进记录无效`);
    });
    return errors;
  }
  function validateCustomers(customers) {
    if (!Array.isArray(customers)) return { valid: false, errors: ['客户数据必须是数组'] };
    if (customers.length > MAX_CUSTOMERS) return { valid: false, errors: [`客户数量不能超过 ${MAX_CUSTOMERS}`] };
    const ids = new Set();
    const errors = customers.flatMap((customer, index) => {
      const itemErrors = validateCustomer(customer, index);
      if (customer && typeof customer.id === 'string') {
        if (ids.has(customer.id)) itemErrors.push(`客户 ${index + 1} id 重复`);
        ids.add(customer.id);
      }
      return itemErrors;
    });
    return { valid: errors.length === 0, errors };
  }
  function parseCSVRecords(text) {
    const source = String(text || '').replace(/^\ufeff/, '');
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (quoted) {
        if (character === '"' && source[index + 1] === '"') { cell += '"'; index += 1; }
        else if (character === '"') quoted = false;
        else cell += character;
      } else if (character === '"') quoted = true;
      else if (character === ',') { row.push(cell.trim()); cell = ''; }
      else if (character === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else if (character !== '\r') cell += character;
    }
    if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
    return rows.filter(item => item.some(value => value !== ''));
  }
  function parseCSVLine(line) { return parseCSVRecords(line)[0] || ['']; }
  function parseCSV(text, options) {
    const settings = options || {};
    const rows = parseCSVRecords(text);
    if (rows.length < 2) return [];
    const now = settings.now || new Date().toISOString();
    const makeId = settings.idFactory || uid;
    return rows.slice(1).flatMap(cells => {
      if (!cells[0]) return [];
      const stageInput = cells[5] || '';
      const stage = (STAGES.find(item => item.label === stageInput || item.key === stageInput) || STAGES[0]).key;
      const timezone = TIMEZONES.find(item => item.label === (cells[4] || '')) || TIMEZONES.find(item => item.offset === 8);
      return [{ id: makeId(), name: cells[0], company: cells[1] || '', email: cells[2] || '',
        whatsapp: cells[3] || '', tzOffset: timezone.offset, stage, source: cells[6] || SOURCES[0],
        notes: cells[7] || '', createdAt: now, lastContact: now,
        logs: [{ date: now, type: '备注', text: 'CSV 导入' }] }];
    });
  }
  function csvEscape(value) {
    const string = String(value == null ? '' : value);
    return /[",\n]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string;
  }
  function toCSV(customers) {
    const header = CSV_COLUMNS.map(column => column.label).join(',');
    const rows = customers.map(customer => {
      const timezone = TIMEZONES.find(item => item.offset === customer.tzOffset);
      return [customer.name, customer.company, customer.email, customer.whatsapp, timezone ? timezone.label : '',
        stageLabel(customer.stage), customer.source, customer.notes].map(csvEscape).join(',');
    });
    return [header, ...rows].join('\n');
  }
  function parseJSON(text) {
    const data = JSON.parse(String(text || ''));
    const validation = validateCustomers(data);
    if (!validation.valid) throw new Error(validation.errors.join('；'));
    return data;
  }
  function summarizeDue(customers, now) {
    return customers.reduce((summary, customer) => {
      const status = followStatus(customer, now).status;
      if (status === 'overdue') summary.overdue += 1;
      if (status === 'due') summary.due += 1;
      return summary;
    }, { overdue: 0, due: 0 });
  }
  return { STAGES, SOURCES, TIMEZONES, LOG_TYPES, CSV_COLUMNS, uid, stageLabel, escapeHTML,
    followStatus, localTimeOf, nextDailyRun, validateCustomer, validateCustomers, parseCSVRecords,
    parseCSVLine, parseCSV, toCSV, parseJSON, summarizeDue };
}));
