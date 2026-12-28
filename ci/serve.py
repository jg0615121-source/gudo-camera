# 시험용 주소. 8131은 지금 올라가 있는 것(/tmp/a), 8132는 고친 것(/tmp/b). 카메라가 켜지는 과정을 적어 보낸다
import http.server, os, re, ssl, sys, threading, time
T0 = time.time(); LOG = open('/tmp/cam.txt', 'a', buffering=1, encoding='utf-8')
JS = r'''<script>(() => {
const run = Math.random().toString(36).slice(2, 6), t0 = performance.now(), say = (...a) => { const l = `${run} ${performance.now() - t0 | 0} ${a.join(' ')}`; fetch('/log', { method: 'POST', body: l, keepalive: true }).catch(() => {}); };
say('시작', document.visibilityState, 'focus', document.hasFocus(), matchMedia('(display-mode: standalone)').matches ? '아이콘' : '사파리', navigator.userAgent.slice(-60));
document.addEventListener('visibilitychange', () => say('보임', document.visibilityState), true); for (const n of ['pageshow', 'pagehide', 'focus', 'blur']) addEventListener(n, e => e.target === window || e.target === document ? say(n, document.visibilityState) : 0, true);
let track = null, n = 0, c = 0; const md = navigator.mediaDevices, g0 = md.getUserMedia.bind(md);
md.getUserMedia = q => { const k = ++n; say('gum', k, '부름', document.visibilityState, 'focus', document.hasFocus()); return g0(q).then(s => { const t = track = s.getVideoTracks()[0], z = t.getSettings?.() ?? {}; c = 0; say('gum', k, '옴', t.readyState, 'muted', t.muted, z.width, z.height, z.frameRate); for (const e of ['mute', 'unmute', 'ended']) t.addEventListener(e, () => say('gum', k, e)); return s; }, e => { say('gum', k, '거절', e.name, e.message); throw e; }); };
caches.keys().then(k => say('저장', k.filter(n => n.startsWith('gudo-app')).join())); navigator.permissions?.query({ name: 'camera' }).then(p => say('권한', p.state), e => say('권한 못 읽음', e.name));
addEventListener('DOMContentLoaded', () => { const v = document.getElementById('video'); for (const e of ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'pause', 'waiting', 'stalled', 'emptied', 'error']) v.addEventListener(e, () => say('video', e, v.videoWidth, v.readyState));
const p0 = v.play.bind(v); v.play = () => { say('play'); const p = p0(); p.then(() => say('play 됨'), e => say('play 거절', e.name)); return p; }; const f = () => { if (!c++) say('첫 장'); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback?.(f);
setInterval(() => { const h = document.getElementById('hint'); say('초', '장', c, 't', v.currentTime.toFixed(1), v.paused ? '멈춤' : '재생', 'rs', v.readyState, track ? track.readyState + (track.muted ? ' 음소거' : '') : '-', document.getElementById('app').dataset.page, h.hidden ? '' : h.textContent); }, 1000); });
addEventListener('error', e => say('오류', e.message)); addEventListener('unhandledrejection', e => say('오류', e.reason?.name, e.reason?.message));
})();</script>'''
def make(root, tag):
    class H(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.webmanifest': 'application/manifest+json'}
        def translate_path(self, p): return os.path.join(root, os.path.normpath('/' + p.split('?')[0]).lstrip('/'))
        def give(self, b, t): self.send_response(200); self.send_header('content-type', t); self.send_header('content-length', str(len(b))); self.send_header('cache-control', 'no-store'); self.end_headers(); self.wfile.write(b)
        def do_GET(self):
            p = self.path.split('?')[0]
            if p in ('/', '/index.html'): return self.give(open(root + '/index.html', encoding='utf-8').read().replace('<head>', '<head>' + JS, 1).replace('구도 카메라', '새시험' + tag).encode(), 'text/html; charset=utf-8')
            if p == '/manifest.webmanifest': return self.give(open(root + p, encoding='utf-8').read().replace('구도 카메라', '새시험' + tag).encode(), 'application/manifest+json')
            super().do_GET()
        def do_POST(self):
            b = self.rfile.read(int(self.headers.get('content-length', 0))); LOG.write(f"{time.time() % 100000:.1f} {tag} {b.decode('utf-8', 'replace')}\n"); self.give(b'ok', 'text/plain')
        def log_message(self, *a): pass
    return H
for port, root, tag in ((8131, '/tmp/a', 'A'), (8132, '/tmp/b', 'B'), (8133, '/tmp/c', 'C')): # https로 연다. http는 설정이 허용이어도 아이폰이 묻는다
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), make(root, tag)); c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain('/tmp/cert/site.pem', '/tmp/cert/site.key'); srv.socket = c.wrap_socket(srv.socket, server_side=True); threading.Thread(target=srv.serve_forever, daemon=True).start()
while True: time.sleep(60)
