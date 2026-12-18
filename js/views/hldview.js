import { h, uid, toast, busy, download, slug, esc, modal, fmt } from '../util.js';
import { cache, put, settings } from '../db.js';
import { card, field, inp, sel, badge, chk, empty } from '../ui.js';
import { SECTION_DEFS, BUILTIN_TEMPLATES, sectionsFor, defTitle, buildSections, docModel, toMarkdown } from '../hld.js';
import { parseBlocks, parseInline } from '../md.js';
import { renderSVG, svgToPng, DIAGRAM_TYPES } from '../diagram.js';
import { buildDocx } from '../docx.js';
import { aiReady, aiPolish } from '../ai.js';

const inl = t => parseInline(t).map(r => r.hl ? `<mark>${esc(r.t)}</mark>` : r.b ? `<b>${esc(r.t)}</b>` : esc(r.t)).join('');

function ensureHld(p) {
  if (!p.hld) p.hld = { templateId: 'std', meta: { title: `${p.name || 'Solution'} – High-Level Design`, subtitle: [p.type, p.ref].filter(Boolean).join(' '), version: '0.1', status: 'Draft', author: p.owner || settings.author || '', org: settings.org || '', docRef: p.ref || '', date: fmt.today() }, sections: sectionsFor(BUILTIN_TEMPLATES[0].keys) };
  return p.hld;
}
const allTemplates = () => [...BUILTIN_TEMPLATES, ...cache.templates.map(t => ({ id: t.id, name: t.name + ' (custom)', keys: t.keys }))];

function previewHTML(p, repo) {
  const m = p.hld.meta, secs = docModel(p, repo);
  const kv = [['Document reference', m.docRef], ['Version', m.version], ['Status', m.status], ['Date', m.date], ['Author', m.author], ['Organisation', m.org]].filter(r => r[1]);
  let html = `<h1>${esc(m.title)}</h1>${m.subtitle ? `<div class="sub">${esc(m.subtitle)}</div>` : ''}${kv.length ? `<table class="kv"><tbody>${kv.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table>` : ''}`;
  for (const s of secs.sections) {
    html += `<h2>${esc(s.title)}</h2>`;
    for (const b of s.blocks) {
      if (b.t === 'h') html += `<h${b.l + 1}>${inl(b.text)}</h${b.l + 1}>`;
      else if (b.t === 'p') html += `<p>${inl(b.text)}</p>`;
      else if (b.t === 'ul') html += `<ul>${b.items.map(i => `<li>${inl(i)}</li>`).join('')}</ul>`;
      else if (b.t === 'table') html += `<table><thead><tr>${b.rows[0].map(c => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.slice(1).map(r => `<tr>${b.rows[0].map((_, i) => `<td>${inl(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      else if (b.t === 'diagram') { const d = p.diagrams.find(x => x.id === b.id); const r = d && renderSVG(p, d, { theme: 'light' }); html += r ? `<figure>${r.svg}<figcaption>${esc(b.title)}</figcaption></figure>` : '<p><mark>[TODO: diagram missing]</mark></p>'; }
    }
  }
  return html;
}

export default function hldView({ p, save, repo, rerender }) {
  const hld = ensureHld(p);
  const secs = buildSections(p, repo);
  const bykey = Object.fromEntries(secs.map(s => [s.key, s]));
  const totalTodo = secs.reduce((a, s) => a + s.todos, 0);
  const paper = h('div', { class: 'paper', html: previewHTML(p, repo) });
  const redraw = () => { paper.innerHTML = previewHTML(p, repo); };

  const mark = () => { hld.generatedAt = Date.now(); save(); };
  async function exportDocx(btn) {
    await busy(btn, async () => {
      const model = docModel(p, repo), images = {}, need = new Set();
      model.sections.forEach(s => s.blocks.forEach(b => b.t === 'diagram' && need.add(b.id)));
      for (const id of need) { const d = p.diagrams.find(x => x.id === id); if (!d) continue; const r = renderSVG(p, d, { theme: 'light' }); if (!r.empty) images[id] = await svgToPng(r.svg, r.w, r.h, 2); }
      const blob = await buildDocx(model, images);
      download(`${slug(p.name)}-HLD-v${slug(hld.meta.version) || '0'}.docx`, blob); mark();
      toast(totalTodo ? `Exported with ${totalTodo} incomplete item(s) highlighted in yellow` : 'HLD exported', totalTodo ? '' : 'ok');
    }, 'Building…');
  }

  function editSection(sec) {
    const s = hld.sections.find(x => x.key === sec.key), info = bykey[sec.key];
    const ta = h('textarea', { class: 'in', rows: 20, style: { fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '12.5px' }, value: info.text });
    modal({
      title: `Edit – ${s.title}`, wide: true,
      body: h('div', {}, h('p', { class: 'hint' }, 'Syntax: ## sub-heading · - bullet · | table | rows | · [diagram:ID] · **bold** · [TODO: …] marks incomplete content. Saved text overrides automatic generation for this section; use “Revert to generated” to refresh from the architecture data.'), ta),
      actions: [{ label: 'Cancel' }, { label: 'Revert to generated', fn: () => { s.manual = ''; s.manualSnap = undefined; s.aiAssisted = false; save(); rerender(); } },
        { label: 'Save', cls: 'primary', fn: () => { const v = ta.value.trim(); if (v === info.generated.trim()) { s.manual = ''; s.manualSnap = undefined; } else { s.manual = v; s.manualSnap = info.generated; } save(); rerender(); } }]
    });
  }
  async function polish(sec, btn) {
    const s = hld.sections.find(x => x.key === sec.key), info = bykey[sec.key];
    await busy(btn, async () => {
      const out = await aiPolish(s.title, info.text);
      const ta = h('textarea', { class: 'in', rows: 18, value: out, style: { fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '12.5px' } });
      modal({ title: `AI rewrite – ${s.title}`, wide: true, body: h('div', {}, h('p', { class: 'hint' }, 'AI-assisted wording. Review carefully against your architecture data before applying – it replaces the generated text for this section.'), ta),
        actions: [{ label: 'Discard' }, { label: 'Apply', cls: 'primary', fn: () => { s.manual = ta.value.trim(); s.manualSnap = info.generated; s.aiAssisted = true; save(); rerender(); } }] });
    }, '…');
  }

  // ---------- left: settings ----------
  const meta = card('Document details', null, h('div', { class: 'grid' },
    field('Title', inp(hld.meta, 'title', () => { save(); redraw(); })), field('Subtitle', inp(hld.meta, 'subtitle', () => { save(); redraw(); })),
    field('Version', inp(hld.meta, 'version', () => { save(); redraw(); })), field('Status', sel(hld.meta, 'status', ['Draft', 'In Review', 'Approved', 'Final'], () => { save(); redraw(); })),
    field('Author', inp(hld.meta, 'author', () => { save(); redraw(); })), field('Organisation', inp(hld.meta, 'org', () => { save(); redraw(); })),
    field('Document reference', inp(hld.meta, 'docRef', () => { save(); redraw(); })), field('Date', inp(hld.meta, 'date', () => { save(); redraw(); }, { type: 'date' }))));

  const tplSel = h('select', { class: 'in' }, allTemplates().map(t => h('option', { value: t.id }, t.name)));
  tplSel.value = hld.templateId;
  const tpl = card('Template', null, h('div', { class: 'row' }, tplSel,
    h('button', { class: 'btn', onclick: () => { const t = allTemplates().find(x => x.id === tplSel.value); hld.templateId = t.id; hld.sections = sectionsFor(t.keys, hld.sections); save(); rerender(); } }, 'Apply'),
    h('button', { class: 'btn', onclick: () => { const nm = prompt('Name for the new template:', 'My HLD template'); if (!nm) return; const t = { id: uid('t_'), name: nm, keys: hld.sections.filter(s => s.enabled).map(s => s.key) }; put('templates', t).then(() => { hld.templateId = t.id; save(); toast('Template saved', 'ok'); rerender(); }); } }, 'Save as template')));

  const list = h('div');
  hld.sections.forEach((s, i) => {
    const info = bykey[s.key];
    const state = !s.enabled ? null : info.isManual ? (info.stale ? badge('Edited · may be outdated', 'warn') : badge(s.aiAssisted ? 'Edited · AI-assisted' : 'Edited', 'info')) : info.todos ? badge(`${info.todos} incomplete`, 'warn') : badge('Complete', 'ok');
    list.append(h('div', { class: 'sec' }, chk(s, 'enabled', '', save, rerender), h('input', { class: 'nm in', value: s.title, oninput: e => { s.title = e.target.value; save(); }, onchange: redraw }), state,
      s.enabled ? [h('button', { class: 'btn sm', onclick: () => editSection(s) }, 'Edit'),
        info.isManual ? h('button', { class: 'btn sm', title: 'Discard manual edits and regenerate', onclick: () => { s.manual = ''; s.manualSnap = undefined; s.aiAssisted = false; save(); rerender(); } }, '↻') : null,
        h('button', { class: 'btn sm', disabled: !aiReady(), title: aiReady() ? 'Improve wording with AI' : 'Connect AI in Settings', onclick: e => polish(s, e.currentTarget) }, '✨')] : null,
      h('button', { class: 'btn ghost sm', disabled: i === 0, onclick: () => { hld.sections.splice(i - 1, 0, hld.sections.splice(i, 1)[0]); save(); rerender(); } }, '↑'),
      h('button', { class: 'btn ghost sm', disabled: i === hld.sections.length - 1, onclick: () => { hld.sections.splice(i + 1, 0, hld.sections.splice(i, 1)[0]); save(); rerender(); } }, '↓')));
  });
  const addable = SECTION_DEFS.filter(d => !hld.sections.some(s => s.key === d.key));
  const sections = card('Sections', [
    addable.length ? h('button', { class: 'btn sm', onclick: () => { hld.sections.push({ ...addable[0], enabled: true, manual: '' }); save(); rerender(); } }, `+ ${addable[0].title}`) : null,
    h('button', { class: 'btn sm', onclick: () => { const t = prompt('Title of the custom section:'); if (!t) return; hld.sections.push({ key: 'custom_' + uid(), title: t, enabled: true, manual: '[TODO: write this section]' }); save(); rerender(); } }, '+ Custom')],
    list);

  const regen = () => { let n = 0; hld.sections.forEach(s => { if (s.manual && s.manualSnap !== undefined) { s.manual = ''; s.manualSnap = undefined; n++; } }); save(); rerender(); toast(n ? `Regenerated – ${n} manual edit(s) discarded` : 'Document refreshed from current architecture data', 'ok'); };

  // ---------- right: preview ----------
  const incomplete = secs.filter(s => s.todos);
  const bar = h('div', { class: 'row', style: { marginBottom: '12px' } },
    h('button', { class: 'btn primary', onclick: e => exportDocx(e.currentTarget) }, '⬇ Export Word (.docx)'),
    h('button', { class: 'btn', onclick: () => { download(`${slug(p.name)}-HLD.md`, toMarkdown(p, repo), 'text/markdown'); mark(); } }, 'Markdown'),
    h('button', { class: 'btn', onclick: () => window.print() }, 'Print / PDF'),
    h('button', { class: 'btn', title: 'Rebuild from the latest architecture data (discards manual edits that are flagged outdated)', onclick: regen }, '↻ Regenerate'),
    h('span', { class: 'sp' }), totalTodo ? badge(`${totalTodo} incomplete item(s) in ${incomplete.length} section(s)`, 'warn') : badge('No incomplete items', 'ok'));
  const gaps = incomplete.length ? h('div', { class: 'banner' }, h('span', {}, 'Incomplete: ' + incomplete.map(s => s.title).join(' · '))) : null;
  const stale = secs.filter(s => s.stale);
  const staleBn = stale.length ? h('div', { class: 'banner info' }, `Manually edited sections may no longer match the architecture: ${stale.map(s => s.title).join(', ')}. Review them or use ↻ to regenerate.`) : null;

  return h('div', { class: 'split hld' },
    h('div', {}, meta, tpl, sections),
    h('div', {}, bar, gaps, staleBn, paper));
}
