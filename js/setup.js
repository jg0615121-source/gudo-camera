// 설정과, 폰마다 다른 렌즈 배율
import { saved } from './store.js';
import { $, el, icon } from './ui.js';
import { pose } from './pose.js';
const bool = (k, d) => saved.get(k, d) === '1', asks = typeof globalThis.DeviceOrientationEvent?.requestPermission === 'function'; // 아이폰만 기울기 센서를 쓰려면 물어봐야 하고, 앱을 열 때마다 다시 묻는다
export const RATIOS = { '3:4': 3 / 4, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 };
export const MODES = [['auto', '알아서'], ['view', '풍경'], ['person', '사람'], ['food', '음식'], ['item', '물건'], ['pet', '동물']]; // 무엇을 찍는지. 고르면 다음에 열 때도 그대로다
export const opt = { guide: bool('guide', '1'), flash: saved.get('flash', 'off'), timer: 0, grid: bool('grid', '1'), tilt: bool('tilt', asks ? '0' : '1'), kind: 'auto', mode: MODES.some(([k]) => k === saved.get('mode', 'auto')) ? saved.get('mode', 'auto') : 'auto', line: bool('line', '1'), box: bool('box', '1'), tell: bool('tell', '1'), auto: bool('auto', '0'), pose: bool('pose', '1'), voice: bool('voice', '0'), night: bool('night', '1'), keep: bool('keep', '0'), mirror: bool('mirror', '1'), date: +saved.get('date', '0') || 0 };
const ONCE = new Set(['timer', 'kind']); // 이 둘은 앱을 새로 열면 처음으로 돌아간다. 지난번에 고른 구도가 말없이 남아 있지 않게
export const set = (k, v) => { opt[k] = v; if (!ONCE.has(k)) saved.set(k, typeof v === 'boolean' ? v ? '1' : '0' : String(v)); };

// 렌즈가 바뀌거나 센서 가운데를 그대로 쓰는, 화질이 유지되는 배율. 첫 사진의 촬영 정보로 폰을 알아낸다
const PHONES = [[/iPhone 17 Pro/, [1, 2, 4]], [/iPhone (16 Pro|15 Pro Max)/, [1, 2, 5]], [/iPhone (15|14) Pro/, [1, 2, 3]], [/iPhone 13 Pro/, [1, 3]], [/iPhone 12 Pro Max/, [1, 2.5]], [/iPhone (12|11) Pro/, [1, 2]], [/iPhone (15|16|17|18|Air)/, [1, 2]], [/iPhone (11|12|13|14|SE|XR)/, [1]]];
export function nativeSteps(cam) {
  if (cam.front) return [1];
  const [lo, hi] = cam.range ?? [1, 3], phone = saved.get('phone', ''), known = PHONES.find(([r]) => r.test(phone))?.[1] ?? [1, 2];
  return [...(lo < .9 ? [Math.round(lo * 10) / 10] : []), ...known].filter(z => z <= Math.max(hi, 2));
}
const spare = () => /iPhone (14 Pro|15|16|17|18|Air)/.test(saved.get('phone', '')) ? 1.5 : 1.3; // 렌즈 배율에서 이만큼은 당겨도 화질이 거의 그대로. 4800만 화소 폰은 여유가 더 있다
export const lastStep = cam => Math.max(...nativeSteps(cam)), sharpest = cam => lastStep(cam) * spare(); // 이보다 당기면 가운데를 잘라서 키우는 거라 뭉개진다
export const scalesFor = cam => [1, .92, .85, .78, .71, .64, .57, .5].filter(s => s === 1 || cam.zoom / s <= sharpest(cam) * 1.001); // 가이드가 권해도 되는 틀 크기
export const snapStep = (cam, z) => nativeSteps(cam).find(s => Math.abs(Math.log(z / s)) < .12) ?? z; // 렌즈 배율과 비슷하면 그 배율로
export function learnPhone(info) { if (info?.model && /iPhone/.test(info.model)) saved.set('phone', info.model); }

const seg = (k, list, then) => el('div', { className: 'seg', role: 'radiogroup' }, ...list.map(([v, name]) => el('button', { type: 'button', role: 'radio', textContent: name, 'aria-checked': String(opt[k] === v), onclick: e => { set(k, v); for (const b of e.target.parentNode.children) b.setAttribute('aria-checked', String(b === e.target)); then?.(); } })));
const flip = (k, then) => { const i = el('input', { type: 'checkbox', className: 'sw', checked: opt[k] }); i.setAttribute('role', 'switch'); i.addEventListener('change', () => { set(k, i.checked); then?.(i.checked); }); return i; };
const row = (name, box, note) => el('label', { className: 'set' }, el('span', { textContent: name }), box, note ? el('small', { textContent: note }) : null);
const group = (name, ...rows) => el('section', { className: 'group' }, name ? el('b', { textContent: name }) : null, ...rows);
const pick = (list, now, go) => el('div', { className: 'seg', role: 'radiogroup' }, ...list.map(([v, name]) => el('button', { type: 'button', role: 'radio', textContent: name, 'aria-checked': String(v === now), onclick: e => { for (const b of e.target.parentNode.children) b.setAttribute('aria-checked', String(b === e.target)); go(v); } })));
export function drawMenu({ ratio, setRatio, then, redo }) { // 설정 한 장
  $('menuBody').replaceChildren(
    group('', row('비율', pick(Object.keys(RATIOS).map(k => [k, k]), ratio, setRatio)), row('타이머', seg('timer', [[0, '끔'], [3, '3초'], [10, '10초']], then))),
    group('구도 안내', row('맞으면 저절로 찍기', flip('auto', then)), row('사람이면 포즈 추천', flip('pose', redo)), row('구도 선', flip('line', then)), row('설명 한 줄', flip('tell', then)), row('소리로 안내', flip('voice', v => { if (v && globalThis.speechSynthesis) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance('소리로 안내할게요.'), { lang: 'ko-KR' })); then(); }))),
    group('화면', row('격자', flip('grid', then)), row('수평과 각도 재기', flip('tilt', v => { if (v) pose.ask(); then(); }), asks ? '켜 두면 앱을 열 때마다 아이폰이 한 번씩 물어봐요.' : '')),
    group('사진', row('어두울 때 다섯 장 겹쳐 찍기', flip('night'), '찍는 동안 가만히 들고 계세요.'), row('셀카 좌우 반전', flip('mirror')), row('사진에 날짜 찍기', seg('date', [[0, '끔'], [1, '날짜'], [2, '시각까지']])), row('저장할 때 원본도 함께', flip('keep'))));
}
export function drawAsks() { // 아이폰이 켤 때마다 카메라를 물을 때
  const steps = (...l) => el('ol', { className: 'steps' }, ...l.map(t => el('li', { textContent: t }))), p = t => el('p', { textContent: t });
  $('panelName').textContent = '카메라 허용 창 안 뜨게 하기'; $('panelBody').replaceChildren(
    p('아이폰은 홈 화면 앱을 켤 때마다 카메라를 다시 물어요. 설정을 한 번만 바꾸면 안 물어봐요.'), steps('설정 앱을 열고 맨 아래 앱 → Safari로 들어가요.', '아래로 내려 카메라를 누르고 허용을 골라요.'),
    p('이러면 다른 사이트도 묻지 않고 카메라를 켤 수 있어요. 이 사이트만 허용하려면 이렇게 하세요.'), steps('사파리로 구도 카메라를 열고 주소창 메뉴에서 웹사이트 설정으로 들어가요.', '카메라를 허용으로 바꿔요.', "홈 화면 아이콘을 지우고, '웹 앱으로 열기'를 끈 채 다시 추가해요."));
}
