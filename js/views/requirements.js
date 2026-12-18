import { h, toast, uid, fmt, busy, download } from '../util.js';
import { putFile, getFile, delFile } from '../db.js';
import { docxText } from '../zip.js';
import { card, field, inp, srcBadge, reviewBtns, badge, empty } from '../ui.js';
import { REQ_KINDS, KIND_ORDER, labelOf, addReqs, allText } from '../model.js';
import { aiReady, aiAnalyze } from '../ai.js';
import { analyze } from '../offline.js';

const TEXT_EXT = ['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml', 'html', 'htm'];

export default function requirements({ p, save, repo, rerender }) {
  const st = { onlyProposed: false };

  async function addFiles(files) {
    for (const f of files) {
      let text = '', note = ''; const ext = f.name.split('.').pop().toLowerCase();
      try {
        if (ext === 'docx') text = await docxText(f);
        else if (ext === 'html' || ext === 'htm') text = new DOMParser().parseFromString(await f.text(), 'text/html').body.textContent;
        else if (TEXT_EXT.includes(ext) || f.type.startsWith('text/')) text = await f.text();
        else note = 'Text could not be extracted offline for this file type – paste the relevant text into the box above or into this document\'s text area.';
      } catch (e) { note = 'Could not read this file: ' + e.message; }
      const fileId = await putFile(f);
      p.sources.push({ id: uid('s_'), name: f.name, size: f.size, text: text.slice(0, 200000), fileId, note });
    }
    save(); rerender(); toast(`${files.length} file(s) added`, 'ok');
  }

  async function run(mode, btn) {
    if (allText({ ...p, reqs: [], solution: { approach: '' }, summary: '', objectives: '' }).trim().length < 20) { toast('Add some requirement text or upload a document first', 'err'); return; }
    await busy(btn, async () => {
      const res = mode === 'ai' ? await aiAnalyze(p, repo) : analyze([p.requirementsText, ...p.sources.map(s => s.text)].join('\n'));
      const n = addReqs(p, res.items, mode === 'ai' ? 'ai' : 'offline');
      save(); toast(n ? `${n} item(s) proposed – review each one below` : 'No new items found', n ? 'ok' : ''); rerender();
    });
  }

  const fileIn = h('input', { type: 'file', multiple: true, hidden: true, onchange: e => addFiles([...e.target.files]) });
  const drop = h('div', { class: 'empty', style: { marginTop: '10px' }, ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); } },
    'Drop documents here (.docx, .txt, .md, .csv, .json, .html) or ', h('a', { href: '#', onclick: e => { e.preventDefault(); fileIn.click(); } }, 'browse'), fileIn);

  const srcList = h('div', {}, p.sources.map(s => h('div', { class: 'item' },
    h('div', { class: 'item-h' }, h('strong', {}, s.name), h('small', { class: 'hint' }, `${fmt.size(s.size)} · ${(s.text || '').length.toLocaleString()} characters extracted`), h('span', { class: 'sp' }),
      s.fileId ? h('button', { class: 'btn sm', onclick: async () => { const f = await getFile(s.fileId); if (f) download(f.name, f.blob); } }, 'Download original') : null,
      h('button', { class: 'btn sm danger', onclick: async () => { p.sources = p.sources.filter(x => x !== s); if (s.fileId) await delFile(s.fileId); save(); rerender(); } }, 'Remove')),
    s.note ? h('p', { class: 'hint' }, s.note) : null,
    h('details', {}, h('summary', { class: 'hint' }, 'View / edit extracted text'), inp(s, 'text', save, { area: true, rows: 8 })))));

  const input = card('Business requirements', null,
    field('Enter or paste requirements', inp(p, 'requirementsText', save, { area: true, rows: 9, ph: 'Paste the business requirement, CR/SR description, emails, meeting notes…' })),
    drop, p.sources.length ? h('div', { style: { marginTop: '10px' } }, srcList) : null);

  const bAi = h('button', { class: 'btn primary', disabled: !aiReady(), title: aiReady() ? '' : 'Connect AI in Settings', onclick: e => run('ai', e.currentTarget) }, '✨ Analyze with AI');
  const bOff = h('button', { class: 'btn', onclick: e => run('offline', e.currentTarget) }, 'Analyze offline (rules)');
  const live = p.reqs.filter(r => r.status !== 'rejected');
  const counts = KIND_ORDER.map(k => [k, live.filter(r => r.kind === k).length]).filter(x => x[1]);
  const pend = p.reqs.filter(r => r.status === 'proposed').length;
  const toolbar = card('Analysis', null, h('div', { class: 'row' }, bAi, bOff, h('span', { class: 'sp' }),
    pend ? h('button', { class: 'btn ok', onclick: () => { p.reqs.forEach(r => { if (r.status === 'proposed') r.status = 'confirmed'; }); save(); rerender(); } }, `Accept all ${pend} proposed`) : null,
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.onlyProposed, onchange: e => { st.onlyProposed = e.target.checked; draw(); } }), 'Show proposed only')),
    h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Items you type yourself are “Confirmed”. AI and rule-based results arrive as “proposed” assumptions until you accept, edit or reject them – nothing is treated as fact automatically.'),
    counts.length ? h('div', { class: 'row', style: { marginTop: '6px' } }, counts.map(([k, n]) => badge(`${REQ_KINDS[k]}: ${n}`, 'info'))) : null);

  const groups = h('div');
  function draw() {
    groups.replaceChildren(...KIND_ORDER.map(k => {
      const items = p.reqs.filter(r => r.kind === k && (!st.onlyProposed || r.status === 'proposed'));
      return card(`${REQ_KINDS[k]}s`, h('button', { class: 'btn sm', onclick: () => { p.reqs.push({ id: uid('r_'), kind: k, text: '', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add'),
        items.length ? items.map(r => h('div', { class: 'item ' + r.status },
          h('div', { class: 'item-h' }, h('strong', { class: 'idl' }, labelOf(p, r)), srcBadge(r), h('span', { class: 'sp' }), reviewBtns(r, save, rerender),
            h('button', { class: 'btn ghost sm', title: 'Delete', onclick: () => { p.reqs = p.reqs.filter(x => x !== r); save(); rerender(); } }, '🗑')),
          inp(r, 'text', save, { area: true, rows: 2 }),
          k === 'Q' ? h('div', { style: { marginTop: '6px' } }, inp(r, 'answer', save, { area: true, rows: 2, ph: 'Answer / clarification received…' })) : null)) : empty('None yet'));
    }));
  }
  draw();
  return h('div', {}, input, toolbar, groups);
}
