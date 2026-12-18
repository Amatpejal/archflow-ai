// AI layer. No credentials are ever shipped in code. Two secure modes:
//  - "proxy":  requests go to YOUR endpoint (e.g. Cloudflare Worker, see worker/proxy.js) which holds the key.
//  - "direct": personal use; the key is typed at runtime and kept in this browser only (session by default).
import { settings } from './db.js';
import { REQ_KINDS, IMPACT_CATS, LAYERS, KIND_ORDER } from './model.js';

const KEY = 'af_api_key';
export const getKey = () => sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || '';
export function setKey(k, remember) {
  sessionStorage.removeItem(KEY); localStorage.removeItem(KEY);
  if (k) (remember ? localStorage : sessionStorage).setItem(KEY, k);
}
export const PROVIDERS = {
  openai: { label: 'OpenAI-compatible (chat/completions)', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
  anthropic: { label: 'Anthropic Claude (messages)', url: 'https://api.anthropic.com/v1/messages', model: 'claude-sonnet-5-5' },
  gemini: { label: 'Google Gemini (generateContent)', url: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', model: 'gemini-2.5-flash' }
};
export function aiReady() {
  if (settings.aiMode === 'proxy') return !!settings.endpoint;
  if (settings.aiMode === 'direct') return !!(getKey() || settings.endpoint);
  return false;
}
export const aiLabel = () => settings.aiMode === 'proxy' ? 'AI · proxy' : settings.aiMode === 'direct' ? 'AI · direct' : 'Offline';

export async function aiChat(messages, { system = '', temperature = 0.2 } = {}) {
  if (!aiReady()) throw new Error('AI is not configured. Open Settings to connect a secure proxy or a personal key – offline tools remain available.');
  const p = settings.provider, P = PROVIDERS[p], model = settings.model || P.model;
  let url, headers = { 'Content-Type': 'application/json' }, body;
  if (p === 'openai') body = { model, temperature, messages: [system && { role: 'system', content: system }, ...messages].filter(Boolean) };
  else if (p === 'anthropic') body = { model, max_tokens: 4096, temperature, system, messages };
  else body = { systemInstruction: { parts: [{ text: system }] }, contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { temperature } };
  const key = getKey();
  if (settings.aiMode === 'proxy') { url = settings.endpoint; if (key) headers['x-archflow-token'] = key; }
  else {
    url = (settings.endpoint || P.url).replace('{model}', encodeURIComponent(model));
    if (key) {
      if (p === 'openai') headers.Authorization = 'Bearer ' + key;
      else if (p === 'anthropic') { headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01'; headers['anthropic-dangerous-direct-browser-access'] = 'true'; }
      else headers['x-goog-api-key'] = key;
    }
  }
  let res;
  try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch (e) { throw new Error('Could not reach the AI service (network or CORS problem). You are still able to use the offline tools.'); }
  if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(`AI service error ${res.status}: ${t.slice(0, 220)}`); }
  const j = await res.json();
  const text = p === 'openai' ? j.choices?.[0]?.message?.content : p === 'anthropic' ? (j.content || []).map(c => c.text || '').join('') : (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('');
  if (!text) throw new Error('The AI service returned an empty response.');
  return text;
}

export function parseJSON(t) {
  t = String(t).replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* ignore */ } }
  throw new Error('The AI response was not valid JSON. Try again or use the offline tool.');
}

const SYS = `You are an expert enterprise solution architect assisting an architect.
Rules: use ONLY facts present in the provided context. Never invent business requirements, systems or system capabilities. Anything you infer must be phrased as an assumption or question. If a system is not in the repository, say it is a candidate to be confirmed. Be concise and practical. Everything you produce will be reviewed by a human architect.`;
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + ' …[truncated]' : s; };

export function context(p, repo, { solution = true } = {}) {
  const L = [`PROJECT: ${p.name} (${p.type}${p.ref ? ' ' + p.ref : ''}) status=${p.status}`];
  if (p.summary) L.push('SUMMARY: ' + clip(p.summary, 1200));
  if (p.objectives) L.push('OBJECTIVES: ' + clip(p.objectives, 800));
  if (p.scopeIn || p.scopeOut) L.push(`SCOPE IN: ${clip(p.scopeIn, 500)} | OUT: ${clip(p.scopeOut, 500)}`);
  if (p.requirementsText) L.push('REQUIREMENTS TEXT:\n' + clip(p.requirementsText, 6000));
  let budget = 8000; for (const s of p.sources || []) { if (!s.text || budget <= 0) continue; const t = clip(s.text, Math.min(3500, budget)); budget -= t.length; L.push(`DOCUMENT ${s.name}:\n${t}`); }
  const rs = p.reqs.filter(r => r.status !== 'rejected');
  if (rs.length) L.push('CAPTURED ITEMS:\n' + rs.slice(0, 80).map(r => `- [${r.kind}${r.status === 'proposed' ? ', unvalidated' : ''}] ${clip(r.text, 240)}`).join('\n'));
  if (repo.length) L.push('SYSTEM REPOSITORY:\n' + repo.slice(0, 60).map(s => `- ${s.name} (${s.type}): ${clip(s.description, 140)}; responsibilities: ${clip(String(s.responsibilities || '').replace(/\n/g, '; '), 220)}; tech: ${s.technology || '?'}; integrates with: ${(s.integrations || []).map(i => (repo.find(x => x.id === i.targetId)?.name || '?') + ' via ' + (i.protocol || '?')).join(', ') || 'n/a'}`).join('\n'));
  if (solution) {
    const s = p.solution;
    if (s.approach) L.push('SOLUTION APPROACH: ' + clip(s.approach, 1200));
    if (s.systems.length) L.push('SOLUTION SYSTEMS:\n' + s.systems.filter(x => x.status !== 'rejected').map(x => `- ${x.name} [${x.kind}] role: ${clip(x.role, 160)}; change: ${clip(x.change, 200)}`).join('\n'));
    if (s.integrations.length) L.push('SOLUTION INTEGRATIONS:\n' + s.integrations.filter(x => x.status !== 'rejected').map(i => `- ${nm(p, i.from)} -> ${nm(p, i.to)} ${i.protocol || '?'}: ${clip(i.description, 120)} data=${clip(i.data, 80)} errors=${clip(i.errorHandling, 100)}`).join('\n'));
    if (s.decisions.length) L.push('DECISIONS:\n' + s.decisions.map(d => `- ${d.title}: ${clip(d.decision, 160)}`).join('\n'));
    const imp = Object.entries(p.impacts || {}).filter(([, v]) => v.level && v.level !== 'Not assessed');
    if (imp.length) L.push('IMPACTS:\n' + imp.map(([k, v]) => `- ${k}: ${v.level} – ${clip(v.text, 200)}`).join('\n'));
  }
  return L.join('\n\n');
}
const nm = (p, id) => p.solution.systems.find(s => s.id === id)?.name || '?';

async function json(prompt) { return parseJSON(await aiChat([{ role: 'user', content: prompt }], { system: SYS + '\nRespond with a single JSON object only – no prose, no markdown.' })); }

export async function aiAnalyze(p, repo) {
  const r = await json(`${context(p, repo, { solution: false })}\n\nTASK: Analyse the business requirements. Return JSON {"items":[{"kind":"FR|NFR|BR|CON|DEP|GAP|Q|TC|ASM","text":"..."}]}.
Kinds: ${KIND_ORDER.map(k => k + '=' + REQ_KINDS[k]).join(', ')}.
Extract functional & non-functional requirements, business rules, constraints and dependencies that are stated in the text; list missing information (GAP), clarification questions (Q), potential technical considerations (TC) and any assumptions you had to make (ASM). Do not restate the same point twice; do not invent facts.`);
  return { items: (r.items || []).filter(i => REQ_KINDS[i.kind] && i.text) };
}

export async function aiImpacts(p, repo) {
  return json(`${context(p, repo)}\n\nTASK: Identify potential impacts. Return JSON {"impacts":[{"category":"<one of: ${IMPACT_CATS.join(' | ')}>","level":"None|Low|Medium|High","text":"..."}],"risks":[{"type":"Risk|Dependency","text":"...","severity":"Low|Medium|High","mitigation":"..."}]}. Only include categories where the context gives a basis; say what is unknown instead of guessing.`);
}

export async function aiSolution(p, repo) {
  return json(`${context(p, repo)}\n\nTASK: Propose a solution design. Return JSON {"approach":"...","options":[{"name":"","description":"","pros":"","cons":""}],"systems":[{"name":"","kind":"system|actor|external|datastore","layer":"${LAYERS.map(l => l[0]).join('|')}","role":"","change":""}],"integrations":[{"from":"<system name>","to":"<system name>","protocol":"","description":"","data":"","errorHandling":""}],"decisions":[{"title":"","context":"","decision":"","rationale":""}],"assumptions":["..."]}.
Prefer systems from the SYSTEM REPOSITORY (use the exact names). Mark anything not in the repository as a candidate in "change". Provide 2-3 options when meaningful.`);
}

export async function aiReview(p, repo) {
  return json(`${context(p, repo)}\n\nTASK: Review this architecture for completeness, consistency, missing requirements, integration gaps, security, performance, reliability/exception handling, risks/dependencies, unresolved assumptions and overall quality. Return JSON {"findings":[{"severity":"High|Medium|Low","area":"","text":"","rec":""}]}. Be specific and reference items by name.`);
}

export async function aiPolish(title, text) {
  return aiChat([{ role: 'user', content: `Improve the writing of this HLD section "${title}". Keep every fact, table, bullet list, [diagram:...] marker and [TODO: ...] marker. Do not add new facts, systems or requirements. Use the same simple markdown (## headings, "- " bullets, | tables |). Return only the revised section.\n\n${text}` }], { system: SYS });
}

export async function aiAssistant(p, repo, history, msg) {
  const ctx = p ? context(p, repo) : 'No project is open. Give general solution-architecture guidance.';
  const sys = SYS + '\nAnswer in concise markdown (## headings, "- " bullets, tables allowed). When you rely on an assumption, say so.\n\nCONTEXT:\n' + ctx;
  return aiChat([...history.slice(-10).map(m => ({ role: m.role, content: m.content })), { role: 'user', content: msg }], { system: sys, temperature: 0.3 });
}
