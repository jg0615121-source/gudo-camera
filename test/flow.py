"""가이드를 누르고 찍어서 리뷰를 볼 때까지. python3 flow.py [table coffee road cat]. 화면 사진은 out/에 남는다"""
import sys
from kit import SCENES, follow, out, phone

for name in sys.argv[1:] or list(SCENES):
    with phone(SCENES[name]) as pg:
        pg.goto(pg.base); trail, s = follow(pg); print('==', name)
        for t, q in trail: print(f"{t:5} {q['stage']:6}{q['focus']:5} {q['zoom']:<5}{q['hint']}  {' '.join(q['items'])}")
        pg.screenshot(path=out(f'{name}-1ready.png')); print('찍어도 된다고 했나:', s['ready'], '|', s['card'])
        pg.click('#shutter'); pg.wait_for_function('window.__roll.list.length > 0 && !window.__S.busy', timeout=30000)
        pg.click('#last'); pg.wait_for_function("document.querySelector('#parts')", timeout=30000); pg.wait_for_timeout(800)
        pg.screenshot(path=out(f'{name}-2review.png')); print('리뷰:', pg.inner_text('#note')); print('오류:', pg.errs)
