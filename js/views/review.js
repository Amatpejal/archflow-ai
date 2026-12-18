import { h, uid, toast, busy, fmt } from '../util.js';
import { card, badge, chk, empty } from '../ui.js';
import { aiReady, aiReview } from '../ai.js';
import { reviewRules, scoreOf } from '../offline.js';

export default function review({ p, save, repo, rerender }) {
  const R = p.review ??= null;
  function merge(newF, src) {
    const old = p.review?.findings || [];
    const keep = old.filter(f => f.src !== src);
    const prevResolved = new Set(old.filter(f => f.src === src && f.resolved).map(f => f.text));
    const fresh = newF.map(f => ({ id: uid('f_'), severity: ['High', 'Medium', 'Low'].includes(f.severity) ? f.severity : 'Medium', area: f.area || 'General', text: f.text || '', rec: f.rec || '', src, resolved: prevResolved.has(f.text) })).filter(f => f.text);
    const findings = [...keep, ...fresh];
    p.review = { runAt: Date.now(), findings, score: scoreOf(findings) };
    save(); rerender();
  }
  const bRules = h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => { merge(reviewRules(p, repo), 'offline'); toast('Rule-based review complete', 'ok'); }) }, 'Run rule-based review');
  const bAi = h('button', { class: 'btn', disabled: !aiReady(), title: aiReady() ? '' : 'Connect AI in Settings', onclick: e => busy(e.currentTarget, async () => { const r = await aiReview(p, repo); merge(r.findings || [], 'ai'); toast('AI review complete – findings are suggestions for you to assess', 'ok'); }) }, '✨ AI architecture review');
  const head = card('Architecture review', [bRules, bAi], h('p', { class: 'hint' }, 'Checks completeness, consistency, missing requirements, integration gaps, security, performance, reliability, risks and unresolved assumptions. The rule-based review runs offline; AI findings are advisory and clearly labelled.'));
  const rv = p.review;
  if (!rv) return h('div', {}, head, empty('No review has been run yet.'));
  const open = rv.findings.filter(f => !f.resolved);
  rv.score = scoreOf(rv.findings);
  const summary = card(null, null, h('div', { class: 'row' }, h('div', {}, h('div', { class: 'score' }, rv.score), h('small', { class: 'hint' }, 'Quality score')),
    h('div', { class: 'sp' }), ['High', 'Medium', 'Low'].map(s => badge(`${s}: ${open.filter(f => f.severity === s).length}`, s)), h('small', { class: 'hint' }, 'Last run ' + fmt.date(rv.runAt))));
  const groups = ['High', 'Medium', 'Low'].map(sev => {
    const items = rv.findings.filter(f => f.severity === sev);
    if (!items.length) return null;
    return card(`${sev} priority`, null, items.map(f => h('div', { class: 'item ' + (f.resolved ? 'rejected' : 'lvl-' + sev), style: { borderLeftColor: f.resolved ? undefined : undefined } },
      h('div', { class: 'item-h' }, badge(f.area, 'info'), f.src === 'ai' ? badge('AI', 'warn') : badge('Rule-based'), h('span', { class: 'sp' }), chk(f, 'resolved', 'Resolved / accepted', save, () => rerender())),
      h('p', { style: { margin: '2px 0' } }, f.text), f.rec ? h('p', { class: 'hint' }, '→ ' + f.rec) : null)));
  });
  return h('div', {}, head, summary, groups);
}
