import { h, app, modal, toast, uid, fmt, download, confirmDlg, slug } from '../util.js';
import { cache, put, del, saveSoon, exportData, importData, delFile, settings } from '../db.js';
import { card, field, inp, sel, badge, chk, empty } from '../ui.js';
import { newProject, ensure, STATUSES, PTYPES, stages, progress, pendingCount, lines } from '../model.js';
import requirements from './requirements.js';
import impact from './impact.js';
import solution from './solution.js';
import diagrams from './diagrams.js';
import review from './review.js';
import hldView from './hldview.js';

export function newProjectDlg() {
  const p = newProject({ owner: settings.author || '' });
  const save = () => {};
  const body = h('div', { class: 'grid c2' },
    field('Name *', inp(p, 'name', save, { ph: 'e.g. Usage-based billing' })),
    field('Type', sel(p, 'type', PTYPES, save)),
    field('Reference (CR / SR / initiative no.)', inp(p, 'ref', save)),
    field('Owner / architect', inp(p, 'owner', save)),
    h('div', { style: { gridColumn: '1/-1' } }, field('Short description', inp(p, 'summary', save, { area: true, rows: 3 }))));
  modal({
    title: 'New project', body, actions: [{ label: 'Cancel' }, {
      label: 'Create project', cls: 'primary', fn: async () => {
        if (!p.name.trim()) { toast('Please enter a name', 'err'); return false; }
        await put('projects', p); location.hash = `#/p/${p.id}/overview`;
      }
    }]
  });
}

export function list() {
  const st = { q: '', type: '', status: '' };
  const wrap = h('div');
  const draw = () => {
    const items = cache.projects.filter(p => (!st.q || (p.name + ' ' + p.ref + ' ' + p.summary).toLowerCase().includes(st.q.toLowerCase())) && (!st.type || p.type === st.type) && (!st.status || p.status === st.status)).sort((a, b) => b.updatedAt - a.updatedAt);
    box.replaceChildren(items.length ? h('div', { class: 'grid c2' }, items.map(p => { ensure(p); return h('a', { class: 'card', href: `#/p/${p.id}/overview`, style: { textDecoration: 'none', color: 'inherit', marginBottom: 0 } },
      h('div', { class: 'row' }, badge(p.type, 'info'), badge(p.status), h('span', { class: 'sp' }), pendingCount(p) ? badge(pendingCount(p) + ' to review', 'warn') : null),
      h('h3', { style: { margin: '8px 0 2px' } }, p.name || '(unnamed)'), h('small', { class: 'hint' }, [p.ref, p.owner, 'Updated ' + fmt.date(p.updatedAt)].filter(Boolean).join(' · ')),
      h('p', { class: 'hint' }, (p.summary || '').slice(0, 140)),
      h('div', { class: 'progress' }, h('i', { style: { width: progress(p) + '%' } })), h('small', { class: 'hint' }, progress(p) + '% of workflow complete')); }))
      : empty(cache.projects.length ? 'No projects match your filters.' : 'No projects yet – create your first one.'));
  };
  const box = h('div');
  const fileIn = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async e => { try { const d = JSON.parse(await e.target.files[0].text()); const n = await importData(d); toast(`Imported ${n} records`, 'ok'); app.rerender(); } catch (x) { toast(x.message, 'err'); } } });
  wrap.append(h('div', { class: 'row', style: { marginBottom: '14px' } },
    h('input', { class: 'in', style: { maxWidth: '260px' }, placeholder: 'Search projects…', oninput: e => { st.q = e.target.value; draw(); } }),
    sel(st, 'type', [['', 'All types'], ...PTYPES], () => {}, draw), sel(st, 'status', [['', 'All statuses'], ...STATUSES], () => {}, draw),
    h('span', { class: 'sp' }), h('button', { class: 'btn', onclick: () => fileIn.click() }, 'Import'), fileIn,
    h('button', { class: 'btn primary', onclick: newProjectDlg }, '+ New project')), box);
  draw();
  return wrap;
}

const TABS = [['overview', 'Overview'], ['requirements', 'Requirements', 'requirements'], ['impact', 'Impact', 'impact'], ['solution', 'Solution', 'solution'], ['diagrams', 'Diagrams', 'diagrams'], ['review', 'Review', 'review'], ['hld', 'HLD', 'hld']];

export function workspace({ id, tab = 'overview' }) {
  const p = cache.projects.find(x => x.id === id);
  if (!p) return h('div', { class: 'empty' }, 'Project not found. ', h('a', { href: '#/projects' }, 'Back to projects'));
  ensure(p);
  const save = () => saveSoon('projects', p);
  const ctx = { p, save, repo: cache.systems, rerender: app.rerender };
  const done = Object.fromEntries(stages(p).map(s => [s.id, s.done]));
  const body = ({ overview, requirements, impact, solution, diagrams, review, hld: hldView }[tab] || overview)(ctx);
  return h('div', {},
    h('div', { class: 'row' }, h('a', { href: '#/projects', class: 'hint' }, '← Projects'), h('span', { class: 'sp' }), badge(p.type, 'info'), badge(p.status), pendingCount(p) ? badge(pendingCount(p) + ' to review', 'warn') : null),
    h('h1', { style: { fontSize: '22px', margin: '6px 0 0' } }, p.name || '(unnamed)'),
    h('div', { class: 'tabs' }, TABS.map(([k, l, s]) => h('a', { class: 'tab' + (k === tab ? ' on' : ''), href: `#/p/${id}/${k}` }, l, s && done[s] ? h('i', {}, '✓') : null))),
    body);
}

function overview({ p, save, rerender }) {
  const st = stages(p);
  const details = card('Details', null, h('div', { class: 'grid' },
    field('Name', inp(p, 'name', save)), field('Type', sel(p, 'type', PTYPES, save)), field('Reference', inp(p, 'ref', save)),
    field('Status', sel(p, 'status', STATUSES, save, rerender)), field('Owner / architect', inp(p, 'owner', save))),
    h('div', { class: 'grid c2', style: { marginTop: '12px' } },
      field('Business background / summary', inp(p, 'summary', save, { area: true, rows: 4 }), 'Used in the HLD “Introduction and Background”.'),
      field('Business objectives', inp(p, 'objectives', save, { area: true, rows: 4 }), 'One per line.'),
      field('In scope', inp(p, 'scopeIn', save, { area: true, rows: 4 }), 'One per line.'),
      field('Out of scope', inp(p, 'scopeOut', save, { area: true, rows: 4 }), 'One per line.')));
  const pipe = card(`Workflow – ${progress(p)}% complete`, null, h('div', { class: 'pipe' }, st.map((s, i) => h('a', { class: 'stage' + (s.done ? ' done' : ''), href: `#/p/${p.id}/${s.id}` }, h('b', {}, `${i + 1}. ${s.label}`), h('span', {}, s.done ? 'Done ✓' : 'Not started')))));
  const dl = h('div');
  const drawDl = () => dl.replaceChildren(...p.deliverables.map(d => h('div', { class: 'row', style: { marginBottom: '6px' } }, chk(d, 'done', '', save), h('input', { class: 'in', value: d.name, oninput: e => { d.name = e.target.value; save(); } }), h('button', { class: 'btn ghost sm', onclick: () => { p.deliverables = p.deliverables.filter(x => x !== d); save(); drawDl(); } }, '✕'))));
  drawDl();
  const deliv = card('Architecture activities & deliverables', h('button', { class: 'btn sm', onclick: () => { p.deliverables.push({ id: uid('d_'), name: 'New deliverable', done: false }); save(); drawDl(); } }, '+ Add'), dl);
  const actions = card('Project data', null, h('div', { class: 'row' },
    h('button', { class: 'btn', onclick: async () => { download(`${slug(p.name)}.archflow.json`, JSON.stringify(await exportData({ projectId: p.id }), null, 1), 'application/json'); toast('Project exported', 'ok'); } }, 'Export project (JSON)'),
    h('button', { class: 'btn', onclick: async () => { const c = JSON.parse(JSON.stringify(p)); c.id = uid('p_'); c.name += ' (copy)'; c.createdAt = undefined; c.hld = c.hld && { ...c.hld, generatedAt: null }; await put('projects', c); location.hash = `#/p/${c.id}/overview`; } }, 'Duplicate'),
    h('button', { class: 'btn', onclick: () => saveDesignToKb(p) }, 'Save design to Knowledge Base'),
    h('span', { class: 'sp' }),
    h('button', { class: 'btn danger', onclick: async () => {
      if (!await confirmDlg(`Delete “${p.name}” and all its data? This cannot be undone.`, 'Delete')) return;
      for (const s of p.sources) if (s.fileId && !cache.projects.some(o => o !== p && o.sources?.some(x => x.fileId === s.fileId))) await delFile(s.fileId);
      await del('projects', p.id); location.hash = '#/projects';
    } }, 'Delete project')));
  return h('div', {}, pipe, details, h('div', { class: 'grid c2' }, deliv, actions));
}

async function saveDesignToKb(p) {
  const s = p.solution, nm = id => s.systems.find(x => x.id === id)?.name || '?';
  const content = [s.approach && `Approach: ${s.approach}`, s.systems.length && 'Systems:\n' + s.systems.map(x => `- ${x.name}: ${x.role || ''} ${x.change ? '(' + x.change + ')' : ''}`).join('\n'),
    s.integrations.length && 'Integrations:\n' + s.integrations.map(i => `- ${nm(i.from)} → ${nm(i.to)} (${i.protocol || '?'}) ${i.description || ''}`).join('\n'),
    s.decisions.length && 'Decisions:\n' + s.decisions.map(d => `- ${d.title}: ${d.decision}`).join('\n')].filter(Boolean).join('\n\n');
  if (!content) { toast('Nothing to save yet – define the solution first', 'err'); return; }
  await put('knowledge', { id: uid('k_'), type: 'design', title: `${p.name} – solution design`, tags: [p.type, p.ref].filter(Boolean).join(', '), content });
  toast('Saved to Knowledge Base', 'ok');
}
export { lines };
