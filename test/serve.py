"""앱과 시험 파일을 함께 내주는 서버. python3 serve.py 포트"""
import http.server, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = {'/app/': os.environ.get('GUDO_APP') or os.path.join(HERE, '..', 'app'), '/test/': HERE, '/photos/': os.environ.get('GUDO_PHOTOS', '/nonexistent')}


class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.webmanifest': 'application/manifest+json'}

    def translate_path(self, p):
        p = p.split('?')[0].split('#')[0]
        for k, v in ROOT.items():
            if p == k: return v + '/'
            if p.startswith(k): return os.path.join(v, os.path.normpath('/' + p[len(k):]).lstrip('/'))
        return '/nonexistent'

    def log_message(self, *a): pass


http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
