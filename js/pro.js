// 클로드에게 사진을 보여 주고 손질을 맡긴다. 클로드 안에서 열었을 때만 된다. 연 사람의 클로드 사용량을 쓰고, 사진은 그때만 클로드에게 간다.
import { check } from './recipe.js';
let sample, tiers = null, waiting = null;
export const inside = () => typeof globalThis.claude?.use === 'function'; // 클로드 안에서 열었는지
export function wake() { // 물어볼 수 있으면 true
  return waiting ??= (async () => { if (!inside()) return false; const f = await globalThis.claude.use('sample').catch(() => null); if (!f) return false; const l = await f.limits().catch(() => null); if (!l?.images) return false; sample = f; tiers = l.modelTiers ?? null; return true; })();
}

const JOB = `You are a working photographer and retoucher. Someone took a photo on their phone and wants you to finish it the way you finish your own work, and to tell them how to shoot it better next time. They call you because automatic filters look cheap to them.

Image 1 is the photo as the phone made it. Image 2 is the same frame after this app's automatic correction. You write the settings, the app renders them at full size on top of image 2.

Look first. What is this photo about, what light was it taken in, where should the eye go first, and what pulls the eye away from that? Then choose settings that serve that one idea. Work in this order: overall brightness and black and white points, then the big areas against each other (sky, ground, subject) with masks, then colour, then detail. Local work on two or three areas is what separates a finished photo from a filtered one, so use masks when the photo has a sky, a face or a clear subject.

Settings
- Sliders run -100..100 and are about as strong as the ones in Lightroom. Most good edits sit between 5 and 35. Go past 50 only for a real rescue. exposure is in stops.
- Everything adds to image 2. If the automatic correction went the wrong way (too bright, too colourful, lost the mood of dusk or night), lower "base": 100 is image 2, 0 is image 1.
- hsl is [hue, saturation, luminance] for each colour. grade is [hue in degrees: 0 red, 30 orange, 60 yellow, 120 green, 200 blue, 280 purple, and amount 0..100]; 5 to 20 is plenty.
- curve is optional: [[input, output], ...] from 0 to 100 in screen brightness. Without it the app uses its own gentle curve.
- masks, up to 4. where is "sky" or "ground" (the app finds the sky), "subject" or "background" with "box" [left, top, right, bottom] drawn tightly around the person or thing that matters (the app cuts out its outline), "ellipse" with "box", or "linear" with "from" [x, y] where it is strongest and "to" [x, y] where it has faded out. Coordinates are 0..1 of image 2, x to the right, y down. Each mask can hold exposure, shadows, highlights, clarity, temp, tint, saturation, dehaze. An ellipse can hold feather 0..100. An ellipse or linear can hold "except":"sky" or "except":"ground" to leave that part alone. Use "subject", not an ellipse, for a person or thing that stands against the sky or a bright wall, or the brightness spills around it.
- frame.rotate turns the photo clockwise in degrees. The app has already levelled it, so leave it out unless you still see it leaning. frame.crop is [left, top, right, bottom] of image 2. The person chose this frame, so crop only when it clearly makes a better photo, and keep at least three quarters of it.

Keep it a photograph. No halos around edges, no grey dirty skies from pulling highlights down on a sky that is already white, no neon grass or sea, no orange skin. Night stays night, a sunset keeps its warmth, fog may stay fog. Never aim to change a face or a body. People should think "good photo", not "edited photo".`;
const FORM = `Answer with one JSON object and nothing else. Leave out every setting that stays 0.
{"see":"","good":"","plan":"","steps":["",""],"again":[""],"aim":[0,0,1,1],"base":100,
"tone":{"exposure":0,"contrast":0,"highlights":0,"shadows":0,"whites":0,"blacks":0},
"color":{"temp":0,"tint":0,"vibrance":0,"saturation":0},
"hsl":{"red":[0,0,0],"orange":[0,0,0],"yellow":[0,0,0],"green":[0,0,0],"aqua":[0,0,0],"blue":[0,0,0],"purple":[0,0,0],"magenta":[0,0,0]},
"curve":[],"grade":{"shadows":[0,0],"highlights":[0,0]},
"detail":{"clarity":0,"dehaze":0,"sharpen":0,"grain":0,"vignette":0,"glow":0},
"masks":[{"where":"sky","exposure":0}],"frame":{"rotate":0,"crop":[0,0,1,1]}}
vignette below 0 darkens the edges. dehaze goes from -50 to 100; sharpen, grain and glow from 0 to 100.

Write the words in Korean, in plain polite 해요체, as you would say them to a friend who does not know photo terms. Say 밝은 곳, 그늘, 색 진하기, 뿌연 느낌 instead of 하이라이트, 섀도, 채도, 디헤이즈.
- see: what the photo shows and its light, one short sentence.
- good: what already works, one short sentence.
- plan: the photo you are making from it, one short sentence.
- steps: two to four things you changed and why, each under 35 characters, like "하늘이 하얘서 조금 눌렀어요".
- again: up to three things to do differently when standing there again, each under 40 characters and something the person can do with a phone: where to stand, how high to hold it, which way to turn, which zoom button to use (0.5, 1, 2), what to wait for. Empty if there is nothing worth saying.
- aim: the frame you would shoot next from the same spot, [left, top, right, bottom] in image 2 coordinates. It may reach 0.4 outside the picture, and the app draws it on the photo for them. Leave it out when this frame was already the right one.`;

const slim = r => { const drop = v => { if (Array.isArray(v)) return v.length ? v.map(q => q && typeof q === 'object' && !Array.isArray(q) ? drop(q) : q) : undefined; if (v && typeof v === 'object') { const o = {}; for (const k in v) { const q = drop(v[k]); if (q !== undefined && q !== null && q !== 0 && q !== '') o[k] = q; } return Object.keys(o).length ? o : undefined; } return v; }, { see, good, plan, steps, again, aim, sight, frame, ...rest } = r; return JSON.stringify(drop(rest) ?? {}); }; // 다시 물을 때는 숫자만 보낸다. 자르기는 이미 되어 있다
const TIER = { first: 'complex', check: 'default', say: 'default' }; // 처음 볼 때는 가장 잘 보는 클로드에게. 다시 보기와 말로 고치기는 빠른 쪽으로
export function peek(t) { // 아직 쓰고 있는 답에서 다 쓴 말만 먼저 꺼낸다
  const one = k => { const m = t.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`)); return m ? m[1].replace(/\\["\\/]/g, c => c[1]).replace(/\\[a-z]/g, ' ') : ''; }; return { see: one('see'), good: one('good'), plan: one('plan') };
}
export async function ask(how, { images, facts = '', was = null, say = '', signal, hear }) { // how: first 처음, check 결과를 보고 고치기, say 말로 고치기. 고칠 것이 없으면 null
  if (!await wake()) throw { code: 'not_granted' };
  const text = how === 'first' ? `${JOB}\n\nWhat the app measured\n${facts}\n\n${FORM}`
    : how === 'check' ? `${JOB}\n\nThis time image 1 is the original and image 2 is your own edit, rendered by the app with these settings:\n${slim(was)}\n\nLook at image 2 the way a picture editor does before it goes to print. Compare it with image 1. Is the sky dirty, grey or banded? Is there a glow along an edge or a visible patch where a mask sits? Is skin orange or washed out? Are greens and blues too strong, blacks blocked up, whites dull? Did the mood of the light survive? Would the person say at first sight that image 2 is clearly the better photo?\nIf you would send it out as it is, answer {"ok":true}. If not, answer with the complete corrected settings in the form below. The crop is already applied, so leave frame out unless it needs to change again.\n\nWhat the app measured\n${facts}\n\n${FORM}`
    : `${JOB}\n\nThis time image 1 is the original and image 2 is the current edit, rendered by the app with these settings:\n${slim(was)}\n\nThe person looked at image 2 and asks for this change (their own words, between the marks):\n<<<${say}>>>\nDo what they ask as far as these settings can do it, strongly enough that they see the difference, and keep the rest as it is. Write in plan what you did, or, if these settings cannot do it, say so plainly and offer the nearest thing. The crop is already applied, so leave frame out unless they ask about the framing.\n\nWhat the app measured\n${facts}\n\n${FORM}`;
  const tier = TIER[how], out = await sample.json(text, { images, signal, cache: false, ...(tiers && !tiers.includes(tier) ? {} : { modelTier: tier }), onText: ({ text: t }) => hear?.(peek(t)) }); if (out?.ok === true && how === 'check') return null; const r = check(out), blank = !r || slim(r) === '{"base":100}'; if (blank && how === 'check') return null; if (!r || blank && !r.plan) throw { code: 'invalid_json' }; return r; // 빈 답은 답이 아니다
}
export const why = e => ({ not_granted: '허용을 눌러야 클로드가 사진을 볼 수 있어요. 이 화면을 닫았다가 다시 열면 또 물어봐요.', sampling_disabled: '이 계정에서는 클로드를 쓸 수 없어요.', rate_limited: e?.reason === 'usage_limit' ? '클로드 사용량을 다 썼어요. 조금 뒤에 다시 눌러 주세요.' : '잠깐 쉬었다가 다시 눌러 주세요.', session_expired: '클로드에 다시 로그인해 주세요.', image_rejected: '이 사진은 클로드가 열지 못했어요.', refused: '클로드가 이 사진은 손대지 않겠다고 했어요.', images_unavailable: '여기서는 클로드에게 사진을 보낼 수 없어요.', cancelled: '' })[e?.code] ?? '답을 받지 못했어요. 다시 눌러 주세요.';
