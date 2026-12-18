// Diagram engine. Diagrams are DERIVED from the solution (systems + integrations) so they can never drift
// from documented responsibilities; only layout positions and sequence steps are stored on the diagram.
export const DIAGRAM_TYPES = { context: 'System context', hla: 'High-level architecture', integration: 'System integration', dataflow: 'Data flow', sequence: 'Sequence' };

const PAL = {
  light: { bg: '#ffffff', fill: '#eaf1fb', stroke: '#3b5b8c', text: '#0f172a', edge: '#64748b', sub: '#64748b', ext: '#fff4e6', extS: '#c2410c', data: '#e8f7ef', dataS: '#047857', act: '#f7ecfb', actS: '#a21caf', box: '#94a3b8' },
  dark: { bg: '#0f172a', fill: '#1b2a44', stroke: '#7aa2e3', text: '#e2e8f0', edge: '#94a3b8', sub: '#94a3b8', ext: '#3a2a1a', extS: '#fb923c', data: '#10291f', dataS: '#34d399', act: '#2e1f3a', actS: '#e879f9', box: '#475569' }
};
const NW = 172, NH = 60, FONT = 'Segoe UI, Roboto, Helvetica, Arial, sans-serif';
let counter = 0;
const E = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const entries = p => p.solution.systems.filter(s => s.status !== 'rejected');
const layerOf = s => s.layer || ({ actor: 'channel', external: 'external', datastore: 'data' }[s.kind]) || 'core';

export function defaultSteps(p) {
  return p.solution.integrations.filter(i => i.status !== 'rejected').map(i => ({ from: i.from, to: i.to, msg: i.description || i.protocol || 'request', kind: 'call' }));
}

export function layout(p, d) {
  let list = entries(p);
  if (d.type === 'integration') list = list.filter(e => e.kind !== 'actor');
  const base = {};
  if (d.type === 'integration') {
    const n = list.length, R = Math.max(150, n * 38);
    list.forEach((e, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / Math.max(n, 1); base[e.id] = { x: R + Math.cos(a) * R * 1.25, y: R + Math.sin(a) * R * 0.8 }; });
  } else {
    let cols;
    if (d.type === 'context') cols = [list.filter(e => e.kind === 'actor'), list.filter(e => e.kind === 'system' || e.kind === 'datastore'), list.filter(e => e.kind === 'external')];
    else cols = ['channel', 'integration', 'core', 'data', 'external'].map(l => list.filter(e => layerOf(e) === l));
    cols = cols.filter(c => c.length);
    const rows = Math.max(1, ...cols.map(c => c.length));
    cols.forEach((c, ci) => c.forEach((e, ri) => { base[e.id] = { x: ci * (NW + 90), y: ri * (NH + 50) + (rows - c.length) * (NH + 50) / 2 }; }));
  }
  const nodes = list.map(e => { const o = d.pos?.[e.id]; const b = base[e.id] || { x: 0, y: 0 }; return { ...e, x: o ? o.x : b.x, y: o ? o.y : b.y, w: NW, h: NH }; });
  const ids = new Set(nodes.map(n => n.id));
  const edges = p.solution.integrations.filter(i => i.status !== 'rejected' && ids.has(i.from) && ids.has(i.to)).map(i => ({
    from: i.from, to: i.to,
    label: d.type === 'dataflow' ? (i.data || i.description || '') : d.type === 'context' ? (i.description || i.protocol || '') : (i.protocol || i.description || '')
  }));
  return { nodes, edges };
}

const wrap = (s, max = 20) => {
  const lines = []; let cur = '';
  for (const w of String(s || '').split(/\s+/).filter(Boolean)) { if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
};
const short = (s, n = 34) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function anchor(n, tx, ty) {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const t = Math.min(dx ? (n.w / 2) / Math.abs(dx) : 1e9, dy ? (n.h / 2) / Math.abs(dy) : 1e9);
  return [cx + dx * t, cy + dy * t];
}

function nodeSVG(n, C) {
  const { x, y, w, h } = n; let shape, fill = C.fill, stroke = C.stroke;
  if (n.kind === 'actor') { fill = C.act; stroke = C.actS; shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`; }
  else if (n.kind === 'external') { fill = C.ext; stroke = C.extS; shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-dasharray="6 4"/>`; }
  else if (n.kind === 'datastore') { fill = C.data; stroke = C.dataS; shape = `<path d="M${x} ${y + 9} a${w / 2} 9 0 0 1 ${w} 0 v${h - 18} a${w / 2} 9 0 0 1 -${w} 0 z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/><path d="M${x} ${y + 9} a${w / 2} 9 0 0 0 ${w} 0" fill="none" stroke="${stroke}" stroke-width="1.6"/>`; }
  else shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
  const lines = wrap(n.name, 20), cy = y + h / 2 + (n.kind === 'datastore' ? 4 : 0);
  const t = lines.map((l, i) => `<tspan x="${x + w / 2}" y="${cy - (lines.length - 1) * 8 + i * 16 + 4}">${E(l)}</tspan>`).join('');
  return `<g class="dn" data-ref="${E(n.id)}" style="cursor:grab">${shape}<text text-anchor="middle" font-size="13" font-weight="600" fill="${C.text}" font-family="${FONT}">${t}</text></g>`;
}

const empty = (msg, C) => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 120" width="520" height="120"><rect width="520" height="120" fill="${C.bg}"/><text x="260" y="64" text-anchor="middle" font-size="14" fill="${C.sub}" font-family="${FONT}">${E(msg)}</text></svg>`, w: 520, h: 120, empty: true, layout: { nodes: [], edges: [] } });

export function renderSVG(p, d, { theme = 'light' } = {}) {
  const C = PAL[theme] || PAL.light;
  if (d.type === 'sequence') return seq(p, d, C);
  const L = layout(p, d);
  if (!L.nodes.length) return empty('Add systems on the Solution tab to draw this diagram.', C);
  const id = 'ar' + (++counter);
  const byId = Object.fromEntries(L.nodes.map(n => [n.id, n]));
  const pair = {}; L.edges.forEach(e => { const k = [e.from, e.to].sort().join('|'); (pair[k] ??= []).push(e); });
  let edgesSvg = '', labelsSvg = '';
  for (const list of Object.values(pair)) list.forEach((e, i) => {
    const a = byId[e.from], b = byId[e.to];
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const off = (i - (list.length - 1) / 2) * 44 * (e.from < e.to ? 1 : -1);
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    const cx = (ax + bx) / 2 + (-dy / len) * off, cy = (ay + by) / 2 + (dx / len) * off;
    const [x1, y1] = anchor(a, cx, cy), [x2, y2] = anchor(b, cx, cy);
    edgesSvg += `<path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${C.edge}" stroke-width="1.6" marker-end="url(#${id})"/>`;
    if (e.label) {
      const lx = .25 * x1 + .5 * cx + .25 * x2, ly = .25 * y1 + .5 * cy + .25 * y2, t = short(e.label), w = t.length * 6.3 + 12;
      labelsSvg += `<rect x="${lx - w / 2}" y="${ly - 10}" width="${w}" height="18" rx="4" fill="${C.bg}" opacity=".92"/><text x="${lx}" y="${ly + 3}" text-anchor="middle" font-size="11" fill="${C.sub}" font-family="${FONT}">${E(t)}</text>`;
    }
  });
  let boundary = '';
  if (d.type === 'context') {
    const mid = L.nodes.filter(n => n.kind === 'system' || n.kind === 'datastore');
    if (mid.length) {
      const x0 = Math.min(...mid.map(n => n.x)) - 24, y0 = Math.min(...mid.map(n => n.y)) - 34, x1 = Math.max(...mid.map(n => n.x + n.w)) + 24, y1 = Math.max(...mid.map(n => n.y + n.h)) + 24;
      boundary = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="12" fill="none" stroke="${C.box}" stroke-width="1.2" stroke-dasharray="8 5"/><text x="${x0 + 10}" y="${y0 + 18}" font-size="11" fill="${C.sub}" font-family="${FONT}">Solution boundary</text>`;
    }
  }
  const minX = Math.min(...L.nodes.map(n => n.x)) - 50, minY = Math.min(...L.nodes.map(n => n.y)) - 56;
  const maxX = Math.max(...L.nodes.map(n => n.x + n.w)) + 50, maxY = Math.max(...L.nodes.map(n => n.y + n.h)) + 50;
  const W = Math.round(maxX - minX), H = Math.round(maxY - minY);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="${C.edge}"/></marker></defs><rect x="${minX}" y="${minY}" width="${W}" height="${H}" fill="${C.bg}"/>${boundary}${edgesSvg}${L.nodes.map(n => nodeSVG(n, C)).join('')}${labelsSvg}</svg>`;
  return { svg, w: W, h: H, layout: L };
}

function seq(p, d, C) {
  const es = entries(p), by = Object.fromEntries(es.map(e => [e.id, e]));
  const steps = (d.steps || []).filter(s => by[s.from] && by[s.to]);
  const ids = []; for (const s of steps) for (const k of [s.from, s.to]) if (!ids.includes(k)) ids.push(k);
  if (!ids.length) es.forEach(e => ids.push(e.id));
  if (!ids.length) return empty('Add systems on the Solution tab to draw this diagram.', C);
  const id = 'ar' + (++counter), colW = 190, X = i => 30 + i * colW + colW / 2, top = 20, headH = 46, y0 = top + headH + 36, rowH = 52;
  const W = ids.length * colW + 60, H = y0 + steps.length * rowH + 40;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="${C.edge}"/></marker></defs><rect width="${W}" height="${H}" fill="${C.bg}"/>`;
  ids.forEach((k, i) => {
    const e = by[k], x = X(i), lines = wrap(e.name, 20);
    s += `<line x1="${x}" y1="${top + headH}" x2="${x}" y2="${H - 20}" stroke="${C.box}" stroke-width="1.2" stroke-dasharray="5 5"/>`;
    s += `<rect x="${x - 78}" y="${top}" width="156" height="${headH}" rx="8" fill="${e.kind === 'actor' ? C.act : e.kind === 'external' ? C.ext : e.kind === 'datastore' ? C.data : C.fill}" stroke="${e.kind === 'actor' ? C.actS : e.kind === 'external' ? C.extS : e.kind === 'datastore' ? C.dataS : C.stroke}" stroke-width="1.5"/>`;
    s += `<text text-anchor="middle" font-size="12.5" font-weight="600" fill="${C.text}">${lines.map((l, j) => `<tspan x="${x}" y="${top + headH / 2 + 4 - (lines.length - 1) * 7 + j * 14}">${E(l)}</tspan>`).join('')}</text>`;
  });
  steps.forEach((st, i) => {
    const y = y0 + i * rowH, a = X(ids.indexOf(st.from)), b = X(ids.indexOf(st.to)), dash = st.kind === 'return' ? ' stroke-dasharray="6 4"' : '';
    const label = `${i + 1}. ${short(st.msg || '', 40)}`;
    if (a === b) {
      s += `<path d="M${a} ${y} h34 v22 h-34" fill="none" stroke="${C.edge}" stroke-width="1.5"${dash} marker-end="url(#${id})"/><text x="${a + 40}" y="${y + 4}" font-size="11.5" fill="${C.text}">${E(label)}</text>`;
    } else {
      s += `<line x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${C.edge}" stroke-width="1.5"${dash} marker-end="url(#${id})"/><text x="${(a + b) / 2}" y="${y - 7}" text-anchor="middle" font-size="11.5" fill="${C.text}">${E(label)}</text>`;
    }
  });
  return { svg: s + '</svg>', w: W, h: H, layout: { nodes: [], edges: [] } };
}

export function svgToPng(svg, w, h, scale = 2) {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(async b => res({ png: new Uint8Array(await b.arrayBuffer()), w, h }), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Diagram rasterisation failed')); };
    img.src = url;
  });
}
