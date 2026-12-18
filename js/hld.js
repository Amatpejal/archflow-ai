// HLD generator: builds every section from project data so the document always matches the architecture.
import { REQ_KINDS, IMPACT_CATS, LAYERS, lines, norm } from './model.js';
import { parseBlocks } from './md.js';
import { DIAGRAM_TYPES } from './diagram.js';

export const SECTION_DEFS = [
  ['intro', 'Introduction and Background'], ['objectives', 'Business Objectives'], ['scope', 'Scope'],
  ['frs', 'Functional Requirements'], ['nfrs', 'Non-Functional Requirements'], ['current', 'Current Architecture'],
  ['proposed', 'Proposed Architecture'], ['diagrams', 'Architecture Diagrams'], ['responsibilities', 'System Responsibilities'],
  ['integration', 'Integration Design'], ['dataflows', 'Data Flows'], ['security', 'Security Considerations'],
  ['performance', 'Performance Considerations'], ['impact', 'System Impact Assessment'], ['risks', 'Risks and Dependencies'],
  ['assumptions', 'Assumptions'], ['decisions', 'Architecture Decisions'], ['appendix', 'References and Appendices']
].map(([key, title]) => ({ key, title }));
export const BUILTIN_TEMPLATES = [
  { id: 'std', name: 'Standard HLD (all sections)', keys: SECTION_DEFS.map(s => s.key) },
  { id: 'lite', name: 'Concise HLD', keys: ['intro', 'scope', 'frs', 'nfrs', 'proposed', 'diagrams', 'responsibilities', 'integration', 'security', 'impact', 'risks', 'assumptions', 'decisions'] }
];
export const defTitle = key => SECTION_DEFS.find(s => s.key === key)?.title || key;

export function sectionsFor(keys, old = []) {
  const out = keys.map(k => { const o = old.find(s => s.key === k); return { key: k, title: o?.title || defTitle(k), enabled: true, manual: o?.manual || '', manualSnap: o?.manualSnap, aiAssisted: o?.aiAssisted }; });
  for (const s of old) if (!out.find(o => o.key === s.key)) out.push({ ...s, enabled: false });
  return out;
}

const live = a => (a || []).filter(x => x.status !== 'rejected');
const tag = i => i.status === 'proposed' && i.src && i.src !== 'user' ? (i.src === 'ai' ? ' [AI-proposed, pending validation]' : i.src === 'offline' ? ' [Auto-suggested, pending validation]' : ' [Pending validation]') : '';
const cell = s => String(s ?? '').replace(/\|/g, '/').replace(/\n+/g, ' ').trim() || '–';
const todo = s => `[TODO: ${s}]`;
const tbl = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.map(cell).join(' | ') + ' |')].join('\n');
const bul = a => a.map(x => '- ' + x).join('\n');
const nameOf = (p, id) => p.solution.systems.find(s => s.id === id)?.name || '(unknown system)';
const layerName = k => LAYERS.find(l => l[0] === k)?.[1] || '';
const kindName = k => ({ system: 'System', actor: 'Actor', external: 'External', datastore: 'Data store' }[k] || k);
const of = (p, k) => live(p.reqs).filter(r => r.kind === k);

const G = {
  intro: p => {
    const info = tbl(['Item', 'Detail'], [['Name', p.name], ['Type', p.type], ['Reference', p.ref], ['Owner', p.owner], ['Status', p.status]]);
    return `## Purpose\nThis High-Level Design (HLD) describes the proposed solution architecture for **${p.name || 'the initiative'}**${p.ref ? ` (${p.ref})` : ''}. It records the requirements, impacted systems, integration design, architecture decisions, risks and assumptions agreed for the solution.\n\n## Background\n${p.summary || todo('Describe the business background and context')}\n\n${info}`;
  },
  objectives: p => { const o = lines(p.objectives); return o.length ? bul(o) : todo('List the business objectives (Overview tab → Business objectives)'); },
  scope: p => {
    const i = lines(p.scopeIn), o = lines(p.scopeOut), sys = live(p.solution.systems).filter(s => s.kind !== 'actor');
    const L = ['## In Scope', i.length ? bul(i) : todo('Define what is in scope'), '## Out of Scope', o.length ? bul(o) : todo('Define what is out of scope')];
    if (sys.length) L.push('## Systems in Scope', bul(sys.map(s => s.name + tag(s))));
    return L.join('\n\n');
  },
  frs: p => {
    const fr = of(p, 'FR'), br = of(p, 'BR'), con = of(p, 'CON');
    const L = [];
    if (fr.length) L.push(tbl(['ID', 'Requirement', 'Validation'], fr.map((r, i) => [`FR-${String(i + 1).padStart(3, '0')}`, r.text, r.status === 'proposed' ? 'Unvalidated' : 'Confirmed'])));
    else L.push(todo('Capture functional requirements'));
    if (br.length) L.push('## Business Rules', bul(br.map(r => r.text + tag(r))));
    if (con.length) L.push('## Constraints', bul(con.map(r => r.text + tag(r))));
    return L.join('\n\n');
  },
  nfrs: p => {
    const n = of(p, 'NFR');
    return n.length ? tbl(['ID', 'Non-functional requirement', 'Validation'], n.map((r, i) => [`NFR-${String(i + 1).padStart(3, '0')}`, r.text, r.status === 'proposed' ? 'Unvalidated' : 'Confirmed'])) : todo('Capture non-functional requirements (performance, availability, security, …)');
  },
  current: (p, repo) => {
    const rows = live(p.solution.systems).filter(s => s.systemId).map(s => ({ s, r: repo.find(x => x.id === s.systemId) })).filter(x => x.r);
    if (!rows.length) return todo('Link impacted systems to the System Repository to document the current architecture');
    const L = [tbl(['System', 'Type', 'Technology', 'Current responsibilities'], rows.map(({ r }) => [r.name, r.type, r.technology, String(r.responsibilities || r.description || '').split('\n').filter(Boolean).join('; ')]))];
    const ids = new Set(rows.map(x => x.r.id)), rel = [];
    for (const { r } of rows) for (const i of r.integrations || []) if (ids.has(i.targetId)) rel.push([r.name, repo.find(x => x.id === i.targetId)?.name, i.protocol, i.description]);
    if (rel.length) L.push('## Existing Integrations', tbl(['From', 'To', 'Protocol', 'Description'], rel));
    return L.join('\n\n');
  },
  proposed: p => {
    const s = p.solution, L = [];
    L.push((s.approach || todo('Describe the proposed solution approach')) + (s.approachAI ? ' [AI-proposed, pending validation]' : ''));
    const opts = live(s.options);
    if (opts.length) {
      L.push('## Solution Options Considered', tbl(['Option', 'Description', 'Advantages', 'Disadvantages', 'Selected'], opts.map(o => [o.name + tag(o), o.description, o.pros, o.cons, o.chosen ? 'Yes' : ''])));
      if (!opts.some(o => o.chosen)) L.push(todo('Select the preferred solution option'));
    } else L.push(todo('Document the solution options considered'));
    const es = live(s.systems).filter(e => e.kind !== 'actor');
    if (es.length) L.push('## Summary of Changes by System', bul(es.map(e => `**${e.name}**${tag(e)}: ${e.change || todo('describe the change')}`)));
    if (p.diagrams.length) L.push('Architecture diagrams are provided in the section “Architecture Diagrams”.');
    return L.join('\n\n');
  },
  diagrams: p => p.diagrams.length ? p.diagrams.map(d => `## ${d.title || DIAGRAM_TYPES[d.type]}\n[diagram:${d.id}]`).join('\n\n') : todo('Create architecture diagrams (Diagrams tab)'),
  responsibilities: p => {
    const es = live(p.solution.systems);
    return es.length ? tbl(['System', 'Type', 'Layer', 'Responsibility in this solution', 'Change'], es.map(e => [e.name + tag(e), kindName(e.kind), layerName(e.layer || ({ actor: 'channel', external: 'external', datastore: 'data' }[e.kind]) || 'core'), e.role || todo('define responsibility'), e.change])) : todo('Define impacted systems and their responsibilities (Solution tab)');
  },
  integration: p => {
    const ints = live(p.solution.integrations);
    if (!ints.length) return todo('Define integrations between systems (Solution tab)');
    const L = [tbl(['From', 'To', 'Protocol', 'Description', 'Error handling'], ints.map(i => [nameOf(p, i.from), nameOf(p, i.to), i.protocol, i.description + tag(i), i.errorHandling || todo('define error handling')]))];
    for (const d of p.diagrams.filter(d => d.type === 'sequence' && (d.steps || []).length))
      L.push(`## Interaction Sequence – ${d.title}`, tbl(['#', 'From', 'To', 'Message'], d.steps.map((s, i) => [String(i + 1), nameOf(p, s.from), nameOf(p, s.to), (s.kind === 'return' ? '(return) ' : '') + s.msg])));
    return L.join('\n\n');
  },
  dataflows: p => {
    const f = live(p.solution.integrations).filter(i => String(i.data || '').trim());
    return f.length ? tbl(['Source', 'Destination', 'Data exchanged', 'Mechanism'], f.map(i => [nameOf(p, i.from), nameOf(p, i.to), i.data, i.protocol])) : todo('Describe the data exchanged on each integration (“Data exchanged” field on the Solution tab)');
  },
  security: p => {
    const L = [], im = p.impacts?.Security;
    if (im?.text) L.push(`**Assessed impact: ${im.level}.** ${im.text}${im.validated ? '' : ' [Pending validation]'}`);
    const n = of(p, 'NFR').filter(r => /secur|encrypt|auth|audit|privacy|pdpa|gdpr|pci|complian|retention/i.test(r.text));
    if (n.length) L.push('## Security Requirements', bul(n.map(r => r.text)));
    const tc = of(p, 'TC').filter(r => /secur|privacy|personal|pci|consent|encrypt/i.test(r.text));
    if (tc.length) L.push('## Considerations', bul(tc.map(r => r.text + tag(r))));
    if (!L.length) L.push(todo('Describe authentication, authorisation, data protection, audit and compliance considerations'));
    return L.join('\n\n');
  },
  performance: p => {
    const L = [], im = p.impacts?.['Capacity and performance'];
    if (im?.text) L.push(`**Assessed impact: ${im.level}.** ${im.text}${im.validated ? '' : ' [Pending validation]'}`);
    const n = of(p, 'NFR').filter(r => /perform|latency|throughput|tps|response|capacity|concurren|scal|availab|sla|rto|rpo/i.test(r.text));
    if (n.length) L.push('## Performance and Availability Requirements', bul(n.map(r => r.text)));
    if (!L.length) L.push(todo('Document volumes, response-time targets, capacity and availability considerations'));
    return L.join('\n\n');
  },
  impact: p => {
    const imp = p.impacts || {}, done = IMPACT_CATS.filter(c => imp[c] && imp[c].level && imp[c].level !== 'Not assessed' && imp[c].status !== 'rejected');
    const L = [];
    if (done.length) L.push(tbl(['Category', 'Level', 'Assessment', 'Validated'], done.map(c => [c, imp[c].level, imp[c].text, imp[c].validated ? 'Yes' : 'No' + tag(imp[c])])));
    const miss = IMPACT_CATS.filter(c => !done.includes(c));
    if (miss.length) L.push(todo('Assess impact categories: ' + miss.join(', ')));
    return L.join('\n\n');
  },
  risks: p => {
    const r = live(p.risks), dep = of(p, 'DEP');
    const L = [];
    if (r.length) L.push(tbl(['Type', 'Description', 'Severity', 'Mitigation'], r.map(x => [x.type, x.text + tag(x), x.severity, x.mitigation || todo('define mitigation')])));
    else L.push(todo('Record project and technical risks and dependencies'));
    if (dep.length) L.push('## Identified Dependencies', bul(dep.map(d => d.text + tag(d))));
    return L.join('\n\n');
  },
  assumptions: p => {
    const a = of(p, 'ASM'), q = of(p, 'Q').filter(x => !String(x.answer || '').trim()), L = [];
    L.push(a.length ? bul(a.map(x => x.text + tag(x))) : todo('List the assumptions made for this design'));
    if (q.length) L.push('## Open Questions', bul(q.map(x => x.text)));
    return L.join('\n\n');
  },
  decisions: p => {
    const d = live(p.solution.decisions);
    if (!d.length) return todo('Record architecture decisions with rationale');
    return d.map((x, i) => `## AD-${String(i + 1).padStart(2, '0')} ${x.title}${tag(x)}\n${bul([`**Status:** ${x.dstate || 'Proposed'}`, `**Context:** ${x.context || '–'}`, `**Decision:** ${x.decision || '–'}`, `**Rationale:** ${x.rationale || '–'}`])}`).join('\n\n');
  },
  appendix: (p, repo) => {
    const L = [];
    if (p.sources.length) L.push('## Source Documents', bul(p.sources.map(s => s.name)));
    const es = live(p.solution.systems).filter(s => s.systemId);
    if (es.length) L.push('## Repository Systems Referenced', bul(es.map(s => s.name)));
    L.push('## About This Document', 'Generated with ArchFlow AI from the architecture data held for this project. Items marked [AI-proposed], [Auto-suggested] or [Pending validation] have not yet been validated by the architect. Items marked [TODO] are incomplete.');
    return L.join('\n\n');
  }
};

export function buildSections(p, repo) {
  return p.hld.sections.filter(s => s.enabled).map(s => {
    const gen = G[s.key] ? G[s.key](p, repo) : todo('Write this section');
    const manual = (s.manual || '').trim(), text = manual || gen;
    return { key: s.key, title: s.title, text, generated: gen, isManual: !!manual, stale: !!manual && s.manualSnap !== undefined && s.manualSnap !== gen, todos: (text.match(/\[TODO[^\]]*\]/g) || []).length };
  });
}

export function docModel(p, repo) {
  const secs = buildSections(p, repo);
  const dTitle = id => { const d = p.diagrams.find(x => x.id === id); return d ? (d.title || DIAGRAM_TYPES[d.type]) : ''; };
  return {
    meta: { ...p.hld.meta },
    sections: secs.map((s, i) => ({ key: s.key, title: `${i + 1}. ${s.title}`, todos: s.todos, blocks: parseBlocks(s.text).map(b => b.t === 'diagram' ? { ...b, title: dTitle(b.id) } : b) }))
  };
}

export function toMarkdown(p, repo) {
  const m = p.hld.meta;
  return `# ${m.title}\n\n${[m.subtitle, m.docRef && 'Ref: ' + m.docRef, m.version && 'Version: ' + m.version, m.date, m.author].filter(Boolean).join(' · ')}\n\n` +
    buildSections(p, repo).map((s, i) => `## ${i + 1}. ${s.title}\n\n${s.text.replace(/^## /gm, '### ').replace(/\[diagram:([^\]]+)\]/g, (_, id) => `*(see diagram: ${p.diagrams.find(d => d.id === id)?.title || id})*`)}`).join('\n\n') + '\n';
}

export { norm };
