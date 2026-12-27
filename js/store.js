// 폰 안에만 남기는 기록과 설정
const KEY = 'gudo.';
export const saved = { get: (k, d) => { try { return localStorage.getItem(KEY + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(KEY + k, v); } catch {} } };
let db = null;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('gudo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); };
});
const run = async (how, fn) => { const s = (await open()).transaction('shots', how).objectStore('shots'), r = fn(s); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const shots = {
  add: v => run('readwrite', s => s.put(v)).then(async () => { const k = await run('readonly', s => s.getAllKeys()); for (const id of k.slice(0, Math.max(0, k.length - 300))) await run('readwrite', s => s.delete(id)); }).catch(() => {}), // 최근 300장만
  all: () => run('readonly', s => s.getAll()).catch(() => []),
  drop: id => run('readwrite', s => s.delete(id)).catch(() => {}),
};
export const passed = { list: () => { try { return JSON.parse(saved.get('pass', '[]')); } catch { return []; } }, add: id => saved.set('pass', JSON.stringify([...new Set([...passed.list(), id])])) };
