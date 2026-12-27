// 물건 수·종류·구도의 모든 조합에서 말이 제대로 나오는지
import * as C from '../app/js/coach.js';
const B = [[.1, .2, .3, .45], [.4, .5, .62, .8], [.65, .22, .9, .5]], T = { person: '사람', pet: '강아지', cup: '컵', dish: '그릇', car: '자동차', etc: '신호등', thing: '주인공' }; let bad = 0, count = 0; const seen = new Set();
const plans = [{ kind: 'thirds' }, { kind: 'center' }, { kind: 'symmetry' }, { kind: 'thirds', line: .3 }, { kind: 'thirds', line: .7 }, { kind: 'thirds', vanish: { x: .5, y: .4 } }, { kind: 'triangle' }];
for (const plan of plans) for (const force of [null, ...new Set(C.PICKS.flatMap(p => C.TURNS[p[0]] ?? [p[0]]))]) for (const zoomed of [1, 1.3, .8]) for (const n of [0, 1, 2, 3]) for (const a of Object.keys(T)) for (const b of n > 1 ? Object.keys(T) : [a]) for (const flat of [false, true]) for (const more of [{}, { place: true }, { top: true }]) {
  const s = B.slice(0, n).map((q, i) => ({ name: T[i ? b : a], kind: i ? b : a, box: flat ? [q[0], .3, q[2], .6] : q, face: a === 'person' && i === 0 ? { box: [q[0], q[1], q[0] + .1, q[1] + .1], eye: q[1] + .05, turn: 0 } : null }));
  try { const l = C.compose(s, plan, { force, zoomed, ...more }); count++; const lines = C.linesOf(l.kind, l.at); if (!l.text || /undefined|NaN|null/.test(l.text) || !C.KINDS[l.kind] || !lines.length || lines.flat(2).some(v => !Number.isFinite(v)) || l.items.some(q => q.to.some(v => !Number.isFinite(v)))) { bad++; if (bad < 8) console.log('이상', plan, force, n, a, b, JSON.stringify(l).slice(0, 240)); } if (l.items.length) { const w = C.steer(l); if (/undefined|NaN/.test(w[0])) { bad++; console.log('말 이상', w); } } seen.add(l.text); }
  catch (e) { bad++; if (bad < 8) console.log('오류', plan, force, n, a, b, e.stack.split('\n').slice(0, 3).join(' | ')); }
}
console.log(count, '가지, 이상', bad); console.log([...seen].sort(() => Math.random() - .5).slice(0, 40).join('\n'));
