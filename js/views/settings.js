import { h, toast, download, busy, confirmDlg, fmt, app } from '../util.js';
import { cache, settings, saveSettings, exportData, importData, usage, put, storageOk } from '../db.js';
import { card, field, inp, sel, badge } from '../ui.js';
import { PROVIDERS, getKey, setKey, aiChat, aiReady } from '../ai.js';

export default function settingsView() {
  const save = () => { saveSettings(); };
  const wrap = h('div');
  const keyIn = h('input', { class: 'in', type: 'password', autocomplete: 'off', value: getKey(), placeholder: 'API key / access token' });
  const remember = h('input', { type: 'checkbox', checked: !!localStorage.getItem('af_api_key') });

  const modeNote = h('div');
  const drawMode = () => {
    modeNote.replaceChildren(settings.aiMode === 'offline' ? h('p', { class: 'hint' }, 'Offline mode: rule-based analysis, repository matching and architecture review work without any AI service.')
      : settings.aiMode === 'proxy' ? h('p', { class: 'hint' }, 'Recommended. Your own endpoint (e.g. a Cloudflare Worker – see worker/proxy.js) holds the real API key; the browser only sends requests to it. The optional access token below is a shared secret for your proxy, not the provider key.')
      : h('p', { class: 'hint' }, 'Personal use only. The key is entered at runtime and stays in this browser (session by default). Never commit keys to a public repository. Browsers can only call providers that allow CORS.'));
  };
  drawMode();

  const ai = card('AI integration', null,
    h('div', { class: 'grid' },
      field('Mode', sel(settings, 'aiMode', [['offline', 'Offline (no AI)'], ['proxy', 'Secure proxy (recommended)'], ['direct', 'Direct from browser (personal key)']], save, () => { drawMode(); app.rerender(); })),
      field('Provider format', sel(settings, 'provider', Object.entries(PROVIDERS).map(([k, v]) => [k, v.label]), save)),
      field('Model', inp(settings, 'model', save, { ph: 'blank = provider default' }))),
    h('div', { style: { margin: '10px 0' } }, field('Endpoint URL', inp(settings, 'endpoint', save, { ph: 'Proxy URL (proxy mode) or custom base URL (direct, optional)' }))),
    h('div', { style: { margin: '10px 0' } }, field(settings.aiMode === 'proxy' ? 'Proxy access token (optional)' : 'API key', keyIn)),
    h('label', { class: 'chk' }, remember, 'Remember on this device (stored unencrypted in browser storage)'), modeNote,
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: e => { setKey(keyIn.value.trim(), remember.checked); saveSettings(); toast('Saved', 'ok'); app.rerender(); } }, 'Save'),
      h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => { setKey(keyIn.value.trim(), remember.checked); const r = await aiChat([{ role: 'user', content: 'Reply with the single word: ready' }]); toast('AI reachable: ' + r.slice(0, 40), 'ok'); }, 'Testing…') }, 'Test connection')),
    h('div', { class: 'item', style: { marginTop: '12px' } }, h('b', {}, 'Security notes'), h('ul', { style: { margin: '6px 0 0', paddingLeft: '20px' } },
      h('li', {}, 'No credentials are included in this app or its repository.'), h('li', {}, 'GitHub Pages is static hosting: for a shared/enterprise setup, always route AI through a server-side proxy that holds the key.'), h('li', {}, 'Only the project context needed for each request is sent to the AI service. Use offline mode for confidential material.'))));

  const profile = card('Document defaults', null, h('div', { class: 'grid' }, field('Author name', inp(settings, 'author', save)), field('Organisation', inp(settings, 'org', save)),
    field('Theme', sel(settings, 'theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], save, v => { applyTheme(); app.rerender(); }))));

  const fileIn = h('input', { type: 'file', accept: '.json', hidden: true });
  const stor = h('small', { class: 'hint' }, 'Checking storage…');
  usage().then(u => { if (u) stor.textContent = `Browser storage used: ${fmt.size(u.usage || 0)} of ~${fmt.size(u.quota || 0)}.`; else stor.textContent = ''; });
  const data = card('Backup & restore', null,
    h('p', { class: 'hint' }, `Everything lives in this browser (local-first). ${settings.lastBackup ? 'Last backup: ' + fmt.date(settings.lastBackup) + '.' : 'No backup yet.'} Back up regularly – clearing site data deletes your work.`), stor,
    !storageOk() ? h('p', { class: 'banner' }, 'Browser storage is unavailable – changes are kept in memory only.') : null,
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => { download(`archflow-backup-${fmt.today()}.json`, JSON.stringify(await exportData()), 'application/json'); settings.lastBackup = Date.now(); saveSettings(); toast('Backup downloaded', 'ok'); }, 'Preparing…') }, 'Download full backup'),
      h('button', { class: 'btn', onclick: () => { fileIn.dataset.mode = 'merge'; fileIn.click(); } }, 'Import (merge)'),
      h('button', { class: 'btn danger', onclick: () => { fileIn.dataset.mode = 'replace'; fileIn.click(); } }, 'Restore (replace all)'), fileIn));
  fileIn.onchange = async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    try {
      const d = JSON.parse(await f.text()); const replace = fileIn.dataset.mode === 'replace';
      if (replace && !await confirmDlg('This replaces ALL current projects, systems, knowledge and templates with the backup. Continue?', 'Replace everything')) return;
      const n = await importData(d, { replace }); toast(`${n} records restored`, 'ok'); app.rerender();
    } catch (x) { toast(x.message || 'Invalid file', 'err'); }
  };

  const about = card('About', null, h('p', {}, 'ArchFlow AI · local-first PWA · v1.0'), h('p', { class: 'hint' }, `${cache.projects.length} project(s), ${cache.systems.length} system(s), ${cache.knowledge.length} knowledge item(s) stored locally.`));
  wrap.append(ai, profile, data, about);
  return wrap;
}

export function applyTheme() {
  const t = settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b1220' : '#ffffff');
}
