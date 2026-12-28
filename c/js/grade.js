// 쌓이는 것들: 사진 점수로 매기는 등급, 매주 바뀌는 과제
import { saved } from './store.js';
import { LESSONS } from './lessons.js';
const STEPS = [[88, '마스터'], [80, '플래티넘'], [70, '골드'], [60, '실버'], [0, '브론즈']];
export function rank(list) { // 점수가 높은 다섯 장의 평균. 다섯 장이 안 되면 몇 장 남았는지
  const all = list.map(r => r.score).filter(v => v > 0).sort((a, b) => b - a); if (all.length < 5) return { need: 5 - all.length, count: all.length };
  const mean = Math.round(all.slice(0, 5).reduce((a, b) => a + b, 0) / 5), i = STEPS.findIndex(([v]) => mean >= v); return { mean, name: STEPS[i][1], next: i ? { name: STEPS[i - 1][1], more: STEPS[i - 1][0] - mean } : null, count: all.length };
}
const week = (t = Date.now()) => Math.floor((t / 864e5 + 3) / 7 + new Date(t).getTimezoneOffset() / -1440 / 7); // 월요일에 바뀐다
const weeks = () => { try { return JSON.parse(saved.get('weeks', '[]')); } catch { return []; } };
export const weekly = {
  get lesson() { return LESSONS[week() % LESSONS.length]; },
  get done() { return weeks().includes(week()); },
  get streak() { const all = new Set(weeks()); let n = 0, w = week(); if (!all.has(w)) w--; while (all.has(w)) { n++; w--; } return n; },
  get left() { const d = (new Date().getDay() + 6) % 7; return 7 - d; },
  pass(id) { if (id === weekly.lesson.id && !weekly.done) saved.set('weeks', JSON.stringify([...weeks(), week()].slice(-200))); },
};
