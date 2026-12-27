"""가짜 아이폰으로 앱을 띄우고 안내대로 움직여 보는 도구 모음"""
import base64, contextlib, json, os, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.environ.get('GUDO_APP') or os.path.join(HERE, '..', 'app')
OUT = os.path.join(HERE, '..', 'out')
os.makedirs(OUT, exist_ok=True)
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1'
GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream']
EXIF = json.load(open(os.path.join(HERE, '..', 'ci', 'exif.json')))
# 앱 안을 들여다보는 창
PATCH = ("\nwindow.__S = S; window.__cam = cam; window.__focus = focus; window.__roll = roll; window.__ar = shape; window.__press = press; window.__cost = () => cost; window.__ai = ai; window.__pose = pose;"
         "\nwindow.__target = () => S.stage === 'aim' && S.seen?.plan && S.cur ? target() : null;\n")
# 옮길 수 있는 컵과 오렌지가 놓인 탁자
TABLE = dict(photo='/test/scene/table.jpg', pose={'x': .44, 'y': .56, 'w': .86, 'down': 42},
             items=[dict(src='/test/scene/cup.png', x=1950, y=2150, w=980), dict(src='/test/scene/orange.png', x=800, y=1980, w=420), dict(src='/test/scene/orange.png', x=1080, y=2650, w=460)])
SCENES = {'table': TABLE,
          'coffee': dict(photo='/test/scene/coffee.jpg', pose={'x': .5, 'y': .5, 'w': .6, 'down': 40, 'level': True}),
          'road': dict(photo='/test/scene/road0.jpg', pose={'x': .5, 'y': .5, 'w': .9, 'down': 3}),
          'cat': dict(photo='/test/scene/chelsea.jpg', pose={'x': .5, 'y': .5, 'w': .7, 'down': 5}, nosensor=True)}


def out(name):
    return os.path.join(OUT, name)


@contextlib.contextmanager
def phone(cfg=None, size=(393, 695), scale=2):
    """cfg: 가짜 폰이 볼 장면. 비우면 가짜 폰 없이 빈 화면만 연다"""
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
    server = subprocess.Popen([sys.executable, os.path.join(HERE, 'serve.py'), str(port)]); time.sleep(.6)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(args=GL)
            cx = b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=scale, user_agent=UA, has_touch=True, is_mobile=True, permissions=['camera'], service_workers='block')
            pg = cx.new_page(); pg.errs = []
            pg.on('pageerror', lambda e: pg.errs.append('ERR ' + str(e.stack)[:500]))
            pg.on('console', lambda m: m.type in ('error', 'warning') and not any(k in m.text for k in ('GL Driver', 'Service Worker', 'favicon', 'willReadFrequently', 'vibrate')) and pg.errs.append(m.type + ' ' + m.text[:260]))
            if cfg:
                pg.add_init_script('window.__CFG = ' + json.dumps({**EXIF, **cfg}) + ';\n' + open(os.path.join(HERE, 'sim.js'), encoding='utf-8').read())
                pg.route('**/app/js/app.js', lambda r: r.fulfill(body=open(os.path.join(APP, 'js', 'app.js'), encoding='utf-8').read() + PATCH, content_type='text/javascript; charset=utf-8'))
            pg.base = f'http://127.0.0.1:{port}/app/'; pg.root = f'http://127.0.0.1:{port}/'
            yield pg
            b.close()
    finally:
        server.terminate()


def state(pg):
    return pg.evaluate("""() => { const S = window.__S, h = document.getElementById('hint'); return { stage: S.stage, focus: window.__focus.state, r: +(window.__focus.r ?? 0).toFixed(2), hint: h.hidden ? '' : h.textContent,
      ready: S.ready, zoom: +window.__cam.zoom.toFixed(2), card: document.getElementById('cardText').textContent, items: (S.lay?.items ?? []).map(q => q.name + (q.ok ? ' O' : ' X')) }; }""")


def follow(pg, secs=30):
    """가이드를 누르고 '지금 찍으세요'가 나올 때까지 따라간다. 바뀔 때마다 (초, 상태)를 남긴다"""
    pg.wait_for_function('window.__cam?.on && window.__S', timeout=20000); pg.wait_for_timeout(400)
    pg.evaluate("window.__S.stage === 'off' && document.getElementById('guide').click()")
    t0 = time.time(); trail = []; last = None
    while time.time() - t0 < secs:
        s = state(pg); key = (s['stage'], s['focus'], s['hint'], s['ready'], tuple(s['items']))
        if key != last: last = key; trail.append((round(time.time() - t0, 1), s))
        if s['ready']: break
        pg.wait_for_timeout(60)
    return trail, s
