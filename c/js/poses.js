// 포즈 모음. at: 머리 가운데가 놓일 자리와 머리 크기(세로 3:4 화면의 비율), say: 찍히는 사람에게 할 말(turn 몸 돌리기, legs 다리, arms 팔, more 그 밖)
// sit: 앉는 포즈(chair 걸터앉기, low 바닥), table: 탁자가 있을 때, view: 배경이 좋을 때, two: 둘이서, touch: 손이 닿아야 할 때, self: 셀카. pose.gaze: 얼굴을 이만큼은 돌려야 맞은 것으로 본다
import { parts } from './figure.js';
const HAND = 'pocket';
export const POSES = {
  /* 온몸 */
  step: { name: '한 발 내밀기', at: [.5, .2, .106], hair: 'long', look: 0, pose: { yaw: -.25, spine: 3, hips: -6, a: [-34, 26, .95, .8], handa: 'none', b: [10, 6], la: [0, 2], lb: [13, 9, 1, 1.06], footb: 36, foota: -12, legs: ['a', 'b'] }, say: { legs: '뒷다리에 몸을 싣고 한 발은 카메라 쪽으로 쭉 내미세요', arms: '한 손은 허리에 얹으세요' } },
  cross: { name: '다리 꼬고 서기', at: [.5, .2, .106], hair: 'short', look: 1, pose: { yaw: .3, spine: -2, a: [-9, -2], b: [34, -40, 1, .86], handb: HAND, la: [7, 7], lb: [-9, -9], foota: 14, footb: -24, legs: ['b', 'a'] }, say: { legs: '한 발을 앞으로 꼬고 서세요', arms: '한 손은 주머니에 넣으세요' } },
  walk: { name: '걷기', at: [.4, .2, .106], hair: 'bob', look: 2, pose: { yaw: .55, spine: -3, wide: .8, a: [-22, -14], b: [22, 40], la: [-14, -26], lb: [17, 4], foota: 60, footb: 74, stepa: .34, stepb: .36, legs: ['a', 'b'], front: ['b'] }, say: { legs: '걸음을 크게 떼며 천천히 걸으세요', more: '카메라 말고 가는 쪽을 보세요' } },
  over: { name: '걷다 돌아보기', at: [.55, .2, .106], hair: 'long', look: 3, pose: { yaw: -.85, a: [-12, -4], b: [16, 10], la: [-5, -10], lb: [6, 4], foota: -14, footb: 18, back: true }, say: { turn: '등을 보이고 걷다가 돌아보세요', more: '어깨 너머로 카메라를 보세요' } },
  lean: { name: '벽에 기대기', at: [.46, .22, .106], hair: 'short', look: 0, scene: 'wall', pose: { yaw: .8, spine: -8, wide: .42, coat: false, a: [-14, 34, 1, .8], b: [-2, 40, 1, .8], handa: HAND, handb: HAND, la: [48, -40, .92, 1], lb: [12, 4], foota: 70, footb: 80, legs: ['b', 'a'], front: ['b'] }, say: { legs: '벽에 등을 기대고 한 발은 벽을 짚으세요', arms: '두 손은 주머니에 넣으세요' } },
  open: { name: '두 팔 벌리기', view: true, at: [.5, .36, .082], hair: 'tie', look: 1, scene: 'sea', pose: { yaw: 2, a: [-72, -88], b: [72, 88], la: [-7, -4], lb: [7, 4], foota: -10, footb: 10 }, say: { turn: '뒤로 돌아서 풍경을 보세요', arms: '두 팔을 활짝 벌리세요' } },
  away: { name: '풍경 보는 뒷모습', view: true, at: [.34, .42, .07], hair: 'long', look: 2, scene: 'hill', pose: { yaw: 2, a: [-9, -4], b: [16, -14, 1, .9], handb: 'none', la: [-3, -2], lb: [4, 3], foota: -10, footb: 10 }, say: { turn: '뒤로 돌아서 먼 곳을 보세요' } },
  squat: { name: '쪼그려 앉기', sit: 'low', at: [.5, .41, .13], hair: 'bob', look: 3, pose: { yaw: 0, face: 5, trunk: .7, a: { e: [-.78, 1.95], w: [-.36, .74] }, b: { e: [.78, 1.95], w: [.36, .74] }, palma: 174, palmb: 186, la: [-62, 16, .5, .82], lb: [62, -16, .5, .82], foota: -30, footb: 30 }, say: { legs: '쪼그려 앉으세요', arms: '두 손으로 얼굴을 감싸세요' } },
  stairs: { name: '계단에 앉기', sit: 'chair', at: [.44, .27, .125], hair: 'short', look: 2, scene: 'step', pose: { yaw: .25, spine: 4, trunk: .92, a: [-14, 30, 1, .9], b: [26, -10, 1, .9], la: [30, -10, .62, 1], lb: [56, 26, .84, 1.06], foota: -24, footb: 44 }, say: { legs: '앉아서 한쪽 다리는 멀리 뻗으세요', arms: '손은 무릎 위에 편하게 두세요' } },
  floor: { name: '바닥에 앉기', sit: 'low', at: [.32, .42, .125], hair: 'long', look: 0, scene: 'grass', pose: { yaw: .35, spine: 16, trunk: .94, a: [-34, -14, 1, 1], b: [30, 62, 1, .8], la: [126, 20, .92, .9], lb: [82, 86, .95, 1], foota: 80, footb: 70, legs: ['b', 'a'] }, say: { legs: '바닥에 앉아 한쪽 무릎은 세우고 한쪽은 뻗으세요', arms: '한 손은 뒤로 짚으세요' } },
  /* 상반신 */
  pocket: { name: '주머니에 손', at: [.5, .27, .165], hair: 'short', look: 3, pose: { yaw: -.35, spine: -2, coat: true, a: [-24, 20, 1, .84], b: [26, -22, 1, .84], handa: HAND, handb: HAND, la: [-5, -2], lb: [7, 3] }, say: { arms: '두 손을 주머니에 넣고 어깨 힘을 빼세요' } },
  hair: { name: '머리 넘기기', at: [.47, .37, .22], hair: 'long', look: 2, pose: { yaw: -.35, face: 5, a: [-10, -4], b: { e: [1.2, -.08], w: [.56, -.4] }, palmb: -84 }, say: { arms: '한 손으로 머리를 쓸어 넘기세요' } },
  cheek: { name: '볼에 손 대기', at: [.48, .37, .24], hair: 'bob', look: 0, pose: { yaw: .15, face: 9, a: [-9, -4], b: { e: [.86, 1.68], w: [.47, .7] }, palmb: 197 }, say: { arms: '한 손을 볼에 대 보세요', more: '고개를 손 쪽으로 살짝 기울이세요' } },
  shade: { name: '이마에 손', at: [.54, .37, .22], hair: 'long', look: 1, pose: { yaw: .3, face: -4, a: { e: [-1.32, .2], w: [-.66, -.34] }, palma: 88, b: [10, 4] }, say: { arms: '햇빛을 가리듯 한 손을 이마에 대세요' } },
  v: { name: '브이', at: [.46, .38, .23], hair: 'bob', look: 1, pose: { yaw: 0, face: 6, a: [-9, -4], b: { e: [1, 1.62], w: [.66, .6] }, handb: 'v', palmb: 178 }, say: { arms: '얼굴 옆에 브이를 하세요' } },
  arms: { name: '팔짱 끼기', at: [.5, .32, .2], hair: 'short', look: 2, pose: { yaw: .2, a: [-10, 96, 1, 1.02], b: [10, -98, 1, 1.02], handa: 'fist', handb: 'none', front: ['b', 'a'] }, say: { arms: '팔짱을 끼세요', more: '턱을 살짝 당기세요' } },
  side: { name: '옆모습', at: [.36, .36, .23], hair: 'tie', look: 3, pose: { yaw: 1, gaze: .4, wide: .24, a: [-4, 4], b: [2, 12], front: ['b'] }, say: { turn: '옆으로 서서 먼 곳을 보세요' } },
  blow: { name: '두 손 모으기', at: [.5, .38, .23], hair: 'long', look: 3, pose: { yaw: 0, face: 3, a: { e: [-.84, 1.78], w: [-.25, .9] }, b: { e: [.84, 1.78], w: [.25, .9] }, palma: 158, palmb: 202 }, say: { arms: '두 손을 입 앞에 모으세요', more: '살짝 웃어 보세요' } },
  chin: { name: '턱 괴기', table: true, at: [.48, .42, .23], hair: 'bob', look: 2, scene: 'table', pose: { yaw: -.2, face: 7, trunk: .9, a: { e: [-.98, 1.72], w: [.05, 1.86] }, b: { e: [.7, 1.86], w: [.3, .9] }, palmb: 200, handb: 'fist' }, say: { arms: '팔꿈치를 대고 턱을 괴세요' } },
  cup: { name: '컵 들기', table: true, at: [.5, .38, .22], hair: 'long', look: 1, scene: 'cup', pose: { yaw: .1, face: -3, a: { e: [-.88, 1.86], w: [-.4, .98] }, b: { e: [.88, 1.86], w: [.4, .98] }, palma: 122, palmb: 238 }, say: { arms: '두 손으로 컵을 얼굴 가까이 드세요', more: '컵 너머로 카메라를 보세요' } },
  collar: { name: '옷깃 잡기', at: [.5, .33, .2], hair: 'short', look: 0, pose: { yaw: .25, face: -3, coat: true, a: { e: [-1.02, 1.86], w: [-.42, 1.3] }, b: { e: [1.02, 1.86], w: [.42, 1.3] }, palma: 138, palmb: 222, handa: 'fist', handb: 'fist' }, say: { arms: '두 손으로 옷깃을 가볍게 잡으세요' } },
  back: { name: '어깨 너머 보기', at: [.55, .36, .22], hair: 'tie', look: 0, pose: { yaw: -.85, a: [-9, -3], b: [9, 3], back: true }, say: { turn: '등을 돌리고 서세요', more: '어깨 너머로 카메라를 보세요' } },
  /* 둘 */
  rest: { name: '머리 기대기', two: true, at: [.38, .36, .2], hair: 'short', look: 2, pose: { yaw: .1, face: 5, a: [-9, -4], b: [9, 4], coat: true }, mate: { at: [.64, .42, .19], hair: 'long', look: 0, pose: { yaw: -.1, face: -15, a: [-8, -3], b: [10, 5] } }, say: { more: '한 사람이 옆 사람 어깨에 머리를 기대세요' } },
  hold: { name: '손잡고 걷기', two: true, touch: true, at: [.33, .22, .1], hair: 'short', look: 1, pose: { yaw: .5, a: [-14, -20], b: [24, 14], la: [-6, -16], lb: [13, 3], foota: 20, footb: 34, legs: ['a', 'b'] }, mate: { at: [.67, .25, .095], hair: 'long', look: 0, pose: { yaw: -.5, a: [-24, -16], b: [16, 20], la: [-13, -3], lb: [5, 14], foota: -34, footb: -10 } }, say: { arms: '손을 잡으세요', more: '서로를 보며 천천히 걸으세요' } },
  facing: { name: '마주 보기', two: true, touch: true, at: [.33, .27, .145], hair: 'short', look: 2, pose: { yaw: 1, wide: .24, a: [8, 40, 1, .9], b: [14, 44, 1, .95], front: ['b'], la: [-2, -2], lb: [4, 2] }, mate: { at: [.67, .3, .138], hair: 'long', look: 1, pose: { yaw: -1, wide: .24, a: [-14, -44, 1, .95], b: [-8, -40, 1, .9], front: ['a'], la: [-4, -2], lb: [2, 2] } }, say: { turn: '마주 서서 서로를 보세요', arms: '두 손을 맞잡으세요' } },
  hug: { name: '뒤에서 안기', two: true, at: [.42, .32, .19], hair: 'short', look: 3, pose: { yaw: .3, face: 8, a: [-14, 60, 1, 1.1], b: [30, -52, 1, 1.05] }, on: true, mate: { at: [.58, .42, .18], hair: 'long', look: 1, pose: { yaw: -.1, face: -6, a: [-8, -4], b: [10, 4] } }, say: { arms: '뒤에 선 사람이 앞사람을 감싸 안으세요' } },
  both: { name: '나란히 브이', two: true, at: [.36, .38, .19], hair: 'short', look: 1, pose: { yaw: .1, face: 5, a: { e: [-1.02, 1.62], w: [-.68, .62] }, handa: 'v', palma: 182, b: [9, 4] }, mate: { at: [.64, .42, .18], hair: 'bob', look: 3, pose: { yaw: -.1, face: -5, b: { e: [1.02, 1.62], w: [.68, .62] }, handb: 'v', palmb: 178, a: [-9, -4] } }, say: { arms: '바깥쪽 손으로 브이를 하세요', more: '머리를 가까이 붙이세요' } },
  pals: { name: '어깨동무', two: true, at: [.34, .25, .15], hair: 'short', look: 0, pose: { yaw: .15, a: [-10, -4], b: { e: [1.5, .8], w: [2.3, 1] }, palmb: 40, la: [-6, -3], lb: [6, 3] }, mate: { at: [.62, .27, .145], hair: 'short', look: 2, pose: { yaw: -.15, a: [-40, 24, .7, .8], handa: 'none', b: [14, 8], la: [-6, -3], lb: [6, 3] } }, say: { arms: '어깨동무를 하세요', more: '몸을 바짝 붙이세요' } },
  /* 셀카 */
  sv: { name: '얼굴 옆 브이', self: true, at: [.45, .43, .32], hair: 'bob', look: 0, pose: { yaw: -.15, face: 7, a: [-9, -4], b: { e: [1, 1.6], w: [.66, .56] }, handb: 'v', palmb: 180 }, say: { arms: '얼굴 옆에 브이를 하세요', more: '고개를 살짝 기울이세요' } },
  spoke: { name: '볼 콕', self: true, at: [.48, .43, .33], hair: 'long', look: 1, pose: { yaw: .1, face: 6, a: [-9, -4], b: { e: [.98, 1.56], w: [.62, .66] }, handb: 'point', palmb: 218 }, say: { arms: '검지로 볼을 살짝 누르세요' } },
  stilt: { name: '비스듬한 얼굴', self: true, at: [.54, .42, .34], hair: 'long', look: 2, pose: { yaw: -.55, face: -8, gaze: .18, a: [-9, -4], b: [9, 4] }, say: { turn: '얼굴을 반쯤 돌리고 눈만 카메라를 보세요' } },
  sflower: { name: '한 손 꽃받침', self: true, at: [.48, .43, .32], hair: 'bob', look: 3, pose: { yaw: 0, face: 8, a: [-9, -4], b: { e: [.8, 1.62], w: [.3, .86] }, palmb: 192 }, say: { arms: '한 손으로 턱을 받치세요', more: '환하게 웃어 보세요' } },
  sback: { name: '배경 살리기', view: true, self: true, at: [.3, .58, .24], hair: 'short', look: 1, scene: 'hill', pose: { yaw: .3, face: 4, a: [-9, -4], b: [9, 4] }, say: { more: '한쪽으로 비켜서서 뒤 풍경을 보여 주세요' } },
};
/* ---------- 그림 ---------- */
const LOOK = [['#b5533c', '#97442f', '#3b4350', '#30363f'], ['#f1ede6', '#d9d3c8', '#56708a', '#486078'], ['#3d4a5c', '#313c4b', '#c8b48f', '#b19e7b'], ['#6f8a5a', '#5b7349', '#efe9df', '#d8d1c4']]; // [윗옷, 뒤쪽 팔, 바지, 뒤쪽 다리]
const BACK = ['#cfc4b4', '#a9c0cc', '#d9cfc0', '#c7cdd0'];
const R = (x, y, w, h, f, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
const SCENE = {
  wall: () => [R(0, 0, 120, 160, '#c7cdd0') + R(0, 0, 40, 160, '#a9a097') + R(0, 146, 120, 14, '#8f8679'), ''],
  sea: () => [R(0, 0, 120, 92, '#a9c0cc') + R(0, 92, 120, 36, '#5d8296') + R(0, 128, 120, 32, '#cbb48f'), ''],
  hill: () => [R(0, 0, 120, 100, '#d9a98a') + '<path d="M0 100L18 80L34 91L58 69L82 89L100 78L120 93V100Z" fill="#8c6f78"/>' + R(0, 100, 120, 60, '#7d8f63'), ''],
  step: () => [R(0, 0, 120, 160, '#cfc4b4') + R(0, 148, 120, 12, '#a99c89') + R(0, 104, 76, 44, '#b8ab98') + R(0, 104, 76, 5, '#ddd4c6'), ''],
  grass: () => [R(0, 0, 120, 74, '#a9c0cc') + R(0, 74, 120, 86, '#7d8f63'), ''],
  table: () => [R(0, 0, 120, 160, '#d9cfc0') + R(74, 16, 32, 46, '#ece5d9'), R(0, 138, 120, 22, '#b48a5e')],
  cup: () => [R(0, 0, 120, 160, '#8c9a8b'), ''],
};
const shade = hex => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * .84).toString(16).padStart(2, '0')).join('');
const CUP = '<path d="M-.23 .56H.23L.17 1.1Q.16 1.17 .09 1.17H-.09Q-.16 1.17 -.17 1.1Z" fill="#b5533c"/><ellipse cx="0" cy=".56" rx=".23" ry=".05" fill="#8d3d2b"/>';
function person(q, cup) { // 한 사람. [몸, 앞에 오는 팔]
  const [x, y, h] = q.at, [top, top2, low, low2] = LOOK[q.look], C = { skin: '#e2b592', hair: q.hair === 'short' ? '#2b2522' : '#3a2c25', top, top2, low, low2, shoe: '#2f3339', ink: '#33383f', lip: '#a9674e', cap: '#b5533c', slit: shade(top2), shirt: q.look === 1 ? '#56708a' : '#f1ede6', lapel: top2 }, { out } = parts({ ...q.pose, hair: q.hair }), front = out.findLastIndex(o => o.g === 'head') + 1;
  const draw = l => `<g transform="translate(${+(x * 120).toFixed(2)} ${+(y * 160).toFixed(2)}) scale(${+(h * 160).toFixed(3)})">${l.map(o => `<path d="${o.d}" fill="${C[o.c]}"${o.edge ? ` stroke="${shade(C[o.c])}" stroke-width=".07" paint-order="stroke"` : ''}${o.spin ? ` transform="rotate(${+o.spin.toFixed(1)})"` : ''}/>`).join('')}</g>`;
  return [draw(out.slice(0, front)) + (cup ? `<g transform="translate(${x * 120} ${y * 160}) scale(${h * 160})">${CUP}</g>` : ''), draw(out.slice(front))];
}
export function card(q) {
  if (q.photo) return `<img src="${q.photo}" alt="">`;
  const [under, over] = q.scene && SCENE[q.scene] ? SCENE[q.scene]() : [R(0, 0, 120, 160, BACK[(q.look + 2) % 4]) + (q.at[2] < .13 ? R(0, 146, 120, 14, '#a99c89') : ''), ''], [body, arms] = person(q, q.scene === 'cup'), mate = q.mate ? person(q.mate).join('') : '';
  return `<svg viewBox="0 0 120 160" aria-hidden="true">${under}${q.on ? body + mate + arms : body + arms + mate}${over}</svg>`;
}
for (const k in POSES) POSES[k].id = k;
