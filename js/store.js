// 폰 안에만 남기는 설정과 통과한 연습
const KEY = 'gudo.';
export const saved = { get: (k, d) => { try { return localStorage.getItem(KEY + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(KEY + k, v); } catch {} } };
export const passed = { list: () => { try { return JSON.parse(saved.get('pass', '[]')); } catch { return []; } }, add: id => saved.set('pass', JSON.stringify([...new Set([...passed.list(), id])])) };
