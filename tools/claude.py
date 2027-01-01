"""클로드 안에서 여는 판 만들기: python3 tools/claude.py <이 폴더> <내보낼 폴더>. 서비스 워커와 설치 정보는 거기서 쓰지 않는다. 올리는 법은 NOTES.md."""
import shutil, os, sys
SRC, OUT = (sys.argv + ['.', '../art'][len(sys.argv) - 1:])[1:3]
os.makedirs(OUT, exist_ok=True)
for d in ('js', 'lib', 'icons'): shutil.copytree(f'{SRC}/{d}', f'{OUT}/{d}', dirs_exist_ok=True)
def leb(n):
    o = b''
    while True:
        b = n & 127; n >>= 7; o += bytes([b | 128 if n else b])
        if not n: return o
os.makedirs(f'{OUT}/models', exist_ok=True)
for f in sorted(os.listdir(f'{SRC}/models')): # 모델을 빈 wasm 모듈의 딸린 자료로 싼다. 클로드의 화면은 .onnx와 .bin을 내주지 않는다
    d = open(f'{SRC}/models/{f}', 'rb').read(); body = leb(5) + b'model' + d; open(f'{OUT}/models/{f.rsplit(".", 1)[0]}.wasm', 'wb').write(b'\0asm\x01\0\0\0' + b'\0' + leb(len(body)) + body)
b = open(f'{OUT}/js/brain.js', encoding='utf-8').read(); n = b.count(".onnx', ") + b.count("scene.bin', "); assert n == 9, n
open(f'{OUT}/js/brain.js', 'w', encoding='utf-8').write(b.replace(".onnx', ", ".wasm', ").replace("scene.bin', ", "scene.wasm', "))
shutil.copy(f'{SRC}/style.css', f'{OUT}/style.css'); s = open(f'{SRC}/index.html', encoding='utf-8').read()
def cut(s, a, b=''): assert a in s, a; return s.replace(a, b, 1)
s = cut(s, '<title>구도 카메라</title>\n<meta name="description" content="구도를 잡아 주는 카메라">\n', '<title>구도 카메라</title>\n<meta name="claude:search" content="사진을 찍거나 앨범에서 고르면 클로드가 그 사진을 직접 보고 밝기, 색, 하늘과 주인공을 따로 손질해 주는 카메라 앱. 다시 찍을 때 고칠 점도 알려 주고, 바꾸고 싶은 것을 말로 적으면 그대로 고친다. 검은 화면에 셔터 단추가 있는 아이폰 카메라 모양이다. 사진 보정, 구도 봐 주는 앱, photo editor, camera.">\n')
s = cut(s, '<link rel="manifest" href="manifest.webmanifest">\n')
for l in ('<meta name="apple-mobile-web-app-capable" content="yes">\n', '<meta name="mobile-web-app-capable" content="yes">\n', '<meta name="apple-mobile-web-app-title" content="구도 카메라">\n', '<meta name="apple-mobile-web-app-status-bar-style" content="black">\n'): s = cut(s, l)
s = cut(s, 'data-page="cam" data-step="off"', 'data-page="home" data-step="off"') # 카메라 화면이 잠깐 보이지 않게
open(f'{OUT}/index.html', 'w', encoding='utf-8').write(s)
n = 0; t = 0
for r, _, fs in os.walk(OUT):
    for f in fs: n += 1; t += os.path.getsize(f'{r}/{f}')
print(n, '파일', round(t / 1e6, 1), 'MB')
