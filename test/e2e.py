"""대충 비춘 화면에서 시작해 앱이 하라는 대로만 움직였을 때, 처음 화면과 마지막 화면을 가려 놓고 견준다: e2e.py 버전 나갈이름 장수 씨앗"""
import sys, os, io, random, glob, json, urllib.parse; V, OUT, N, SEED = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.environ['APP'] = V; os.environ['APPDIR'] = f'/home/claude/{V}'; os.environ['NOSENSOR'] = '1'; sys.path.insert(0, '/home/claude/test')
from kit import phone; from simkit import *
from PIL import Image, ImageDraw, ImageFont, ImageOps
def big(f):
    try: return max(Image.open(f).size) > 2400
    except Exception: return False
fs = sorted(f for f in glob.glob('/home/claude/photos2/mei/jpg/*.jpg') if big(f)); R = random.Random(SEED); R.shuffle(fs); T, key, log = [], [], []; B = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 15); H0 = 300; seen = 0
Q = "(() => { const S = window.__S, w = window.__w; return { stage: S.stage, mode: S.mode, cut: S.cut, cuts: !!S.seen?.plan?.cuts, name: S.seen?.plan?.now?.name ?? '', say: S.seen?.plan?.now?.say ?? '', turned: !!S.seen?.plan?.now?.turn && S.cut > 0, ready: S.ready, aimed: S.aimed?.n ?? 0, hint: document.getElementById('hint').hidden ? '' : document.getElementById('hint').textContent, x: w.x, y: w.y, w: w.w, zoom: w.zoom }; })()"
WIDE = os.environ.get('WAY') == 'wide'
def view(im, q): W, H = im.size; w = q['w'] / q['zoom'] * W; h = w * 4 / 3; w, h = (h, w) if WIDE else (w, h); cx, cy = q['x'] * W, q['y'] * H; z = Image.new('RGB', (round(w), round(h)), '#6b6259'); z.paste(im, (round(w / 2 - cx), round(h / 2 - cy))); return z.resize((round(H0 * 1.2), round(H0 * .9)) if WIDE else (round(H0 * .75), H0), Image.LANCZOS)
for f in fs:
    if len(log) >= N: break
    try: im = ImageOps.exif_transpose(Image.open(f)).convert('RGB')
    except Exception: continue
    W, H = im.size; w = min(.62, .62 * H * .75 / W) * R.uniform(.8, 1.05); h = w * W * 4 / 3 / H
    if WIDE: w = min(.62 * .75, .62 * H / W) * R.uniform(.8, 1.05); h = w * W / H
    if h > .8 or w > .7: continue
    x, y = (R.uniform(w * 2 / 3 + .03, 1 - w * 2 / 3 - .03) if WIDE else R.uniform(w / 2 + .05, 1 - w / 2 - .05)), R.uniform(h / 2 + .05, 1 - h / 2 - .05); u = '/mei/' + urllib.parse.quote(os.path.basename(f))
    try:
        with phone(size=(760, 393) if WIDE else (393, 760), scale=1, init=init(u, {'x': x, 'y': y, 'w': w, 'level': True, 'follow': True}, **({'turns': True} if WIDE else {}), **({'nozoom': True} if os.environ.get('NOLENS') else {})), patch=PATCH) as pg:
            pg.goto(pg.base); pg.wait_for_function("window.__cam?.on", timeout=60000); pg.wait_for_function("['aim','fit'].includes(window.__S.stage)", timeout=60000); a = pg.evaluate(Q); a.update(x=x, y=y, w=w, zoom=1); said = []; seen += 1
            if not a['cuts'] or a['mode'] not in ('view', 'auto') and a['mode'] != 'view': log.append({'n': os.path.basename(f), 'skip': a['mode']}) if False else None
            if not a['cuts']: continue
            for i in range(int(os.environ.get('TICKS','150'))):
                q = pg.evaluate(Q); t = (q['name'] or '지금') + (' 가로' if q['turned'] else '')
                if q['stage'] in ('aim', 'fit') and (not said or said[-1] != t): said.append(t)
                if q['ready'] or q['turned']: break
                if V not in ('v13',) and i % 4 == 0 and pg.evaluate("window.__S.stage === 'fit' && !!window.__S.found && window.__S.settled && window.__S.live?.n > 3 && performance.now() - (window.__done ??= performance.now()) > 1500"): break
                pg.wait_for_timeout(150)
            log.append({'n': os.path.basename(f), 'at': f'{x:.3f}:{y:.3f}:{w:.3f}', 'said': said, 'ready': q['ready'], 'turned': q['turned'], 'aimed': q['aimed'], 'zoom': round(q['zoom'], 2), 'secs': round(i * .15, 1), 'sim': round(pg.evaluate('window.__w.t'), 1), 'pts': pg.evaluate('Math.round(window.__S.live?.v ?? -1)'), 'found': pg.evaluate('!!window.__S.found'), 'hint': q['hint']}); print(log[-1], flush=True)
            moved = abs(q['x'] - x) > .02 * w or abs(q['y'] - y) > .02 * h or q['zoom'] > 1.05
            if q['turned'] or not moved: continue
            c = [view(im, a), view(im, q)]; flip = R.random() < .5; c = c[::-1] if flip else c; key.append({'n': os.path.basename(f), '가': '나중' if flip else '처음', 'said': said}); t = Image.new('RGB', (c[0].width * 2 + 6, c[0].height + 22), '#1c1c1e'); t.paste(c[0], (0, 0)); t.paste(c[1], (c[0].width + 6, 0)); d = ImageDraw.Draw(t); d.text((4, c[0].height + 1), f'{len(key)} 가', font=B, fill='#ffd60a'); d.text((c[0].width + 10, c[0].height + 1), '나', font=B, fill='#ffd60a'); T.append(t)
    except Exception as e: print('실패', os.path.basename(f), str(e)[:80])
json.dump(key, open(f'/tmp/e2e_{OUT}.json', 'w'), ensure_ascii=False); print('풍경', len(log), '바뀐 것', len(T), '눕히라', sum(l['turned'] for l in log), '끝까지 못 감', sum(not l['ready'] and not l['turned'] for l in log)); C = 2 if WIDE else 4; w, h = T[0].size; O = Image.new('RGB', (C * (w + 10), -(-len(T) // C) * (h + 10)), '#555'); [O.paste(t, (i % C * (w + 10), i // C * (h + 10))) for i, t in enumerate(T)]; O.save(f'/home/claude/test/{OUT}.jpg', quality=88); print(O.size)
