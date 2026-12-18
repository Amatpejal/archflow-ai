import { h, uid, toast, confirmDlg } from '../util.js';
import { cache, put, del, saveSoon } from '../db.js';
import { card, field, inp, sel, badge, empty } from '../ui.js';
import { norm } from '../model.js';

export const KB_TYPES = [['pattern', 'Approved pattern'], ['decision', 'Architecture decision'], ['design', 'Previous solution design'], ['standard', 'Standard / guideline'], ['note', 'Note']];
export const SEED = [
  { type: 'pattern', title: 'Idempotent REST integration with retry', tags: 'integration, reliability, api', content: 'Context: synchronous system-to-system calls that may time out.\nPattern: client sends an idempotency key; server stores the key with the result; client retries with exponential back-off and jitter (max 3), then routes to a dead-letter queue / alert. Define timeouts at both ends.\nUse when: payments, order creation, charge posting.' },
  { type: 'pattern', title: 'Event-driven integration via message broker', tags: 'integration, async, kafka, queue', content: 'Publish domain events to a broker; consumers process asynchronously and idempotently. Provide schema versioning, ordering key per entity, dead-letter topic and replay procedure.\nUse when: decoupling channels from core systems; fan-out notifications; high peak load.' },
  { type: 'pattern', title: 'Batch file interface (SFTP)', tags: 'integration, batch, sftp', content: 'Agree file format, naming, control totals (record count + hash), cut-off schedule, encryption (PGP) and archive policy. Reject-file and re-run procedure documented. Monitor for missing/late files.' },
  { type: 'pattern', title: 'Data migration with parallel run and rollback', tags: 'migration, cutover', content: 'Extract → transform → load with reconciliation reports at each stage; dry runs on production-like data; defined cut-over window; rollback criteria and procedure agreed before go-live; post-migration validation sign-off.' },
  { type: 'standard', title: 'HLD quality checklist', tags: 'hld, quality', content: 'Requirements traceable to design; every integration has protocol, data and error handling; security & performance sections evidenced; risks have mitigations; assumptions validated; diagrams match text; decisions record rationale and alternatives.' }
];

export default function kb() {
  const st = { q: '', type: '', sel: null };
  const wrap = h('div');
  const rank = k => { if (!st.q) return 1; const q = norm(st.q).split(' ').filter(Boolean), t = norm(k.title + ' ' + k.tags + ' ' + k.content); let s = 0; for (const w of q) if (t.includes(w)) s += norm(k.title).includes(w) ? 3 : 1; return s; };
  async function seed() { for (const k of SEED) await put('knowledge', { id: uid('k_'), ...k }); toast('Starter patterns added', 'ok'); draw(); }
  function draw() {
    const items = cache.knowledge.filter(k => (!st.type || k.type === st.type) && rank(k) > 0).sort((a, b) => rank(b) - rank(a) || b.updatedAt - a.updatedAt);
    const cur = cache.knowledge.find(k => k.id === st.sel);
    const left = h('div', {},
      h('input', { class: 'in', style: { marginBottom: '8px' }, placeholder: 'Search knowledge base…', value: st.q, oninput: e => { st.q = e.target.value; const pos = e.target.selectionStart; draw(); const i = wrap.querySelector('input.in'); i.focus(); i.setSelectionRange(pos, pos); } }),
      h('div', { class: 'row', style: { marginBottom: '8px' } }, sel(st, 'type', [['', 'All types'], ...KB_TYPES], () => {}, draw), h('button', { class: 'btn primary sm', onclick: async () => { const k = { id: uid('k_'), type: 'pattern', title: 'New item', tags: '', content: '' }; await put('knowledge', k); st.sel = k.id; draw(); } }, '+ New')),
      h('div', { class: 'list' }, items.length ? items.map(k => h('a', { href: '#', class: k.id === st.sel ? 'on' : '', onclick: e => { e.preventDefault(); st.sel = k.id; draw(); } }, h('b', {}, k.title), h('br'), h('small', {}, (KB_TYPES.find(t => t[0] === k.type) || [])[1] + (k.tags ? ' · ' + k.tags : '')))) : [empty('Nothing found')]),
      !cache.knowledge.length ? h('button', { class: 'btn', style: { marginTop: '8px' }, onclick: seed }, 'Add starter patterns') : null);
    let right;
    if (cur) {
      const save = () => saveSoon('knowledge', cur);
      right = card('Knowledge item', [h('button', { class: 'btn sm', onclick: () => { navigator.clipboard?.writeText(`${cur.title}\n\n${cur.content}`); toast('Copied', 'ok'); } }, 'Copy'), h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmDlg('Delete this item?', 'Delete')) { await del('knowledge', cur.id); st.sel = null; draw(); } } }, 'Delete')],
        h('div', { class: 'grid c2' }, field('Title', inp(cur, 'title', save)), field('Type', sel(cur, 'type', KB_TYPES, save))), h('div', { style: { margin: '10px 0' } }, field('Tags', inp(cur, 'tags', save, { ph: 'comma separated' }))),
        field('Content', inp(cur, 'content', save, { area: true, rows: 14 })));
    } else right = empty('Store approved patterns, past designs and decisions here. Use “Save design to Knowledge Base” in a project’s overview to reuse a finished solution.');
    wrap.replaceChildren(h('div', { class: 'split' }, h('div', { class: 'card' }, left), right));
  }
  draw();
  return wrap;
}
