// Local-first storage (IndexedDB) with an in-memory cache.
// Enterprise note: this module is the single persistence seam – replace it with an API-backed
// implementation exposing the same functions to move to a multi-user platform.
import { uid } from './util.js';

const NAME = 'archflow-ai';
const STORES = ['projects', 'systems', 'knowledge', 'templates', 'settings', 'files'];
let db = null;
export const cache = { projects: [], systems: [], knowledge: [], templates: [], settings: [] };
export const defaults = { id: 'main', theme: 'system', aiMode: 'offline', provider: 'openai', endpoint: '', model: '', lastBackup: 0, org: '', author: '', kbSeeded: false, chat: [] };
export let settings = { ...defaults };

const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const store = (s, m = 'readonly') => db.transaction(s, m).objectStore(s);
export const storageOk = () => !!db;

export async function init() {
  try {
    db = await new Promise((res, rej) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    for (const s of Object.keys(cache)) cache[s] = await req(store(s).getAll());
  } catch (e) { console.warn('IndexedDB unavailable – running in memory only', e); db = null; }
  const st = cache.settings.find(x => x.id === 'main');
  Object.assign(settings, defaults, st || {});
  if (!st) cache.settings.push(settings); else cache.settings[cache.settings.indexOf(st)] = settings;
  try { navigator.storage?.persist?.(); } catch { /* ignore */ }
}

export async function put(s, o) {
  o.updatedAt = Date.now(); o.createdAt ??= o.updatedAt;
  const a = cache[s]; const i = a.findIndex(x => x.id === o.id);
  if (i < 0) a.push(o); else a[i] = o;
  if (db) await req(store(s, 'readwrite').put(JSON.parse(JSON.stringify(o))));
  return o;
}
export async function del(s, id) {
  cache[s] = cache[s].filter(x => x.id !== id);
  if (db) await req(store(s, 'readwrite').delete(id));
}
export const get = (s, id) => cache[s].find(x => x.id === id);

const pending = new Map(); const timers = new Map();
export function saveSoon(s, o) {
  pending.set(o.id, [s, o]);
  clearTimeout(timers.get(o.id));
  timers.set(o.id, setTimeout(() => { const v = pending.get(o.id); pending.delete(o.id); if (v) put(v[0], v[1]); }, 450));
}
export async function flush() {
  for (const [id, [s, o]] of [...pending]) { pending.delete(id); clearTimeout(timers.get(id)); await put(s, o); }
}
export const saveSettings = () => put('settings', settings);

// ---- files (uploaded documents) ----
export async function putFile(f) {
  const id = uid('f_');
  if (db) await req(store('files', 'readwrite').put({ id, name: f.name, type: f.type, size: f.size, blob: f }));
  return id;
}
export const getFile = id => db ? req(store('files').get(id)) : Promise.resolve(null);
export const delFile = id => db ? req(store('files', 'readwrite').delete(id)) : Promise.resolve();
const allFiles = () => db ? req(store('files').getAll()) : Promise.resolve([]);

const toB64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(blob); });
const fromB64 = (b64, type) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };

export async function exportData({ projectId } = {}) {
  const projects = projectId ? cache.projects.filter(p => p.id === projectId) : cache.projects;
  const ids = new Set(projects.flatMap(p => (p.sources || []).map(s => s.fileId).filter(Boolean)));
  const files = [];
  for (const f of await allFiles()) if (!projectId || ids.has(f.id)) files.push({ id: f.id, name: f.name, type: f.type, size: f.size, b64: await toB64(f.blob) });
  const out = { app: 'archflow-ai', version: 1, exportedAt: new Date().toISOString(), projects, files };
  if (!projectId) { out.systems = cache.systems; out.knowledge = cache.knowledge; out.templates = cache.templates; }
  else out.systems = cache.systems; // keep repository context with a single project export
  return out;
}

export async function importData(data, { replace = false } = {}) {
  if (!data || data.app !== 'archflow-ai') throw new Error('Not an ArchFlow AI backup file.');
  if (replace) {
    for (const s of ['projects', 'systems', 'knowledge', 'templates']) for (const o of [...cache[s]]) await del(s, o.id);
  }
  let n = 0;
  for (const s of ['projects', 'systems', 'knowledge', 'templates']) for (const o of data[s] || []) { await put(s, o); n++; }
  for (const f of data.files || []) if (db) await req(store('files', 'readwrite').put({ id: f.id, name: f.name, type: f.type, size: f.size, blob: fromB64(f.b64, f.type) }));
  return n;
}

export async function usage() {
  try { const e = await navigator.storage.estimate(); return e; } catch { return null; }
}
