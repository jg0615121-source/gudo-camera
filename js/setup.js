// 설정과, 폰마다 다른 렌즈 배율
import { saved } from './store.js';
import { $, el } from './ui.js';
const bool = (k, d) => saved.get(k, d) === '1';
export const opt = { flash: saved.get('flash', 'off'), timer: +saved.get('timer', '0'), grid: bool('grid', '0'), auto: bool('auto', '0'), voice: bool('voice', '0'), night: bool('night', '1'), keep: bool('keep', '0'), mirror: bool('mirror', '1') };
const set = (k, v) => { opt[k] = v; saved.set(k, typeof v === 'boolean' ? v ? '1' : '0' : String(v)); };

// 렌즈가 바뀌거나 센서 가운데를 그대로 쓰는, 화질이 유지되는 배율. 첫 사진의 촬영 정보로 폰을 알아낸다
const PHONES = [[/iPhone 17 Pro/, [1, 2, 4]], [/iPhone (16 Pro|15 Pro Max)/, [1, 2, 5]], [/iPhone (15|14) Pro/, [1, 2, 3]], [/iPhone 13 Pro/, [1, 3]], [/iPhone 12 Pro Max/, [1, 2.5]], [/iPhone (12|11) Pro/, [1, 2]], [/iPhone (15|16|17|18|Air)/, [1, 2]], [/iPhone (11|12|13|14|SE|XR)/, [1]]];
export function nativeSteps(cam) {
  if (cam.front) return [1];
  const [lo, hi] = cam.range ?? [1, 3], phone = saved.get('phone', ''), known = PHONES.find(([r]) => r.test(phone))?.[1] ?? [1, 2];
  return [...(lo < .9 ? [Math.round(lo * 10) / 10] : []), ...known].filter(z => z <= Math.max(hi, 2));
}
export const spare = () => /iPhone (14 Pro|15|16|17|18|Air)/.test(saved.get('phone', '')) ? 1.5 : 1.2; // 렌즈 배율에서 이만큼은 당겨도 화질이 거의 그대로. 4800만 화소 폰은 여유가 더 있다
export function learnPhone(info) { if (info?.model && /iPhone/.test(info.model)) saved.set('phone', info.model); }

const seg = (k, list) => el('div', { className: 'seg' }, ...list.map(([v, name]) => el('button', { type: 'button', textContent: name, 'aria-pressed': String(opt[k] === v), onclick: e => { set(k, v); for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)); if (k === 'voice' && v && globalThis.speechSynthesis) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance('말로 안내할게요.'), { lang: 'ko-KR' })); } })));
const row = (name, box, note) => el('div', { className: 'set' }, el('span', { textContent: name }), box, note ? el('small', { textContent: note }) : null);
const onoff = [[false, '끔'], [true, '켬']];
export function drawSetup(cam) {
  $('setupBody').replaceChildren(
    row('플래시', seg('flash', [['off', '끔'], ['auto', '자동'], ['flash', '켬']]), '정면 플래시는 얼굴을 납작하게 만들어요. 되도록 꺼 두세요.'),
    row('타이머', seg('timer', [[0, '끔'], [3, '3초'], [10, '10초']])),
    row('자동 셔터', seg('auto', onoff), '구도가 맞고 손이 멈추면 알아서 찍어요.'),
    row('말로 안내', seg('voice', onoff), '셀카나 바로 위에서 찍을 때 화면을 안 봐도 돼요.'),
    row('어두울 때 겹쳐 찍기', seg('night', onoff), '다섯 장을 겹쳐 잡티를 줄여요. 찰칵 소리가 여러 번 나요.'),
    row('격자', seg('grid', onoff)),
    row('셀카 좌우 반전', seg('mirror', onoff)),
    row('원본도 같이 저장', seg('keep', onoff)));
}
