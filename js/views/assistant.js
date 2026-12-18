import { h, toast, esc } from '../util.js';
import { cache, settings, saveSettings, saveSoon } from '../db.js';
import { aiReady, aiAssistant } from '../ai.js';
import { analyze } from '../offline.js';
import { reviewRules } from '../offline.js';
import { norm } from '../model.js';
import { KB_TYPES } from './kb.js';

function md(t) {
  const lines = String(t).split('\n'); let out = '', ul = false, tb = false;
  const inl = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const close = () => { if (ul) { out += '</ul>'; ul = false; } if (tb) { out += '</tbody></table>'; tb = false; } };
  for (const l of lines) {
    let m;
    if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); out += `<p><b>${inl(m[1])}</b></p>`; }
    else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (!ul) { close(); out += '<ul>'; ul = true; } out += `<li>${inl(m[1])}</li>`; }
    else if (l.startsWith('|')) { const c = l.replace(/^\||\|$/g, '').split('|').map(x => x.trim()); if (c.every(x => /^:?-+:?$/.test(x))) continue; if (!tb) { close(); out += '<table><tbody>'; tb = true; } out += `<tr>${c.map(x => `<td>${inl(x)}</td>`).join('')}</tr>`; }
    else if (!l.trim()) close();
    else { close(); out += `<p>${inl(l)}</p>`; }
  }
  close(); return out;
}

function offlineAnswer(p, msg) {
  const q = norm(msg);
  if (/review|check|gap|missing/.test(q) && p) { const f = reviewRules(p, cache.systems); return f.length ? '**Rule-based review findings:**\n' + f.slice(0, 12).map(x => `- **${x.severity}** (${x.area}): ${x.text}`).join('\n') : 'No issues detected by the rule-based review.'; }
  if (/analy|requirement|extract/.test(q) && p) { const r = analyze(p.requirementsText + '\n' + msg); return `Rule-based extraction found **${r.items.length}** items. Run “Analyze offline” on the Requirements tab to add them as proposals.`; }
  const hits = cache.knowledge.map(k => ({ k, s: norm(msg).split(' ').filter(w => w.length > 3).reduce((a, w) => a + (norm(k.title + ' ' + k.tags + ' ' + k.content).includes(w) ? 1 : 0), 0) })).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 3);
  if (hits.length) return '**From your knowledge base:**\n' + hits.map(({ k }) => `- **${k.title}** – ${k.content.slice(0, 220).replace(/\n/g, ' ')}…`).join('\n');
  return 'AI is not connected, so I can only do offline checks. Try asking me to **review** the current project, **analyze requirements**, or search your knowledge base (e.g. “retry pattern”). Connect AI in Settings for open-ended help.';
}

export function createAssistant(getProject) {
  const msgs = h('div', { class: 'msgs' });
  const input = h('textarea', { class: 'in', rows: 2, placeholder: 'Ask about requirements, options, impacts, diagrams, HLD quality…', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } });
  const hist = () => { const p = getProject(); return p ? (p.chat ??= []) : (settings.chat ??= []); };
  const persist = () => { const p = getProject(); if (p) saveSoon('projects', p); else saveSettings(); };
  function draw() {
    const H = hist();
    msgs.replaceChildren(...(H.length ? H : [{ role: 'assistant', content: aiReady() ? 'Hi! I can see the current project (requirements, systems, integrations, impacts). What would you like to work on?' : 'AI is not connected – I can run offline reviews and search your knowledge base. Connect AI in Settings for full assistance.' }]).map(m => h('div', { class: 'msg ' + m.role }, m.role === 'assistant' && H.length ? h('small', { class: 'hint' }, 'AI-generated – verify') : null, h('div', { html: md(m.content) }))));
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function send(text) {
    const t = (text ?? input.value).trim(); if (!t) return; input.value = '';
    const H = hist(), p = getProject();
    H.push({ role: 'user', content: t }); draw();
    msgs.append(h('div', { class: 'msg' }, 'Thinking…')); msgs.scrollTop = msgs.scrollHeight;
    let ans;
    try { ans = aiReady() ? await aiAssistant(p, cache.systems, H.slice(0, -1), t) : offlineAnswer(p, t); }
    catch (e) { ans = `⚠️ ${e.message}\n\n` + offlineAnswer(p, t); }
    H.push({ role: 'assistant', content: ans }); if (H.length > 40) H.splice(0, H.length - 40);
    persist(); draw();
  }
  const quick = ['Review this design', 'Compare solution options', 'What impacts am I missing?', 'Suggest clarification questions', 'How can I improve the HLD?'];
  const el = h('aside', { class: 'drawer', 'aria-label': 'AI assistant' },
    h('div', { class: 'dlg-h' }, h('h3', {}, '✨ Architecture assistant'), h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { hist().length = 0; persist(); draw(); } }, 'Clear'), h('button', { class: 'btn ghost sm', onclick: () => el.classList.remove('open') }, '✕'))),
    msgs, h('div', { class: 'chips' }, quick.map(q => h('button', { class: 'chip', onclick: () => send(q) }, q))),
    h('div', { style: { padding: '0 14px 14px', display: 'flex', gap: '8px' } }, input, h('button', { class: 'btn primary', onclick: () => send() }, 'Send')));
  return { el, toggle: () => { el.classList.toggle('open'); draw(); if (el.classList.contains('open')) input.focus(); }, refresh: draw };
}
