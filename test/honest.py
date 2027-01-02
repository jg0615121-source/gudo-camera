"""정직한지 보는 시험: 사람들이 낮게 매긴 사진, 일부러 망친 화면, 책상과 방에서 앱이 뭐라고 하는지. honest.py <버전> <목록 json> <나갈 json>"""
import sys, os, json, time; V,LST,OUT=sys.argv[1:4]; os.environ['APP']=V; os.environ['APPDIR']=f'/home/claude/{V}'; sys.path.insert(0,'/home/claude/test')
from kit import phone
L=json.load(open(LST)); R=[]
JS="""async ([u, c, mode, V]) => { const { ai, sheet } = await import(`/${V}/js/ai.js`); const i = new Image(); i.src = u; await i.decode(); const [x, y, w, h, t] = c ?? [0, 0, 1, 1, 0], W = i.naturalWidth * w, H = i.naturalHeight * h, k = Math.min(1, 1600 / Math.max(W, H)), [q, p] = sheet(Math.round(W * k), Math.round(H * k)); p.imageSmoothingQuality = 'high'; if (t) { const a = Math.abs(t) * Math.PI / 180, z = Math.max((q.width * Math.cos(a) + q.height * Math.sin(a)) / q.width, (q.width * Math.sin(a) + q.height * Math.cos(a)) / q.height); p.translate(q.width / 2, q.height / 2); p.rotate(t * Math.PI / 180); p.scale(z, z); p.translate(-q.width / 2, -q.height / 2); } p.drawImage(i, i.naturalWidth * x, i.naturalHeight * y, W, H, 0, 0, q.width, q.height); const ar = q.width / q.height, t0 = performance.now(), r = await ai.look((e, a, b) => e.drawImage(q, 0, 0, a, b), ar, { full: true, live: true, mode, scales: [1, .8, .6, .5] }), C = r.plan?.cuts; return { ms: Math.round(performance.now() - t0), good: r.good ?? null, sight: r.sight ?? null, off: r.off ?? false, scene: r.scene, main: r.subjects[0] ? r.subjects[0].name || r.subjects[0].id || '?' : null, kept: !!r.plan?.kept, say: C?.now.say ?? null, list: C?.list.map(c => [c.name, c.aim ? 'turn' : 'crop', c.good ?? null, c.say]) ?? [], lead: C && C.list[0]?.v > C.now.v + C.edge, tags: C?.now.why?.tags?.[0]?.map(t => t.t) ?? [], who: C?.read?.points?.map(p => p.who) ?? [] }; }"""
with phone(size=(400,400),scale=1) as pg:
    pg.goto(pg.base.rsplit('/',2)[0]+f'/test/cuts.html?app={V}'); pg.wait_for_function("document.title === 'ok'",timeout=180000); t=time.time()
    for n,q in enumerate(L):
        try: r=pg.evaluate(JS,[q['u'],q.get('c'),q.get('mode','auto'),V])
        except Exception as e: r={'err':str(e)[:200]}
        R.append({**q,'r':r})
        if n%50==49: print(n+1,len(L),round(time.time()-t),flush=True); json.dump(R,open(OUT,'w'),ensure_ascii=False)
json.dump(R,open(OUT,'w'),ensure_ascii=False); print('끝',len(R),round(time.time()-t),'못 읽음',sum('err' in r['r'] for r in R))
