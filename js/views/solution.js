import { h, uid, toast, busy, modal } from '../util.js';
import { card, field, inp, sel, chk, srcBadge, reviewBtns, badge, empty, datalist } from '../ui.js';
import { ENTRY_KINDS, LAYERS, PROTOCOLS, addReqs, norm } from '../model.js';
import { aiReady, aiSolution } from '../ai.js';
import { suggestSolution } from '../offline.js';

const KIND_LAYER = { system: 'core', actor: 'channel', external: 'external', datastore: 'data' };
const repoKind = t => ({ Channel: ['system', 'channel'], Middleware: ['system', 'integration'], Database: ['datastore', 'data'], External: ['external', 'external'], 'Third-party': ['external', 'external'] }[t] || ['system', 'core']);

export default function solution({ p, save, repo, rerender }) {
  const s = p.solution;
  const byName = n => s.systems.find(x => norm(x.name) === norm(n));

  function applyAI(r) {
    let n = 0;
    if (r.approach && !String(s.approach).trim()) { s.approach = r.approach; s.approachAI = true; n++; }
    for (const o of r.options || []) if (o.name && !s.options.some(x => norm(x.name) === norm(o.name))) { s.options.push({ id: uid('o_'), name: o.name, description: o.description || '', pros: o.pros || '', cons: o.cons || '', chosen: false, src: 'ai', status: 'proposed' }); n++; }
    for (const x of r.systems || []) {
      if (!x.name || byName(x.name)) continue;
      const rs = repo.find(y => norm(y.name) === norm(x.name));
      s.systems.push({ id: uid('e_'), systemId: rs?.id || null, name: x.name, kind: ENTRY_KINDS.some(k => k[0] === x.kind) ? x.kind : 'system', layer: LAYERS.some(l => l[0] === x.layer) ? x.layer : 'core', role: x.role || '', change: x.change || '', note: rs ? '' : 'Not found in the repository – candidate suggested by AI, to be confirmed.', src: 'ai', status: 'proposed' }); n++;
    }
    for (const i of r.integrations || []) {
      const a = byName(i.from), b = byName(i.to); if (!a || !b) continue;
      if (s.integrations.some(x => x.from === a.id && x.to === b.id && norm(x.description) === norm(i.description))) continue;
      s.integrations.push({ id: uid('i_'), from: a.id, to: b.id, protocol: i.protocol || '', description: i.description || '', data: i.data || '', errorHandling: i.errorHandling || '', src: 'ai', status: 'proposed' }); n++;
    }
    for (const d of r.decisions || []) if (d.title && !s.decisions.some(x => norm(x.title) === norm(d.title))) { s.decisions.push({ id: uid('d_'), title: d.title, context: d.context || '', decision: d.decision || '', rationale: d.rationale || '', dstate: 'Proposed', src: 'ai', status: 'proposed' }); n++; }
    n += addReqs(p, (r.assumptions || []).map(t => ({ kind: 'ASM', text: t })), 'ai');
    save(); toast(`${n} item(s) proposed – review them below`, 'ok'); rerender();
  }

  function applyOffline() {
    const r = suggestSolution(p, repo); let n = 0;
    for (const x of r.systems) { s.systems.push({ id: uid('e_'), ...x, src: 'offline', status: 'proposed' }); n++; }
    const idOf = sid => s.systems.find(e => e.systemId === sid)?.id;
    for (const i of r.integrations) { const a = idOf(i.fromSystemId), b = idOf(i.toSystemId); if (a && b && !s.integrations.some(x => x.from === a && x.to === b)) { s.integrations.push({ id: uid('i_'), from: a, to: b, protocol: i.protocol || '', description: i.description || '', data: '', errorHandling: '', src: 'repo', status: 'proposed' }); n++; } }
    save(); toast(n ? `${n} candidate item(s) matched from the repository` : 'No repository systems matched the requirements. Add systems to the repository first, or add them manually.', n ? 'ok' : ''); rerender();
  }

  function addFromRepo() {
    const chosen = new Set(); const have = new Set(s.systems.map(x => x.systemId));
    const body = repo.length ? h('div', {}, repo.map(r => h('label', { class: 'chk', style: { display: 'flex', padding: '5px 0' } }, h('input', { type: 'checkbox', disabled: have.has(r.id), onchange: e => e.target.checked ? chosen.add(r.id) : chosen.delete(r.id) }), h('span', {}, h('b', {}, r.name), ' ', h('small', { class: 'hint' }, r.type + (have.has(r.id) ? ' · already added' : '') + (r.description ? ' – ' + r.description.slice(0, 80) : ''))))))
      : empty('The repository is empty. Add systems under “Repository” first.');
    modal({ title: 'Add systems from repository', body, actions: [{ label: 'Cancel' }, { label: 'Add selected', cls: 'primary', fn: () => {
      for (const id of chosen) { const r = repo.find(x => x.id === id); const [kind, layer] = repoKind(r.type); s.systems.push({ id: uid('e_'), systemId: r.id, name: r.name, kind, layer, role: String(r.responsibilities || r.description || '').split('\n')[0], change: '', note: '', src: 'repo', status: 'confirmed' }); }
      save(); rerender();
    } }] });
  }
  function pullRepoIntegrations() {
    let n = 0; const idOf = sid => s.systems.find(e => e.systemId === sid)?.id;
    for (const r of repo) for (const i of r.integrations || []) { const a = idOf(r.id), b = idOf(i.targetId); if (a && b && !s.integrations.some(x => x.from === a && x.to === b)) { s.integrations.push({ id: uid('i_'), from: a, to: b, protocol: i.protocol || '', description: i.description || '', data: '', errorHandling: '', src: 'repo', status: 'proposed' }); n++; } }
    save(); toast(n ? `${n} integration(s) imported from the repository` : 'No additional repository relationships found between the systems in this solution', n ? 'ok' : ''); rerender();
  }

  const aiBtn = h('button', { class: 'btn primary', disabled: !aiReady(), title: aiReady() ? '' : 'Connect AI in Settings', onclick: e => busy(e.currentTarget, async () => applyAI(await aiSolution(p, repo))) }, '✨ Design with AI');
  const head = card('Solution design', [aiBtn, h('button', { class: 'btn', onclick: applyOffline }, 'Match repository (offline)')],
    h('p', { class: 'hint' }, 'The systems and integrations defined here drive the diagrams and the HLD, so they always stay consistent. AI/auto suggestions remain “proposed” until accepted.'));

  // approach
  const approach = card('Solution approach', s.approachAI ? [badge('AI draft – review', 'warn'), h('button', { class: 'btn sm ok', onclick: () => { s.approachAI = false; save(); rerender(); } }, '✓ Accept')] : null,
    inp(s, 'approach', save, { area: true, rows: 5, ph: 'Summarise the proposed solution in a few paragraphs…' }));

  // options
  const options = card('Solution options', h('button', { class: 'btn sm', onclick: () => { s.options.push({ id: uid('o_'), name: '', description: '', pros: '', cons: '', chosen: false, src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add option'),
    s.options.length ? s.options.map(o => h('div', { class: 'item ' + o.status },
      h('div', { class: 'item-h' }, srcBadge(o), o.chosen ? badge('Preferred', 'ok') : null, h('span', { class: 'sp' }), reviewBtns(o, save, rerender),
        h('button', { class: 'btn sm', onclick: () => { s.options.forEach(x => { x.chosen = x === o ? !x.chosen : false; }); save(); rerender(); } }, o.chosen ? 'Unselect' : 'Select as preferred'),
        h('button', { class: 'btn ghost sm', onclick: () => { s.options = s.options.filter(x => x !== o); save(); rerender(); } }, '🗑')),
      field('Option name', inp(o, 'name', save)), h('div', { class: 'grid', style: { marginTop: '8px' } }, field('Description', inp(o, 'description', save, { area: true, rows: 3 })), field('Advantages', inp(o, 'pros', save, { area: true, rows: 3 })), field('Disadvantages', inp(o, 'cons', save, { area: true, rows: 3 }))))) : empty('No options documented. Evaluating at least two options makes the HLD more convincing.'));

  // systems
  const dl = datalist('repo-names', repo.map(r => r.name));
  const systems = card('Impacted systems & actors', [h('button', { class: 'btn sm', onclick: addFromRepo }, '+ From repository'), h('button', { class: 'btn sm', onclick: () => { s.systems.push({ id: uid('e_'), systemId: null, name: '', kind: 'system', layer: 'core', role: '', change: '', note: '', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add manually')], dl,
    s.systems.length ? s.systems.map(e => h('div', { class: 'item ' + e.status },
      h('div', { class: 'item-h' }, srcBadge(e), e.systemId ? badge('Linked to repository', 'info') : null, h('span', { class: 'sp' }), reviewBtns(e, save, rerender),
        h('button', { class: 'btn ghost sm', title: 'Delete', onclick: () => { s.systems = s.systems.filter(x => x !== e); s.integrations = s.integrations.filter(i => i.from !== e.id && i.to !== e.id); save(); rerender(); } }, '🗑')),
      h('div', { class: 'grid' }, field('Name', (() => { const i = inp(e, 'name', save, { list: 'repo-names' }); i.addEventListener('change', () => { const r = repo.find(x => norm(x.name) === norm(e.name)); if (r && !e.systemId) { e.systemId = r.id; save(); rerender(); } }); return i; })()),
        field('Kind', sel(e, 'kind', ENTRY_KINDS, save, v => { e.layer = KIND_LAYER[v]; save(); rerender(); })), field('Architecture layer', sel(e, 'layer', LAYERS, save))),
      h('div', { class: 'grid c2', style: { marginTop: '8px' } }, field('Responsibility in this solution', inp(e, 'role', save, { area: true, rows: 2 })), field('What changes', inp(e, 'change', save, { area: true, rows: 2 }))),
      e.note ? h('small', { class: 'hint' }, '⚑ ' + e.note) : null)) : empty('No systems yet. Add them from the repository, match them offline, or let AI propose candidates.'));

  // integrations
  const live = s.systems.filter(x => x.status !== 'rejected');
  const ents = live.map(x => [x.id, x.name || '(unnamed)']);
  const pl = datalist('protocols', PROTOCOLS);
  const ints = card('Integrations', [h('button', { class: 'btn sm', onclick: pullRepoIntegrations }, '+ From repository'), h('button', { class: 'btn sm', disabled: live.length < 2, onclick: () => { s.integrations.push({ id: uid('i_'), from: live[0].id, to: live[1].id, protocol: '', description: '', data: '', errorHandling: '', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add')], pl,
    s.integrations.length ? s.integrations.map(i => h('div', { class: 'item ' + i.status },
      h('div', { class: 'item-h' }, srcBadge(i), h('span', { class: 'sp' }), reviewBtns(i, save, rerender), h('button', { class: 'btn ghost sm', onclick: () => { s.integrations = s.integrations.filter(x => x !== i); save(); rerender(); } }, '🗑')),
      h('div', { class: 'grid' }, field('From', sel(i, 'from', ents, save)), field('To', sel(i, 'to', ents, save)), field('Protocol / pattern', inp(i, 'protocol', save, { list: 'protocols' }))),
      h('div', { class: 'grid', style: { marginTop: '8px' } }, field('Description', inp(i, 'description', save, { area: true, rows: 2 })), field('Data exchanged', inp(i, 'data', save, { area: true, rows: 2 })), field('Error handling / resilience', inp(i, 'errorHandling', save, { area: true, rows: 2, ph: 'timeouts, retries, idempotency, reconciliation…' }))))) : empty('No integrations defined.'));

  // decisions
  const decs = card('Architecture decisions', h('button', { class: 'btn sm', onclick: () => { s.decisions.push({ id: uid('d_'), title: '', context: '', decision: '', rationale: '', dstate: 'Proposed', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add decision'),
    s.decisions.length ? s.decisions.map(d => h('div', { class: 'item ' + d.status },
      h('div', { class: 'item-h' }, srcBadge(d), h('span', { class: 'sp' }), reviewBtns(d, save, rerender), h('button', { class: 'btn ghost sm', onclick: () => { s.decisions = s.decisions.filter(x => x !== d); save(); rerender(); } }, '🗑')),
      h('div', { class: 'grid c2' }, field('Title', inp(d, 'title', save)), field('Status', sel(d, 'dstate', ['Proposed', 'Accepted', 'Superseded'], save))),
      h('div', { class: 'grid', style: { marginTop: '8px' } }, field('Context', inp(d, 'context', save, { area: true, rows: 3 })), field('Decision', inp(d, 'decision', save, { area: true, rows: 3 })), field('Rationale', inp(d, 'rationale', save, { area: true, rows: 3 }))))) : empty('No decisions recorded.'));

  // assumptions (shared with requirements tab)
  const asm = p.reqs.filter(r => r.kind === 'ASM');
  const assum = card('Assumptions', h('button', { class: 'btn sm', onclick: () => { p.reqs.push({ id: uid('r_'), kind: 'ASM', text: '', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add'),
    asm.length ? asm.map(r => h('div', { class: 'item ' + r.status }, h('div', { class: 'item-h' }, srcBadge(r), h('span', { class: 'sp' }), reviewBtns(r, save, rerender), h('button', { class: 'btn ghost sm', onclick: () => { p.reqs = p.reqs.filter(x => x !== r); save(); rerender(); } }, '🗑')), inp(r, 'text', save, { area: true, rows: 2 }))) : empty('No assumptions recorded.'));
  return h('div', {}, head, approach, options, systems, ints, decs, assum);
}
