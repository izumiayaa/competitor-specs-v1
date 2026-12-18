/* 競品規格庫：同一份網頁，GitHub Pages 上唯讀；用 server.py 在本機開啟時可編輯。 */
'use strict';

const S = {
  edit: false, gridAdd: false,  // gridAdd：矩陣的「編輯模式」，點格子新增
  meta: { brands: [], types: [], tags: [], pagesUrl: '' },
  index: [],
  tagFilter: new Set(),
  q: '',
  // 編輯中
  draft: null, isNew: false, pending: {}, active: -1, replaceIdx: -1, dirty: false,
  skipHash: false, lastHash: location.hash,
};
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const app = $('#app');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function md(text) {
  if (!text || !text.trim()) return '';
  if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }));
  return esc(text).replace(/\n/g, '<br>');
}
async function getJSON(url, fallback) {
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now());
    if (!r.ok) return fallback;
    return await r.json();
  } catch { return fallback; }
}
function toast(msg, ms = 2400, kind = '') {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  t.className = kind || (/失敗|請先|請填|先勾選|選要/.test(msg) ? 'warn' : 'ok');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

/* 站內彈窗：取代瀏覽器原生的 confirm / prompt。回傳 Promise。
   opts: { title, okText, cancelText, danger, input: 預設值(字串)／undefined, options: [下拉選項], placeholder } */
function dialog(message, opts = {}) {
  return new Promise(resolve => {
    const m = $('#modal');
    const hasInput = opts.input !== undefined;
    const field = opts.options
      ? `<select class="dlg-field">${opts.options.map(o => `<option ${o === opts.input ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : hasInput ? `<input class="dlg-field" type="text" value="${esc(opts.input)}" placeholder="${esc(opts.placeholder || '')}">` : '';
    m.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">
      ${opts.title ? `<div class="dlg-title">${esc(opts.title)}</div>` : ''}
      <div class="dlg-msg">${esc(message)}</div>
      ${field}
      <div class="dlg-actions">
        ${opts.cancelText === null ? '' : `<button class="btn" data-r="0">${esc(opts.cancelText || '取消')}</button>`}
        <button class="btn ${opts.danger ? 'dangerfill' : 'primary'}" data-r="1">${esc(opts.okText || '確定')}</button>
      </div></div>`;
    m.hidden = false;
    const f = $('.dlg-field', m);
    const done = ok => {
      m.hidden = true; document.removeEventListener('keydown', key, true);
      resolve(hasInput || opts.options ? (ok ? f.value.trim() : null) : ok);
    };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); done(true); }
    };
    document.addEventListener('keydown', key, true);
    $$('[data-r]', m).forEach(b => b.onclick = () => done(b.dataset.r === '1'));
    m.onmousedown = e => { if (e.target === m) done(false); };
    (f || $('[data-r="1"]', m)).focus();
    if (f && f.select) f.select();
  });
}
const ask = (msg, opts) => dialog(msg, opts);                      // 是／否
const askText = (msg, def = '', opts = {}) => dialog(msg, { ...opts, input: def }); // 輸入文字
const PENCIL = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M11.3 1.9a1.5 1.5 0 0 1 2.1 0l.7.7a1.5 1.5 0 0 1 0 2.1L5.6 13.2 2 14l.8-3.6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 3.2l2.8 2.8" stroke="currentColor" stroke-width="1.4"/></svg>';
const pencilBtn = (attrs = '', title = '改名') => `<button class="iconbtn" title="${title}" ${attrs}>${PENCIL}</button>`;
// 原地改名：把名稱換成輸入框。Enter／離開＝確定，Esc＝取消；回傳新名稱，沒改或取消回傳 null
function inlineEdit(el) {
  return new Promise(done => {
    const old = el.textContent.trim();
    const inp = document.createElement('input');
    inp.className = 'inline-edit'; inp.value = old;
    inp.style.width = Math.max(6, [...old].length * 1.15 + 3) + 'em';
    el.replaceWith(inp); inp.focus(); inp.select();
    let fin = false;
    const end = v => { if (fin) return; fin = true; inp.replaceWith(el); done(v && v !== old ? v : null); };
    inp.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); end(inp.value.trim()); }
      if (e.key === 'Escape') { e.preventDefault(); end(null); }
      e.stopPropagation();
    };
    inp.onblur = () => end(inp.value.trim());
    inp.onmousedown = e => e.stopPropagation();
    inp.ondragstart = e => { e.preventDefault(); e.stopPropagation(); };
  });
}
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

/* ---------- 資料 ---------- */
function brandOrder() {
  const list = [...S.meta.brands];
  for (const s of S.index) if (s.brand && !list.includes(s.brand)) list.push(s.brand);
  return list;
}
/* 篩選競品：存在這台瀏覽器，不影響別人 */
function hiddenBrands() {
  try { return new Set(JSON.parse(localStorage.getItem('hiddenBrands') || '[]')); } catch { return new Set(); }
}
function setHiddenBrands(set) {
  try { localStorage.setItem('hiddenBrands', JSON.stringify([...set])); } catch {}
}
const visibleBrands = () => { const h = hiddenBrands(); return brandOrder().filter(b => !h.has(b)); };
function brandFilterHTML() {
  const h = hiddenBrands();
  return `<div class="filters">
    <span class="label">篩選競品</span>
    ${brandOrder().map(b => `<button class="chip ${h.has(b) ? '' : 'on'}" data-brand="${esc(b)}">${esc(b)}</button>`).join('')}
    ${h.size ? '<button class="chip add" data-brand-all>顯示全部</button>' : ''}
    <span class="stat">只存在這台瀏覽器</span>
  </div>`;
}
function bindBrandFilter(rerender) {
  $$('.chip[data-brand]').forEach(c => c.onclick = () => {
    const h = hiddenBrands(), b = c.dataset.brand;
    h.has(b) ? h.delete(b) : h.add(b);
    setHiddenBrands(h); rerender();
  });
  const all = $('[data-brand-all]'); if (all) all.onclick = () => { setHiddenBrands(new Set()); rerender(); };
}
function typeGroups() {
  const groups = S.meta.types.map(g => ({ group: g.group, items: [...g.items] }));
  const known = new Set(groups.flatMap(g => g.items));
  const extra = [...new Set(S.index.map(s => s.type || '（未分類）'))].filter(t => !known.has(t));
  if (extra.length) groups.push({ group: '未分類', items: extra });
  return groups;
}
function allTags() {
  const set = new Set(S.meta.tags);
  for (const s of S.index) (s.tags || []).forEach(t => set.add(t));
  return [...set];
}
function matches(s) {
  for (const t of S.tagFilter) if (!(s.tags || []).includes(t)) return false;
  if (!S.q) return true;
  const hay = [s.brand, s.name, s.type, s.summary, s.text, ...(s.tags || [])].join(' ').toLowerCase();
  return S.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}
const filtering = () => S.q || S.tagFilter.size;

function cardHTML(s) {
  return `<a class="card" href="#/spec/${s.id}">
    <div class="thumb">${s.cover ? `<img loading="lazy" src="${esc(s.cover)}" alt="">` : '尚無截圖'}</div>
    <div class="body">
      <div class="brand">${esc(s.brand)}${s.type ? ' · ' + esc(s.type) : ''}</div>
      <div class="name">${esc(s.name)}</div>
      ${s.summary ? `<div class="sum">${esc(s.summary)}</div>` : ''}
    </div></a>`;
}

/* ---------- 路由 ---------- */
async function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const parts = decodeURIComponent(path).split('/').filter(Boolean);
  const preset = Object.fromEntries(new URLSearchParams(query || ''));  // 從矩陣格子帶來的欄位
  const slots = parts[0] === 'slots' && S.edit;
  document.body.classList.toggle('slot-page', slots);
  $('#newSpec').hidden = !S.edit || slots;
  $('#search').hidden = slots;
  $$('.top nav a').forEach(a => a.classList.toggle('on',
    (a.dataset.nav === 'home' && parts.length === 0) || a.dataset.nav === parts[0]));
  window.scrollTo(0, 0);
  document.body.classList.remove('editing');
  document.body.classList.toggle('page-home', parts.length === 0);  // 矩陣頁：整頁不捲，只捲表格
  if (slots) return slotView(parts[1], parts[2], preset);
  if (parts[0] === 'spec' && parts[1]) return viewSpec(parts[1]);
  if (parts[0] === 'type' && parts[1]) return viewType(parts.slice(1).join('/'));
  if (parts[0] === 'recent') return viewRecent();
  if (parts[0] === 'settings' && S.edit) return viewSettings();
  if (parts[0] === 'edit' && parts[1] && S.edit) return startEdit(parts[1]);
  if (parts[0] === 'new' && S.edit) return startNew(preset);
  return viewHome();
}
window.addEventListener('hashchange', async () => {
  if (S.skipHash) { S.skipHash = false; return; }
  if (S.dirty) {
    const target = location.hash;
    S.skipHash = true; location.hash = S.lastHash;   // 先留在原頁，等使用者決定
    const ok = await ask('還有未儲存的修改，離開後會消失。', { title: '要離開這頁嗎？', okText: '放棄修改並離開', cancelText: '留下來', danger: true });
    if (!ok) return;
    S.dirty = false; location.hash = target; return;
  }
  S.dirty = false;
  S.lastHash = location.hash;
  route();
});
window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- 矩陣的編輯模式：平台矩陣與老虎機矩陣共用 ---------- */
const gridToggle = () => S.edit
  ? `<button class="btn small ${S.gridAdd ? 'primary' : ''}" id="gridAdd" aria-pressed="${S.gridAdd}">${S.gridAdd ? '✓ 編輯模式：點格子新增' : '編輯模式'}</button>` : '';
const gridLink = (href, label) => S.edit && S.gridAdd
  ? `<a class="cell-add" href="${esc(href)}" title="${esc(label)}" aria-label="${esc(label)}">＋</a>` : '';
function bindGrid(rerender) {
  const btn = $('#gridAdd');
  if (btn) btn.onclick = () => {
    const { scrollLeft = 0, scrollTop = 0 } = $('.matrix-wrap') || {};
    S.gridAdd = !S.gridAdd; rerender();
    const w = $('.matrix-wrap'); if (w) { w.scrollLeft = scrollLeft; w.scrollTop = scrollTop; }
    $('#gridAdd')?.focus();
  };
  // 整格都可以點；點到既有項目的連結時照常開啟那一份
  $$('.matrix.adding td').forEach(td => td.onclick = e => {
    if (!e.target.closest('a')) $('.cell-add', td)?.click();
  });
}

/* ---------- 首頁：覆蓋率矩陣 ---------- */
function viewHome() {
  document.title = '慶宜的競品規格庫';
  const brands = visibleBrands();
  const groups = typeGroups();
  const shown = S.index.filter(s => brands.includes(s.brand) && matches(s));
  let rows = '';
  for (const g of groups) {
    let body = '';
    for (const type of g.items) {
      const inType = S.index.filter(s => (s.type || '（未分類）') === type && brands.includes(s.brand));
      const hits = inType.filter(matches);
      if (filtering() && !hits.length) continue;
      let cells = '';
      for (const b of brands) {
        const list = inType.filter(s => s.brand === b);
        const add = gridLink('#/new?' + new URLSearchParams({ brand: b, type: type === '（未分類）' ? '' : type }), `新增規格：${b}｜${type}`);
        if (!list.length) { cells += `<td class="empty">${add}</td>`; continue; }
        cells += '<td>' + list.map(s => {
          const cls = ['cell-item', s.imgCount ? '' : 'noimg', filtering() ? (matches(s) ? 'hit' : 'dim') : ''].join(' ');
          return `<a class="${cls}" href="#/spec/${s.id}" title="${esc(s.summary || s.name)}">${esc(s.name)}</a>`;
        }).join('') + add + '</td>';
      }
      const brandCnt = new Set(inType.map(s => s.brand)).size;
      body += `<tr><th class="rowh"><span class="grouptag">${esc(g.group.split('／')[0])}</span><a href="#/type/${encodeURIComponent(type)}">${esc(type)}</a><span class="cnt">${brandCnt}/${brands.length}</span></th>${cells}</tr>`;
    }
    if (body) rows += `<tr class="group"><th colspan="${brands.length + 1}">${esc(g.group)}</th></tr>` + body;
  }
  app.innerHTML = `
    ${brandFilterHTML()}
    <div class="sub" style="margin:-6px 0 12px">${gridToggle()} ${filtering() ? `搜尋符合 ${shown.length} 筆　·　` : ''}顯示 ${brands.length} 個平台、${shown.length} 份規格　·　灰字＝還沒有截圖；點類型名稱可並排比較</div>
    <div class="matrix-wrap"><table class="matrix ${S.edit && S.gridAdd ? 'adding' : ''}">
      <thead><tr><th class="rowh">功能類型</th>${brands.map(b => `<th>${esc(b)}</th>`).join('')}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${brands.length + 1}" class="notice">沒有符合的規格</td></tr>`}</tbody>
    </table></div>`;
  bindBrandFilter(viewHome);
  bindGrid(viewHome);
}

/* ---------- 分類樹工具 ---------- */
const groupOf = type => (S.meta.types.find(g => g.items.includes(type)) || {}).group || '';
async function addGroup() {
  const g = (await askText('輸入新大類的名稱', '', { title: '新增大類', okText: '新增', placeholder: '例如：節慶' })) || '';
  if (!g) return '';
  if (!S.meta.types.some(x => x.group === g)) { S.meta.types.push({ group: g, items: [] }); if (!await saveMeta()) return ''; }
  return g;
}
async function addType(group) {
  const n = (await askText(`會建立在「${group}」底下。`, '', { title: '新增子類別', okText: '新增', placeholder: '子類別名稱' })) || '';
  if (!n) return '';
  const other = S.meta.types.find(g => g.items.includes(n));
  if (other && other.group !== group) { toast(`「${n}」已經在「${other.group}」底下`, 3000); return n; }
  let grp = S.meta.types.find(x => x.group === group);
  if (!grp) { grp = { group, items: [] }; S.meta.types.push(grp); }
  if (!grp.items.includes(n)) { grp.items.push(n); if (!await saveMeta()) return ''; }
  return n;
}
function typeOptions(cur) {
  return S.meta.types.map(g => `<optgroup label="${esc(g.group)}">${g.items
    .map(t => `<option ${t === cur ? 'selected' : ''}>${esc(t)}</option>`).join('')}</optgroup>`).join('');
}

/* ---------- 類型頁：並排比較（編輯模式可批次整理） ---------- */
function viewType(type) {
  document.title = type + '｜慶宜的競品規格庫';
  if (S.selType !== type) { S.sel = new Set(); S.selType = type; }
  const order = visibleBrands();
  const list = S.index.filter(s => (s.type || '（未分類）') === type && order.includes(s.brand) && matches(s))
    .sort((a, b) => order.indexOf(a.brand) - order.indexOf(b.brand));
  const have = new Set(list.map(s => s.brand));
  const missing = order.filter(b => !have.has(b));
  const group = groupOf(type);
  const tools = S.edit ? `
    <div class="typetools">
      <div class="row">
        <span class="label">大類</span><b>${esc(group || '未分類')}</b>
        <select id="moveGroup"><option value="">移到別的大類…</option>
          ${S.meta.types.filter(g => g.group !== group).map(g => `<option>${esc(g.group)}</option>`).join('')}
          <option value="__new">＋ 新大類…</option></select>
        <span class="hint">勾選卡片左上角，可以把多份規格一起移到別的子類別</span>
      </div>
    </div>` : '';
  const selbar = S.edit && S.sel.size ? `
    <div class="savebar selbar">
      <span>已選 <b>${S.sel.size}</b> 份</span>
      <button class="btn small" id="selAll">${list.every(s => S.sel.has(s.id)) ? '取消全選' : '全選這頁'}</button>
      <span class="hint"></span>
      <span>移到</span>
      <select id="moveTo"><option value="">— 選子類別 —</option>${typeOptions('')}<option value="__new">＋ 新子類別…</option></select>
      <button class="btn primary" id="doMove">移動</button>
      <button class="btn" id="selClear">取消選取</button>
    </div>` : '';
  const card = s => S.edit
    ? `<div class="selcard ${S.sel.has(s.id) ? 'sel' : ''}" data-id="${s.id}"><input type="checkbox" ${S.sel.has(s.id) ? 'checked' : ''} title="勾選後可批次移動">${cardHTML(s)}</div>`
    : cardHTML(s);
  app.innerHTML = `
    <div class="crumbs"><a href="#/">覆蓋率矩陣</a> › ${esc(group || '未分類')} ›</div>
    <h1 class="page"><span class="tname">${esc(type)}</span>${S.edit && type !== '（未分類）' ? pencilBtn('id="renameType"', '子類別改名') : ''}</h1>
    <div class="sub">${have.size} 個平台有做，共 ${list.length} 份規格${missing.length ? `　·　沒做：${missing.map(esc).join('、')}` : ''}</div>
    ${brandFilterHTML()}
    ${tools}
    <div class="cards ${S.sel.size ? 'selecting' : ''}">${list.map(card).join('') || '<div class="notice">沒有規格</div>'}</div>
    ${selbar}`;
  bindBrandFilter(() => viewType(type));
  if (!S.edit) return;

  $$('.selcard input').forEach(cb => cb.onchange = () => {
    const id = cb.closest('.selcard').dataset.id;
    cb.checked ? S.sel.add(id) : S.sel.delete(id);
    viewType(type);
  });
  $('#moveGroup').onchange = async e => {
    let g = e.target.value;
    if (!g) return;
    if (g === '__new') { g = await addGroup(); if (!g) { e.target.value = ''; return; } }
    S.meta.types.forEach(x => { x.items = x.items.filter(t => t !== type); });
    S.meta.types.find(x => x.group === g).items.push(type);
    if (!await saveMeta()) return;
    pollPush();
    toast(`「${type}」已移到大類「${g}」`);
    viewType(type);
  };
  const rn = $('#renameType');
  if (rn) rn.onclick = async () => {
    rn.hidden = true;
    const n = await inlineEdit($('.tname'));
    rn.hidden = false;
    if (!n) return;
    if (S.meta.types.some(g => g.items.includes(n)) && !await ask(`這頁的規格會併到「${n}」，「${type}」會從清單移除。`, { title: `把「${type}」合併到「${n}」？`, okText: '合併' })) return;
    const r = await fetch('api/rename-type', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old: type, new: n }) });
    if (!r.ok) return toast('改名失敗');
    const res = await r.json();
    S.meta = res.meta; await loadIndex(); pollPush();
    toast(`已改名，更新了 ${res.renamed} 份規格`);
    location.hash = '#/type/' + encodeURIComponent(n);
  };
  if (!S.sel.size) return;
  $('#selClear').onclick = () => { S.sel = new Set(); viewType(type); };
  $('#selAll').onclick = () => {
    const all = list.every(s => S.sel.has(s.id));
    list.forEach(s => all ? S.sel.delete(s.id) : S.sel.add(s.id));
    viewType(type);
  };
  $('#moveTo').onchange = async e => {
    if (e.target.value !== '__new') return;
    const g = await dialog('新子類別要放在哪個大類？', { title: '新增子類別', okText: '下一步', options: S.meta.types.map(x => x.group), input: group });
    if (!g) { e.target.value = ''; return; }
    const n = await addType(g);
    viewType(type);
    if (n) $('#moveTo').value = n;
  };
  $('#doMove').onclick = async () => {
    const to = $('#moveTo').value;
    if (!S.sel.size) return toast('先勾選要移動的規格');
    if (!to || to === '__new') return toast('選要移到哪個子類別');
    if (to === type) return toast('已經在這個子類別了');
    if (!await ask(`把 ${S.sel.size} 份規格從「${type}」移到「${to}」。`, { title: '確認移動', okText: '移動' })) return;
    const r = await fetch('api/batch-type', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [...S.sel], type: to }) });
    if (!r.ok) return toast('移動失敗');
    const { moved } = await r.json();
    S.sel = new Set(); await loadIndex(); pollPush();
    toast(`已移動 ${moved} 份到「${to}」`);
    viewType(type);
  };
}

/* ---------- 設定：矩陣的欄（競品）與列（大類／子類別）——順序、名稱、增刪。存在 meta.json，公開頁也會跟著變 ---------- */
function viewSettings() {
  document.title = '設定｜慶宜的競品規格庫';
  const known = new Set(S.meta.brands);
  for (const s of S.index) if (s.brand && !known.has(s.brand)) { S.meta.brands.push(s.brand); known.add(s.brand); }
  const bCount = b => S.index.filter(s => s.brand === b).length;
  const tCount = t => S.index.filter(s => s.type === t).length;
  const gCount = g => g.items.reduce((n, t) => n + tCount(t), 0);
  const B = S.meta.brands, G = S.meta.types;
  const tools = (kind, attrs, first, last, canDel, delTip) => `
    <button class="btn small" data-act="up" ${attrs} ${first ? 'disabled' : ''}>↑</button>
    <button class="btn small" data-act="down" ${attrs} ${last ? 'disabled' : ''}>↓</button>
    <button class="btn small danger" data-act="del" ${attrs} ${canDel ? '' : `disabled title="${delTip}"`}>刪除</button>`;

  app.innerHTML = `<div class="settings">
    <h1 class="page">設定</h1>
    <div class="sub">調整覆蓋率矩陣的欄與列。可以拖曳 ⋮⋮ 或按 ↑↓ 排序；點名稱旁的鉛筆可以直接改名，用到這個名稱的規格會一起改。修改會存檔並上傳，公開頁也會跟著變。</div>
    <div class="settings-grid">
      <section>
        <h2>競品（矩陣的欄）</h2>
        <div class="setlist">${B.map((b, i) => `
          <div class="setrow" draggable="true" data-kind="brand" data-i="${i}">
            <span class="grip" title="拖曳排序">⋮⋮</span>
            <span class="sname">${esc(b)}</span>${pencilBtn(`data-act="rename" data-kind="brand" data-i="${i}"`)}
            <span class="scnt">${bCount(b)} 份</span>
            ${tools('brand', `data-kind="brand" data-i="${i}"`, i === 0, i === B.length - 1, !bCount(b), '還有規格，不能刪')}
          </div>`).join('')}
        </div>
        <button class="btn addbtn" data-act="add" data-kind="brand">＋ 新增平台</button>
      </section>
      <section>
        <h2>功能類型（矩陣的列）</h2>
        ${G.map((g, gi) => `
          <div class="setgroup" data-gi="${gi}">
            <div class="setrow grouprow" draggable="true" data-kind="group" data-gi="${gi}">
              <span class="grip" title="拖曳排序大類">⋮⋮</span>
              <span class="grouptag sname">${esc(g.group)}</span>${pencilBtn(`data-act="rename" data-kind="group" data-gi="${gi}"`)}
              <span class="scnt">${g.items.length} 個子類別・${gCount(g)} 份</span>
              ${tools('group', `data-kind="group" data-gi="${gi}"`, gi === 0, gi === G.length - 1, !g.items.length, '底下還有子類別，不能刪')}
            </div>
            ${g.items.map((t, ti) => `
              <div class="setrow itemrow" draggable="true" data-kind="type" data-gi="${gi}" data-ti="${ti}">
                <span class="grip" title="拖曳排序，也可以拖到別的大類">⋮⋮</span>
                <span class="sname">${esc(t)}</span>${pencilBtn(`data-act="rename" data-kind="type" data-gi="${gi}" data-ti="${ti}"`)}
                <span class="scnt">${tCount(t)} 份</span>
                ${tools('type', `data-kind="type" data-gi="${gi}" data-ti="${ti}"`, ti === 0, ti === g.items.length - 1, !tCount(t), '還有規格，不能刪；可先在類型頁把規格移走')}
              </div>`).join('')}
            <button class="btn small addsub" data-act="add" data-kind="type" data-gi="${gi}">＋ 子類別</button>
          </div>`).join('')}
        <button class="btn addbtn" data-act="add" data-kind="group">＋ 新增大類</button>
      </section>
    </div>
  </div>`;

  const commit = async () => { if (await saveMeta()) { pollPush(); viewSettings(); } };
  const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; };
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { toast('改名失敗'); return null; }
    const res = await r.json(); S.meta = res.meta; await loadIndex(); pollPush(); return res;
  };

  $$('[data-act]', app).forEach(btn => btn.onclick = async () => {
    const { act, kind } = btn.dataset;
    const i = +btn.dataset.i, gi = +btn.dataset.gi, ti = +btn.dataset.ti;
    const editName = async () => { // 原地改名：名稱變輸入框，改名期間這列暫停拖曳
      const row = btn.closest('.setrow'); row.draggable = false; btn.hidden = true;
      const n = await inlineEdit(row.querySelector('.sname'));
      row.draggable = true; btn.hidden = false; return n;
    };
    if (kind === 'brand') {
      const b = B[i];
      if (act === 'up') { swap(B, i, i - 1); return commit(); }
      if (act === 'down') { swap(B, i, i + 1); return commit(); }
      if (act === 'del') { if (await ask('這個平台目前沒有任何規格，刪除後會從矩陣和下拉選單中移除。', { title: `刪除平台「${b}」？`, okText: '刪除', danger: true })) { B.splice(i, 1); commit(); } return; }
      if (act === 'add') { const n = await askText('會加在最後面。', '', { title: '新增平台', okText: '新增', placeholder: '平台名稱' }); if (n && !B.includes(n)) { B.push(n); commit(); } return; }
      if (act === 'rename') {
        const n = await editName();
        if (!n) return;
        if (B.includes(n) && !await ask(`「${b}」的 ${bCount(b)} 份規格會併到「${n}」，「${b}」會從清單移除。`, { title: `把「${b}」合併到「${n}」？`, okText: '合併' })) return viewSettings();
        const res = await post('api/rename-brand', { old: b, new: n });
        if (res) { toast(`已改名，更新了 ${res.renamed} 份規格`); viewSettings(); }
        return;
      }
    }
    if (kind === 'group') {
      const g = G[gi];
      if (act === 'up') { swap(G, gi, gi - 1); return commit(); }
      if (act === 'down') { swap(G, gi, gi + 1); return commit(); }
      if (act === 'del') { if (await ask('這個大類底下已經沒有子類別。', { title: `刪除大類「${g.group}」？`, okText: '刪除', danger: true })) { G.splice(gi, 1); commit(); } return; }
      if (act === 'add') { const n = await askText('會加在最下面，之後可以再拖曳調整。', '', { title: '新增大類', okText: '新增', placeholder: '例如：節慶' }); if (n && !G.some(x => x.group === n)) { G.push({ group: n, items: [] }); commit(); } return; }
      if (act === 'rename') {
        const n = await editName();
        if (!n) return;
        if (G.some(x => x.group === n)) return toast(`已經有「${n}」這個大類了`, 3000, 'warn');
        g.group = n; return commit();
      }
    }
    if (kind === 'type') {
      const g = G[gi];
      if (act === 'add') {
        const n = await askText(`會建立在「${g.group}」底下。`, '', { title: '新增子類別', okText: '新增', placeholder: '子類別名稱' });
        if (!n) return;
        if (G.some(x => x.items.includes(n))) return toast(`已經有「${n}」這個子類別了`, 3000, 'warn');
        g.items.push(n); return commit();
      }
      const t = g.items[ti];
      if (act === 'up') { swap(g.items, ti, ti - 1); return commit(); }
      if (act === 'down') { swap(g.items, ti, ti + 1); return commit(); }
      if (act === 'del') { if (await ask('這個子類別目前沒有任何規格。', { title: `刪除子類別「${t}」？`, okText: '刪除', danger: true })) { g.items.splice(ti, 1); commit(); } return; }
      if (act === 'rename') {
        const n = await editName();
        if (!n) return;
        if (G.some(x => x.items.includes(n)) && !await ask(`「${t}」的 ${tCount(t)} 份規格會併到「${n}」，「${t}」會從清單移除。`, { title: `把「${t}」合併到「${n}」？`, okText: '合併' })) return viewSettings();
        const res = await post('api/rename-type', { old: t, new: n });
        if (res) { toast(`已改名，更新了 ${res.renamed} 份規格`); viewSettings(); }
      }
    }
  });

  // 拖曳排序：競品在競品之間；大類在大類之間；子類別可拖到任何子類別前面，或拖到大類標題上（放到該大類最後）
  let drag = null;
  $$('.setrow', app).forEach(row => {
    row.addEventListener('dragstart', e => { drag = { ...row.dataset }; row.classList.add('dragging'); e.stopPropagation(); });
    row.addEventListener('dragend', () => { row.classList.remove('dragging'); $$('.over', app).forEach(x => x.classList.remove('over')); });
    const accepts = () => drag && (drag.kind === row.dataset.kind || (drag.kind === 'type' && row.dataset.kind === 'group'));
    row.addEventListener('dragover', e => { if (accepts()) { e.preventDefault(); row.classList.add('over'); } });
    row.addEventListener('dragleave', () => row.classList.remove('over'));
    row.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      if (!accepts()) return;
      const d = drag, to = row.dataset; drag = null;
      if (d.kind === 'brand') {
        const f = +d.i, t = +to.i; if (f === t) return;
        const [x] = B.splice(f, 1); B.splice(t, 0, x); return commit();
      }
      if (d.kind === 'group' && to.kind === 'group') {
        const f = +d.gi, t = +to.gi; if (f === t) return;
        const [x] = G.splice(f, 1); G.splice(t, 0, x); return commit();
      }
      if (d.kind === 'type') {
        const src = G[+d.gi], [x] = src.items.splice(+d.ti, 1);
        const dst = G[+to.gi];
        if (to.kind === 'group') dst.items.push(x);
        else {
          let t = +to.ti;
          if (src === dst && +d.ti < t) t -= 1;  // 同組往下拖：拿掉自己後索引會少 1
          dst.items.splice(t, 0, x);
        }
        return commit();
      }
    });
  });
}
/* ---------- 最近更新 ---------- */
function viewRecent() {
  document.title = '最近更新｜慶宜的競品規格庫';
  const list = S.index.filter(matches).sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 150);
  app.innerHTML = `<h1 class="page">最近更新</h1><div class="sub">依最後修改時間排序</div>
    <div class="list-recent">${list.map(s => `<a href="#/spec/${s.id}"><span class="t">${esc(s.updated || '')}</span><span>${esc(s.brand)}</span><span><b>${esc(s.name)}</b>　<span class="t">${esc(s.type)}</span></span><span class="t">${s.imgCount} 張截圖</span></a>`).join('')}</div>`;
}

/* ---------- 規格頁（閱讀） ---------- */
function shareUrl(id) {
  const base = S.edit && S.meta.pagesUrl ? S.meta.pagesUrl.replace(/\/?$/, '/') : location.href.split('#')[0];
  return base + '#/spec/' + id;
}
/* 手動關聯：自己指定「這兩份其實是同一個東西」，雙向；在網頁最底下（自動推薦之前） */
function relatedHTML(spec) {
  const rel = (spec.related || []).map(id => S.index.find(x => x.id === id)).filter(Boolean);
  if (!rel.length && !S.edit) return '';
  const card = x => S.edit
    ? `<div class="relcard">${cardHTML(x)}<button class="relx" data-id="${x.id}" title="取消關聯">×</button></div>`
    : cardHTML(x);
  const brands = S.meta.brands.filter(b => S.index.some(x => x.brand === b && x.id !== spec.id));
  const picker = S.edit ? `
    <div class="relpick">
      <span class="label">＋ 關聯到</span>
      <select id="relBrand"><option value="">平台</option>${brands.map(b => `<option ${b === spec.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
      <span class="sep">›</span><select id="relType" disabled><option value="">類別</option></select>
      <span class="sep">›</span><select id="relSpec" disabled><option value="">規格名稱</option></select>
      <button class="btn primary small" id="relAdd" disabled>關聯</button>
    </div>` : '';
  return `<section class="similar related"><h2>手動關聯的規格${rel.length ? `<span class="cnt">${rel.length}</span>` : ''}</h2>
    ${rel.length ? `<div class="cards">${rel.map(card).join('')}</div>` : '<div class="relempty">還沒有關聯。換皮、改名或同一個東西，可以在這裡手動連起來，兩邊頁面都會顯示。</div>'}
    ${picker}</section>`;
}
function bindRelated(spec) {
  if (!S.edit) return;
  const relate = async (other, on) => {
    const r = await fetch('api/relate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a: spec.id, b: other, on }) });
    if (!r.ok) return toast('關聯失敗');
    pollPush(); toast(on ? '已關聯，兩邊頁面都會顯示' : '已取消關聯');
    viewSpec(spec.id, true);
  };
  $$('.relx').forEach(b => b.onclick = async e => {
    e.preventDefault();
    const x = S.index.find(i => i.id === b.dataset.id);
    if (await ask(`兩邊頁面都會拿掉這個關聯，規格本身不會刪。`, { title: `取消和「${x ? x.brand + '｜' + x.name : ''}」的關聯？`, okText: '取消關聯', cancelText: '保留' })) relate(b.dataset.id, false);
  });
  const rb = $('#relBrand'), rt = $('#relType'), rs = $('#relSpec'), add = $('#relAdd');
  const taken = new Set([spec.id, ...(spec.related || [])]);
  const pool = () => S.index.filter(x => x.brand === rb.value && !taken.has(x.id));
  const fillTypes = () => {
    const list = pool(), types = new Set(list.map(x => x.type || '（未分類）'));
    const groups = S.meta.types.map(g => [g.group, g.items.filter(t => types.has(t))]).filter(([, it]) => it.length);
    const loose = [...types].filter(t => !S.meta.types.some(g => g.items.includes(t)));
    if (loose.length) groups.push(['其他', loose]);
    const cnt = t => list.filter(x => (x.type || '（未分類）') === t).length;
    rt.innerHTML = `<option value="">類別</option>` + groups.map(([g, it]) =>
      `<optgroup label="${esc(g)}">${it.map(t => `<option value="${esc(t)}" ${t === spec.type ? 'selected' : ''}>${esc(t)}（${cnt(t)}）</option>`).join('')}</optgroup>`).join('');
    rt.disabled = !rb.value || !groups.length;
    if (rb.value && !groups.length) rt.innerHTML = '<option value="">這個平台沒有可關聯的規格</option>';
    fillSpecs();
  };
  const fillSpecs = () => {
    const list = pool().filter(x => (x.type || '（未分類）') === rt.value).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    rs.innerHTML = `<option value="">規格名稱</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}${x.imgCount ? '' : '（無截圖）'}</option>`).join('');
    rs.disabled = !rt.value; add.disabled = true;
  };
  rb.onchange = fillTypes; rt.onchange = fillSpecs;
  rs.onchange = () => { add.disabled = !rs.value; };
  add.onclick = () => rs.value && relate(rs.value, true);
  fillTypes();
}
function similarHTML(spec) {
  const others = S.index.filter(x => x.id !== spec.id && !(spec.related || []).includes(x.id));
  const score = x => (x.type && x.type === spec.type ? 3 : 0) + (x.tags || []).filter(t => (spec.tags || []).includes(t)).length;
  const pick = list => list.map(x => [x, score(x)]).filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (b[0].imgCount - a[0].imgCount)).slice(0, 12).map(([x]) => x);
  const otherBrand = pick(others.filter(x => x.brand !== spec.brand));
  const sameBrand = pick(others.filter(x => x.brand === spec.brand));
  let h = '';
  if (otherBrand.length) h += `<section class="similar"><h2>其他平台的相似功能</h2><div class="cards">${otherBrand.map(cardHTML).join('')}</div></section>`;
  if (sameBrand.length) h += `<section class="similar"><h2>${esc(spec.brand)} 的同類規格（查換皮）</h2><div class="cards">${sameBrand.map(cardHTML).join('')}</div></section>`;
  return h;
}
function blockView(b) {
  if (b.t === 'pair') {
    return `<div class="block pair"><div class="pairgrid">
      <div class="imgbox">${b.img ? `<img loading="lazy" src="${esc(b.img)}" alt="">` : ''}</div>
      <div class="md">${md(b.side)}</div></div>
      ${b.below && b.below.trim() ? `<div class="below md">${md(b.below)}</div>` : ''}</div>`;
  }
  return `<div class="block md">${md(b.md)}</div>`;
}
async function viewSpec(id) {
  const s = await getJSON('specs/' + id + '.json', null);
  if (!s) { app.innerHTML = '<div class="notice">找不到這份規格</div>'; return; }
  document.title = `${s.brand}｜${s.name}`;
  app.innerHTML = `<div class="spec">
    <div class="crumbs"><a href="#/">覆蓋率矩陣</a> › ${s.type ? `<a href="#/type/${encodeURIComponent(s.type)}">${esc(s.type)}</a>` : '未分類'}</div>
    <div class="spec-head">
      <div class="row1">
        <div class="title">
          <div class="brandline"><span>${esc(s.brand)}</span>${groupOf(s.type) ? `<span class="grouptag">${esc(groupOf(s.type))}</span>` : ''}${s.type ? `<a class="grouptag alt" href="#/type/${encodeURIComponent(s.type)}">${esc(s.type)}</a>` : ''}</div>
          <h1>${esc(s.name)}</h1></div>
        <div class="actions">
          <button class="btn" id="copyLink">複製連結</button>
          ${S.edit ? `<a class="btn primary" href="#/edit/${s.id}">編輯</a>` : ''}
        </div>
      </div>
      <div class="meta">
        ${s.date ? `<span>截圖日期 ${esc(s.date)}</span>` : ''}
        ${s.updated ? `<span>最後更新 ${esc(s.updated)}</span>` : ''}
        <span>${(s.blocks || []).filter(b => b.img).length} 張截圖</span>
      </div>
      ${s.summary ? `<div class="summary">${esc(s.summary)}</div>` : ''}
    </div>
    <div class="blocks">${(s.blocks || []).map(blockView).join('') || '<div class="notice">這份規格還沒有內容</div>'}</div>
    ${relatedHTML(s)}
    ${similarHTML(s)}
  </div>`;
  bindRelated(s);
  $('#copyLink').onclick = () => {
    const url = shareUrl(s.id);
    navigator.clipboard.writeText(url).then(() =>
      toast(S.edit && !S.meta.pagesUrl ? '尚未設定 GitHub Pages 網址，先複製本機連結' : '已複製連結'));
  };
}

/* ---------- 編輯 ---------- */
async function startEdit(id) {
  const s = await getJSON('specs/' + id + '.json', null);
  if (!s) { app.innerHTML = '<div class="notice">找不到這份規格</div>'; return; }
  S.draft = structuredClone(s); S.isNew = false; S.editGroup = groupOf(s.type);
  S.pending = {}; S.active = -1; S.replaceIdx = -1; S.dirty = false;
  renderEditor();
}
function startNew({ brand = '', type = '' } = {}) {
  S.draft = { id: newId(), brand, name: '', type, tags: [], summary: '', date: today(), blocks: [] };
  S.isNew = true; S.editGroup = groupOf(type); S.pending = {}; S.active = -1; S.replaceIdx = -1; S.dirty = false;
  renderEditor();
  if (brand) $('#fName').focus();  // 平台與類別已由格子帶入，直接打名稱
}
const markDirty = () => { S.dirty = true; const h = $('.savebar .hint'); if (h) h.textContent = '有未上傳的修改'; };

function imgSrc(img) { return img.startsWith('pending:') ? S.pending[img.slice(8)].url : img; }

function mdField(i, f, placeholder) {
  const v = S.draft.blocks[i][f] || '';
  return `<div class="mdedit md" data-i="${i}" data-f="${f}">${md(v) || `<span class="empty">${esc(placeholder)}</span>`}</div>`;
}
function blockEdit(b, i) {
  const tools = `<div class="blk-tools">
    <button class="btn small" data-act="up" data-i="${i}" title="上移">↑</button>
    <button class="btn small" data-act="down" data-i="${i}" title="下移">↓</button>
    <button class="btn small danger" data-act="del" data-i="${i}" title="刪除區塊">✕</button></div>`;
  const cls = 'block ' + (b.t === 'pair' ? 'pair' : 'md') + (i === S.active ? ' active' : '');
  if (b.t === 'pair') {
    const left = b.img
      ? `<div class="imgbox"><img src="${esc(imgSrc(b.img))}" alt=""></div>
         <div style="margin-top:6px"><button class="btn small" data-act="replace" data-i="${i}">${S.replaceIdx === i ? '請按 Ctrl+V 貼上新圖…' : '換圖'}</button></div>`
      : `<div class="paste-target" data-act="focus" data-i="${i}">點一下這裡，再按 Ctrl+V 貼上截圖<br>（也可以把圖片拖進來）</div>`;
    return `<div class="${cls}" data-i="${i}"><span class="blk-kind">圖文區塊</span>${tools}
      <div class="pairgrid"><div>${left}</div><div>${mdField(i, 'side', '右側說明：點這裡輸入（支援 Markdown）')}</div></div>
      <div class="below">${mdField(i, 'below', '下方補充：點這裡輸入（選填）')}</div></div>`;
  }
  return `<div class="${cls}" data-i="${i}"><span class="blk-kind">文字區塊</span>${tools}${mdField(i, 'md', '點這裡輸入 Markdown')}</div>`;
}
function renderEditor() {
  const d = S.draft;
  document.body.classList.add('editing');
  document.title = (S.isNew ? '新增規格' : '編輯：' + d.name) + '｜慶宜的競品規格庫';
  app.innerHTML = `<div class="spec">
    <div class="crumbs"><a href="#/">覆蓋率矩陣</a> › ${S.isNew ? '新增規格' : '編輯規格'}</div>
    <div class="spec-head">
      <div class="form">
        <label>競品</label>
        <div class="inline"><select id="fBrand"><option value="">— 選擇平台 —</option>
          ${brandOrder().map(b => `<option ${b === d.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}
          <option value="__add">＋ 新增平台…</option></select></div>
        <label>大類</label>
        <div class="inline"><select id="fGroup"><option value="">— 選大類 —</option>
          ${S.meta.types.map(g => `<option ${g.group === S.editGroup ? 'selected' : ''}>${esc(g.group)}</option>`).join('')}
          <option value="__add">＋ 新增大類…</option></select></div>
        <label>子類別</label>
        <div class="inline"><select id="fType" ${S.editGroup ? '' : 'disabled'}><option value="">${S.editGroup ? '— 選子類別 —' : '先選大類'}</option>
          ${(S.meta.types.find(g => g.group === S.editGroup) || { items: [] }).items.map(t => `<option ${t === d.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          ${S.editGroup ? '<option value="__add">＋ 新增子類別…</option>' : ''}</select></div>
        <label>規格名稱</label><input type="text" id="fName" value="${esc(d.name)}" placeholder="例如：幸運扭蛋" list="nameList">
        <label>簡介</label><textarea id="fSummary" rows="2" placeholder="一兩句話：玩法、門檻、獎勵（會顯示在卡片和相似功能索引）">${esc(d.summary)}</textarea>
        <label>截圖日期</label><input type="date" id="fDate" value="${esc(d.date)}" style="width:180px">
      </div>
      <datalist id="nameList">${[...new Set(S.index.map(s => s.name))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    </div>
    <div class="blocks">${d.blocks.map(blockEdit).join('')}
      <div class="addbar">
        <button class="btn" data-add="pair">＋ 圖文區塊</button>
        <button class="btn" data-add="md">＋ 文字區塊</button>
        <button class="btn" data-add="diff">＋ 差分分隔線</button>
        <span>　在頁面任何地方按 Ctrl+V 貼圖，會自動新增一個圖文區塊</span>
      </div>
    </div>
  </div>
  <div class="savebar">
    <span class="hint">${S.dirty ? '有未上傳的修改' : '修改後按「確認上傳」才會存檔'}</span>
    ${S.isNew ? '' : '<button class="btn danger" id="delSpec">刪除這份規格</button>'}
    <button class="btn" id="cancel">取消</button>
    <button class="btn primary" id="save">確認上傳</button>
  </div>`;
  bindEditor();
}
function bindEditor() {
  const d = S.draft;
  $('#fName').oninput = e => { d.name = e.target.value; markDirty(); };
  $('#fSummary').oninput = e => { d.summary = e.target.value; markDirty(); };
  $('#fDate').oninput = e => { d.date = e.target.value; markDirty(); };
  $('#fName').onchange = () => {
    // 選到既有名稱時，帶入功能類型與標籤
    const hit = S.index.find(s => s.name === d.name && s.id !== d.id);
    if (hit && !d.type) { d.type = hit.type; S.editGroup = groupOf(hit.type); d.tags = [...new Set([...d.tags, ...(hit.tags || [])])]; renderEditor(); }
  };
  $('#fBrand').onchange = async e => {
    if (e.target.value === '__add') {
      const n = (await askText('會加在競品順序的最後面。', '', { title: '新增平台', okText: '新增', placeholder: '平台名稱' })) || '';
      if (n) {
        let ok = true;
        if (!S.meta.brands.includes(n)) { S.meta.brands.push(n); ok = await saveMeta(); }
        if (ok) d.brand = n;
      }
      markDirty(); return renderEditor();
    }
    d.brand = e.target.value; markDirty();
  };
  $('#fGroup').onchange = async e => {
    let g = e.target.value;
    if (g === '__add') g = await addGroup();
    if (g !== S.editGroup) { S.editGroup = g; if (groupOf(d.type) !== g) d.type = ''; markDirty(); }
    renderEditor();
  };
  $('#fType').onchange = async e => {
    if (e.target.value === '__add') {
      const n = await addType(S.editGroup);
      if (n) { d.type = n; S.editGroup = groupOf(n) || S.editGroup; }
      markDirty(); return renderEditor();
    }
    d.type = e.target.value; markDirty();
  };
  $$('.block[data-i]').forEach(el => el.addEventListener('mousedown', () => setActive(+el.dataset.i)));
  $$('[data-act]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const i = +b.dataset.i, act = b.dataset.act, bl = d.blocks;
    if (act === 'up' && i > 0) { [bl[i - 1], bl[i]] = [bl[i], bl[i - 1]]; S.active = i - 1; }
    else if (act === 'down' && i < bl.length - 1) { [bl[i + 1], bl[i]] = [bl[i], bl[i + 1]]; S.active = i + 1; }
    else if (act === 'del') {
      ask('區塊裡的截圖和文字會一起移除（按「確認上傳」前都還能按取消復原）。', { title: '刪除這個區塊？', okText: '刪除', danger: true })
        .then(ok => { if (ok) { bl.splice(i, 1); S.active = -1; markDirty(); renderEditor(); } });
      return;
    }
    else if (act === 'replace') { S.replaceIdx = S.replaceIdx === i ? -1 : i; S.active = i; return renderEditor(); }
    else if (act === 'focus') { setActive(i); toast('現在按 Ctrl+V 貼上截圖'); return; }
    else return;
    markDirty(); renderEditor();
  });
  $$('[data-add]').forEach(b => b.onclick = () => {
    const k = b.dataset.add;
    const blk = k === 'pair' ? { t: 'pair', img: '', side: '', below: '' }
      : k === 'diff' ? { t: 'md', md: `---\n### 差分（${today()}）\n- ` }
      : { t: 'md', md: '' };
    d.blocks.push(blk); S.active = d.blocks.length - 1; markDirty(); renderEditor();
    if (blk.t === 'md') openMd($(`.mdedit[data-i="${S.active}"]`));
    $(`.block[data-i="${S.active}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  $$('.mdedit').forEach(el => el.onclick = () => openMd(el));
  $$('.imgbox img').forEach(img => img.onclick = () => openLightbox(img.src));
  $('#save').onclick = save;
  $('#cancel').onclick = async () => {
    if (S.dirty && !await ask('這次的修改都不會存檔。', { title: '放棄修改？', okText: '放棄修改', cancelText: '繼續編輯', danger: true })) return;
    S.dirty = false; S.skipHash = true;
    location.hash = S.isNew ? '#/' : '#/spec/' + d.id; S.lastHash = location.hash; route();
  };
  const del = $('#delSpec');
  if (del) del.onclick = async () => {
    if (!await ask('這份規格和它所有的截圖都會刪除，公開頁也會一起消失。', { title: `刪除「${d.brand}｜${d.name}」？`, okText: '刪除規格', danger: true })) return;
    const r = await fetch('api/delete?spec=' + d.id, { method: 'POST' });
    if (!r.ok) return toast('刪除失敗');
    S.dirty = false; await loadIndex(); pollPush(); location.hash = '#/';
  };
}
function setActive(i) {
  S.active = i;
  $$('.block[data-i]').forEach(el => el.classList.toggle('active', +el.dataset.i === i));
}
function openMd(el) {
  if (!el || el.tagName === 'TEXTAREA') return;
  const i = +el.dataset.i, f = el.dataset.f;
  const ta = document.createElement('textarea');
  ta.className = 'mdarea'; ta.value = S.draft.blocks[i][f] || '';
  ta.dataset.i = i; ta.dataset.f = f;
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.max(80, ta.scrollHeight + 4) + 'px'; };
  ta.oninput = () => { S.draft.blocks[i][f] = ta.value; markDirty(); grow(); };
  ta.onblur = () => {
    const div = document.createElement('div');
    div.className = 'mdedit md'; div.dataset.i = i; div.dataset.f = f;
    const ph = f === 'side' ? '右側說明：點這裡輸入（支援 Markdown）' : f === 'below' ? '下方補充：點這裡輸入（選填）' : '點這裡輸入 Markdown';
    div.innerHTML = md(ta.value) || `<span class="empty">${ph}</span>`;
    div.onclick = () => openMd(div);
    ta.replaceWith(div);
  };
  el.replaceWith(ta); setActive(i); grow(); ta.focus();
}

/* 貼圖 / 拖曳 */
async function toWebp(blob) {
  const bmp = await createImageBitmap(blob);
  const max = 2400, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b || blob), 'image/webp', 0.86));
}
async function addImage(file) {
  const blob = await toWebp(file);
  const key = Math.random().toString(36).slice(2, 10);
  S.pending[key] = { blob, url: URL.createObjectURL(blob) };
  const ref = 'pending:' + key, bl = S.draft.blocks;
  if (S.replaceIdx >= 0 && bl[S.replaceIdx]) { bl[S.replaceIdx].img = ref; S.active = S.replaceIdx; S.replaceIdx = -1; }
  else if (bl[S.active] && bl[S.active].t === 'pair' && !bl[S.active].img) { bl[S.active].img = ref; }
  else {
    const at = S.active >= 0 ? S.active + 1 : bl.length;
    bl.splice(at, 0, { t: 'pair', img: ref, side: '', below: '' }); S.active = at;
  }
  markDirty(); renderEditor();
  $(`.block[data-i="${S.active}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
document.addEventListener('paste', e => {
  if (!S.draft || !document.body.classList.contains('editing')) return;
  const files = [...(e.clipboardData?.items || [])].filter(it => it.type.startsWith('image/')).map(it => it.getAsFile()).filter(Boolean);
  if (!files.length) return;
  e.preventDefault();
  files.reduce((p, f) => p.then(() => addImage(f)), Promise.resolve());
});
document.addEventListener('dragover', e => { if (document.body.classList.contains('editing')) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (!document.body.classList.contains('editing')) return;
  e.preventDefault();
  const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
  files.reduce((p, f) => p.then(() => addImage(f)), Promise.resolve());
});

async function saveMeta() {
  const r = await fetch('api/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S.meta) });
  if (r.status === 409) {
    // 這個頁面拿到的清單是舊的：改用伺服器上的最新版，請使用者重做一次
    S.meta = (await r.json()).meta;
    await dialog('平台／分類清單在別的頁面改過了，這個頁面拿到的是舊版。剛才的修改沒有存，已經換成最新的清單，請再做一次。',
      { title: '清單已更新', okText: '知道了', cancelText: null });
    if (S.draft && document.body.classList.contains('editing')) renderEditor(); else route();  // 編輯中不重載，保住草稿
    return false;
  }
  if (!r.ok) { toast('平台／類型清單存檔失敗'); return false; }
  S.meta.rev = (await r.json()).rev;
  return true;
}
async function save() {
  const d = S.draft;
  if (!d.brand) return toast('請先選競品');
  if (!d.name.trim()) return toast('請填規格名稱');
  const btn = $('#save'); btn.disabled = true; btn.textContent = '上傳中…';
  try {
    for (const b of d.blocks) {
      if (b.img && b.img.startsWith('pending:')) {
        const key = b.img.slice(8);
        const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + '.webp';
        const r = await fetch(`api/image?spec=${d.id}&name=${name}`, { method: 'POST', body: S.pending[key].blob });
        if (!r.ok) throw new Error('圖片上傳失敗');
        b.img = (await r.json()).path;
      }
    }
    d.name = d.name.trim();
    const r = await fetch('api/spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    if (!r.ok) throw new Error('存檔失敗');
    S.dirty = false; S.pending = {};
    await loadIndex(); pollPush();
    toast('已存檔，正在上傳到 GitHub…');
    location.hash = '#/spec/' + d.id;
  } catch (err) {
    toast(err.message || '存檔失敗', 4000);
    btn.disabled = false; btn.textContent = '確認上傳';
  }
}

/* 上傳狀態 */
function pollPush() {
  const el = $('#pushStatus'); const started = Date.now() / 1000;
  clearInterval(pollPush.t);
  el.className = 'push'; el.textContent = '上傳中…';
  pollPush.t = setInterval(async () => {
    const st = await getJSON('api/push-status', null);
    if (!st || st.status === 'pushing' || st.time < started) return;
    clearInterval(pollPush.t);
    el.className = 'push ' + st.status; el.textContent = st.message;
    el.title = st.message;
  }, 1500);
}

/* 燈箱 */
/* 燈箱：左右鍵／按鈕切換同頁圖片，頭尾循環 */
const LB = { list: [], i: 0 };
function showLightbox() {
  const lb = $('#lightbox');
  $('img', lb).src = LB.list[LB.i];
  $('.lb-count', lb).textContent = LB.list.length > 1 ? `${LB.i + 1} / ${LB.list.length}` : '';
  $$('.lb-nav', lb).forEach(b => { b.hidden = LB.list.length < 2; });
}
function openLightbox(src) {
  LB.list = $$('.blocks .imgbox img').map(im => im.src);
  LB.i = Math.max(0, LB.list.indexOf(src));
  if (!LB.list.length) LB.list = [src];
  showLightbox(); $('#lightbox').hidden = false;
}
function stepLightbox(d) {
  if (LB.list.length < 2) return;
  LB.i = (LB.i + d + LB.list.length) % LB.list.length;
  showLightbox();
}
$('#lightbox').onclick = e => {
  const nav = e.target.closest('.lb-nav');
  if (nav) { stepLightbox(+nav.dataset.d); return; }
  $('#lightbox').hidden = true;
};
document.addEventListener('keydown', e => {
  if ($('#lightbox').hidden) return;
  if (e.key === 'Escape') $('#lightbox').hidden = true;
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
});
app.addEventListener('click', e => {
  const img = e.target.closest('.blocks .imgbox img');
  if (img && !document.body.classList.contains('editing')) openLightbox(img.src);
});

/* 搜尋 */
$('#search').addEventListener('input', e => {
  S.q = e.target.value.trim();
  const p = location.hash.slice(2).split('/')[0];
  if (['', 'type', 'recent'].includes(p)) route();
  else if (!S.dirty) location.hash = '#/';
});

/* 啟動 */
async function loadIndex() { S.index = await getJSON('data/index.json', []); }
(async function init() {
  const [meta, ping] = await Promise.all([getJSON('data/meta.json', null), getJSON('api/ping', null)]);
  if (meta) S.meta = meta;
  S.edit = !!(ping && ping.edit);
  await loadIndex();
  const badge = $('#modeBadge');
  badge.textContent = S.edit ? '本機編輯模式' : '唯讀';
  badge.classList.toggle('edit', S.edit);
  $('#newSpec').hidden = !S.edit;
  $('#navSettings').hidden = !S.edit;
  $('#slotNav').hidden = !S.edit;
  $('#newSpec').onclick = () => { location.hash = '#/new'; };
  route();
})();
