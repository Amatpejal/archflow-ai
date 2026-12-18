import { h, uid, toast, download, slug, isDark, modal } from '../util.js';
import { card, field, inp, sel, empty } from '../ui.js';
import { DIAGRAM_TYPES, renderSVG, svgToPng, defaultSteps, entries } from '../diagram.js';

export default function diagrams({ p, save, rerender }) {
  const st = (diagrams._sel ??= {}); // remembered selection per project
  let d = p.diagrams.find(x => x.id === st[p.id]) || p.diagrams[0];
  if (d) st[p.id] = d.id;

  function addDlg() {
    const o = { type: 'context', title: '' };
    modal({
      title: 'New diagram', body: h('div', { class: 'grid c2' }, field('Type', sel(o, 'type', Object.entries(DIAGRAM_TYPES), () => {})), field('Title', inp(o, 'title', () => {}, { ph: 'optional' }))),
      actions: [{ label: 'Cancel' }, { label: 'Create', cls: 'primary', fn: () => {
        const nd = { id: uid('g_'), type: o.type, title: o.title || DIAGRAM_TYPES[o.type], pos: {} };
        if (o.type === 'sequence') nd.steps = defaultSteps(p);
        p.diagrams.push(nd); st[p.id] = nd.id; save(); rerender();
      } }]
    });
  }
  const head = card('Architecture diagrams', h('button', { class: 'btn primary sm', onclick: addDlg }, '+ New diagram'),
    h('p', { class: 'hint' }, 'Diagrams are generated from the systems and integrations on the Solution tab, so they stay consistent with the documented responsibilities. Drag nodes to tidy the layout; edit the content on the Solution tab.'),
    p.diagrams.length ? h('div', { class: 'row', style: { marginTop: '8px' } }, p.diagrams.map(x => h('button', { class: 'btn sm' + (x === d ? ' primary' : ''), onclick: () => { st[p.id] = x.id; rerender(); } }, x.title || DIAGRAM_TYPES[x.type]))) : null);
  if (!d) return h('div', {}, head, empty(entries(p).length ? 'Create your first diagram with “+ New diagram”.' : 'Define systems on the Solution tab first, then create diagrams here.'));

  const box = h('div', { class: 'dgm' }); let cur, drag = null;
  const draw = () => { cur = renderSVG(p, d, { theme: isDark() ? 'dark' : 'light' }); box.innerHTML = cur.svg; };
  box.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-ref]'); if (!g || d.type === 'sequence') return;
    const svg = box.querySelector('svg'), n = cur.layout.nodes.find(x => x.id === g.dataset.ref); if (!n) return;
    drag = { id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, k: svg.viewBox.baseVal.width / svg.getBoundingClientRect().width };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', e => { if (!drag) return; (d.pos ??= {})[drag.id] = { x: drag.ox + (e.clientX - drag.sx) * drag.k, y: drag.oy + (e.clientY - drag.sy) * drag.k }; draw(); });
  const end = () => { if (drag) { drag = null; save(); } };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  draw();

  const exp = async kind => {
    const r = renderSVG(p, d, { theme: 'light' }); if (r.empty) { toast('Nothing to export yet', 'err'); return; }
    if (kind === 'svg') download(`${slug(d.title)}.svg`, r.svg, 'image/svg+xml');
    else { const png = await svgToPng(r.svg, r.w, r.h, 2); download(`${slug(d.title)}.png`, new Blob([png.png], { type: 'image/png' })); }
  };
  const tools = card(null, null, h('div', { class: 'row' },
    h('div', { style: { minWidth: '220px', flex: 1 } }, field('Title', inp(d, 'title', save))), h('span', { class: 'badge info' }, DIAGRAM_TYPES[d.type]), h('span', { class: 'sp' }),
    d.type !== 'sequence' ? h('button', { class: 'btn', onclick: () => { d.pos = {}; save(); draw(); } }, 'Reset layout') : null,
    h('button', { class: 'btn', onclick: () => exp('svg') }, 'Export SVG'), h('button', { class: 'btn', onclick: () => exp('png') }, 'Export PNG'),
    h('button', { class: 'btn danger', onclick: () => { p.diagrams = p.diagrams.filter(x => x !== d); save(); rerender(); } }, 'Delete')));

  let stepsCard = null;
  if (d.type === 'sequence') {
    d.steps ??= [];
    const opts = entries(p).map(e => [e.id, e.name || '(unnamed)']);
    const list = h('div');
    const drawSteps = () => { list.replaceChildren(...d.steps.map((s, i) => h('div', { class: 'item' }, h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))' } },
      field(`${i + 1}. From`, sel(s, 'from', opts, save, draw)), field('To', sel(s, 'to', opts, save, draw)), field('Type', sel(s, 'kind', [['call', 'Call'], ['return', 'Return']], save, draw)),
      field('Message', inp(s, 'msg', () => { save(); draw(); }))),
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn sm', disabled: i === 0, onclick: () => { d.steps.splice(i - 1, 0, d.steps.splice(i, 1)[0]); save(); drawSteps(); draw(); } }, '↑'), h('button', { class: 'btn sm', disabled: i === d.steps.length - 1, onclick: () => { d.steps.splice(i + 1, 0, d.steps.splice(i, 1)[0]); save(); drawSteps(); draw(); } }, '↓'), h('button', { class: 'btn sm danger', onclick: () => { d.steps.splice(i, 1); save(); drawSteps(); draw(); } }, 'Remove'))))); };
    drawSteps();
    stepsCard = card('Interaction steps', [
      h('button', { class: 'btn sm', onclick: () => { d.steps = defaultSteps(p); save(); drawSteps(); draw(); } }, 'Rebuild from integrations'),
      h('button', { class: 'btn sm', disabled: opts.length < 2, onclick: () => { d.steps.push({ from: opts[0][0], to: opts[1][0], msg: '', kind: 'call' }); save(); drawSteps(); draw(); } }, '+ Step')], list);
  }
  return h('div', {}, head, tools, box, stepsCard);
}
