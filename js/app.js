import { h, app, toast, isDark } from './util.js';
import * as db from './db.js';
import { icon } from './ui.js';
import { aiLabel } from './ai.js';
import dashboard from './views/dashboard.js';
import { list as projectList, workspace, newProjectDlg } from './views/projects.js';
import repoView from './views/repo.js';
import kbView from './views/kb.js';
import settingsView, { applyTheme } from './views/settings.js';
import { createAssistant } from './views/assistant.js';

const root = document.getElementById('app');
let assistant = null;
const NAV = [['dashboard', 'Dashboard', 'home', '#/'], ['projects', 'Projects', 'folder', '#/projects'], ['repo', 'Repository', 'server', '#/repo'], ['kb', 'Knowledge', 'book', '#/kb'], ['settings', 'Settings', 'gear', '#/settings']];

function parse() {
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  if (!parts.length) return { name: 'dashboard', params: {} };
  if (parts[0] === 'p' && parts[1]) return { name: 'project', params: { id: parts[1], tab: parts[2] || 'overview' } };
  return { name: parts[0], params: { id: parts[1] } };
}
const current = () => { const r = app.route; return r.name === 'project' ? db.get('projects', r.params.id) : null; };

let scrollKeep = null;
function render() {
  const route = app.route = parse();
  const titles = { dashboard: 'Dashboard', projects: 'Projects', repo: 'System Repository', kb: 'Architecture Knowledge Base', settings: 'Settings' };
  let view, title = titles[route.name] || 'ArchFlow AI';
  const active = route.name === 'project' ? 'projects' : route.name;
  try {
    if (route.name === 'project') { view = workspace(route.params); title = current()?.name || 'Project'; }
    else if (route.name === 'projects') view = projectList();
    else if (route.name === 'repo') view = repoView(route.params);
    else if (route.name === 'kb') view = kbView();
    else if (route.name === 'settings') view = settingsView();
    else view = dashboard();
  } catch (e) { console.error(e); view = h('div', { class: 'banner' }, 'Something went wrong rendering this page: ' + e.message); }
  const side = h('nav', { class: 'side' }, h('div', { class: 'brand' }, icon('logo'), 'ArchFlow AI'),
    NAV.map(([k, l, ic, href]) => h('a', { class: 'nav' + (k === active ? ' on' : ''), href }, icon(ic), h('span', {}, l))));
  const top = h('header', { class: 'top' }, h('h2', {}, title), h('span', { class: 'badge ' + (aiLabel() === 'Offline' ? '' : 'info'), title: 'AI mode' }, aiLabel()),
    app.installEvt ? h('button', { class: 'btn sm', onclick: async () => { app.installEvt.prompt(); await app.installEvt.userChoice; app.installEvt = null; render(); } }, 'Install app') : null,
    h('button', { class: 'btn sm', title: 'Toggle light/dark', onclick: () => { db.settings.theme = isDark() ? 'light' : 'dark'; db.saveSettings(); applyTheme(); render(); } }, isDark() ? '☀' : '☾'),
    h('button', { class: 'btn primary sm', onclick: () => assistant.toggle() }, '✨ Assistant'));
  const keep = window.scrollY, tabSame = render.last === location.hash;
  root.replaceChildren(h('div', { class: 'app' }, side, h('div', { class: 'main' }, top, h('main', { class: 'content' }, view))), assistant.el);
  window.scrollTo(0, tabSame ? keep : 0); render.last = location.hash;
  document.title = (title && title !== 'ArchFlow AI' ? title + ' · ' : '') + 'ArchFlow AI';
}
app.rerender = () => {
  const a = document.activeElement;
  render();
};

window.addEventListener('hashchange', () => { db.flush(); render(); });
window.addEventListener('beforeunload', () => { db.flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) db.flush(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); app.installEvt = e; render(); });
window.addEventListener('online', () => toast('Back online', 'ok')); window.addEventListener('offline', () => toast('Offline – local data and offline tools remain available'));
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { applyTheme(); render(); });

(async function boot() {
  await db.init();
  applyTheme();
  assistant = createAssistant(current);
  render();
  if (location.hash === '#/new') newProjectDlg();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').then(r => {
      r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Update installed – reload to use the new version'); }); });
    }).catch(() => {});
  }
})();
