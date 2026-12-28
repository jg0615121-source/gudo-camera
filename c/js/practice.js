// 연습(하나씩 익히기)과 촬영 목록
import { LESSONS, LISTS } from './lessons.js';
import { passed } from './store.js';
import { $, el, icon } from './ui.js';
import { weekly } from './grade.js';
const FIND = { id: 'find', name: '빛 좋은 자리 찾기', why: '주인공을 가운데 두고 한 바퀴 돌면 어디서 찍을 때 빛이 가장 좋은지 알려줘요.', find: true };
export function practice(start) {
  const done = new Set(passed.list()), row = (name, note, ok, go) => el('button', { type: 'button', onclick: go }, name, icon(ok ? 'ok' : 'next', ok ? 'done' : ''), el('span', { textContent: note }));
  const w = weekly.lesson, n = weekly.streak, left = weekly.left;
  $('practiceBody').replaceChildren(
    el('h2', { textContent: '이번 주 과제' }), row(w.name, `${weekly.done ? '이번 주는 끝냈어요.' : left > 1 ? `${left}일 남았어요.` : '오늘까지예요.'}${n > 1 ? ` ${n}주째 이어 가고 있어요.` : ''} ${w.how}`, weekly.done, () => start({ lesson: w })),
    el('h2', { textContent: '촬영 목록' }), ...LISTS.map(l => row(l.name, `${l.note} ${l.shots.map(s => s.name).join(', ')}`, false, () => start({ list: l, at: 0, got: [] }))),
    el('h2', { textContent: '하나씩 익히기' }), ...[FIND, ...LESSONS].map(l => row(l.name, l.why, done.has(l.id), () => start({ lesson: l }))));
}
