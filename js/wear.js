// 필터와 효과를 고르는 판. 찍는 화면과 찍은 사진 화면이 같은 판을 쓴다
// 윗줄: 필터·효과, 그 옆에 묶음 / 가운뎃줄: 지금 장면에 입혀 본 작은 그림(효과는 값) / 아랫줄: 세기
import { GROUPS, LOOKS, TELL, adopt, star, stars } from './color.js';
import { FX, KEYS, TONES, ownFx } from './fx.js';
import { forget, mine } from './learn.js';
import { saved } from './store.js';
import { el, icon, named, ruler, sure, tick } from './ui.js';

const json = (k, d) => { try { return JSON.parse(saved.get(k, 'null')) ?? d; } catch { return d; } }, NAME = Object.fromEntries([...FX, ...TONES]), SAY = Object.fromEntries([...FX, ...TONES].map(f => [f[0], f[2]]));
const PLAIN = ['base', 'none', 'pro'], isTone = k => TONES.some(t => t[0] === k), signed = v => v > 0 ? `+${v}` : String(v), rest = knobs => Object.fromEntries(Object.entries(knobs).filter(([k]) => !isTone(k))); // rest: 색온도처럼 한 벌에 드는 것을 뺀 나머지 조절
export const own = json('own', []), nameOf = s => own.find(o => o.id === s.own)?.name ?? LOOKS[s.look].name; // own: '내 필터로 저장'한 한 벌 { id, name, look, power, fx, knobs }. 고르면 값을 통째로 옮겨 담아서, 지워도 찍어 둔 사진은 그대로다
export const worn = { // 찍는 화면에서 마지막에 쓴 값. 앱을 다시 열어도 그대로다
  get: () => { const look = saved.get('look', 'base'); return { look: LOOKS[look] ? look : 'base', power: +saved.get('power', '100'), fx: json('fx', {}), knobs: json('tone', {}), own: saved.get('wearing', '') }; },
  set: s => { saved.set('look', s.look); saved.set('power', String(s.power)); saved.set('fx', JSON.stringify(s.fx)); saved.set('tone', JSON.stringify(s.knobs)); saved.set('wearing', s.own ?? ''); },
};
export class Wear {
  // host: get() 지금 값 { look, power, fx, knobs, own }, put(바꿀 값, 손을 뗐는지), draw(canvas, 값) 작은 그림, picks() 이 장면에 권할 것 [{ id, why }], tell(글) 잠깐 알리기
  //       있으면 쓰는 것: tones 색온도 같은 것도 이 판에서, first() 맨 앞에 둘 것, learn() 배우기, date { get, next }, power(필터) 세기를 쓸 수 있는지, says 다르게 설명할 필터
  constructor(box, host) {
    Object.assign(this, { box, host, side: 'look', group: 'rec', key: 'soft', picks: [], had: {}, scene: 0 }); box.classList.add('wear');
    const turn = (id, name) => el('button', { type: 'button', role: 'tab', textContent: name, onclick: () => { if (this.side !== id) { this.side = id; tick(); this.draw(); this.center(); } } });
    this.sides = { look: turn('look', '필터'), fx: turn('fx', '효과') }; this.tabs = el('div', { className: 'wtabs' }); this.list = el('div', { className: 'wlist', role: 'radiogroup' });
    this.bar = el('input', { type: 'range' }); this.rule = el('label', { className: 'rule' }, this.bar); this.note = el('button', { type: 'button', className: 'wsay', onclick: () => { if (this.tip()) { this.pick(this.tip().id); this.center(); } } }); this.fav = el('button', { type: 'button', onclick: () => this.mark() });
    box.replaceChildren(el('div', { className: 'wtop' }, el('div', { className: 'wside', role: 'tablist', ariaLabel: '필터와 효과' }, this.sides.look, this.sides.fx), this.tabs), this.list, el('div', { className: 'wbar' }, this.rule, this.note, this.fav));
    ruler(this.rule); this.bar.addEventListener('input', () => this.slide(false)); this.bar.addEventListener('change', () => this.slide(true)); this.list.addEventListener('scroll', () => this.paint(), { passive: true });
  }
  now() { const s = this.host.get(); return own.some(o => o.id === s.own) ? s.own : s.look; } // 지금 고른 칸
  name(id) { return own.find(o => o.id === id)?.name ?? LOOKS[id].name; }
  of(id) { // 이 칸을 고르면 될 값. 손으로 바꾼 효과는 필터를 바꿔도 남는다. 내 필터는 효과까지 한 벌이라 통째로 갈아입는다
    const s = this.host.get(), o = own.find(q => q.id === id), knobs = s.own || o ? rest(s.knobs) : s.knobs; return o ? { look: o.look, power: o.power, fx: { ...o.fx }, knobs: { ...knobs, ...o.knobs }, own: id } : { look: id, power: 100, fx: s.own ? {} : s.fx, knobs, own: '' };
  }
  ids(g = this.group) { // 이 묶음에 나오는 칸. 어느 묶음에서든 맨 앞은 필터를 벗는 '자동'
    const l = g === 'rec' ? [...(this.host.first?.() ?? []), 'base', ...this.picks.map(p => p.id), 'none'] : ['base', ...(g === 'star' ? stars() : g === 'mine' ? [...own, ...mine].map(m => m.id) : GROUPS.find(q => q[0] === g)?.[2] ?? [])]; return [...new Set(l)].filter(k => LOOKS[k] || own.some(o => o.id === k));
  }
  groups() { return [['rec', '추천'], ...(stars().length ? [['star', '★']] : []), ...GROUPS.map(g => [g[0], g[1]]), ...(own.length || mine.length || this.host.learn ? [['mine', '내 필터']] : [])]; }
  home(id) { return this.ids('rec').includes(id) ? 'rec' : GROUPS.find(g => g[2].includes(id))?.[0] ?? 'mine'; } // 이 칸이 있는 묶음
  refresh() { const was = this.picks, now = this.now(), l = this.picks = (this.host.picks?.() ?? []).filter(p => LOOKS[p.id]); if (this.group === 'rec' && was.some(p => p.id === now) && !l.some(p => p.id === now)) l.push({ id: now }); if (!this.groups().some(g => g[0] === this.group) || !this.ids().includes(this.now())) this.group = this.home(this.now()); } // 장면에 맞는 추천을 다시 정한다
  open() { this.refresh(); this.draw(); this.center(); if (this.tip() && !this.rule.hidden) this.host.tell(this.advice()); }
  tip() { const p = this.picks[0]; return p?.why && this.side === 'look' && this.group === 'rec' && this.now() === 'base' ? p : null; } // 아직 아무것도 입히지 않았으면 하나를 까닭과 함께 권한다. 막대가 없을 때는 그 자리에서
  advice() { const p = this.tip(); return `${p.why} ${LOOKS[p.id].name} 필터가 어울려요`; }
  value(k = this.key, s = this.host.get()) { return (isTone(k) ? s.knobs[k] : ownFx(s)[k]) ?? 0; }
  draw() {
    this.head(); const fx = this.side === 'fx', was = Object.fromEntries([...this.list.children].filter(c => c.dataset.id).map(c => [c.dataset.id, c.firstChild])), cell = /* was: 그려 둔 그림은 그대로 옮겨 써서 깜빡이지 않게 */ (attrs, ...kids) => el('button', { type: 'button', role: 'radio', ...attrs }, ...kids);
    this.list.replaceChildren(...(fx ? [...FX, ...(this.host.tones ? TONES : [])].map(([k, name]) => cell({ 'data-k': k, onclick: () => this.turn(k) }, el('b'), name))
      : [...this.ids().map(k => cell({ 'data-id': k, onclick: () => this.pick(k) }, was[k] ?? el('canvas'), el('b'), el('span', { textContent: this.name(k) }))), ...(this.group === 'mine' && this.host.learn ? [el('button', { type: 'button', id: 'toLearn', className: 'extra', onclick: () => this.host.learn() }, icon('plus'), '배우기')] : [])]));
    this.sync(); this.paint();
  }
  head() { // 윗줄: 필터면 묶음, 효과면 할 일
    for (const k in this.sides) this.sides[k].setAttribute('aria-selected', String(k === this.side)); if (this.side === 'look') return this.tabs.replaceChildren(...this.groups().map(([id, name]) => el('button', { type: 'button', role: 'tab', textContent: name, 'aria-selected': String(id === this.group), ariaLabel: id === 'star' ? '즐겨찾기' : name, onclick: () => { if (this.group === id) return; this.group = id; tick(); this.draw(); this.center(); } })));
    const s = this.host.get(), { tones, date: d } = this.host, set = own.find(o => o.id === s.own), own1 = Object.keys(LOOKS[s.look].fx ?? {}).length > 0, toned = tones && TONES.some(t => s.knobs[t[0]]), any = toned || KEYS.some(k => this.value(k, s)), bare = tones ? rest(s.knobs) : s.knobs, moved = set ? JSON.stringify(ownFx(set)) !== JSON.stringify(ownFx(s)) || tones && TONES.some(([k]) => (set.knobs[k] ?? 0) !== (s.knobs[k] ?? 0)) : toned || Object.keys(s.fx).length > 0;
    const chip = (text, go) => el('button', { type: 'button', textContent: text, onclick: () => { tick(); go(); } }), to = v => () => { this.host.put(v, true); this.draw(); };
    this.tabs.replaceChildren(...[d && chip(['날짜 찍기', '날짜 켬', '날짜·시각 켬'][d.get()], () => { d.next(); this.head(); }), (any || s.power < 100 || !PLAIN.includes(s.look)) && s.look !== 'pro' && chip('내 필터로 저장', () => this.save()), moved && chip('초기화', to(set ? this.of(set.id) : { fx: {}, knobs: bare })), any && (own1 || set) && chip('모두 끄기', to({ fx: Object.fromEntries(KEYS.map(k => [k, 0])), knobs: bare }))].filter(Boolean)); // 초기화: 필터에 딸린 값으로, 모두 끄기: 딸린 것까지
  }
  paint(anew) { // 눈에 보이는 작은 그림을 그린다. anew: 장면이 바뀌었으니 모두 다시. 오래 걸리면 다음 장면으로 미뤄 화면이 끊기지 않게 한다
    if (anew) this.scene++; if (this.side !== 'look' || this.wait) return; this.wait = requestAnimationFrame(() => {
      this.wait = 0; const b = this.list, t = performance.now(); if (!b.isConnected || !b.clientWidth) return; const r = b.getBoundingClientRect();
      for (const c of b.children) { if (!c.dataset.id || c.scene === this.scene) continue; const q = c.getBoundingClientRect(); if (q.right < r.left - 60 || q.left > r.right + 60) continue; if (performance.now() - t > 9) return this.paint(); this.host.draw(c.firstChild, this.of(c.dataset.id)); c.scene = this.scene; }
    });
  }
  sync() { // 값과 막대만 맞춘다
    const s = this.host.get(), fx = this.side === 'fx', id = this.now(), can = fx || (this.host.power ? this.host.power(s.look) : !PLAIN.includes(s.look)), v = fx ? this.value() : s.power;
    for (const c of this.list.children) { const k = c.dataset.k, on = k ? k === this.key : c.dataset.id === id, b = c.querySelector('b'); if (!b) continue; c.setAttribute('aria-checked', String(on)); const n = k ? this.value(k, s) : 0; b.textContent = k ? isTone(k) ? signed(n) : n : on && can ? v : ''; if (k) c.classList.toggle('used', !!n); }
    const tip = this.tip(); this.rule.hidden = !can; this.note.hidden = can; this.note.disabled = !tip; this.note.textContent = can ? '' : tip ? `${this.advice()} ›` : this.says(id); this.bar.min = fx && isTone(this.key) ? -100 : 0; this.bar.max = 100; this.bar.value = v; this.rule.classList.toggle('mid', this.bar.min < 0); this.bar.ariaLabel = fx ? NAME[this.key] : '필터 세기';
    const bin = !fx && this.group === 'mine' && !PLAIN.includes(id), on = stars().includes(id); this.fav.hidden = fx || PLAIN.includes(id) || id === s.own && !bin; this.fav.replaceChildren(bin ? icon('trash') : on ? '★' : '☆'); this.fav.classList.toggle('on', on && !bin); this.fav.ariaLabel = bin ? '이 필터 지우기' : on ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기';
  }
  says(id) { return own.some(o => o.id === id) ? '내가 만든 필터예요' : LOOKS[id].map ? '다른 앱에서 배운 필터예요' : this.host.says?.[id] ?? TELL[id] ?? ''; }
  center() { const c = this.list.querySelector('[aria-checked=true]'), t = this.tabs.querySelector('[aria-selected=true]'); for (const [b, e] of [[this.list, c], [this.tabs, t]]) b.scrollLeft = e ? e.offsetLeft - (b.clientWidth - e.offsetWidth) / 2 : 0; this.paint(); }
  show(c) { if (c) this.list.scrollTo({ left: c.offsetLeft - (this.list.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); }
  pick(id) { if (this.now() === id) return; tick(); this.host.put(this.of(id), true); this.sync(); this.show(this.list.querySelector(`[data-id="${id}"]`)); this.host.tell(`${this.name(id)}: ${this.says(id)}`); }
  step(d) { // 화면을 옆으로 밀면 다음 필터. 묶음 끝에서는 옆 묶음으로 넘어간다
    if (!this.picks.length) this.refresh(); if (!this.ids().includes(this.now())) this.group = this.home(this.now()); const l = this.ids(), i = l.indexOf(this.now()) + d; if (l[i]) { if (this.side !== 'look') { this.side = 'look'; this.draw(); } return this.pick(l[i]); }
    const G = this.groups().map(g => g[0]), next = G[G.indexOf(this.group) + d], m = next ? this.ids(next).filter(k => !PLAIN.includes(k)) : []; if (!m.length) return; this.group = next; this.side = 'look'; this.pick(d > 0 ? m[0] : m.at(-1)); this.draw(); this.center();
  }
  turn(k) { // 효과: 누르면 켜지고, 고른 것을 다시 누르면 꺼진다. 색온도 같은 것은 어느 쪽으로 갈지 몰라서 고르기만 한다
    const v = this.value(k), again = this.key === k; this.key = k; tick(); if (again && v) { this.had[k] = v; this.write(0); } else if (!v && !isTone(k)) this.write(this.had[k] ?? 50); this.sync(); this.head(); this.show(this.list.querySelector(`[data-k="${k}"]`)); this.host.tell(`${NAME[k]}: ${SAY[k]}`);
  }
  write(v, done = true) { const s = this.host.get(), k = this.key; this.host.put(isTone(k) ? { knobs: { ...s.knobs, [k]: v } } : { fx: { ...s.fx, [k]: v } }, done); }
  slide(done) { let v = +this.bar.value; if (this.side === 'fx') { if (this.bar.min < 0 && Math.abs(v) < 4) v = 0; this.write(v, done); if (done) this.head(); } else this.host.put({ power: v }, done); this.sync(); }
  async save() { // 지금 필터, 세기, 효과, 색온도까지 한 벌로 남긴다
    let n = 1; while (own.some(o => o.name === `내 필터 ${n}`)) n++; const name = await named(`내 필터 ${n}`), s = this.host.get(); if (!name) return;
    const o = { id: `own${Date.now()}`, name, look: s.look, power: s.power, fx: ownFx(s), knobs: Object.fromEntries(TONES.filter(t => s.knobs[t[0]]).map(t => [t[0], s.knobs[t[0]]])) }; own.unshift(o); saved.set('own', JSON.stringify(own)); this.side = 'look'; this.group = 'mine'; this.host.put(this.of(o.id), true); this.draw(); this.center(); this.host.tell(`'${name}'에 남겼어요`);
  }
  async mark() { // 즐겨찾기에 넣거나 빼고, 내 필터 묶음에서는 지운다
    const id = this.now(); if (this.group !== 'mine') { const on = star(id); tick(); this.draw(); return this.host.tell(on ? '즐겨찾기에 넣었어요' : '즐겨찾기에서 뺐어요'); }
    const i = own.findIndex(o => o.id === id); if (!await sure(i < 0 ? `'${this.name(id)}' 필터를 지울까요?` : `'${this.name(id)}' 필터를 지울까요? 찍어 둔 사진은 그대로 있어요.`, '지우기')) return;
    if (i >= 0) { own.splice(i, 1); saved.set('own', JSON.stringify(own)); } else { forget(mine.find(m => m.id === id)); adopt(); } this.host.put({ look: 'base', power: 100, fx: {}, knobs: rest(this.host.get().knobs), own: '' }, true); this.draw(); this.center();
  }
}
