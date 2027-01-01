// 구도 도감: 상황마다 쓸 만한 구도를 그림으로 보여 주고, 고르면 카메라 화면에 띄운다. 그림은 모두 여기서 직접 그린다
import { linesOf } from './coach.js';
import { $, el, rise } from './ui.js';

/* ---------- 그림 조각 (가로 120, 세로 160) ---------- */
const C = { sky: '#a9c0cc', dusk: '#d9a98a', night: '#2b3440', far: '#7d95a1', hill: '#5f7a72', grass: '#7d8f63', sand: '#cbb48f', sea: '#5d8296', wall: '#cfc4b4', floor: '#a08d78', wood: '#b48a5e', dark: '#33383f', coat: '#3d4a5c', red: '#b5533c', skin: '#e2b592', hair: '#3a2c25', white: '#f1ede6', leaf: '#6f8a5a', road: '#6d6f74', build: '#8a8f98', lamp: '#e8c98b' };
const R = (x, y, w, h, f, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`, O = (x, y, r, f, ry = r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${f}"/>`, A = (d, f) => `<path d="${d}" fill="${f}"/>`, L = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const back = (top, y, low) => R(0, 0, 120, y, top) + R(0, y, 120, 160 - y, low);
function who(x, foot, h, coat = C.coat, away = false) { // 서 있는 사람
  const u = h / 100, y = foot - h; return A(`M${x - 9 * u} ${foot}L${x - 8 * u} ${y + 52 * u}L${x - 13 * u} ${y + 50 * u}L${x - 12 * u} ${y + 24 * u}Q${x - 11 * u} ${y + 17 * u} ${x} ${y + 17 * u}Q${x + 11 * u} ${y + 17 * u} ${x + 12 * u} ${y + 24 * u}L${x + 13 * u} ${y + 50 * u}L${x + 8 * u} ${y + 52 * u}L${x + 9 * u} ${foot}L${x + 2 * u} ${foot}L${x} ${y + 62 * u}L${x - 2 * u} ${foot}Z`, coat) + O(x, y + 9 * u, 7 * u, away ? C.hair : C.skin, 8.6 * u) + (away ? '' : A(`M${x - 7.4 * u} ${y + 9 * u}Q${x - 8 * u} ${y - .5 * u} ${x} ${y - .5 * u}Q${x + 8 * u} ${y - .5 * u} ${x + 7.4 * u} ${y + 9 * u}Q${x + 5 * u} ${y + 3.5 * u} ${x} ${y + 4 * u}Q${x - 5 * u} ${y + 3.5 * u} ${x - 7.4 * u} ${y + 9 * u}Z`, C.hair));
}
function bust(x, eye, s, coat = C.coat, turn = 0) { // 상반신. eye: 눈높이, s: 머리 크기
  const w = s * .78, y = eye - s * .05; return A(`M${x - s * 1.55} 162Q${x - s * 1.5} ${y + s * 1.55} ${x - s * .5} ${y + s * 1.3}L${x - s * .34} ${y + s * .7}H${x + s * .34}L${x + s * .5} ${y + s * 1.3}Q${x + s * 1.5} ${y + s * 1.55} ${x + s * 1.55} 162Z`, coat) + R(x - s * .3, y + s * .5, s * .6, s * .8, C.skin, s * .2) + O(x, y, w, C.hair, s * 1.02) + O(x + turn * s * .22, y + s * .14, w * .82, C.skin, s * .86) + A(`M${x - w} ${y}Q${x - w} ${y - s * 1.05} ${x} ${y - s * 1.05}Q${x + w} ${y - s * 1.05} ${x + w} ${y}Q${x + turn * s * .3} ${y - s * .75} ${x - w} ${y}Z`, C.hair)
    + O(x + s * (turn * .34 - .26), eye, s * .055, C.dark) + O(x + s * (turn * .34 + .26), eye, s * .055, C.dark) + L(`M${x + s * (turn * .34 - .16)} ${eye + s * .5}q${s * .16} ${s * .11} ${s * .32} 0`, '#a9674e', s * .06);
}
const cupTop = (x, y, r, f = C.white) => O(x, y, r * 1.5, C.white) + O(x, y, r * 1.5 - 1, '#dcd5ca') + O(x, y, r, f) + O(x, y, r * .8, '#6b4a34') + L(`M${x + r} ${y - 2}q${r * .7} ${2} 0 ${r * .5}`, f, r * .22), dish = (x, y, r, food) => O(x, y, r, C.white) + O(x, y, r * .78, '#e4ddd2') + food, salad = (x, y, r) => O(x, y, r, C.leaf) + O(x - r * .4, y - r * .25, r * .34, '#8fae66') + O(x + r * .35, y + r * .2, r * .3, C.red) + O(x + r * .1, y - r * .5, r * .22, '#e0b04c') + O(x - r * .2, y + r * .5, r * .2, C.red);
const cup = (x, y, s, f = C.red) => O(x, y + s * .02, s * .95, '#00000022', s * .16) + A(`M${x - s * .55} ${y - s * .95}H${x + s * .55}L${x + s * .42} ${y - s * .08}Q${x + s * .4} ${y} ${x + s * .28} ${y}H${x - s * .28}Q${x - s * .4} ${y} ${x - s * .42} ${y - s * .08}Z`, f) + O(x, y - s * .95, s * .55, C.white, s * .14) + O(x, y - s * .94, s * .46, '#6b4a34', s * .1) + L(`M${x + s * .52} ${y - s * .75}q${s * .42} ${s * .02} ${s * .3} ${s * .34}q${-s * .1} ${s * .2} ${-s * .36} ${s * .16}`, f, s * .12);
const cake = (x, y, s) => O(x, y, s * 1.05, C.white, s * .3) + A(`M${x - s * .7} ${y - s * .1}V${y - s * .62}L${x + s * .62} ${y - s * .82}V${y - s * .18}Z`, '#d9b27c') + A(`M${x - s * .7} ${y - s * .62}L${x + s * .62} ${y - s * .82}L${x + s * .5} ${y - s * 1.02}L${x - s * .3} ${y - s * .95}Z`, C.white) + O(x + s * .18, y - s * 1.04, s * .15, C.red), vase = (x, y, s) => A(`M${x - s * .2} ${y - s}Q${x - s * .5} ${y - s * .3} ${x - s * .28} ${y}H${x + s * .28}Q${x + s * .5} ${y - s * .3} ${x + s * .2} ${y - s}Z`, C.far) + L(`M${x} ${y - s}q${-s * .3} ${-s * .6} ${-s * .4} ${-s}M${x} ${y - s}q${s * .1} ${-s * .7} ${s * .05} ${-s * 1.3}M${x} ${y - s}q${s * .35} ${-s * .4} ${s * .45} ${-s * .8}`, C.leaf, s * .08) + O(x - s * .42, y - s * 2.05, s * .24, C.red) + O(x + s * .05, y - s * 2.35, s * .27, '#e0b04c') + O(x + s * .47, y - s * 1.85, s * .22, C.white);
const tree = (x, y, h, f = C.leaf) => R(x - h * .04, y - h * .45, h * .08, h * .45, '#5b4634') + O(x, y - h * .66, h * .27, f, h * .35), hills = (y, f = C.far, k = 1) => A(`M0 ${y}L${18 * k} ${y - 20}L${34 * k} ${y - 9}L${58 * k} ${y - 31}L${82 * k} ${y - 11}L${100 * k} ${y - 22}L120 ${y - 7}V${y}Z`, f);
const block = (x, w, top, y, f = C.build, lit = '#b9bfc7') => { let s = R(x, top, w, y - top, f); for (let v = top + 6; v < y - 5; v += 9) for (let u = x + 4; u < x + w - 4; u += 7) s += R(u, v, 3.4, 4.6, lit); return s; }, road = (x, y, w = 78) => A(`M${x - 1.2} ${y}H${x + 1.2}L${x + w / 2} 160H${x - w / 2}Z`, C.road) + L(`M${x} ${y + 9}L${x} 160`, '#e3dccb', 1.2);
const river = () => { const P = linesOf('curve', {})[0].filter(([, y]) => y > .27); return P.slice(1).map(([x, y], i) => L(`M${P[i][0] * 120} ${P[i][1] * 160}L${x * 120} ${y * 160}`, C.sand, 3 + 17 * (y - .25) ** 1.2)).join('') + R(0, 160, 120, 20, C.grass); }; // 구도 선을 그대로 따라 흐르는 길
const mirror = (y, s, veil) => s + `<g transform="matrix(1 0 0 -1 0 ${2 * y})" opacity=".5">${s}</g>` + R(0, y, 120, 160 - y, veil);

/* ---------- 도감 ---------- */
// name, kind: 화면에 띄울 구도, art: 그림, when: 이럴 때, how: 이렇게
export const BOOK = [
  ['인물', [
    { name: '눈은 위 3분의 1', kind: 'third_l', eye: .34, art: () => back(C.wall, 160, C.wall) + R(78, 14, 30, 44, '#e6dccd') + bust(44, 54, 21), when: '얼굴이나 상반신을 담을 때 가장 먼저 해 볼 구도예요.', how: '눈을 위쪽 가로선에 맞추고, 몸은 왼쪽이나 오른쪽 세로선에 두세요.' },
    { name: '바라보는 쪽 비우기', kind: 'third_r', art: () => back('#c7cdd0', 160, '#c7cdd0') + R(0, 0, 40, 160, '#dfe3e4') + bust(82, 58, 19, C.red, -1), when: '옆을 보는 모습, 걷는 모습에 어울려요.', how: '얼굴이 향한 쪽에 빈 자리를 두세요. 뒤쪽이 넓으면 막힌 느낌이 나요.' },
    { name: '정면 가운데', kind: 'center', art: () => back('#8c9a8b', 160, '#8c9a8b') + bust(60, 60, 25, C.dark), when: '눈빛이나 표정을 또렷하게 보여 주고 싶을 때.', how: '코를 세로선에 맞추고 어깨 높이를 똑같이 하세요. 뒤는 단순할수록 좋아요.' },
    { name: '발끝은 아래에', kind: 'third_r', art: () => back(C.sky, 96, C.sand) + hills(96) + who(80, 148, 98), when: '전신을 담아 다리가 길어 보이게 할 때.', how: '폰을 허리 높이에 똑바로 세우고 발끝을 화면 맨 아래 가까이에 두세요.' },
    { name: '비스듬히 기대기', kind: 'diagonal_down', art: () => back(C.wall, 124, C.floor) + `<g transform="rotate(-24 60 90)">${who(56, 142, 104, C.red)}</g>` + R(0, 124, 120, 1, '#8c7a66'), when: '앉거나 기댄 자세에 움직임을 더하고 싶을 때.', how: '몸이 만드는 선이 화면을 비스듬히 가로지르게 서는 자리를 옮기세요.' },
    { name: '창틀 안의 사람', kind: 'frame', art: () => R(0, 0, 120, 160, C.dark) + R(18, 18, 84, 124, C.sky) + R(18, 102, 84, 40, C.grass) + who(60, 134, 76, C.coat) + L('M18 18H102V142H18Z', '#1f2329', 5), when: '문, 창, 터널처럼 둘레를 감싸는 것이 있을 때.', how: '어두운 테두리 안쪽 밝은 곳에 사람을 세우고, 밝기는 사람에 맞추세요.' },
  ]],
  ['배경 속 인물', [
    { name: '작은 사람, 넓은 하늘', kind: 'horizon', art: () => back(C.sky, 112, C.sand) + O(86, 40, 9, C.white) + who(40, 122, 30, C.dark, true), when: '바다, 들판, 큰 하늘 앞에 섰을 때.', how: '지평선을 아래쪽 선에 두고 사람은 화면의 5분의 1만 차지하게 하세요.' },
    { name: '길 끝으로', kind: 'vanish', art: () => back(C.dusk, 74, C.grass) + road(60, 74, 104) + tree(18, 116, 58, C.hill) + tree(102, 116, 58, C.hill) + tree(36, 92, 30, C.hill) + tree(84, 92, 30, C.hill) + who(60, 104, 34, C.dark, true), when: '길, 다리, 복도를 걸어가는 모습.', how: '길이 모이는 점 바로 앞에 사람이 오게 서세요.' },
    { name: '풍경 보는 뒷모습', kind: 'third_l', art: () => back(C.dusk, 92, C.sea) + hills(92, '#8c6f78') + A('M0 128H70L62 160H0Z', C.hill) + who(40, 138, 74, C.coat, true), when: '여행지에서 어디였는지까지 남기고 싶을 때.', how: '사람을 세로선에 두고, 보고 있는 풍경 쪽을 넓게 비우세요.' },
    { name: '물에 비친 모습', kind: 'horizon_m', art: () => mirror(92, back(C.sky, 92, C.sky) + hills(92, C.hill) + who(70, 92, 44, C.dark), '#4d718455'), when: '웅덩이, 호수, 젖은 바닥이 있을 때.', how: '폰을 바닥 가까이 내리고, 물가 선을 화면 한가운데에 두세요.' },
  ]],
  ['여럿', [
    { name: '세모로 서기', kind: 'triangle', art: () => back('#b9c4b4', 160, '#b9c4b4') + bust(30, 84, 15, C.red) + bust(90, 84, 15, C.leaf) + bust(60, 46, 16, C.coat), when: '셋 이상 모였을 때 가장 안정적이에요.', how: '한 명은 서고 나머지는 앉거나 굽혀서 얼굴 높이가 세모가 되게 하세요.' },
    { name: '얼굴 높이 나란히', kind: 'horizon_b', art: () => back(C.wall, 160, C.wall) + bust(26, 56, 13, C.leaf) + bust(60, 54, 13, C.coat) + bust(94, 56, 13, C.red), when: '한 줄로 선 단체 사진.', how: '눈높이를 위쪽 가로선에 모으고, 양 끝 사람은 살짝 안쪽을 보게 하세요.' },
    { name: '계단에서 비스듬히', kind: 'diagonal_down', art: () => back(C.sky, 160, C.sky) + O(92, 34, 10, C.white) + A('M0 82H44V126H78V156H120V160H0Z', C.wall) + A('M0 82H44V87H0ZM44 126H78V131H44ZM78 156H120V160H78Z', '#b8ab98') + who(26, 82, 52, C.red) + who(60, 126, 52, C.coat) + who(94, 156, 52, C.leaf), when: '계단이나 비탈에서 여럿이 설 때.', how: '한 칸씩 띄어 서서 얼굴이 비스듬한 선을 따르게 하세요.' },
  ]],
  ['테이블', [
    { name: '바로 위에서 동그랗게', kind: 'circle', art: () => R(0, 0, 120, 160, C.wood) + L('M0 36H120M0 78H120M0 122H120', '#a27a50', 1) + dish(60, 80, 48, salad(60, 80, 30)), when: '둥근 접시 하나, 비빔밥이나 피자처럼 위가 예쁜 음식.', how: '폰을 탁자와 나란히 눕히고 접시 테두리를 원에 맞추세요.' },
    { name: '셋을 세모로', kind: 'triangle', art: () => back('#d8cbb8', 60, C.wood) + vase(60, 74, 17) + cup(34, 128, 26) + cake(86, 130, 25), when: '컵, 접시, 꽃처럼 물건이 셋일 때.', how: '높은 것을 뒤에, 낮은 것 둘을 앞에 놓으세요. 사이는 조금씩 띄우세요.' },
    { name: '둘을 비스듬히', kind: 'diagonal_down', art: () => back('#cfc0aa', 40, C.wood) + cup(36, 78, 29, C.coat) + cake(82, 134, 28), when: '커피와 디저트처럼 둘일 때.', how: '뒤에 있는 것을 왼쪽 위, 주인공을 오른쪽 아래에 놓으세요.' },
    { name: '하나만 크게', kind: 'center', art: () => back('#8a7867', 70, '#6f5d4c') + dish(60, 96, 46, '') + cake(60, 108, 40), when: '윤기나 결을 보여 주고 싶을 때.', how: '45°쯤에서 다가가 화면의 3분의 2를 채우세요. 뒤는 어두운 쪽으로.' },
    { name: '반만 걸치기', kind: 'third_l', art: () => R(0, 0, 120, 160, '#d9d2c6') + dish(22, 84, 52, salad(22, 84, 33)) + cupTop(92, 44, 11) + L('M88 98l14 46', '#a9a39a', 3), when: '여백이 있는 잡지 같은 느낌.', how: '접시를 끝에 걸쳐 반쯤 잘라 담고, 남은 쪽은 비우세요.' },
  ]],
  ['풍경', [
    { name: '하늘을 넓게', kind: 'horizon', art: () => back(C.sky, 108, C.sea) + O(30, 34, 15, C.white, 6) + O(46, 38, 17, C.white, 7) + O(92, 60, 14, C.white, 5) + hills(108, C.hill), when: '구름이나 노을이 예쁠 때.', how: '지평선을 아래쪽 선에 맞추세요. 하늘이 심심하면 반대로 하세요.' },
    { name: '땅을 넓게', kind: 'horizon_b', art: () => back(C.dusk, 53, C.grass) + hills(53, '#8c6f78') + A('M0 78Q60 66 120 84V92Q60 74 0 88Z', '#93a472') + A('M0 112Q60 96 120 118V128Q60 106 0 124Z', '#93a472') + O(24, 140, 4, C.red) + O(40, 150, 5, C.red) + O(84, 146, 5, '#e0b04c') + O(104, 138, 4, C.red), when: '꽃밭, 논, 모래 무늬처럼 바닥에 볼 것이 있을 때.', how: '지평선을 위쪽 선에 두고 폰을 낮춰 앞쪽 바닥을 크게 담으세요.' },
    { name: 'S자로 흐르는 길', kind: 'curve', art: () => back(C.sky, 44, C.grass) + hills(44, C.far) + river(), when: '굽은 길, 강, 해안선.', how: '조금 높은 곳에서 길이 화면 아래에서 시작해 뒤로 이어지게 담으세요.' },
    { name: '소용돌이 따라', kind: 'golden', art: () => back(C.dusk, 100, C.sea) + O(86, 45, 9, '#f3dfb4') + A('M0 100Q30 84 56 100Z', C.hill) + A('M20 160Q14 130 0 124V160Z', C.dark) + L('M10 128Q34 118 60 122', '#cfd9dc', 1.4), when: '주인공은 작고 둘레가 휘어 감길 때.', how: '눈길이 큰 곡선을 따라 돌아 들어가는 끝에 주인공을 두세요. 한 번 더 누르면 뒤집혀요.' },
    { name: '앞에 하나 걸기', kind: 'thirds', art: () => back(C.sky, 84, C.sea) + hills(84, C.hill) + A('M120 0V46Q96 40 84 18Q80 8 82 0Z', C.leaf) + A('M0 160V118Q20 108 40 126Q52 140 50 160Z', C.dark) + O(40, 84, 3.4, C.white), when: '풍경이 밋밋하고 멀어 보일 때.', how: '나뭇잎이나 난간을 가까이에 걸치면 깊이가 생겨요. 초점은 먼 곳에.' },
  ]],
  ['도시', [
    { name: '모이는 거리', kind: 'vanish', art: () => R(0, 0, 120, 160, '#c9d2d6') + A('M0 0L58 70V88L0 160Z', C.build) + A('M120 0L62 70V88L120 160Z', '#737983') + A('M0 160L58 88H62L120 160Z', C.road) + L('M0 40L58 76M0 80L58 80M120 40L62 76M120 80L62 80', '#aeb4bc', 1) + L('M60 92V160', '#e3dccb', 1.2), when: '골목, 지하철 통로, 다리.', how: '한가운데 서서 선이 모이는 점을 구도 선에 맞추세요.' },
    { name: '반듯한 정면', kind: 'symmetry', art: () => back(C.sky, 132, C.floor) + A('M18 52L60 22L102 52Z', '#a5785c') + R(22, 52, 76, 80, C.wall) + [30, 46, 66, 82].map(x => R(x, 62, 8, 14, C.dark) + R(x, 86, 8, 14, C.dark)).join('') + R(52, 104, 16, 28, C.dark), when: '성당, 학교, 오래된 건물의 앞면.', how: '문을 세로선에 맞추고, 좌우가 똑같아질 때까지 반걸음씩 옮기세요.' },
    { name: '올려다본 건물', kind: 'triangle', art: () => R(0, 0, 120, 160, C.sky) + A('M40 160L54 18H66L80 160Z', C.build) + A('M66 18L80 160H96L72 24Z', '#6c727b') + L('M46 130H76M48 104H74M50 80H71M52 58H69M53 38H67', '#b9bfc7', 1.6), when: '높은 건물이나 나무 바로 아래에서.', how: '폰을 위로 젖혀 꼭대기가 세모의 끝에 오게 하세요.' },
    { name: '문틀 너머', kind: 'frame', art: () => R(0, 0, 120, 160, '#4a4038') + A('M22 160V62Q22 24 60 24Q98 24 98 62V160Z', C.sky) + A('M22 160V120H98V160Z', C.sand) + block(44, 32, 66, 122, C.wall, C.dark), when: '아치, 대문, 나뭇가지 사이로 볼거리가 보일 때.', how: '틀 전체가 들어오게 조금 물러나고, 볼거리를 그 안에 넣으세요.' },
    { name: '밤거리 불빛', kind: 'third_r', art: () => back(C.night, 118, '#1f252d') + block(4, 26, 40, 118, '#39424e', C.lamp) + block(32, 20, 62, 118, '#424c59', C.lamp) + block(92, 24, 30, 118, '#39424e', C.lamp) + R(77.5, 74, 2, 52, '#8b929b') + O(78.5, 72, 5, C.lamp) + `<ellipse cx="78.5" cy="72" rx="13" ry="13" fill="${C.lamp}" opacity=".25"/>` + who(82, 136, 40, C.dark), when: '가로등, 간판, 불 켜진 창.', how: '밝은 등 하나를 세로선에 두고, 밝기를 조금 낮추면 색이 살아나요.' },
  ]],
];

const svg = (body, kind, at) => `<svg viewBox="0 0 120 160" aria-hidden="true">${body}<g fill="none" stroke="#ffd60a" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${linesOf(kind, at).map(l => `<path d="${l.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 120).toFixed(1)} ${(y * 160).toFixed(1)}`).join('')}"/>`).join('')}</g></svg>`;
const picture = q => svg(q.art(), q.kind, { ...(q.eye ? { eye: q.eye } : {}), ...(q.kind === 'triangle' ? { y: q.name === '올려다본 건물' ? .1 : .16 } : q.kind === 'vanish' ? { x: .5, y: q.name === '모이는 거리' ? .49 : .46 } : {}) });
export function catalog(use) { // use(구도): 카메라에 띄우기
  const box = $('bookBody'); if (!box.children.length) for (const [group, list] of BOOK) {
    box.append(el('h2', { textContent: group }), el('div', { className: 'shelf' }, ...list.map(q => { const b = el('button', { type: 'button', onclick: () => open(q) }); b.innerHTML = picture(q); b.append(q.name); return b; })));
  }
  function open(q) {
    const d = $('entry'); $('entryArt').innerHTML = picture(q); $('entryName').textContent = q.name; $('entryWhen').textContent = q.when; $('entryHow').textContent = q.how; $('entryUse').onclick = () => { d.close(); use(q.kind); }; rise(d);
  }
}
