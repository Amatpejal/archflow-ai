// Offline (no-AI) heuristics: requirement extraction, impact hints, repository matching, rule-based review.
import { IMPACT_CATS, norm, csv, allText } from './model.js';

const clean = s => s.replace(/^\s*(?:[-*•]|\d+[.)]|[a-z][.)])\s+/i, '').trim();
export function sentences(text) {
  const out = [];
  for (const line of String(text || '').split(/\n+/)) {
    const l = clean(line); if (!l) continue;
    for (const s of l.split(/[.!?;]+\s+/)) { const t = s.trim().replace(/[.!?;]+$/, ''); if (t.length >= 15) out.push(t); }
  }
  return out;
}

const RX = {
  nfr: /\b(performance|latency|throughput|tps|response time|availability|uptime|sla|scalab\w*|concurren\w*|capacity|reliab\w*|resilien\w*|disaster|rto|rpo|security|encrypt\w*|authenticat\w*|authoriz\w*|audit\w*|complian\w*|pci|gdpr|pdpa|privacy|retention|backup|monitoring|usability|accessib\w*|maintainab\w*|99\.\d+)\b/i,
  con: /\b(deadline|go-?live|budget|cut-?over|regulat\w*|mandatory|legacy|freeze|timeline|must use|no change|cannot be changed|due (by|on)|by (q[1-4]|end of))\b/i,
  br: /\b(rule|threshold|eligib\w*|maximum|minimum|at least|at most|not allowed|must not|cannot|exceed\w*|approval|approve\w*|policy)\b/i,
  fr: /\b(shall|must|should|needs? to|able to|allow\w*|enable\w*|support\w*|provide\w*|generate\w*|send\w*|display\w*|capture\w*|create\w*|update\w*|cancel\w*|submit\w*|notif\w*|calculat\w*|process\w*|record\w*|view|search|export|upload|issue|apply|register|validat\w*)\b/i,
  dep: /\b(depends? on|dependenc\w*|upstream|downstream|integrat\w*|interface\w*|api|third[- ]party|vendor|external system|sftp|queue|webhook|batch|feed)\b/i
};

const GAPS = [
  ['volumes and expected load', /\b(volume|tps|transactions? per|concurrent|peak|users?\b.*\b\d+|\d+\s*(users|requests|transactions))/i, 'What are the expected transaction volumes, peak load and growth?'],
  ['availability / SLA targets', /\b(sla|availability|uptime|rto|rpo|99\.)/i, 'What availability, RTO/RPO and support-hours targets apply?'],
  ['security and data classification', /\b(security|encrypt\w*|authenticat\w*|authoriz\w*|pii|personal data|pdpa|gdpr|pci|sensitive)/i, 'What is the data classification and what security/privacy controls are required?'],
  ['data migration', /\b(migrat\w*|historical data|existing data|conversion|data load|backfill)/i, 'Is existing data to be migrated, and what are the volumes, cut-over and rollback approach?'],
  ['error handling and exceptions', /\b(error|exception|fail\w*|retry|reject\w*|timeout)/i, 'How should failures, rejections, retries and reconciliation be handled?'],
  ['reporting and financial impact', /\b(report\w*|reconcil\w*|finance|financial|revenue|billing|accounting|ledger)/i, 'Are there reporting, reconciliation or financial-accounting impacts?'],
  ['testing and acceptance', /\b(test\w*|uat|sit\b|acceptance)/i, 'What testing scope, environments and acceptance criteria are expected?'],
  ['timeline and release plan', /\b(deadline|go-?live|timeline|release|phase|milestone|schedule)/i, 'What are the target dates, release phases and dependencies on other deliveries?'],
  ['users, roles and channels', /\b(user|customer|operator|admin\w*|actor|role|channel|agent)/i, 'Who are the users/roles and which channels are affected?'],
  ['rollback and operations', /\b(rollback|fallback|support|operational|monitoring|runbook|housekeeping)/i, 'What operational, monitoring, support and rollback procedures are needed?']
];

const TECH = [
  [/\b(api|rest|integrat\w*|interface)/i, 'Define API/interface contracts, versioning, authentication and idempotency for new or changed interfaces.'],
  [/\b(batch|file|sftp|csv)/i, 'Batch/file interfaces: agree schedule, file format, volume, validation and rerun handling.'],
  [/\b(notif\w*|sms|email|push)/i, 'Notification channel: delivery guarantees, templates, opt-out/consent and retry strategy.'],
  [/\b(payment|card|wallet)/i, 'Payments: consider PCI scope, reconciliation, refunds and failure handling.'],
  [/\b(report\w*|dashboard|analytics)/i, 'Reporting: decide source of truth, data refresh frequency and access control.'],
  [/\b(migrat\w*|legacy|conversion)/i, 'Migration: plan data mapping, validation, parallel-run and rollback.'],
  [/\b(real-?time|instant|immediate)/i, 'Real-time behaviour: assess latency budget, event-driven vs synchronous calls and back-pressure.'],
  [/\b(personal|customer data|pii|privacy)/i, 'Personal data: confirm consent, retention, masking and audit logging requirements.'],
  [/\b(cloud|infrastructure|server|hosting)/i, 'Infrastructure: confirm hosting model, environments, capacity sizing and licensing/CAPEX.']
];

export function analyze(text) {
  const items = []; const seen = new Set();
  const push = (kind, t) => { const k = kind + norm(t); if (seen.has(k)) return; seen.add(k); items.push({ kind, text: t }); };
  for (const s of sentences(text)) {
    let kind = null;
    if (RX.nfr.test(s)) kind = 'NFR';
    else if (RX.con.test(s)) kind = 'CON';
    else if (/^(if|when|unless|where)\b/i.test(s) || RX.br.test(s)) kind = 'BR';
    else if (RX.fr.test(s)) kind = 'FR';
    if (kind) push(kind, s);
    if (RX.dep.test(s) && kind !== 'CON') push('DEP', s);
  }
  const all = String(text || '');
  for (const [label, rx, q] of GAPS) if (!rx.test(all)) { push('GAP', `No information provided on ${label}.`); push('Q', q); }
  for (const [rx, t] of TECH) if (rx.test(all)) push('TC', t);
  return { items };
}

// ---------- impacts ----------
const IMPACT_RX = {
  'Customer experience impacts': /\b(customer|user|portal|app|mobile|web|channel|notification|ux|screen|journey|self-service)/gi,
  'System integration impacts': /\b(integrat\w*|api|interface|upstream|downstream|message|queue|sftp|webhook|third[- ]party)/gi,
  'Capacity and performance': /\b(volume|tps|throughput|latency|performance|concurrent|peak|scal\w*|capacity)/gi,
  'Data migration': /\b(migrat\w*|historical|legacy data|conversion|cut-?over|data load|backfill)/gi,
  'Operational changes': /\b(operat\w*|support|process|manual|monitor\w*|runbook|helpdesk|training|sop|batch)/gi,
  'Financial reporting': /\b(report\w*|reconcil\w*|finance|accounting|revenue|billing|invoice|ledger|tax|settlement|charge)/gi,
  'Infrastructure and CAPEX': /\b(infrastructure|server|hardware|licen[sc]e|capex|cloud|storage|network|database)/gi
};
export function suggestImpacts(p) {
  const text = allText(p); const out = [];
  const frs = p.reqs.filter(r => r.kind === 'FR' && r.status !== 'rejected').length;
  if (frs) out.push({ category: 'Functional impacts', level: frs > 8 ? 'High' : frs > 3 ? 'Medium' : 'Low', text: `${frs} functional requirement(s) captured. Architect to describe the functional changes per system.` });
  for (const [cat, rx] of Object.entries(IMPACT_RX)) {
    const hits = [...new Set((text.match(rx) || []).map(x => x.toLowerCase()))];
    if (hits.length) out.push({ category: cat, level: hits.length > 2 ? 'Medium' : 'Low', text: `Potential impact indicated by: ${hits.slice(0, 6).join(', ')}. Architect to assess and describe the actual impact.` });
  }
  if (p.solution.integrations.length && !out.find(o => o.category === 'System integration impacts')) out.push({ category: 'System integration impacts', level: 'Medium', text: `${p.solution.integrations.length} integration(s) defined in the solution.` });
  out.push({ category: 'Security', level: 'Medium', text: 'Review authentication, authorisation, data protection and audit logging for new or changed interfaces and data.' });
  out.push({ category: 'Testing requirements', level: 'Medium', text: 'Plan unit, SIT, UAT and regression testing for all impacted systems and interfaces.' });
  return { impacts: out, risks: [] };
}

// ---------- repository matching ----------
const layerFor = t => ({ Channel: ['system', 'channel'], Middleware: ['system', 'integration'], Database: ['datastore', 'data'], External: ['external', 'external'], 'Third-party': ['external', 'external'] }[t] || ['system', 'core']);
export function suggestSolution(p, repo) {
  const text = norm(allText(p)); const have = new Set(p.solution.systems.map(s => s.systemId).filter(Boolean));
  const cands = [];
  for (const s of repo) {
    if (have.has(s.id)) continue;
    let score = 0; const nm = norm(s.name);
    if (nm && text.includes(nm)) score += 6;
    for (const a of csv(s.keywords)) if (norm(a) && text.includes(norm(a))) score += 4;
    const toks = new Set(norm(s.responsibilities).split(' ').filter(w => w.length > 4)); let hit = 0;
    for (const w of toks) if (text.includes(w)) hit++;
    score += Math.min(hit, 4) * 0.75;
    if (score >= 4) cands.push({ s, score });
  }
  cands.sort((a, b) => b.score - a.score);
  const systems = cands.slice(0, 8).map(({ s }) => {
    const [kind, layer] = layerFor(s.type);
    return { systemId: s.id, name: s.name, kind, layer, role: String(s.responsibilities || s.description || '').split('\n')[0], change: '', note: 'Matched on name/keywords/responsibilities found in the requirements – architect to confirm.' };
  });
  const ids = new Set([...have, ...systems.map(s => s.systemId)]);
  const integrations = [];
  for (const s of repo) if (ids.has(s.id)) for (const i of s.integrations || []) if (ids.has(i.targetId))
    integrations.push({ fromSystemId: s.id, toSystemId: i.targetId, protocol: i.protocol, description: i.description });
  return { systems, integrations };
}

// ---------- rule-based review ----------
export function reviewRules(p, repo) {
  const F = [], s = p.solution;
  const add = (severity, area, text, rec) => F.push({ severity, area, text, rec, src: 'offline' });
  const live = a => (a || []).filter(x => x.status !== 'rejected');
  const reqs = live(p.reqs), sys = live(s.systems), ints = live(s.integrations), ids = new Set(sys.map(x => x.id));
  const of = k => reqs.filter(r => r.kind === k);
  const txt = [p.requirementsText, s.approach, ...sys.map(x => x.role + ' ' + x.change), ...ints.map(i => i.description + ' ' + i.errorHandling), ...s.decisions.map(d => d.decision + ' ' + d.rationale)].join(' ');

  if (!of('FR').length) add('High', 'Completeness', 'No functional requirements are captured.', 'Run the requirements analysis or add functional requirements before designing.');
  const unv = reqs.filter(r => r.status === 'proposed').length;
  if (unv) add('Medium', 'Unresolved assumptions', `${unv} requirement item(s) are still AI/auto-suggested and unvalidated.`, 'Accept, edit or reject each proposal on the Requirements tab.');
  if (!of('NFR').length) add('Medium', 'Missing requirements', 'No non-functional requirements (performance, availability, security, etc.) captured.', 'Capture NFRs or confirm they are out of scope.');
  const openQ = of('Q').filter(q => !String(q.answer || '').trim()).length;
  if (openQ) add('Medium', 'Missing requirements', `${openQ} clarification question(s) remain unanswered.`, 'Obtain answers from stakeholders and record them against each question.');
  if (of('GAP').length) add('Low', 'Missing requirements', `${of('GAP').length} missing-information item(s) are open.`, 'Resolve or explicitly accept each gap.');
  const asm = of('ASM').filter(a => a.status === 'proposed').length;
  if (asm) add('Medium', 'Unresolved assumptions', `${asm} assumption(s) are unvalidated.`, 'Validate assumptions with owners or convert them into confirmed facts.');

  if (!sys.length) add('High', 'Completeness', 'The solution has no impacted systems or actors defined.', 'Add systems on the Solution tab (use “Add from repository” or “Suggest”).');
  if (!String(s.approach).trim()) add('Medium', 'Completeness', 'No solution approach has been written.', 'Summarise the proposed approach on the Solution tab.');
  if (live(s.options).length && !live(s.options).some(o => o.chosen)) add('Medium', 'Architecture quality', 'Options are listed but none is selected as the preferred option.', 'Select the preferred option and record why in a decision.');
  if (!live(s.options).length && sys.length) add('Low', 'Architecture quality', 'No alternative solution options were evaluated.', 'Document at least one alternative and why it was not chosen.');
  const noRole = sys.filter(x => !String(x.role || '').trim());
  if (noRole.length) add('Medium', 'Completeness', `System responsibilities missing for: ${noRole.map(x => x.name || '(unnamed)').join(', ')}.`, 'Define what each system is responsible for in this solution.');
  const noChange = sys.filter(x => x.kind === 'system' && !String(x.change || '').trim());
  if (noChange.length) add('Low', 'Completeness', `Change description missing for: ${noChange.map(x => x.name).join(', ')}.`, 'Describe what changes in each system.');

  for (const i of ints) {
    if (!ids.has(i.from) || !ids.has(i.to)) add('High', 'Consistency', 'An integration references a system that no longer exists in the solution.', 'Fix or delete the integration so diagrams and HLD stay consistent.');
  }
  const noProto = ints.filter(i => !String(i.protocol || '').trim());
  if (noProto.length) add('Medium', 'Integration gaps', `${noProto.length} integration(s) have no protocol/integration pattern.`, 'Specify protocol (REST, MQ, batch …) for every interface.');
  const noErr = ints.filter(i => !String(i.errorHandling || '').trim());
  if (ints.length && noErr.length) add('Medium', 'Reliability', `${noErr.length} integration(s) have no error-handling approach.`, 'Define timeouts, retries, idempotency, failure notification and reconciliation.');
  if (ints.length && !/(retry|timeout|fallback|dead.?letter|idempot|circuit)/i.test(txt)) add('Medium', 'Reliability', 'No retry / timeout / fallback / idempotency approach is documented anywhere.', 'Record resilience patterns in integrations or an architecture decision.');
  const linked = new Set(ints.flatMap(i => [i.from, i.to]));
  const orphans = sys.filter(x => x.kind !== 'actor' && sys.length > 1 && !linked.has(x.id));
  if (orphans.length) add('Low', 'Integration gaps', `No integration defined for: ${orphans.map(x => x.name).join(', ')}.`, 'Add the missing integrations or remove systems that are not affected.');
  const actorsNo = sys.filter(x => x.kind === 'actor' && !linked.has(x.id));
  if (actorsNo.length) add('Low', 'Integration gaps', `Actor(s) without any interaction: ${actorsNo.map(x => x.name).join(', ')}.`, 'Connect actors to the system they use.');
  for (const x of sys) if (x.systemId && !repo.find(r => r.id === x.systemId)) add('Medium', 'Consistency', `“${x.name}” links to a repository system that was deleted.`, 'Re-link it to the repository or clear the link.');

  const imp = p.impacts || {}; const un = IMPACT_CATS.filter(c => !imp[c] || imp[c].level === 'Not assessed');
  if (imp.Security?.level === undefined || imp.Security.level === 'Not assessed') add(ints.length ? 'High' : 'Medium', 'Security', 'Security impact has not been assessed.', 'Assess authentication, authorisation, data protection, audit and threat exposure.');
  if (un.filter(c => c !== 'Security').length) add('Low', 'Completeness', `Impact categories not assessed: ${un.filter(c => c !== 'Security').join(', ')}.`, 'Assess each category, or mark it as “None”.');
  const noDesc = Object.entries(imp).filter(([, v]) => ['Medium', 'High'].includes(v.level) && !String(v.text || '').trim());
  if (noDesc.length) add('Medium', 'Completeness', `Medium/High impact without description: ${noDesc.map(e => e[0]).join(', ')}.`, 'Describe the impact and its mitigation.');
  const notVal = Object.values(imp).filter(v => v.level && v.level !== 'Not assessed' && !v.validated).length;
  if (notVal) add('Low', 'Unresolved assumptions', `${notVal} impact assessment(s) are not marked as validated by the architect.`, 'Review and tick “Validated”.');
  const perfNfr = of('NFR').some(r => /performance|latency|throughput|tps|response|capacity|concurren/i.test(r.text));
  if (!perfNfr && !(imp['Capacity and performance']?.text)) add('Medium', 'Performance', 'No performance or capacity targets are documented.', 'Capture volumes, response-time targets and capacity assumptions.');
  if (!live(p.risks).length) add('Medium', 'Risks and dependencies', 'No risks or dependencies have been recorded.', 'Record key delivery, technical and operational risks with mitigations.');
  if (!live(s.decisions).length) add('Medium', 'Architecture quality', 'No architecture decisions are recorded.', 'Capture the key decisions and rationale.');
  if (!p.diagrams.length) add('Medium', 'Completeness', 'No architecture diagrams have been created.', 'Create at least a context and a high-level architecture diagram.');
  else {
    if (!p.diagrams.some(d => d.type === 'context')) add('Low', 'Completeness', 'No system context diagram.', 'Add a context diagram.');
    for (const d of p.diagrams.filter(d => d.type === 'sequence')) {
      if (!(d.steps || []).length) add('Low', 'Completeness', `Sequence diagram “${d.title}” has no steps.`, 'Add interaction steps.');
      else if (d.steps.some(st => !ids.has(st.from) || !ids.has(st.to))) add('High', 'Consistency', `Sequence diagram “${d.title}” references systems removed from the solution.`, 'Update or remove the affected steps.');
    }
  }
  return F;
}
export const scoreOf = fs => Math.max(0, 100 - fs.filter(f => !f.resolved).reduce((a, f) => a + ({ High: 12, Medium: 5, Low: 2 }[f.severity] || 2), 0));
