"""사진 여러 장에 추천이 어떻게 나오는지 한눈에. GUDO_PHOTOS=사진폴더 python3 photos.py [몇 번째부터] [몇 번째까지]
왼쪽 초록 틀이 1단계, 오른쪽이 그대로 찍었을 때의 화면과 구도 선·물건 자리다. 사진은 저장소에 올리지 않는다"""
import base64, os, sys
from kit import out, phone

d = os.environ['GUDO_PHOTOS']; L = ['/photos/' + f for f in sorted(os.listdir(d)) if f.lower().endswith(('.jpg', '.jpeg', '.png'))][int(sys.argv[1]) if len(sys.argv) > 1 else 0:int(sys.argv[2]) if len(sys.argv) > 2 else 28]
with phone(size=(800, 800), scale=1) as pg:
    pg.goto(pg.root + 'test/photos.html'); pg.wait_for_function("document.title === 'ok'", timeout=60000)
    for x in pg.evaluate('l => window.run(l, 4, 400)', L): print(*x)
    open(out('photos.jpg'), 'wb').write(base64.b64decode(pg.evaluate("document.getElementById('c').toDataURL('image/jpeg', .85)").split(',')[1])); print(pg.errs)
