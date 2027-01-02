import http.server, os, re, sys, json, urllib.parse, subprocess, time
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.environ.get('OUT', '/tmp/out'); T0 = time.time()
CASES = [json.loads(l) for l in open(R + '/ci/cases.jsonl', encoding='utf-8') if l.strip()]; EX = json.load(open(R + '/ci/exif.json')); NOW = [CASES[0]]
PATCH = "\nwindow.__S = S; window.__cam = cam; window.__focus = focus; window.__roll = roll; window.__ar = shape; window.__press = press; window.__target = () => S.stage === 'aim' && S.seen?.plan && S.cur ? target() : null; window.__ai = ai; window.__cost = () => cost; window.__pose = pose; window.__ghost = typeof ghost === 'undefined' ? null : ghost;\n"
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.webmanifest': 'application/manifest+json'}
    def translate_path(self, p):
        p = re.sub(r'^/sim\d*/', '/sim/', p.split('?')[0]) # 장면마다 주소를 달리해서 저장된 옛 화면이 나오지 않게
        for k, v in (('/sim/', 'web'), ('/test/', 'test'), ('/web/', 'web')):
            if p.startswith(k): return os.path.join(R, v, os.path.normpath('/' + p[len(k):]).lstrip('/'))
        return '/nonexistent'
    def send(self, b, t):
        try: self.give(b, t)
        except (BrokenPipeError, ConnectionResetError): pass
    def give(self, b, t): self.send_response(200); self.send_header('content-type', t); self.send_header('content-length', str(len(b))); self.send_header('cache-control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = dict(urllib.parse.parse_qsl(u.query)); path = re.sub(r'^/sim\d*/', '/sim/', u.path)
        if path == '/sim/js/app.js': return self.send((open(R + '/web/js/app.js', encoding='utf-8').read() + PATCH).encode(), 'text/javascript; charset=utf-8')
        if path == '/sim/':
            cfg = {**NOW[0], **EX}
            js = 'window.__CFG = ' + json.dumps(cfg) + ';\n' + open(R + '/test/robot.js', encoding='utf-8').read() + '\n' + open(R + '/test/sim.js', encoding='utf-8').read()
            return self.send(open(R + '/web/index.html', encoding='utf-8').read().replace('<head>', '<head><script>' + js + '</script>', 1).encode(), 'text/html; charset=utf-8')
        if u.path == '/case': NOW[0] = CASES[int(q['n']) - 1]; return self.send(NOW[0]['tag'].encode(), 'text/plain')
        if u.path == '/snap':
            try: subprocess.run(['xcrun', 'simctl', 'io', 'booted', 'screenshot', '--type=jpeg', f"{OUT}/{q['name']}.jpg"], capture_output=True, timeout=20)
            except Exception as e: print('snap', e, flush=True)
            return self.send(b'ok', 'text/plain')
        if u.path == '/finish': open('/tmp/finish', 'w').close(); return self.send(b'ok', 'text/plain')
        super().do_GET()
    def do_POST(self):
        b = self.rfile.read(int(self.headers.get('content-length', 0))); print(round(time.time() - T0, 1), b.decode('utf-8', 'replace'), flush=True); self.send(b'ok', 'text/plain')
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
