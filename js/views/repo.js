import { h, uid, toast, download, confirmDlg, app } from '../util.js';
import { cache, put, del, saveSoon } from '../db.js';
import { card, field, inp, sel, badge, empty, datalist } from '../ui.js';
import { newSystem, REPO_TYPES, PROTOCOLS, csv, ensure } from '../model.js';

export default function repo({ id }) {
  const wrap = h('div');
  const st = { q: '', sel: id || null };
  const systems = () => cache.systems.slice().sort((a, b) => a.name.localeCompare(b.name));

  async function importCsv(file) {
    const rows = (await file.text()).split(/\r?\n/).filter(Boolean).map(l => l.split(',').map(x => x.trim().replace(/^"|"$/g, '')));
    const head = rows.shift().map(x => x.toLowerCase()); let n = 0;
    for (const r of rows) { const o = Object.fromEntries(head.map((k, i) => [k, r[i]])); if (!o.name) continue; await put('systems', newSystem({ name: o.name, type: REPO_TYPES.includes(o.type) ? o.type : 'Core System', description: o.description || '', responsibilities: (o.responsibilities || '').replace(/;/g, '\n'), technology: o.technology || '', owner: o.owner || '', keywords: o.keywords || '' })); n++; }
    toast(`${n} system(s) imported`, 'ok'); draw();
  }
  const fileIn = h('input', { type: 'file', accept: '.csv', hidden: true, onchange: e => importCsv(e.target.files[0]) });

  function draw() {
    const items = systems().filter(s => !st.q || (s.name + s.description + s.keywords + s.technology).toLowerCase().includes(st.q.toLowerCase()));
    const cur = cache.systems.find(s => s.id === st.sel);
    const left = h('div', {},
      h('div', { class: 'row', style: { marginBottom: '8px' } }, h('input', { class: 'in', placeholder: 'Search systems…', value: st.q, oninput: e => { st.q = e.target.value; const pos = e.target.selectionStart; draw(); const i = wrap.querySelector('input.in'); i.focus(); i.setSelectionRange(pos, pos); } })),
      h('div', { class: 'row', style: { marginBottom: '8px' } }, h('button', { class: 'btn primary sm', onclick: async () => { const s = newSystem({ name: 'New system' }); await put('systems', s); st.sel = s.id; draw(); } }, '+ New system'),
        h('button', { class: 'btn sm', onclick: () => fileIn.click() }, 'Import CSV'), fileIn,
        h('button', { class: 'btn sm', onclick: () => download('systems-template.csv', 'name,type,description,responsibilities,technology,owner,keywords\n"Billing Engine","Core System","Rates and bills usage","Calculate charges;Issue invoices","Java","Billing team","billing, invoice"\n', 'text/csv') }, 'CSV template')),
      h('div', { class: 'list' }, items.length ? items.map(s => h('a', { href: '#', class: s.id === st.sel ? 'on' : '', onclick: e => { e.preventDefault(); st.sel = s.id; draw(); } }, h('b', {}, s.name || '(unnamed)'), h('br'), h('small', {}, s.type + (s.technology ? ' · ' + s.technology : '')))) : [empty('No systems yet')]));
    const right = cur ? editor(cur) : empty('Select or create a system. The repository is reused across all projects and feeds solution design, diagrams and the HLD “Current architecture”.');
    wrap.replaceChildren(h('div', { class: 'split' }, h('div', { class: 'card' }, left), right));
  }

  function editor(s) {
    const save = () => saveSoon('systems', s);
    const others = cache.systems.filter(x => x.id !== s.id);
    const ints = h('div');
    const drawInts = () => ints.replaceChildren(...(s.integrations.length ? s.integrations.map(i => h('div', { class: 'item' }, h('div', { class: 'grid' },
      field('Target system', sel(i, 'targetId', [['', '— select —'], ...others.map(o => [o.id, o.name])], save)), field('Protocol', inp(i, 'protocol', save, { list: 'protocols' })), field('Description', inp(i, 'description', save))),
      h('button', { class: 'btn sm danger', style: { marginTop: '8px' }, onclick: () => { s.integrations = s.integrations.filter(x => x !== i); save(); drawInts(); } }, 'Remove'))) : [empty('No integrations recorded')]));
    drawInts();
    const usedIn = cache.projects.filter(p => ensure(p) && p.solution.systems.some(x => x.systemId === s.id));
    return h('div', {},
      card('System details', [h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmDlg(`Delete “${s.name}” from the repository?${usedIn.length ? ` It is referenced by ${usedIn.length} project(s); those links will show as broken.` : ''}`, 'Delete')) { for (const o of cache.systems) { if (o.integrations?.some(i => i.targetId === s.id)) { o.integrations = o.integrations.filter(i => i.targetId !== s.id); await put('systems', o); } } await del('systems', s.id); st.sel = null; draw(); } } }, 'Delete')],
        h('div', { class: 'grid' }, field('Name', inp(s, 'name', () => { save(); })), field('Type', sel(s, 'type', REPO_TYPES, save)), field('Technology', inp(s, 'technology', save, { ph: 'Java, Oracle, SaaS…' })), field('Owner / team', inp(s, 'owner', save))),
        h('div', { class: 'grid c2', style: { marginTop: '10px' } }, field('Description', inp(s, 'description', save, { area: true, rows: 3 })), field('Responsibilities (one per line)', inp(s, 'responsibilities', save, { area: true, rows: 3 })),
          field('Matching keywords', inp(s, 'keywords', save, { area: true, rows: 2, ph: 'comma separated terms used to auto-match this system in requirements' })), field('Patterns & notes', inp(s, 'notes', save, { area: true, rows: 2 })))),
      card('Integrations', [h('button', { class: 'btn sm', disabled: !others.length, onclick: () => { s.integrations.push({ id: uid('i_'), targetId: '', protocol: '', description: '' }); save(); drawInts(); } }, '+ Add')], datalist('protocols', PROTOCOLS), ints),
      usedIn.length ? card('Used in projects', null, usedIn.map(p => h('div', {}, h('a', { href: `#/p/${p.id}/solution` }, p.name)))) : null);
  }
  draw();
  return wrap;
}
