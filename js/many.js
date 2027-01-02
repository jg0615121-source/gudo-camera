// 찍은 사진 목록에서 여러 장 고르기: 함께 보정하기, 겹쳐 찍기, 한 장으로 붙이기, 지우기. 저장은 목록의 저장 단추를 그대로 쓴다
import { MAX, roll } from './roll.js';
import { inside } from './pro.js';
import { combine } from './pair.js';
import { $, el, icon, sure, tick } from './ui.js';

const OWN = ['ev', 'seed', 'date', 'crop', 'cropId', 'rot', 'framed', 'flat', 'pro', 'bare'], ONCE = 20; // OWN: 사진마다 따로인 것. 함께 보정해도 옮기지 않는다. ONCE: 한 번에 저장하는 장수
let A = null, busy = ''; // A: 사진 화면(photo.js)에서 빌려 온 것, busy: 하고 있는 일
const keep = r => ({ edit: structuredClone(r.edit), thumb: r.thumb, saved: r.saved }), restore = (r, { edit, thumb, saved }) => { Object.assign(r, { edit, thumb, saved }); if (r.url) { URL.revokeObjectURL(r.url); r.url = null; } return roll.put(r); };
function copy(from, to) { // 필터, 효과, 조절을 옮긴다. 클로드의 손질은 그 사진의 하늘과 땅에 맞춘 것이라 다른 사진에는 못 쓴다
  const e = structuredClone(from.edit); for (const k of OWN) { delete e[k]; if (k in to.edit) e[k] = to.edit[k]; } if (e.look === 'pro') e.look = 'base'; to.edit = e; to.saved = false;
}
const DO = { // 아래 단추: [그림, 이름, 몇 장을 골랐을 때 쓰는지, 할 일]. 동영상(rec.video)이 섞였으면 삭제만 된다
  together: ['look', '함께 보정', n => n > 1, () => many.begin()], trace: ['ghost', '겹쳐 찍기', n => n === 1 && !inside(), () => { const [r] = many.list; many.list = null; A.trace(r); }],
  pair: ['pair', '한 장으로', n => n > 1 && n < 5, () => combine(many.list, { render: A.render, wide: A.wide, done: b => { many.list = null; return A.add(b); } })], drop: ['trash', '삭제', n => n > 0, () => many.drop()],
};
export const many = {
  list: null, group: null, back: null, // list: 고른 사진(고른 차례대로). 고르는 중이 아니면 null. group: 함께 보정하는 중 { recs, was }. back: 방금 한 일 { say, was: 되돌릴 처음 값 }
  tie(a) { A = a; $('gridPick').addEventListener('click', () => { tick(); many.list = many.list ? null : []; many.back = null; A.cells(); }); $('gridBar').append(...Object.entries(DO).map(([id, [pic, name, , go]]) => el('button', { type: 'button', 'data-do': id, onclick: () => { tick(); go(); } }, icon(pic), name))); },
  saving: () => { const l = many.list ?? [], left = l.filter(r => !r.saved); return l.length ? left.length ? left : l : null; }, // 고른 것이 있으면 저장 단추는 그것만 저장한다
  pick(r) { const l = many.list, i = l.indexOf(r); i < 0 ? l.push(r) : l.splice(i, 1); many.back = null; tick(); many.mark(); },
  cells: kids => { const file = el('input', { type: 'file', accept: 'image/*', multiple: true, ariaLabel: '앨범에서 여러 장 넣기' }); file.addEventListener('change', () => many.bring([...file.files])); return [el('label', { className: 'pick plus' }, file, icon('plus'), '앨범에서'), ...kids]; },
  mark() { // 고른 차례와 할 수 있는 일을 적는다. 목록은 다시 그리지 않는다
    const l = many.list, n = l?.length ?? 0, kids = [...$('cells').children].slice(1); roll.list.forEach((r, i) => { const c = kids[i], at = l ? l.indexOf(r) : -1, pic = r.thumb ? `url("${roll.face(r)}")` : ''; if (!c) return; if (at < 0) delete c.dataset.n; else c.dataset.n = at + 1; l ? c.setAttribute('aria-pressed', String(at >= 0)) : c.removeAttribute('aria-pressed'); if (c.style.backgroundImage !== pic) c.style.backgroundImage = pic; });
    $('grid').classList.toggle('picking', !!l); $('grid').classList.toggle('busy', !!busy); $('gridPick').textContent = l ? '취소' : '고르기'; $('gridBar').hidden = !l; const film = l?.some(r => r.video); for (const b of $('gridBar').children) b.disabled = !DO[b.dataset.do][2](n) || film && b.dataset.do !== 'drop'; if (l) { const s = $('saveAll'); s.hidden = !n || inside(); s.textContent = `${Math.min(ONCE, many.saving()?.length ?? 0)}장 저장`; } if (l || busy) $('gridTitle').textContent = busy || (n ? `${n}장 골랐어요` : '사진을 고르세요');
    const all = n === roll.list.length, [say, name, go] = busy ? ['잠깐만 기다려 주세요'] : many.back ? [many.back.say, many.back.was && '되돌리기', () => many.undo()] : l ? ['고른 차례대로 숫자가 붙어요', all ? '모두 빼기' : '모두 고르기', () => { many.list = all ? [] : [...roll.list]; many.mark(); }] : []; if (say) $('rank').replaceChildren(el('span', { textContent: say }), ...(name ? [el('button', { type: 'button', textContent: name, onclick: () => { tick(); go(); } })] : []));
  },
  async work(name, list, one) { // 한 장씩 하면서 몇 장째인지 적는다. 못 한 장수를 돌려준다
    let bad = 0; for (let i = 0; i < list.length; i++) { busy = `${name} ${i + 1} / ${list.length}`; many.mark(); try { await one(list[i]); } catch (e) { console.warn(e); bad++; } } busy = ''; return bad;
  },

  /* ---------- 함께 보정: 첫 장을 고치고 나머지에 똑같이 입힌다 ---------- */
  begin() { const recs = [...many.list]; many.group = { recs, was: new Map(recs.map(r => [r, keep(r)])) }; $('photo').classList.add('together'); A.open(recs[0]); },
  top() { const n = many.group?.recs.length; if (!n) return; $('toGrid').textContent = `${n}장 함께`; $('save').textContent = `${n}장에 입히기`; },
  next(rec, step) { const l = many.group?.recs ?? roll.list, to = l[l.indexOf(rec) + step]; if (to && many.group) copy(rec, to); return to; }, // 옆으로 밀면 같은 보정을 입힌 다음 사진이 나온다
  end() { const g = many.group; many.group = null; $('photo').classList.remove('together'); A.shut(); many.list = g.recs; A.cells(); return g; },
  async apply(from) { const { recs, was } = many.end(); for (const r of recs) if (r !== from) copy(from, r); await many.work('입히는 중', recs, A.refresh); many.back = { was, say: `${recs.length}장에 똑같이 입혔어요` }; A.cells(); },
  async cancel() { const { was } = many.end(); for (const [r, w] of was) await restore(r, w); A.cells(); }, // 입히지 않고 나가면 처음 그대로
  async undo() { const { was } = many.back; many.back = null; for (const [r, w] of was) if (roll.list.includes(r)) await restore(r, w); A.cells(); },

  async bring(files) { // 앨범에서 여러 장. 저장하지 않은 사진이 밀려나지 않을 만큼만 넣는다
    files = files.filter(f => f.type.startsWith('image/')); if (!files.length || busy) return; const room = Math.max(0, MAX - roll.list.filter(r => !r.saved).length), got = []; A.shut(); many.list = []; A.cells();
    const bad = await many.work('넣는 중', files.slice(0, room).reverse(), async f => { got.unshift(await A.take(f)); A.cells(); }); many.list = got; many.back = room < files.length ? { say: room ? `목록에는 ${MAX}장까지 담겨서 ${room}장만 넣었어요` : '목록이 가득 찼어요. 사진을 저장하거나 지운 뒤에 넣어 주세요' } : bad ? { say: `${bad}장은 열 수 없어요` } : null; A.cells();
  },
  async drop() { const l = many.list, n = l.length; if (!await sure(`사진 ${n}장을 앱에서 지워요. 사진 앱에 저장한 것은 그대로 있어요.`, `${n}장 삭제`)) return; A.shut(); for (const r of l) await roll.drop(r); many.list = null; many.back = null; roll.list.length ? A.cells() : A.leave(); },
};
