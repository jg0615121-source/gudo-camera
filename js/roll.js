// 보관함: 찍은 사진과 보정값을 폰 안(IndexedDB)에 둔다. 앱을 닫아도 남는다
// 사진 파일은 따로 두고 열 때만 꺼낸다(메모리 절약). 사파리는 Blob을 못 넣을 때가 있어 바이트로 넣는다
export const MAX = 60; let db = null;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('gudo-roll', 2);
  r.onupgradeneeded = () => { for (const n of ['shots', 'files']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, n === 'shots' ? { keyPath: 'id' } : undefined); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); };
});
const run = async (name, how, fn) => { const s = (await open()).transaction(name, how).objectStore(name), r = fn(s); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const quiet = p => p.catch(e => console.warn('보관함', e?.message ?? e));
// rec: { id, blob(원본), thumb, info(촬영 정보), at(찍는 순간의 화면과 센서), edit(보정값), merged, flat, album, frame, soft, saved }
export const roll = {
  list: [], // 새 사진이 앞
  async load() {
    try { roll.list = (await run('shots', 'readonly', s => s.getAll())).sort((a, b) => b.id - a.id); for (const r of roll.list) r.thumb = r.small ? new Blob([r.small], { type: 'image/jpeg' }) : null; } catch (e) { console.warn('보관함', e?.message ?? e); }
    return roll.list;
  },
  async add(rec) {
    while (roll.list.some(r => r.id === rec.id)) rec.id++;
    roll.list.unshift(rec); quiet(rec.blob.arrayBuffer().then(b => run('files', 'readwrite', s => s.put({ b, type: rec.blob.type }, rec.id))).then(() => { rec.kept = true; return roll.put(rec); }));
    while (roll.list.length > MAX) await roll.drop([...roll.list].reverse().find(r => r.saved) ?? roll.list.at(-1)); // 저장한 사진부터 비운다
    return rec;
  },
  async put(rec) { // 파일을 뺀 나머지
    if (!rec.kept) return; if (rec.thumb && rec.smallOf !== rec.thumb) { rec.small = await rec.thumb.arrayBuffer(); rec.smallOf = rec.thumb; }
    const { url, blob, thumb, smallOf, ...rest } = rec; return quiet(run('shots', 'readwrite', s => s.put(rest)));
  },
  async file(rec) { // 원본 파일
    if (rec.blob) return rec.blob; const f = await run('files', 'readonly', s => s.get(rec.id)); if (!f) throw new Error('파일이 없어요'); return rec.blob = new Blob([f.b], { type: f.type || 'image/jpeg' });
  },
  rest(rec) { if (rec.kept) rec.blob = null; }, // 다 봤으면 메모리에서 내린다
  patch(rec, list) { rec.gone = list.length; return quiet(run('files', 'readwrite', s => list.length ? s.put(list, 'g' + rec.id) : s.delete('g' + rec.id))); }, // 지우개로 메운 조각들. 사진 파일은 그대로 두고 따로 둔다
  async patches(rec) { try { return rec.gone ? await run('files', 'readonly', s => s.get('g' + rec.id)) ?? [] : []; } catch { return []; } },
  async drop(rec) { roll.list = roll.list.filter(r => r !== rec); if (rec.url) URL.revokeObjectURL(rec.url); await quiet(run('shots', 'readwrite', s => s.delete(rec.id))); for (const k of [rec.id, 'g' + rec.id]) await quiet(run('files', 'readwrite', s => s.delete(k))); },
  face: rec => rec.thumb ? rec.url ??= URL.createObjectURL(rec.thumb) : '',
};
try { navigator.storage?.persist?.(); } catch { /* 지원하지 않음 */ }
