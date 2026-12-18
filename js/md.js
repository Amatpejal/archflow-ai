// Tiny markdown-like dialect shared by HLD preview, editing and DOCX export.
// Supports: ## / ### headings, "- " bullets, | tables |, [diagram:ID], **bold**, [TODO: ...] markers.
export function parseBlocks(text) {
  const out = []; let para = [], list = null, table = null;
  const flush = () => {
    if (para.length) { out.push({ t: 'p', text: para.join(' ') }); para = []; }
    if (list) { out.push({ t: 'ul', items: list }); list = null; }
    if (table) { out.push({ t: 'table', rows: table }); table = null; }
  };
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trimEnd(); let m;
    if (!l.trim()) { flush(); continue; }
    if ((m = l.match(/^(#{2,4})\s+(.*)/))) { flush(); out.push({ t: 'h', l: Math.min(m[1].length, 3), text: m[2] }); continue; }
    if ((m = l.match(/^\[diagram:([^\]]+)\]$/))) { flush(); out.push({ t: 'diagram', id: m[1] }); continue; }
    if (l.startsWith('|')) {
      if (para.length || list) flush();
      const cells = l.replace(/^\||\|$/g, '').split('|').map(s => s.trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      (table ??= []).push(cells); continue;
    }
    if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (para.length || table) flush(); (list ??= []).push(m[1]); continue; }
    if (list || table) flush();
    para.push(l.trim());
  }
  flush();
  return out;
}

export function parseInline(text) {
  const out = []; const rx = /(\*\*[^*]+\*\*|\[(?:TODO|AI-proposed|Auto-suggested|Pending validation)[^\]]*\])/g;
  let last = 0, m; text = String(text ?? '');
  while ((m = rx.exec(text))) {
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    const s = m[0];
    out.push(s.startsWith('**') ? { t: s.slice(2, -2), b: 1 } : { t: s, hl: 1 });
    last = m.index + s.length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
