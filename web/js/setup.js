// 설정과, 폰마다 다른 렌즈 배율
import { saved } from './store.js';
import { $, el } from './ui.js';
const bool = (k, d) => saved.get(k, d) === '1';
export const RATIOS = { '3:4': 3 / 4, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 };
export const opt = { flash: saved.get('flash', 'off'), timer: +saved.get('timer', '0'), grid: bool('grid', '0'), auto: bool('auto', '0'), voice: bool('voice', '0'), night: bool('night', '1'), keep: bool('keep', '0'), mirror: bool('mirror', '1') };
export const set = (k, v) => { opt[k] = v; saved.set(k, typeof v === 'boolean' ? v ? '1' : '0' : String(v)); };

// 렌즈가 바뀌거나 센서 가운데를 그대로 쓰는, 화질이 유지되는 배율. 첫 사진의 촬영 정보로 폰을 알아낸다
const PHONES = [[/iPhone 17 Pro/, [1, 2, 4]], [/iPhone (16 Pro|15 Pro Max)/, [1, 2, 5]], [/iPhone (15|14) Pro/, [1, 2, 3]], [/iPhone 13 Pro/, [1, 3]], [/iPhone 12 Pro Max/, [1, 2.5]], [/iPhone (12|11) Pro/, [1, 2]], [/iPhone (15|16|17|18|Air)/, [1, 2]], [/iPhone (11|12|13|14|SE|XR)/, [1]]];
export function nativeSteps(cam) {
  if (cam.front) return [1];
  const [lo, hi] = cam.range ?? [1, 3], phone = saved.get('phone', ''), known = PHONES.find(([r]) => r.test(phone))?.[1] ?? [1, 2];
  return [...(lo < .9 ? [Math.round(lo * 10) / 10] : []), ...known].filter(z => z <= Math.max(hi, 2));
}
export const spare = () => /iPhone (14 Pro|15|16|17|18|Air)/.test(saved.get('phone', '')) ? 1.5 : 1.2; // 렌즈 배율에서 이만큼은 당겨도 화질이 거의 그대로. 4800만 화소 폰은 여유가 더 있다
export function learnPhone(info) { if (info?.model && /iPhone/.test(info.model)) saved.set('phone', info.model); }

const seg = (k, list) => el('div', { className: 'seg', role: 'radiogroup' }, ...list.map(([v, name]) => el('button', { type: 'button', role: 'radio', textContent: name, 'aria-checked': String(opt[k] === v), onclick: e => { set(k, v); for (const b of e.target.parentNode.children) b.setAttribute('aria-checked', String(b === e.target)); } })));
const flip = (k, then) => { const i = el('input', { type: 'checkbox', className: 'sw', checked: opt[k] }); i.setAttribute('role', 'switch'); i.addEventListener('change', () => { set(k, i.checked); then?.(i.checked); }); return i; };
const row = (name, box, note) => el('label', { className: 'set' }, el('span', { textContent: name }), box, note ? el('small', { textContent: note }) : null);
export function drawMenu() {
  $('menuBody').replaceChildren(
    row('타이머', seg('timer', [[0, '끔'], [3, '3초'], [10, '10초']])),
    row('격자', flip('grid')),
    row('자동 셔터', flip('auto'), '초점과 구도가 맞고 손이 멈추면 찍어요.'),
    row('어두울 때 겹쳐 찍기', flip('night'), '다섯 장을 합쳐 잡티를 줄여요. 찍는 동안 가만히 들고 계세요.'),
    row('소리로 안내', flip('voice', v => { if (v && globalThis.speechSynthesis) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance('소리로 안내할게요.'), { lang: 'ko-KR' })); })),
    row('셀카 좌우 반전', flip('mirror')),
    row('저장할 때 원본도 함께', flip('keep')));
}
