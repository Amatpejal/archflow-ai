// Shared helpers: DOM builder, dialogs, toasts, formatting.
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function add(el, k) {
  if (k == null || k === false) return;
  if (Array.isArray(k)) return k.forEach(x => add(el, x));
  el.append(k.nodeType ? k : document.createTextNode(String(k)));
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  const late = {};
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') late[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  for (const k in late) el[k] = late[k];
  return el;
}

// Application-level hooks (set by app.js)
export const app = { rerender() {}, route: { name: 'dashboard', params: {} }, installEvt: null };

export const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export function toast(msg, kind = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + kind }, msg);
  box.append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 8000 : 3200);
}

export function modal({ title, body, actions = [], wide = false }) {
  const close = () => { ov.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  const ov = h('div', { class: 'ov', onmousedown: e => { if (e.target === ov) close(); } },
    h('div', { class: 'dlg' + (wide ? ' wide' : ''), role: 'dialog', 'aria-label': title },
      h('div', { class: 'dlg-h' }, h('h3', {}, title), h('button', { class: 'btn ghost sm', onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'dlg-b' }, body),
      actions.length ? h('div', { class: 'dlg-f' }, actions.map(a => h('button', {
        class: 'btn ' + (a.cls || ''),
        onclick: async () => { const r = a.fn ? await a.fn(close) : undefined; if (a.close !== false && r !== false) close(); }
      }, a.label))) : null));
  document.body.append(ov);
  document.addEventListener('keydown', key);
  return { close, el: ov };
}

export const confirmDlg = (msg, ok = 'Confirm', cls = 'danger') => new Promise(res => {
  let done = false;
  const m = modal({
    title: 'Please confirm', body: h('p', {}, msg),
    actions: [{ label: 'Cancel', fn: () => { done = true; res(false); } }, { label: ok, cls, fn: () => { done = true; res(true); } }]
  });
  const obs = new MutationObserver(() => { if (!document.body.contains(m.el) && !done) { done = true; res(false); obs.disconnect(); } });
  obs.observe(document.body, { childList: true });
});

export function download(name, data, type = 'application/octet-stream') {
  const b = data instanceof Blob ? data : new Blob([data], { type });
  const a = h('a', { href: URL.createObjectURL(b), download: name });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

export const fmt = {
  date: ts => ts ? new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '–',
  today: () => new Date().toISOString().slice(0, 10),
  size: b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB'
};
export const slug = s => String(s || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'untitled';

export async function busy(btn, fn, label = 'Working…') {
  const t = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  try { return await fn(); }
  catch (e) { console.error(e); toast(e.message || String(e), 'err'); }
  finally { btn.disabled = false; btn.textContent = t; }
}

export const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches);
};
