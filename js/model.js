// Domain model: constants, factories and helpers shared by every module.
import { uid } from './util.js';

export const REQ_KINDS = {
  FR: 'Functional Requirement', NFR: 'Non-Functional Requirement', BR: 'Business Rule', CON: 'Constraint',
  DEP: 'Dependency', ASM: 'Assumption', TC: 'Technical Consideration', GAP: 'Missing Information', Q: 'Clarification Question'
};
export const KIND_ORDER = ['FR', 'NFR', 'BR', 'CON', 'DEP', 'ASM', 'TC', 'GAP', 'Q'];
export const IMPACT_CATS = ['Functional impacts', 'Customer experience impacts', 'System integration impacts', 'Capacity and performance', 'Security', 'Testing requirements', 'Data migration', 'Operational changes', 'Financial reporting', 'Infrastructure and CAPEX'];
export const LEVELS = ['Not assessed', 'None', 'Low', 'Medium', 'High'];
export const STATUSES = ['Draft', 'In Progress', 'In Review', 'Approved', 'On Hold', 'Closed'];
export const PTYPES = ['Project', 'CR', 'SR', 'Initiative'];
export const ENTRY_KINDS = [['system', 'System'], ['actor', 'Actor / User'], ['external', 'External system'], ['datastore', 'Data store']];
export const LAYERS = [['channel', 'Channels / Actors'], ['integration', 'Integration / Middleware'], ['core', 'Core systems'], ['data', 'Data'], ['external', 'External']];
export const REPO_TYPES = ['Core System', 'Channel', 'Middleware', 'Database', 'Platform', 'External', 'Third-party'];
export const PROTOCOLS = ['REST API', 'SOAP', 'gRPC', 'GraphQL', 'Message queue', 'Event streaming (Kafka)', 'Batch file / SFTP', 'Database link', 'Webhook', 'Event bus', 'ETL'];
export const DEFAULT_DELIVERABLES = ['Business requirements baselined', 'Impact assessment', 'Solution options & recommendation', 'Architecture diagrams', 'Architecture review', 'HLD document issued'];

export const newProject = (o = {}) => ensure({
  id: uid('p_'), name: '', type: 'Project', ref: '', status: 'Draft', owner: '', summary: '',
  deliverables: DEFAULT_DELIVERABLES.map(n => ({ id: uid('d_'), name: n, done: false })), ...o
});

export function ensure(p) {
  p.sources ??= []; p.reqs ??= []; p.impacts ??= {}; p.risks ??= [];
  p.solution ??= {}; const s = p.solution;
  s.approach ??= ''; s.options ??= []; s.systems ??= []; s.integrations ??= []; s.decisions ??= [];
  p.diagrams ??= []; p.deliverables ??= []; p.chat ??= [];
  p.objectives ??= ''; p.scopeIn ??= ''; p.scopeOut ??= ''; p.requirementsText ??= ''; p.summary ??= '';
  return p;
}

export const newSystem = (o = {}) => ({
  id: uid('sys_'), name: '', type: 'Core System', description: '', responsibilities: '', technology: '', owner: '',
  keywords: '', patterns: '', notes: '', integrations: [], ...o
});

export const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const csv = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
export const lines = s => String(s || '').split('\n').map(x => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);

export function labelOf(p, r) {
  const same = p.reqs.filter(x => x.kind === r.kind);
  return `${r.kind}-${String(same.indexOf(r) + 1).padStart(3, '0')}`;
}

export function addReqs(p, items, src) {
  const seen = new Set(p.reqs.map(r => r.kind + '|' + norm(r.text)));
  let n = 0;
  for (const it of items) {
    const kind = REQ_KINDS[it.kind] ? it.kind : null;
    const text = String(it.text || '').trim();
    if (!kind || !text) continue;
    const k = kind + '|' + norm(text);
    if (seen.has(k)) continue;
    seen.add(k);
    p.reqs.push({ id: uid('r_'), kind, text, src, status: 'proposed' });
    n++;
  }
  return n;
}

export function pendingCount(p) {
  const prop = a => (a || []).filter(x => x.status === 'proposed').length;
  const s = p.solution || {};
  return prop(p.reqs) + prop(Object.values(p.impacts || {})) + prop(p.risks) + prop(s.systems) + prop(s.integrations) + prop(s.options) + prop(s.decisions) + (s.approachAI ? 1 : 0);
}

export function stages(p) {
  const imp = Object.values(p.impacts || {});
  return [
    { id: 'requirements', label: 'Requirements', done: p.reqs.some(r => r.status !== 'rejected' && (r.kind === 'FR' || r.kind === 'NFR')) },
    { id: 'impact', label: 'Impact', done: imp.some(i => i.level && i.level !== 'Not assessed') },
    { id: 'solution', label: 'Solution', done: p.solution.systems.length > 0 },
    { id: 'diagrams', label: 'Diagrams', done: p.diagrams.length > 0 },
    { id: 'review', label: 'Review', done: !!p.review },
    { id: 'hld', label: 'HLD', done: !!(p.hld && p.hld.generatedAt) }
  ];
}
export const progress = p => Math.round(stages(p).filter(s => s.done).length / 6 * 100);

export const allText = p => [p.summary, p.objectives, p.requirementsText, ...(p.sources || []).map(s => s.text), ...p.reqs.filter(r => r.status !== 'rejected').map(r => r.text), p.solution.approach].filter(Boolean).join('\n');
