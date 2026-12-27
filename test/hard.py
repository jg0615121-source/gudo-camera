"""나쁜 조건에서도 안내가 몇 초 안에 나오는지, 흐린데 찍으라고 하지는 않는지. python3 hard.py [이름 ...]"""
import sys, time
from kit import SCENES, follow, phone

A = SCENES['table']; P = A['pose']
CASES = {  # 이름: (바꿀 것, CPU를 몇 배 느리게, '찍으세요'가 나와야 하나)
    'normal': ({}, 1, True), 'soft': ({'pose': {**P, 'soft': 4}}, 1, False), 'bitsoft': ({'pose': {**P, 'soft': 2.6}}, 1, False), 'shaky': ({'tremor': 4}, 1, True), 'nosensor': ({'nosensor': True}, 1, True),
    'grainy': ({'pose': {**P, 'dim': .5}, 'grainy': 60, 'tick': 66}, 1, True), 'slow': ({'tick': 90}, 4, True), 'nophoto': ({'nophoto': True}, 1, True)}
bad = 0
for name in sys.argv[1:] or list(CASES):
    change, cpu, want = CASES[name]
    with phone({**A, **change}) as pg:
        if cpu > 1: pg.context.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': cpu})
        pg.goto(pg.base); trail, s = follow(pg, 30 if want else 16)
        first = next((t for t, q in trail if q['stage'] in ('aim', 'fit')), None); fine = s['ready'] == want and first is not None and not pg.errs; bad += not fine
        print(f"{'통과' if fine else '실패'}  {name:9} 추천 {first}초, 찍으세요 {trail[-1][0] if s['ready'] else '안 함'}", pg.errs[:2])
sys.exit(bad)
