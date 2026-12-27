// 첫 화면(촬영 목록·수업)과 내 기록
import { LESSONS, LISTS } from './lessons.js';
import { NAMES } from './review.js';
import { shots, passed } from './store.js';
import { $, el, icon } from './ui.js';

export function home({ start }) {
  const done = new Set(passed.list());
  $('lists').replaceChildren(...LISTS.map(l => el('button', { type: 'button', className: 'card', onclick: () => start({ list: l, at: 0, files: [] }) }, l.name, el('em', { textContent: `${l.shots.length}컷` }), el('span', { textContent: l.note }))));
  $('lessonCount').textContent = `${LESSONS.filter(l => done.has(l.id)).length}/${LESSONS.length}`;
  $('lessons').replaceChildren(...LESSONS.map(l => el('button', { type: 'button', className: 'card', onclick: () => start({ lesson: l }) }, l.name, done.has(l.id) ? icon('ok') : null, el('span', { textContent: l.why }))));
}
export async function log() {
  const all = (await shots.all()).sort((a, b) => b.id - a.id), body = $('logBody');
  if (!all.length) return body.replaceChildren(el('p', { className: 'lead', textContent: '아직 찍은 사진이 없어요. 찍을 때마다 항목별 점수가 여기에 쌓여요.' }));
  const now = all.slice(0, 10), past = all.slice(10, 40), avg = (l, k) => { const v = l.map(s => s.v[k]).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const rows = Object.keys(NAMES).map(k => ({ k, v: avg(now, k), was: past.length > 4 ? avg(past, k) : null })).filter(r => r.v != null), weak = [...rows].filter(r => r.k !== 'mood').sort((a, b) => a.v - b.v)[0];
  const done = new Set(passed.list()), next = LESSONS.find(l => l.part === weak?.k && !done.has(l.id)) ?? LESSONS.find(l => l.part === weak?.k);
  body.replaceChildren(
    el('p', { className: 'lead', textContent: `최근 ${now.length}장 평균이에요.${weak ? ` 지금은 ${NAMES[weak.k]} 연습이 가장 도움이 돼요.` : ''}` }),
    el('div', { className: 'trend' }, ...rows.map(r => { const d = el('div', { className: r === weak ? 'low' : '' }, NAMES[r.k], el('i'), el('b', { textContent: r.v }, r.was != null ? el('small', { textContent: r.v - r.was > 0 ? `+${r.v - r.was}` : String(r.v - r.was) }) : null)); d.children[0].style.setProperty('--v', r.v); return d; })),
    next ? el('button', { type: 'button', className: 'btn', textContent: `수업: ${next.name}`, onclick: () => document.dispatchEvent(new CustomEvent('lesson', { detail: next })) }) : null,
    el('h2', { textContent: '찍은 사진' }),
    el('div', { className: 'grid' }, ...all.slice(0, 120).map(s => el('figure', {}, s.thumb ? el('img', { src: URL.createObjectURL(s.thumb), alt: '', loading: 'lazy', onload: e => URL.revokeObjectURL(e.target.src) }) : null, el('figcaption', { textContent: s.total })))));
}
