import { h, uid, toast, busy } from '../util.js';
import { card, field, inp, sel, chk, srcBadge, reviewBtns, badge, empty } from '../ui.js';
import { IMPACT_CATS, LEVELS } from '../model.js';
import { aiReady, aiImpacts } from '../ai.js';
import { suggestImpacts } from '../offline.js';

const matchCat = n => IMPACT_CATS.find(c => c.toLowerCase() === String(n).toLowerCase()) || IMPACT_CATS.find(c => String(n).toLowerCase().includes(c.toLowerCase().split(' ')[0]));

export default function impact({ p, save, repo, rerender }) {
  function apply(res, src) {
    let n = 0, skipped = 0;
    for (const i of res.impacts || []) {
      const cat = matchCat(i.category); if (!cat) continue;
      const cur = p.impacts[cat];
      if (cur && cur.level && cur.level !== 'Not assessed' && (cur.src === 'user' || cur.validated)) { skipped++; continue; }
      p.impacts[cat] = { level: LEVELS.includes(i.level) ? i.level : 'Medium', text: String(i.text || ''), src, status: 'proposed', validated: false }; n++;
    }
    let r = 0;
    for (const x of res.risks || []) { if (!x.text || p.risks.some(y => y.text === x.text)) continue; p.risks.push({ id: uid('k_'), type: x.type === 'Dependency' ? 'Dependency' : 'Risk', text: x.text, severity: x.severity || 'Medium', mitigation: x.mitigation || '', src, status: 'proposed' }); r++; }
    save(); toast(`${n} impact(s) and ${r} risk(s) proposed${skipped ? `; ${skipped} validated assessment(s) left untouched` : ''}`, 'ok'); rerender();
  }
  const run = (mode, btn) => busy(btn, async () => apply(mode === 'ai' ? await aiImpacts(p, repo) : suggestImpacts(p), mode === 'ai' ? 'ai' : 'offline'));

  const head = card('System impact assessment', [
    h('button', { class: 'btn primary', disabled: !aiReady(), title: aiReady() ? '' : 'Connect AI in Settings', onclick: e => run('ai', e.currentTarget) }, '✨ Suggest with AI'),
    h('button', { class: 'btn', onclick: e => run('offline', e.currentTarget) }, 'Suggest offline')],
    h('p', { class: 'hint' }, 'Suggestions never overwrite an assessment you wrote or validated. Every AI or rule-based impact stays “proposed” until you validate it.'));

  const cats = IMPACT_CATS.map(c => {
    const e = p.impacts[c] ??= { level: 'Not assessed', text: '', src: 'user', status: 'confirmed', validated: false };
    const wrap = h('div', { class: 'item ' + (e.status === 'proposed' ? 'proposed' : '') + ' lvl-' + e.level });
    wrap.append(h('div', { class: 'item-h' }, h('strong', {}, c), e.level !== 'Not assessed' ? srcBadge(e) : null, h('span', { class: 'sp' }), reviewBtns(e, save, rerender), h('div', { style: { width: '150px' } }, sel(e, 'level', LEVELS, save, v => { if (v !== 'Not assessed' && !e.text) e.src = 'user'; rerender(); }))),
      inp(e, 'text', (...a) => { if (e.src !== 'user' && e.status !== 'proposed') {} save(); }, { area: true, rows: 3, ph: 'Describe the impact, affected systems/teams and mitigation…' }),
      e.level !== 'Not assessed' ? h('div', { style: { marginTop: '6px' } }, chk(e, 'validated', 'Validated by architect', save, v => { if (v && e.status === 'proposed') e.status = 'confirmed'; save(); rerender(); })) : null);
    return wrap;
  });

  const risks = card('Risks & dependencies', h('button', { class: 'btn sm', onclick: () => { p.risks.push({ id: uid('k_'), type: 'Risk', text: '', severity: 'Medium', mitigation: '', src: 'user', status: 'confirmed' }); save(); rerender(); } }, '+ Add'),
    p.risks.length ? p.risks.map(r => h('div', { class: 'item ' + r.status },
      h('div', { class: 'item-h' }, srcBadge(r), h('span', { class: 'sp' }), reviewBtns(r, save, rerender), h('button', { class: 'btn ghost sm', onclick: () => { p.risks = p.risks.filter(x => x !== r); save(); rerender(); } }, '🗑')),
      h('div', { class: 'grid' }, field('Type', sel(r, 'type', ['Risk', 'Dependency'], save)), field('Severity', sel(r, 'severity', ['Low', 'Medium', 'High'], save))),
      h('div', { class: 'grid c2', style: { marginTop: '8px' } }, field('Description', inp(r, 'text', save, { area: true, rows: 2 })), field('Mitigation / action', inp(r, 'mitigation', save, { area: true, rows: 2 }))))) : empty('No risks or dependencies recorded.'));
  return h('div', {}, head, h('div', { class: 'card' }, cats), risks);
}
