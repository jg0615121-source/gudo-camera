// 수업(하나씩 익히기)과 촬영 목록(한 번 나가서 챙겨 올 컷들). 통과 여부는 찍은 사진과 폰 센서로 잰다.
import { distance, josa } from './coach.js';
const fill = c => { const b = c.main?.box; return b ? Math.max(b[2] - b[0], (b[3] - b[1]) * c.ar) : 0; };
const cut = c => { const b = c.main.box; return [b[0] < .012, b[2] > .988, b[1] < .012, b[3] * c.ar > .988].filter(Boolean).length; };
const pc = v => Math.round(v * 100) + '%', deg = v => Math.round(v) + '°';
const ok = msg => ({ ok: true, msg }), no = msg => ({ ok: false, msg });
const none = '주인공을 찾지 못했어요. 하나만 또렷하게 담아보세요.';
const down = (c, a, b, name) => !c.pose ? null : c.pose.down < a ? no(`지금 ${deg(c.pose.down)}예요. ${name}(${a}~${b}°)까지 더 위에서 내려다보세요.`) : c.pose.down > b ? no(`지금 ${deg(c.pose.down)}예요. ${name}(${a}~${b}°)까지 폰을 더 세우세요.`) : null;
const good = (c, key, v = 58) => (c.v[key]?.v ?? 100) < v ? no(c.v[key].msg) : null;

// c: { main, subjects, m(잰 값), pose, zoom, front, plan, v(항목별 점수), info(촬영 정보), ar }
export const LESSONS = [
  { id: 'level', part: 'angle', name: '수평 맞추기', why: '선이 1~2°만 기울어도 어딘가 불안해 보여요.', how: '벽, 문틀, 바닥선이 보이는 곳에서 가운데 선이 노랗게 바뀔 때 찍으세요.', mode: 'room',
    test: c => { const a = c.pose && Math.abs(c.pose.down) < 60 ? Math.abs(c.pose.roll) : c.tilt == null ? null : Math.abs(c.tilt); return a == null ? no('곧은 선이 보이지 않아요. 문틀이나 창틀을 넣어보세요.') : a <= 1.2 ? ok(`${a.toFixed(1)}° 차이예요. 잘 맞췄어요.`) : no(`${a.toFixed(1)}° 기울었어요. 1° 안쪽이면 통과예요.`); } },
  { id: 'fill', part: 'comp', name: '다가가기', why: '밋밋한 사진은 대개 너무 멀리서 찍은 사진이에요. 확대하면 화질이 줄지만 다가가면 그대로예요.', how: '확대하지 말고 걸어가서 주인공이 화면 절반을 넘게 채우세요.',
    test: c => !c.main ? no(none) : c.zoom > 1.15 ? no(`${c.zoom.toFixed(1)}×로 당겼어요. 1×에 두고 다가가세요.`) : fill(c) < .5 ? no(`지금 ${pc(fill(c))}예요. 절반이 넘게 더 다가가세요.`) : cut(c) > 1 ? no('너무 다가가서 잘렸어요. 반 걸음 물러나세요.') : ok(`화면의 ${pc(fill(c))}를 채웠어요.`) },
  { id: 'clean', part: 'back', name: '배경 비우기', why: '사진가는 찍기 전에 배경부터 봐요. 뒤가 단순하면 뭘 찍었는지 바로 보여요.', how: '벽, 하늘, 빈 탁자가 뒤로 오게 서는 자리를 옮기세요.',
    test: c => !c.main ? no(none) : c.v.back?.issue ? no(c.v.back.msg) : c.m.clutter > .2 ? no('아직 뒤에 선과 물건이 많아요. 조금 더 단순한 쪽으로 옮기세요.') : ok('배경이 깔끔해요.') },
  { id: 'thirds', part: 'comp', name: '옆으로 비켜 놓기', why: '가운데서 조금 벗어나면 남은 자리에 이야기가 생겨요.', how: '격자를 켜고 주인공을 선이 만나는 네 점 중 하나에 놓으세요.', grid: true,
    test: c => { if (!c.main) return no(none); const b = c.main.face && !c.main.many ? c.main.face.box : c.main.box, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2 * c.ar, d = Math.min(...[1 / 3, 2 / 3].flatMap(u => [1 / 3, 2 / 3].map(v => Math.hypot(x - u, y - v)))); return d < .1 ? ok('정확히 놓았어요.') : no(`교차점에서 ${pc(d)}만큼 떨어졌어요. 10% 안쪽이면 통과예요.`); } },
  { id: 'side', part: 'light', name: '옆빛 쓰기', why: '창이 옆에 있으면 한쪽이 밝고 한쪽이 살짝 어두워져 두께가 보여요. 정면 빛과 플래시는 납작하게 만들어요.', how: '전등을 끄고 창을 옆에 두세요. 컵이나 사람 얼굴이면 좋아요.',
    test: c => !c.main ? no(none) : c.v.light?.issue && c.v.light.issue !== 'flat' ? no(c.v.light.msg) : c.m.face != null ? c.m.cheeks >= 1.12 && c.m.cheeks <= 2 ? ok(`양쪽 뺨 밝기가 ${c.m.cheeks.toFixed(1)}배 차이예요. 딱 좋아요.`) : no(c.m.cheeks < 1.12 ? '양쪽이 똑같이 밝아요. 창이 옆에 오게 더 돌아보세요.' : '한쪽이 너무 어두워요. 빛 쪽으로 조금 더 돌리세요.') : Math.abs(c.m.side ?? 0) >= .12 ? ok('한쪽에서 오는 빛이 잘 보여요.') : no('양쪽 밝기가 비슷해요. 창이 옆에 오게 자리를 바꿔보세요.') },
  { id: 'still', part: 'sharp', name: '흔들리지 않기', why: '어두울수록 셔터가 길게 열려서 손 떨림이 그대로 찍혀요.', how: '실내에서 팔꿈치를 옆구리에 붙이고, 숨을 내쉰 뒤 멈추고 누르세요.',
    test: c => !c.v.sharp ? no('또렷한 정도를 잴 선이 없어요. 글자나 무늬가 있는 것을 찍어보세요.') : c.v.sharp.v < 60 ? no(c.v.sharp.issue ? c.v.sharp.msg : '조금만 더 또렷하면 돼요. 숨을 멈추고 한 장 더 찍어 보세요.') : c.info?.time && c.info.time < 1 / 200 ? no('밝은 곳이라 연습이 안 돼요. 조금 어두운 실내에서 찍어보세요.') : ok(`또렷해요.${c.info?.time ? ` 셔터 1/${Math.round(1 / c.info.time)}초를 손으로 버텼어요.` : ''}`) },
  { id: 'half', part: 'comp', name: '인물 상반신', why: '1×로 바짝 찍으면 코가 커져요. 1.5m쯤 떨어져 2×로 당기면 눈으로 본 얼굴 그대로 나와요.', how: '2×를 누르고 두세 걸음 떨어져서, 눈이 위에서 3분의 1에 오게 하세요.', mode: 'person', zoom: 2,
    test: c => { const f = c.main?.face; if (!f) return no('얼굴이 보이지 않아요. 얼굴이 카메라를 보게 하세요.'); const far = distance(f, c.zoom, c.ar), y = (f.at[0][1] + f.at[1][1]) / 2 * c.ar; return far < 1.05 ? no(`${far.toFixed(1)}m쯤이에요. 1.2m 넘게 떨어지고 2×로 당기세요.`) : y < .22 ? no('눈이 너무 위에 있어요. 폰을 조금 위로 올려 머리 위를 남기세요.') : y > .45 ? no('머리 위가 너무 비었어요. 폰을 조금 아래로 내리세요.') : good(c, 'light', 50) ?? ok(`${far.toFixed(1)}m 거리, 눈 높이도 좋아요.`); } },
  { id: 'full', part: 'angle', name: '다리 길게 전신', why: '서서 내려다보면 다리가 짧아져요. 허리 높이에서 똑바로 찍으면 비율이 살아요.', how: '폰을 허리까지 내리고, 발끝을 화면 아래쪽에 가깝게 두세요.', mode: 'person',
    test: c => { const b = c.main?.box; if (!b || c.main.kind !== 'person') return no('사람을 머리부터 발끝까지 담아보세요.'); const foot = 1 - b[3] * c.ar; return (b[3] - b[1]) / (b[2] - b[0]) < 1.9 || foot < .008 || b[1] < .008 ? no('머리나 발이 잘렸어요. 조금 물러나세요.') : c.pose && Math.abs(c.pose.down) > 9 ? no(`${deg(Math.abs(c.pose.down))} ${c.pose.down > 0 ? '내려다봤어요. 폰을 더 낮추고 세우세요.' : '올려다봤어요. 폰을 똑바로 세우세요.'}`) : foot > .16 ? no('발 아래가 많이 비었어요. 발끝을 화면 아래로 더 내리세요.') : ok('비율이 좋아요.'); } },
  { id: 'food45', part: 'angle', name: '음식 45°', why: '앉아서 내려다보는 눈높이라 가장 먹음직스러워 보여요.', how: '폰을 45°로 기울이세요. 창가 자리면 더 좋아요.', mode: 'food', rule: { angle: [[45, 10, '비스듬히']], why: '앉아서 보는 눈높이예요.' },
    test: c => down(c, 35, 55, '45°') ?? (!c.main ? no(none) : good(c, 'light') ?? ok(c.pose ? `${deg(c.pose.down)}, 좋아요.` : '좋아요.')) },
  { id: 'food90', part: 'angle', name: '바로 위에서', why: '접시가 여럿이거나 납작한 음식은 위에서 보면 배치가 그대로 보여요.', how: '폰을 탁자와 나란히 눕히고, 두 십자가 겹칠 때 찍으세요.', mode: 'food', rule: { angle: [[89, 5, '바로 위']], why: '위에서 보면 배치가 그대로 보여요.' },
    test: c => down(c, 84, 91, '바로 위') ?? good(c, 'light') ?? ok(c.pose ? `${deg(c.pose.down)}, 거의 수직이에요.` : '좋아요.') },
  { id: 'three', part: 'comp', name: '셋으로 삼각형', why: '물건 셋이 삼각형을 이루면 눈이 그 안을 돌며 머물러요.', how: '컵, 접시, 꽃처럼 셋을 높이가 다르게 놓고 세모가 되게 찍으세요.',
    test: c => c.subjects.length < 3 ? no(`물건이 ${c.subjects.length}개로 보여요. 셋을 서로 떨어뜨려 놓으세요.`) : c.plan.kind !== 'triangle' ? no('셋이 한 줄로 서 있어요. 하나를 위나 아래로 옮기세요.') : ok('삼각형이 잘 잡혔어요.') },
  { id: 'mirror', part: 'comp', name: '대칭', why: '복도, 다리, 건물 정면은 가운데에 딱 맞추면 힘이 생겨요.', how: '정중앙에 서서 좌우가 똑같아질 때까지 반 걸음씩 옮기세요.', mode: 'room',
    test: c => c.plan.mirror < .7 ? no(`좌우가 ${pc(Math.max(0, c.plan.mirror))} 닮았어요. 70%가 넘으면 통과예요.`) : ok(`좌우가 ${pc(c.plan.mirror)} 닮았어요.`) },
  { id: 'space', part: 'comp', name: '여백 남기기', why: '작게 담고 나머지를 비우면 조용하고 넓은 느낌이 나요.', how: '하늘이나 벽을 크게 두고 주인공은 화면의 5분의 1쯤만 차지하게 하세요.',
    test: c => !c.main ? no(none) : fill(c) > .34 ? no(`주인공이 ${pc(fill(c))}예요. 더 물러나 3분의 1보다 작게 담으세요.`) : c.m.clutter > .2 ? no('빈 곳이 아직 복잡해요. 하늘이나 벽 쪽으로 옮기세요.') : ok('여백이 좋아요.') },
];

const view = { angle: [[0, 14, '똑바로']], why: '넓은 장면은 수평이 맞아야 편안해요.' }, front = { angle: [[4, 8, '정면']], why: '정면은 눈높이를 물건에 맞춰야 모양이 반듯해요.' };
const top = { angle: [[89, 5, '바로 위']], why: '위에서 보면 크기와 배치가 그대로 보여요.' }, over = { angle: [[30, 13, '살짝 위']], why: '앞면과 윗면이 같이 보여 두께가 느껴져요.' }, low = { angle: [[12, 14, '낮게 옆']], why: '낮은 각도는 높이와 층을 보여줘요.' };
const has = (kinds, msg) => c => c.subjects.some(s => kinds.includes(s.kind)) ? null : no(msg);
const face = '사람 얼굴이 보이게 담아보세요.';
const basic = c => good(c, 'light', 45) ?? good(c, 'sharp', 45);
const close = c => c.main && fill(c) < .7 ? no(`화면의 ${pc(fill(c))}예요. 한 부분만 꽉 차게 더 다가가세요.`) : null;
export const LISTS = [
  { id: 'item', name: '중고거래·상품', note: '판매 글에 필요한 다섯 장이에요.', mode: 'item', shots: [
    { name: '정면', tip: '물건 높이까지 내려가 똑바로', rule: front }, { name: '살짝 위', tip: '30°쯤 위에서, 앞과 위가 같이 보이게', rule: over }, { name: '바로 위', tip: '크기와 구성이 다 보이게', rule: top },
    { name: '가까이', tip: '질감, 로고, 흠집을 크게', test: close }, { name: '쓰는 모습', tip: '손이나 놓인 자리와 함께', rule: 'item' }] },
  { id: 'food', name: '카페·음식', note: '한 메뉴를 다섯 방향으로.', mode: 'food', shots: [
    { name: '상차림', tip: '바로 위에서 전부', rule: top }, { name: '대표 메뉴', tip: '45°로 하나만 크게', rule: { angle: [[45, 10, '비스듬히']], why: '앉아서 보는 눈높이예요.' } }, { name: '옆모습', tip: '낮게 내려가 층과 두께를', rule: low },
    { name: '가까이', tip: '윤기와 결이 보이게 꽉 채워서', test: close }, { name: '분위기', tip: '창, 조명, 자리까지 넓게', rule: view }] },
  { id: 'person', name: '인물 한 세트', note: '같은 자리에서 거리만 바꿔요.', mode: 'person', shots: [
    { name: '전신', tip: '허리 높이에서 머리부터 발끝까지', rule: 'full', test: has(['person'], '사람을 머리부터 발끝까지 담아보세요.') }, { name: '상반신', tip: '2×로 1.5m 떨어져서', zoom: 2, rule: 'person', test: c => c.main?.face ? null : no(face) },
    { name: '얼굴', tip: '눈이 또렷하게, 빛은 옆에서', zoom: 2, rule: 'person', test: c => c.main?.face ? null : no(face) }, { name: '다른 곳 보기', tip: '보는 쪽에 빈 자리를 두고', zoom: 2, rule: 'person' }, { name: '넓게', tip: '사람은 작게, 장소가 보이게', rule: view, test: c => c.main?.kind === 'person' && fill(c) > .5 ? no('사람이 커요. 더 물러나 장소를 보여주세요.') : null }] },
  { id: 'event', name: '행사 스케치', note: '이 다섯 장이면 보고서도 후기도 돼요.', shots: [
    { name: '전체', tip: '뒤쪽 높은 곳에서 행사장을 넓게', rule: view }, { name: '진행자', tip: '2×로 말하는 순간을', zoom: 2, rule: 'person', test: has(['person'], '진행하는 사람을 담아보세요.') }, { name: '참가자', tip: '웃거나 집중한 얼굴 둘셋', zoom: 2, rule: 'person', test: has(['person'], '참가자를 담아보세요.') },
    { name: '소품', tip: '이름표, 안내물, 다과를 가까이', rule: over }, { name: '단체', tip: '모두 들어오게 똑바로, 두 줄로', rule: 'many', test: has(['person'], '사람들을 모아 담아보세요.') }] },
  { id: 'trip', name: '여행·장소', note: '어디였는지 알 수 있게.', shots: [
    { name: '전경', tip: '수평을 맞추고 넓게', rule: view }, { name: '입구나 길', tip: '가운데 서서 좌우를 맞춰', rule: 'room' }, { name: '사람과 함께', tip: '사람은 화면 옆 3분의 1에', rule: 'person', test: has(['person'], '사람을 한 명 넣어보세요.') },
    { name: '디테일', tip: '간판, 무늬, 먹은 것 하나를 크게', test: close }, { name: '낮은 자리', tip: '무릎 높이에서 똑바로', rule: 'view' }] },
];
export function judge(task, c) { // 이번 사진이 과제를 통과했는지
  if (task.lesson) return task.lesson.test(c);
  const s = task.list.shots[task.at], a = typeof s.rule === 'object' && c.pose ? s.rule.angle[0] : null;
  if (a && Math.abs(c.pose.down - a[0]) > a[1] + 3) return no(`${a[2]} 각도가 아니에요. 지금 ${deg(c.pose.down)}, 목표 ${a[0]}°예요.`);
  return s.test?.(c) ?? basic(c) ?? ok(`${josa(s.name, '을/를')} 챙겼어요.`);
}
