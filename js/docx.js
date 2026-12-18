// Dependency-free DOCX generator: headings, TOC, tables, bullets, embedded PNG diagrams, header/footer.
import { makeZip } from './zip.js';
import { parseInline } from './md.js';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const X = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const run = (r, extra = '') => `<w:r><w:rPr>${r.b ? '<w:b/>' : ''}${extra}${r.hl ? '<w:highlight w:val="yellow"/>' : ''}</w:rPr><w:t xml:space="preserve">${X(r.t)}</w:t></w:r>`;
const runs = (text, extra = '', forceBold = false) => parseInline(text).map(r => run(forceBold ? { ...r, b: 1 } : r, extra)).join('') || run({ t: '' });
const para = (inner, { style, num, jc, keepNext } = {}) =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keepNext ? '<w:keepNext/>' : ''}${num ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>${inner}</w:p>`;
const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const field = (instr, result) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${result}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;

function table(rows, { header = true } = {}) {
  const n = Math.max(1, ...rows.map(r => r.length));
  const wts = Array.from({ length: n }, (_, c) => Math.pow(Math.min(60, Math.max(6, ...rows.map(r => String(r[c] ?? '').length))), 0.7));
  const sum = wts.reduce((a, b) => a + b, 0);
  const ws = wts.map(w => Math.max(700, Math.round(9000 * w / sum)));
  let x = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${ws.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
  rows.forEach((r, ri) => {
    const head = header && ri === 0;
    x += `<w:tr>${head ? '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}`;
    for (let c = 0; c < n; c++) {
      x += `<w:tc><w:tcPr><w:tcW w:w="${ws[c]}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="1F3A5F"/>' : (!header && c === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2F7"/>' : '')}</w:tcPr>`
        + para(runs(r[c] ?? '', head ? '<w:color w:val="FFFFFF"/>' : '', head || (!header && c === 0)), { style: 'TableText' }) + '</w:tc>';
    }
    x += '</w:tr>';
  });
  return x + '</w:tbl>' + para('');
}

export async function buildDocx(model, images = {}) {
  const meta = model.meta || {};
  const media = []; let imgN = 0;
  const drawing = (img, caption) => {
    const rid = 'rIdImg' + (++imgN);
    media.push({ rid, name: `image${imgN}.png`, data: img.png });
    const maxW = 5700000; let cx = maxW, cy = Math.round(maxW * img.h / img.w);
    if (cy > 7600000) { cy = 7600000; cx = Math.round(cy * img.w / img.h); }
    return para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${imgN}" name="Diagram ${imgN}" descr="${X(caption || '')}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${imgN}" name="image${imgN}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, { jc: 'center', keepNext: true })
      + (caption ? para(runs(caption), { style: 'Caption', jc: 'center' }) : '');
  };

  let body = '';
  // ---- title page ----
  body += para(runs(meta.title || 'High-Level Design'), { style: 'Title' });
  if (meta.subtitle) body += para(runs(meta.subtitle), { style: 'Subtitle' });
  body += para('');
  const kv = [['Document reference', meta.docRef], ['Version', meta.version], ['Date', meta.date], ['Author', meta.author], ['Organisation', meta.org], ['Status', meta.status]].filter(r => r[1]);
  if (kv.length) body += table(kv, { header: false });
  body += pageBreak;
  // ---- TOC ----
  body += para(runs('Table of Contents'), { style: 'TOCHeading' });
  body += para(field('TOC \\o "1-3" \\h \\z \\u', 'Right-click and choose “Update Field” to build the table of contents.'));
  body += pageBreak;
  // ---- sections ----
  for (const s of model.sections) {
    body += para(runs(s.title), { style: 'Heading1' });
    for (const b of s.blocks) {
      if (b.t === 'h') body += para(runs(b.text), { style: 'Heading' + (b.l === 2 ? 2 : 3) });
      else if (b.t === 'p') body += para(runs(b.text));
      else if (b.t === 'ul') body += b.items.map(i => para(runs(i), { style: 'ListParagraph', num: true })).join('');
      else if (b.t === 'table') body += table(b.rows);
      else if (b.t === 'diagram') {
        const img = images[b.id];
        body += img ? drawing(img, b.title) : para(runs('[TODO: diagram "' + (b.title || b.id) + '" is not available]'));
      }
    }
  }
  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1300" w:left="1440" w:header="708" w:footer="600" w:gutter="0"/></w:sectPr>';
  const documentXml = `${HDR}<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;

  const hdr = `${HDR}<w:hdr ${NS}>${para(runs(meta.title || ''), { style: 'Header', jc: 'right' })}</w:hdr>`;
  const ftr = `${HDR}<w:ftr ${NS}>${para(run({ t: (meta.status ? meta.status + ' · ' : '') + (meta.version ? 'v' + String(meta.version).replace(/^v/i, '') + ' · ' : '') + 'Page ' }, '<w:sz w:val="18"/>') + field('PAGE', '1') + run({ t: ' of ' }, '<w:sz w:val="18"/>') + field('NUMPAGES', '1'), { style: 'Footer', jc: 'center' })}</w:ftr>`;

  const hs = (id, name, sz, color, extra = '', outline = null) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${extra}${outline !== null ? `<w:outlineLvl w:val="${outline}"/>` : ''}</w:pPr><w:rPr><w:b/><w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
  const styles = `${HDR}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + hs('Title', 'Title', 56, '1F3A5F', '<w:spacing w:before="2400" w:after="200"/>')
    + hs('Subtitle', 'Subtitle', 30, '5B6B7F', '<w:spacing w:after="400"/>')
    + hs('Heading1', 'heading 1', 32, '1F3A5F', '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="B8C4D6"/></w:pBdr><w:spacing w:before="360" w:after="140"/>', 0)
    + hs('Heading2', 'heading 2', 26, '2F5C8F', '<w:keepNext/><w:spacing w:before="240" w:after="100"/>', 1)
    + hs('Heading3', 'heading 3', 23, '3B3B3B', '<w:keepNext/><w:spacing w:before="200" w:after="80"/>', 2)
    + hs('TOCHeading', 'TOC Heading', 32, '1F3A5F', '<w:spacing w:after="200"/>')
    + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:i/><w:color w:val="5B6B7F"/><w:sz w:val="18"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="7A8799"/><w:sz w:val="18"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="7A8799"/><w:sz w:val="18"/></w:rPr></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/><w:left w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/><w:right w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="A0AEC0"/></w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '</w:styles>';

  const numbering = `${HDR}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const settingsXml = `${HDR}<w:settings ${NS}><w:updateFields w:val="true"/><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const core = `${HDR}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(meta.title || 'High-Level Design')}</dc:title><dc:creator>${X(meta.author || 'ArchFlow AI')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`;

  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const docRels = `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rIdSty" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="${R}/numbering" Target="numbering.xml"/><Relationship Id="rIdSet" Type="${R}/settings" Target="settings.xml"/>`
    + `<Relationship Id="rIdHdr" Type="${R}/header" Target="header1.xml"/><Relationship Id="rIdFtr" Type="${R}/footer" Target="footer1.xml"/>`
    + media.map(m => `<Relationship Id="${m.rid}" Type="${R}/image" Target="media/${m.name}"/>`).join('') + '</Relationships>';
  const rootRels = `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const W = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const ct = `${HDR}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>`
    + `<Override PartName="/word/document.xml" ContentType="${W}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${W}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${W}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${W}.settings+xml"/><Override PartName="/word/header1.xml" ContentType="${W}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${W}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

  return makeZip([
    { name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rootRels }, { name: 'docProps/core.xml', data: core },
    { name: 'word/document.xml', data: documentXml }, { name: 'word/_rels/document.xml.rels', data: docRels },
    { name: 'word/styles.xml', data: styles }, { name: 'word/numbering.xml', data: numbering }, { name: 'word/settings.xml', data: settingsXml },
    { name: 'word/header1.xml', data: hdr }, { name: 'word/footer1.xml', data: ftr },
    ...media.map(m => ({ name: 'word/media/' + m.name, data: m.data }))
  ], W + '.document');
}
