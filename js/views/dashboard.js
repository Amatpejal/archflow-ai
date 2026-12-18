import { h, fmt } from '../util.js';
import { cache, settings, storageOk } from '../db.js';
import { card, badge } from '../ui.js';
import { ensure, progress, pendingCount, stages } from '../model.js';
import { newProjectDlg } from './projects.js';
import { aiReady, aiLabel } from '../ai.js';

export default function dashboard() {
  cache.projects.forEach(ensure);
  const active = cache.projects.filter(p => p.status !== 'Closed');
  const pending = cache.projects.reduce((a, p) => a + pendingCount(p), 0);
  const recent = cache.projects.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const days = settings.lastBackup ? Math.floor((Date.now() - settings.lastBackup) / 864e5) : null;
  const L = [];
  if (!storageOk()) L.push(h('div', { class: 'banner' }, 'Browser storage is unavailable (private mode?). Your work will not be saved – export regularly.'));
  if (cache.projects.length && (days === null || days > 14)) L.push(h('div', { class: 'banner info' }, days === null ? 'You have never backed up your data.' : `Last backup was ${days} days ago.`, h('span', { class: 'sp' }), h('a', { class: 'btn sm', href: '#/settings' }, 'Back up now')));
  L.push(h('div', { class: 'stats' },
    h('div', { class: 'stat' }, h('b', {}, active.length), h('span', {}, 'Active projects')),
    h('div', { class: 'stat' }, h('b', {}, cache.systems.length), h('span', {}, 'Systems in repository')),
    h('div', { class: 'stat' }, h('b', {}, cache.knowledge.length), h('span', {}, 'Knowledge items')),
    h('div', { class: 'stat' }, h('b', {}, pending), h('span', {}, 'AI / auto proposals to review'))));
  if (!cache.projects.length) L.push(card('Get started', null, h('ol', { style: { lineHeight: 1.9, paddingLeft: '20px' } },
    h('li', {}, 'Optional: ', h('a', { href: '#/settings' }, 'connect AI'), ` (currently: ${aiLabel()} – offline analysis works without it).`),
    h('li', {}, 'Add the systems you design against in the ', h('a', { href: '#/repo' }, 'System Repository'), '.'),
    h('li', {}, 'Create a project and paste or upload the business requirements.'),
    h('li', {}, 'Walk the workflow: Requirements → Impact → Solution → Diagrams → Review → HLD (.docx).')),
    h('button', { class: 'btn primary', onclick: newProjectDlg }, '+ Create first project')));
  else L.push(card('Recent projects', h('button', { class: 'btn primary sm', onclick: newProjectDlg }, '+ New project'),
    h('table', { class: 't' }, h('tbody', {}, recent.map(p => h('tr', {},
      h('td', {}, h('a', { href: `#/p/${p.id}/overview` }, h('b', {}, p.name || '(unnamed)')), h('br'), h('small', { class: 'hint' }, [p.type, p.ref].filter(Boolean).join(' · '))),
      h('td', {}, badge(p.status)),
      h('td', { style: { minWidth: '150px' } }, h('div', { class: 'progress' }, h('i', { style: { width: progress(p) + '%' } })), h('small', { class: 'hint' }, stages(p).filter(s => s.done).map(s => s.label).join(' · ') || 'Not started')),
      h('td', { class: 'hide-m' }, pendingCount(p) ? badge(pendingCount(p) + ' to review', 'warn') : null), h('td', { class: 'hide-m hint' }, fmt.date(p.updatedAt))))))));
  L.push(card('AI status', null, h('p', {}, aiReady() ? `AI is connected (${aiLabel()}). Every AI result is marked as proposed until you accept it.` : 'AI is off – rule-based offline analysis, impact hints, repository matching and architecture review are available everywhere.'), h('a', { class: 'btn sm', href: '#/settings' }, 'AI settings')));
  return h('div', {}, L);
}
