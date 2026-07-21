/* FollowMate renderer. UI text and data rules are kept in core.js. */
const core = window.FollowMateCore;
const { STAGES, SOURCES, TIMEZONES, LOG_TYPES } = core;
const STORE_KEY = 'followmate_customers_v1';
const IS_ELECTRON = typeof window.followmateAPI !== 'undefined';
const esc = core.escapeHTML;

let customers = [];
let currentTab = 'today';
let selectedId = null;
let searchText = '';
let filterStage = '';
let filterSource = '';

function storageGet(key) {
  try { return localStorage.getItem(key); } catch (_) { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch (error) { console.warn('浏览器存储不可用:', error); }
}

async function loadCustomers() {
  try {
    const data = IS_ELECTRON ? await window.followmateAPI.loadData() : JSON.parse(storageGet(STORE_KEY) || '[]');
    const validation = core.validateCustomers(data);
    return validation.valid ? data : [];
  } catch (error) {
    console.error('读取数据失败:', error);
    return [];
  }
}

async function saveCustomers(list) {
  try {
    const validation = core.validateCustomers(list);
    if (!validation.valid) throw new Error(validation.errors.join('；'));
    if (IS_ELECTRON) {
      const result = await window.followmateAPI.saveData(list);
      if (!result || !result.ok) throw new Error(result && result.error ? result.error : '保存失败');
    } else {
      storageSet(STORE_KEY, JSON.stringify(list));
    }
  } catch (error) {
    console.error('保存数据失败:', error);
    toast(`保存失败：${error.message}`);
  }
}

function persist() { void saveCustomers(customers); }

function initials(name) { return (name || '?').trim().charAt(0).toUpperCase(); }
function fmtDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
function today() { return new Date().toISOString().slice(0, 10); }

function refresh() {
  renderStats();
  renderList();
  renderDetail();
}

function renderStats() {
  const summary = core.summarizeDue(customers);
  document.getElementById('stat-overdue').textContent = summary.overdue;
  document.getElementById('stat-due').textContent = summary.due;
  document.getElementById('stat-total').textContent = customers.length;
  const badge = document.getElementById('tab-badge');
  const count = summary.overdue + summary.due;
  badge.textContent = count;
  badge.style.display = count > 0 ? 'inline-block' : 'none';
}

function renderList() {
  const element = document.getElementById('list-body');
  let items = customers.map(customer => ({ customer, status: core.followStatus(customer) }));
  if (searchText) {
    const query = searchText.toLowerCase();
    items = items.filter(({ customer }) => [customer.name, customer.company, customer.email, customer.notes, customer.whatsapp]
      .some(value => String(value || '').toLowerCase().includes(query)));
  }
  if (filterStage) items = items.filter(item => item.customer.stage === filterStage);
  if (filterSource) items = items.filter(item => item.customer.source === filterSource);
  if (currentTab === 'today') items = items.filter(item => item.status.status !== 'ok');
  items.sort((a, b) => a.status.days - b.status.days);
  const title = currentTab === 'today' ? '🔔 今日待跟进' : '👥 全部客户';
  const filtering = searchText || filterStage || filterSource;
  let html = `<h1 class="list-title">${title}(${items.length}${filtering ? ' · 已筛选' : ''})</h1>`;
  if (!items.length) {
    const empty = filtering ? '没有匹配的客户,换个搜索词或筛选条件试试。'
      : currentTab === 'today' ? '🎉 太棒了,今天没有需要跟进的客户!' : '还没有客户,点左侧「＋ 新增客户」开始。';
    element.innerHTML = `${html}<div class="empty">${empty}</div>`;
    return;
  }
  for (const { customer, status } of items) {
    const local = core.localTimeOf(customer.tzOffset);
    const localText = local ? `· 当地 ${local.time}${local.working ? '' : ' 🌙'}` : '';
    html += `<div class="card ${status.status}" data-customer-id="${esc(customer.id)}">
      <div class="avatar">${esc(initials(customer.name))}</div>
      <div class="main"><div class="name">${esc(customer.name)} <span class="tag stage">${esc(core.stageLabel(customer.stage))}</span></div>
      <div class="sub">${esc(customer.company || '—')} ${esc(localText)}</div>
      <div class="followtip ${status.status}">${esc(status.text)}</div></div>
      <div class="right"><span class="tag">${esc(customer.source || '')}</span></div></div>`;
  }
  element.innerHTML = html;
}

function renderDetail() {
  const element = document.getElementById('detail');
  const customer = customers.find(item => item.id === selectedId);
  if (!customer) { element.classList.add('hidden'); element.innerHTML = ''; return; }
  element.classList.remove('hidden');
  const status = core.followStatus(customer);
  const local = core.localTimeOf(customer.tzOffset);
  const timezone = TIMEZONES.find(item => item.offset === customer.tzOffset);
  const logs = (customer.logs || []).slice().reverse();
  const logsHtml = logs.length ? logs.map(log => `<li><span class="log-date">${esc(fmtDate(log.date))}</span>
    <div class="log-type">${esc(log.type || '备注')}</div><div class="log-text">${esc(log.text || '')}</div></li>`).join('')
    : '<li style="border:none"><span class="log-text" style="color:var(--muted)">还没有跟进记录</span></li>';
  const localHtml = local ? `<div class="localtime">🕐 客户当地时间 <b>${esc(local.time)}</b> · ${local.working ? '工作时间,适合联系 ✅' : '非工作时间,避免打扰 🌙'}<br><small style="color:var(--muted)">${esc(timezone ? timezone.label : '未设置')}</small></div>` : '';
  element.innerHTML = `<h2>${esc(customer.name)}</h2><div class="company">${esc(customer.company || '')}</div>${localHtml}
    <div class="field-row"><span class="k">阶段</span><span class="tag stage">${esc(core.stageLabel(customer.stage))}</span><span class="followtip ${status.status}" style="margin-left:8px">${esc(status.text)}</span></div>
    <div class="field-row"><span class="k">邮箱</span><span>${esc(customer.email || '—')}</span></div>
    <div class="field-row"><span class="k">WhatsApp</span><span>${esc(customer.whatsapp || '—')}</span></div>
    <div class="field-row"><span class="k">来源</span><span>${esc(customer.source || '—')}</span></div>
    <div class="field-row"><span class="k">备注</span><span>${esc(customer.notes || '—')}</span></div>
    <div class="detail-actions"><button data-action="contact">✓ 记为已联系</button><button data-action="edit">编辑</button><button class="danger" data-action="delete">删除</button></div>
    <div class="timeline-title">📋 跟进时间轴</div><div class="add-log"><select id="log-type">${LOG_TYPES.map(type => `<option>${esc(type)}</option>`).join('')}</select>
    <input id="log-text" placeholder="记一笔:聊了什么、下一步…" /><button data-action="log">记录</button></div><ul class="timeline">${logsHtml}</ul>`;
  element.querySelector('[data-action="contact"]').onclick = () => markContacted(customer.id);
  element.querySelector('[data-action="edit"]').onclick = () => openModal(customer);
  element.querySelector('[data-action="delete"]').onclick = () => deleteCustomer(customer.id);
  element.querySelector('[data-action="log"]').onclick = () => addLog(customer.id);
  element.querySelector('#log-text').onkeydown = event => { if (event.key === 'Enter') addLog(customer.id); };
}

function selectCustomer(id) { selectedId = id; renderDetail(); }
function markContacted(id) {
  const customer = customers.find(item => item.id === id);
  if (!customer) return;
  const now = new Date().toISOString();
  customer.lastContact = now;
  customer.logs = customer.logs || [];
  customer.logs.push({ date: now, type: '备注', text: '已联系(手动标记)' });
  persist(); refresh();
}
function addLog(id) {
  const customer = customers.find(item => item.id === id);
  if (!customer) return;
  const textElement = document.getElementById('log-text');
  const text = textElement.value.trim();
  if (!text) return;
  const now = new Date().toISOString();
  customer.logs = customer.logs || [];
  customer.logs.push({ date: now, type: document.getElementById('log-type').value, text });
  customer.lastContact = now;
  persist(); refresh();
}
function deleteCustomer(id) {
  const customer = customers.find(item => item.id === id);
  if (!customer || !confirm(`确定删除客户「${customer.name}」?此操作不可恢复。`)) return;
  customers = customers.filter(item => item.id !== id);
  if (selectedId === id) selectedId = null;
  persist(); refresh();
}

function openModal(customer) {
  document.getElementById('modal-title').textContent = customer ? '编辑客户' : '新增客户';
  document.getElementById('f-id').value = customer ? customer.id : '';
  document.getElementById('f-name').value = customer ? customer.name : '';
  document.getElementById('f-company').value = customer ? customer.company || '' : '';
  document.getElementById('f-email').value = customer ? customer.email || '' : '';
  document.getElementById('f-whatsapp').value = customer ? customer.whatsapp || '' : '';
  document.getElementById('f-notes').value = customer ? customer.notes || '' : '';
  document.getElementById('f-tz').value = customer ? customer.tzOffset : 8;
  document.getElementById('f-stage').value = customer ? customer.stage : 'new';
  document.getElementById('f-source').value = customer ? customer.source : SOURCES[0];
  document.getElementById('overlay').classList.add('show');
  document.getElementById('f-name').focus();
}
function closeModal() { document.getElementById('overlay').classList.remove('show'); }
function saveCustomerForm() {
  const name = document.getElementById('f-name').value.trim();
  if (!name) { alert('请填写联系人姓名'); return; }
  const id = document.getElementById('f-id').value;
  const data = { name, company: document.getElementById('f-company').value.trim(), email: document.getElementById('f-email').value.trim(),
    whatsapp: document.getElementById('f-whatsapp').value.trim(), notes: document.getElementById('f-notes').value.trim(),
    tzOffset: Number.parseFloat(document.getElementById('f-tz').value), stage: document.getElementById('f-stage').value, source: document.getElementById('f-source').value };
  if (id) {
    const customer = customers.find(item => item.id === id);
    if (customer) Object.assign(customer, data);
  } else {
    const now = new Date().toISOString();
    customers.push({ id: core.uid(), ...data, createdAt: now, lastContact: now, logs: [{ date: now, type: '备注', text: '创建客户' }] });
  }
  persist(); closeModal(); refresh();
}

function fillSelect(id, values, valueKey, labelKey) {
  const element = document.getElementById(id);
  element.innerHTML = values.map(value => {
    const actual = valueKey ? value[valueKey] : value;
    const label = labelKey ? value[labelKey] : value;
    return `<option value="${esc(actual)}">${esc(label)}</option>`;
  }).join('');
}
function bindSearch() {
  const stageElement = document.getElementById('filter-stage');
  const sourceElement = document.getElementById('filter-source');
  stageElement.innerHTML = `<option value="">全部阶段</option>${STAGES.map(stage => `<option value="${esc(stage.key)}">${esc(stage.label)}</option>`).join('')}`;
  sourceElement.innerHTML = `<option value="">全部来源</option>${SOURCES.map(source => `<option value="${esc(source)}">${esc(source)}</option>`).join('')}`;
  document.getElementById('search-input').oninput = event => { searchText = event.target.value.trim(); renderList(); };
  stageElement.onchange = event => { filterStage = event.target.value; renderList(); };
  sourceElement.onchange = event => { filterSource = event.target.value; renderList(); };
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob); anchor.download = filename; anchor.click(); URL.revokeObjectURL(anchor.href);
}
function toast(message) {
  let element = document.getElementById('toast');
  if (!element) { element = document.createElement('div'); element.id = 'toast'; document.body.appendChild(element); }
  element.textContent = message; element.className = 'show'; clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { element.className = ''; }, 2600);
}
function applyImport(content, extension) {
  let incoming;
  try { incoming = extension === '.json' ? core.parseJSON(content) : core.parseCSV(content); }
  catch (error) { alert(`导入失败:${error.message}`); return; }
  if (!incoming.length) { alert('没有解析到任何客户。'); return; }
  const append = confirm(`解析到 ${incoming.length} 个客户。\n\n点「确定」= 追加到现有客户\n点「取消」= 替换全部现有客户(危险)`);
  if (append) customers = customers.concat(incoming);
  else if (confirm(`⚠️ 确认用导入的 ${incoming.length} 个客户【替换】现有全部 ${customers.length} 个客户?此操作不可恢复!`)) customers = incoming;
  else return;
  persist(); refresh(); toast(`导入完成,当前共 ${customers.length} 个客户`);
}
function bindDataTools() {
  document.getElementById('btn-template').onclick = () => downloadText('followmate-模板.csv', `\ufeff${core.toCSV([{ name: '示例:John Smith', company: 'ABC Trading', email: 'john@abc.com', whatsapp: '+1 555 0100', tzOffset: -5, stage: 'new', source: SOURCES[0], notes: '在此填写你的客户,删掉这一行示例' }])}`);
  document.getElementById('btn-export-csv').onclick = async () => {
    const result = IS_ELECTRON ? await window.followmateAPI.exportCSV(core.toCSV(customers)) : (downloadText(`followmate-客户-${today()}.csv`, `\ufeff${core.toCSV(customers)}`), { ok: true });
    if (IS_ELECTRON && result.ok) toast(`已导出到 ${result.filePath}`);
  };
  document.getElementById('btn-backup').onclick = async () => {
    if (IS_ELECTRON) { const result = await window.followmateAPI.exportJSON(customers); if (result.ok) toast(`已备份到 ${result.filePath}`); }
    else downloadText(`followmate-backup-${today()}.json`, JSON.stringify(customers, null, 2));
  };
  document.getElementById('btn-import').onclick = async () => {
    if (IS_ELECTRON) { const result = await window.followmateAPI.importFile(); if (result.ok) applyImport(result.content, result.ext); return; }
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.csv,.json';
    input.onchange = () => { const file = input.files[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => applyImport(reader.result, file.name.toLowerCase().endsWith('.json') ? '.json' : '.csv'); reader.readAsText(file, 'utf-8'); };
    input.click();
  };
  const openBackups = document.getElementById('btn-open-backups');
  if (openBackups) openBackups.onclick = async () => { if (IS_ELECTRON) await window.followmateAPI.openBackups(); else toast('浏览器模式没有备份目录'); };
}

function notifyToday() {
  const summary = core.summarizeDue(customers);
  const total = summary.overdue + summary.due;
  if (!total || !IS_ELECTRON) return;
  const parts = []; if (summary.overdue) parts.push(`${summary.overdue} 个已逾期`); if (summary.due) parts.push(`${summary.due} 个今天到期`);
  window.followmateAPI.notify('FollowMate · 今日跟进提醒', `你有 ${total} 个客户需要跟进(${parts.join('、')})。别让订单溜走!`);
}

function seedDemo() {
  const daysAgo = days => new Date(Date.now() - days * 86400000).toISOString();
  customers = [
    { id: core.uid(), name: 'Michael Brown', company: 'Global Import Co.', email: 'michael@globalimport.com', whatsapp: '+1 555 0142', tzOffset: -5, stage: 'quoted', source: '阿里国际站', notes: '对 500 台样品感兴趣,等我们二次报价', createdAt: daysAgo(10), lastContact: daysAgo(5), logs: [{ date: daysAgo(5), type: '报价', text: '发了 FOB 报价单,单价$12.5' }] },
    { id: core.uid(), name: 'Hans Müller', company: 'EuroTech GmbH', email: 'hans@eurotech.de', whatsapp: '', tzOffset: 1, stage: 'sample', source: '展会', notes: '汉诺威展会认识,已寄样,等测试反馈', createdAt: daysAgo(20), lastContact: daysAgo(9), logs: [{ date: daysAgo(9), type: '寄样', text: 'DHL 寄出 3 个样品,单号 12345' }] },
    { id: core.uid(), name: 'Yuki Tanaka', company: 'Osaka Trading', email: 'yuki@osaka-t.jp', whatsapp: '+81 90 1234', tzOffset: 9, stage: 'new', source: '领英', notes: '领英主动询盘,还没回复!', createdAt: daysAgo(2), lastContact: daysAgo(2), logs: [] },
  ];
  persist();
}

async function init() {
  fillSelect('f-tz', TIMEZONES, 'offset', 'label'); fillSelect('f-stage', STAGES, 'key', 'label'); fillSelect('f-source', SOURCES);
  document.getElementById('btn-add').onclick = () => openModal(null); document.getElementById('btn-cancel').onclick = closeModal; document.getElementById('btn-save').onclick = saveCustomerForm;
  document.getElementById('overlay').onclick = event => { if (event.target.id === 'overlay') closeModal(); };
  document.querySelectorAll('.tabs button[data-tab]').forEach(button => { button.onclick = () => { currentTab = button.dataset.tab; document.querySelectorAll('.tabs button[data-tab]').forEach(item => item.classList.remove('active')); button.classList.add('active'); renderList(); }; });
  document.getElementById('list-body').onclick = event => { const card = event.target.closest('[data-customer-id]'); if (card) selectCustomer(card.dataset.customerId); };
  bindDataTools(); bindSearch(); customers = await loadCustomers();
  if (!customers.length && !storageGet('followmate_seeded')) { seedDemo(); storageSet('followmate_seeded', '1'); }
  refresh(); notifyToday();
  if (IS_ELECTRON) window.followmateAPI.onDailyCheck(() => { refresh(); notifyToday(); });
}

init();
