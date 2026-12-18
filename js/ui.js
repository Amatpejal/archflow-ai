// Reusable UI building blocks.
import { h } from './util.js';

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  book: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M4 16a4 4 0 0 1 4-4h12"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  logo: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a3 3 0 0 1 3 3V14"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>'
};
export const icon = n => h('span', { class: 'icon', html: `<svg viewBox="0 0 24 24" class="ic">${ICONS[n] || ''}</svg>` });

export const badge = (t, cls = '') => h('span', { class: 'badge ' + cls }, t);
export function srcBadge(i) {
  if (i.status === 'rejected') return badge('Rejected', 'bad');
  if (!i.src || i.src === 'user') return badge('Confirmed', 'ok');
  const n = { ai: 'AI', offline: 'Auto', repo: 'Repository', kb: 'Knowledge base' }[i.src] || i.src;
  return i.status === 'proposed' ? badge(n + ' · proposed', 'warn') : badge(n + ' · accepted', 'info');
}
export function reviewBtns(i, save, rerender) {
  const set = s => () => { i.status = s; save(); rerender(); };
  if (i.status === 'proposed') return [h('button', { class: 'btn sm ok', onclick: set('confirmed') }, '✓ Accept'), h('button', { class: 'btn sm', onclick: set('rejected') }, '✕ Reject')];
  if (i.status === 'rejected') return h('button', { class: 'btn sm', onclick: set('confirmed') }, 'Restore');
  return null;
}
export const field = (label, input, hint) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, label), input, hint ? h('small', { class: 'hint' }, hint) : null);

export function inp(obj, key, save, { type = 'text', area = false, rows = 3, ph = '', list = null } = {}) {
  const el = h(area ? 'textarea' : 'input', { class: 'in', placeholder: ph, rows: area ? rows : null, type: area ? null : type, list, value: obj[key] ?? '' });
  el.addEventListener('input', () => { obj[key] = el.value; save(); });
  return el;
}
export function sel(obj, key, opts, save, onchange) {
  const el = h('select', { class: 'in' }, opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v }, l); }));
  el.value = obj[key] ?? '';
  el.addEventListener('change', () => { obj[key] = el.value; save(); onchange && onchange(el.value); });
  return el;
}
export function chk(obj, key, label, save, onchange) {
  const el = h('input', { type: 'checkbox', checked: !!obj[key] });
  el.addEventListener('change', () => { obj[key] = el.checked; save(); onchange && onchange(el.checked); });
  return h('label', { class: 'chk' }, el, h('span', {}, label));
}
export const card = (title, actions, ...kids) => h('section', { class: 'card' }, (title || actions) ? h('div', { class: 'card-h' }, h('h3', {}, title), h('div', { class: 'row' }, actions)) : null, ...kids);
export const empty = t => h('div', { class: 'empty' }, t);
export const datalist = (id, values) => h('datalist', { id }, values.map(v => h('option', { value: v })));
