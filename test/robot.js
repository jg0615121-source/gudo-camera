// 화면 안에서 스스로 눌러 보고 기록을 남긴다
(() => {
  const CFG = window.__CFG, sleep = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id);
  const now0 = performance.now.bind(performance), raf0 = window.requestAnimationFrame.bind(window); let still = null, skew = 0, queue = []; // 화면을 찍는 동안 시간을 멈춘다
  performance.now = () => (still ?? now0()) - skew;
  window.requestAnimationFrame = f => still != null ? (queue.push(f), 0) : raf0(() => still != null ? queue.push(f) : f(performance.now()));
  const log = o => fetch('/log', { method: 'POST', body: JSON.stringify({ t: Math.round(now0()), ...o }) }).catch(() => {});
  const snap = async n => { still = now0(); if (window.__w) window.__w.follow = false; await sleep(80); await fetch(`/snap?name=${CFG.tag}-${n}`).catch(() => {}); skew += now0() - still; still = null; if (window.__w) window.__w.follow = true; const q = queue; queue = []; for (const f of q) window.requestAnimationFrame(f); };
  addEventListener('error', e => log({ err: e.message, at: `${e.filename}:${e.lineno}` })); addEventListener('unhandledrejection', e => log({ rej: String(e.reason?.stack ?? e.reason).slice(0, 500) }));
  const w = console.warn; console.warn = (...a) => { log({ warn: a.map(x => String(x?.message ?? x) + ' ' + String(x?.stack ?? '').slice(0, 300)).join(' ') }); w(...a); };
  try { Object.defineProperty(navigator, 'serviceWorker', { value: undefined }); } catch (e) { log({ sw: String(e) }); } // 앞 장면의 화면이 다시 나오지 않게
  try { localStorage.clear(); indexedDB.deleteDatabase('gudo-roll'); } catch (e) { log({ clear: String(e) }); }
  log({ ua: navigator.userAgent, secure: isSecureContext, cores: navigator.hardwareConcurrency, gpu: !!navigator.gpu, dpr: devicePixelRatio });
  const until = async (f, ms = 40000) => { const t = now0(); while (now0() - t < ms) { try { if (f()) return true; } catch {} await sleep(50); } return false; };
  async function bench() { // 화면 한 장을 읽는 여러 방법의 시간
    const v = document.querySelector('video'), mk = (w, h, r) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: !!r })]; };
    const [a, ap] = mk(432, 576), [b, bp] = mk(144, 192, true), [e, ep] = mk(432, 576, true), [f, fp] = mk(144, 192), [g, gp] = mk(256, 1280, true), [h, hp] = mk(256, 1280);
    const ways = {
      '큰GPU→작은CPU': () => { ap.drawImage(v, 0, 0, 432, 576); bp.drawImage(a, 0, 0, 144, 192); bp.getImageData(0, 0, 144, 192); },
      '바로 작은CPU': () => { bp.drawImage(v, 0, 0, 144, 192); bp.getImageData(0, 0, 144, 192); },
      '큰CPU→작은CPU': () => { ep.drawImage(v, 0, 0, 432, 576); bp.drawImage(e, 0, 0, 144, 192); bp.getImageData(0, 0, 144, 192); },
      '큰GPU→작은GPU': () => { ap.drawImage(v, 0, 0, 432, 576); fp.drawImage(a, 0, 0, 144, 192); fp.getImageData(0, 0, 144, 192); },
      '비트맵': async () => { const m = await createImageBitmap(v, { resizeWidth: 144, resizeHeight: 192 }); bp.drawImage(m, 0, 0); m.close(); bp.getImageData(0, 0, 144, 192); },
      '초점 5곳 CPU': () => { for (let i = 0; i < 5; i++) gp.drawImage(v, 100 + i * 90, 200, 256, 256, 0, i * 256, 256, 256); gp.getImageData(0, 0, 256, 1280); },
      '초점 1곳 CPU': () => { gp.drawImage(v, 300, 300, 256, 256, 0, 0, 256, 256); gp.getImageData(0, 0, 256, 256); },
      '초점 5곳 GPU': () => { for (let i = 0; i < 5; i++) hp.drawImage(v, 100 + i * 90, 200, 256, 256, 0, i * 256, 256, 256); hp.getImageData(0, 0, 256, 1280); },
    };
    log({ video: [v.videoWidth, v.videoHeight], stop: true }); const S = window.__S; S.busy = true;
    for (let round = 0; round < 2; round++) for (const [k, fn] of Object.entries(ways)) { const t = []; for (let i = 0; i < 24; i++) { const s = now0(); try { await fn(); } catch (e) { log({ way: k, err: String(e) }); break; } t.push(now0() - s); await sleep(16); } t.sort((a, b) => a - b); if (round) log({ way: k, mid: +t[t.length >> 1]?.toFixed(1), low: +t[2]?.toFixed(1) }); }
    S.busy = false;
  }
  addEventListener('load', async () => {
    if (!await until(() => window.__S, 20000)) { log({ fail: '앱이 안 켜짐' }); return fetch('/finish'); }
    log({ size: [innerWidth, innerHeight] }); let last = '', stop = false; const S = window.__S;
    if (CFG.robot === 'bench') { await until(() => window.__cam.on, 15000); await sleep(1500); await bench(); return fetch('/finish'); }
    (async () => { while (!stop) { const s = [$('app').dataset.page, S.stage, window.__focus.state, $('hint').hidden ? '' : $('hint').textContent, $('cardText').textContent, S.ready, (S.lay?.items ?? []).map(q => q.name + (q.ok ? '+' : '-')).join(' ')].join('|'); if (s !== last) { last = s; log({ s, zoom: +window.__cam.zoom.toFixed(2), r: +(window.__focus.r ?? 0).toFixed(2), cost: +window.__cost().toFixed(1), slip: +S.slip.toFixed(2), ms: window.__ai.ms, frames: window.__cam.frames }); } await sleep(60); } })();
    if (CFG.robot === 'land') { // 풍경: 잘라 본 컷을 고르고, 맞추고, 찍고, 사진에서도 골라 본다
      const pick = () => ({ cut: S.cut, list: S.seen?.plan?.cuts?.list.map(c => c.name + (c.turn ? ' 가로' : '') + ' ' + c.v), card: $('card').innerText.replace(/\n/g, ' ') }), t = now0();
      log({ on: await until(() => window.__cam.on, 15000) }); await until(() => S.stage === 'look' && S.asked, 30000); await snap('1look'); log({ cuts: await until(() => S.cut >= 0 && document.querySelectorAll('#cuts [data-i]').length, 40000), ms: Math.round(now0() - t), ...pick() }); await sleep(500); await snap('2cuts');
      const two = document.querySelectorAll('#cuts [data-i]'), at = S.cut === 1 && two.length > 2 ? 2 : 1; two[at]?.click(); await sleep(700); log({ other: at, ...pick() }); await snap('3other'); $('whyOpen').click(); await sleep(600); log({ why: $('whyRows').innerText.replace(/\n/g, ' ') }); await snap('3why'); $('whyClose').click(); await sleep(300); two[1]?.click(); await sleep(500); log({ ready: await until(() => S.ready, 30000), ...pick() }); await snap('4ready');
      $('shutter').click(); log({ shot: await until(() => window.__roll.list.length > 0 && !S.busy, 20000) }); await sleep(900); $('last').click(); log({ review: await until(() => document.querySelector('#parts'), 30000), note: $('note').innerText }); await sleep(900); await snap('5photo'); document.querySelector('#photo .why')?.click(); await sleep(600); log({ why: $('whyRows').innerText.replace(/\n/g, ' ') }); await snap('5why'); $('whyClose').click(); await sleep(300);
      const c = document.querySelectorAll('#review .cuts [data-id]'); log({ tiles: c.length }); c[1]?.click(); await sleep(700); await snap('6crop'); log({ note: $('note').innerText }); document.querySelector('#photo>footer [data-tab=crop]').click(); await sleep(500); await snap('7tab'); $('toCam').click(); await sleep(1200);
      $('tools').click(); await sleep(500); await snap('8menu'); $('menu').scrollTop = 9999; await sleep(200); await snap('9menu'); $('menuClose').click(); await sleep(300); $('filter').click(); await sleep(600); await snap('filter'); $('filter').click(); $('scene').click(); await sleep(400); await snap('scene'); stop = true; await sleep(100); return fetch('/finish');
    }
    if (CFG.robot === 'turn') { // 풍경을 대충 비췄을 때: 폰을 돌리라는 안내를 따라가고, 근거를 보고, 찍는다
      const say = () => ({ stage: S.stage, cut: S.cut, turned: S.aimed?.n ?? 0, hint: $('hint').hidden ? '' : $('hint').textContent, card: $('card').innerText.replace(/\n/g, ' '), list: S.seen?.plan?.cuts?.list.map(c => c.name + (c.turn ? ' 가로' : '') + ' ' + c.v) }), why = async n => { await sleep(600); log({ why: $('whyRows').innerText.replace(/\n/g, ' ') }); await snap(n); $('whyClose').click(); await sleep(300); };
      log({ on: await until(() => window.__cam.on, 15000) }); log({ guide: await until(() => ['aim', 'fit'].includes(S.stage) && S.cut >= 0, 40000), ...say() }); await snap('1turn'); $('whyOpen').click(); await why('2why'); log({ ready: await until(() => S.ready, 40000), ...say() }); await snap('3ready');
      $('shutter').click(); log({ shot: await until(() => window.__roll.list.length > 0 && !S.busy, 20000) }); await sleep(900); $('last').click(); log({ review: await until(() => document.querySelector('#parts'), 30000), note: $('note').innerText }); await sleep(900); document.querySelector('#photo .why')?.click(); await why('4after'); stop = true; await sleep(100); return fetch('/finish');
    }
    if (CFG.robot === 'pose') { // 사람을 비췄을 때: 포즈 줄, 윤곽, 내 사진, 찍기
      const who = () => ({ id: S.act?.q.id, miss: S.act?.miss, ok: S.act?.ok.map(o => [...o].join()), hint: $('hint').textContent }); log({ on: await until(() => window.__cam.on, 15000) }); if (S.stage === 'off') $('guide').click();
      log({ act: await until(() => S.act, 40000), list: S.acts?.map(a => a.q.id).slice(0, 6) }); await sleep(900); await snap('1pose'); log({ ready: await until(() => S.ready, 25000), ...who() }); await snap('2ready');
      document.querySelector('#poses [data-id=pocket]').click(); log({ pick: await until(() => S.act?.q.id === 'pocket', 8000) }); await sleep(2500); await snap('3pocket'); log(who());
      const b = await (await fetch(CFG.photo)).blob(), dt = new DataTransfer(), i = document.querySelector('#poses input'), t = now0(); dt.items.add(new File([b], 'me.jpg', { type: 'image/jpeg' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); log({ mine: await until(() => S.act?.q.photo, 20000), ms: Math.round(now0() - t) }); log({ ready: await until(() => S.ready, 25000), ...who() }); await snap('4mine');
      $('shutter').click(); log({ shot: await until(() => window.__roll.list.length > 0 && !S.busy, 20000) }); await sleep(900); await snap('5after'); $('last').click(); log({ review: await until(() => document.querySelector('#view canvas') && document.querySelector('#parts'), 25000) }); await sleep(800); await snap('6review'); $('toCam').click(); await sleep(1200);
      $('tools').click(); await sleep(300); [...document.querySelectorAll('#menuBody .set')].find(q => q.textContent.includes('저절로 찍기')).querySelector('input').click(); $('menuClose').click(); log({ auto: await until(() => S.auto === 'pose', 12000) }); log({ next: await until(() => S.act && !S.act.q.photo, 30000), n: window.__roll.list.length, ...who() }); await sleep(900); await snap('7next'); stop = true; await sleep(100); return fetch('/finish');
    }
    log({ on: await until(() => window.__cam.on, 15000) }); if (S.stage === 'off') $('guide').click(); await until(() => S.stage === 'look' && S.asked, 30000); await snap('1look'); // 가이드는 켜져 있으면 알아서 돈다
    await until(() => S.stage === 'aim' || S.stage === 'fit'); if (S.stage === 'aim') { await sleep(150); await snap('2aim'); } await until(() => S.hit || S.stage === 'fit', 12000); if (S.stage === 'aim') await snap('3hit');
    await until(() => S.stage === 'fit' && S.lay, 15000); await sleep(400); await snap('4fit'); log({ ready: await until(() => S.ready, 25000) }); await snap('5ready');
    if (CFG.robot === 'shoot') {
      const t = now0(); $('shutter').click(); log({ shot: await until(() => window.__roll.list.length > 0 && !S.busy, 20000), ms: Math.round(now0() - t) }); await sleep(900);
      const r = window.__roll.list[0]; if (r) { const im = new Image(); im.src = URL.createObjectURL(r.blob ?? await window.__roll.file(r)); await im.decode(); log({ photo: [im.naturalWidth, im.naturalHeight], bytes: (r.blob ?? {}).size, info: r.info && { model: r.info.model, iso: r.info.iso } }); }
      $('last').click(); const t2 = now0(); log({ open: await until(() => document.querySelector('#view canvas') && !$('save').disabled, 25000), ms: Math.round(now0() - t2) }); log({ review: await until(() => document.querySelector('#parts'), 15000), ms: Math.round(now0() - t2) }); await sleep(700); await snap('6review'); log({ note: $('note').textContent }); $('fix').click(); await sleep(800); await snap('6orig'); log({ fix: $('fix').textContent }); $('fix').click(); await sleep(800); log({ fix: $('fix').textContent }); // 원본과 보정본 바꿔 보기
      if (r) { // 다른 앱 색감 배우기: 찍은 사진을 조금 밝고 노랗게 만든 것을 다른 앱의 결과인 셈 치고 준다
        const im = new Image(); im.src = URL.createObjectURL(r.blob ?? await window.__roll.file(r)); await im.decode(); const k = 900 / Math.max(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const p = c.getContext('2d'); p.drawImage(im, 0, 0, c.width, c.height); const d = p.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 24 + d.data[i] * .9; d.data[i + 1] = 18 + d.data[i + 1] * .9; d.data[i + 2] = 14 + d.data[i + 2] * .8; } p.putImageData(d, 0, 0); const file = new File([await new Promise(q => c.toBlob(q, 'image/jpeg', .92))], 'other.jpg', { type: 'image/jpeg' }), dt = new DataTransfer(); dt.items.add(file);
        document.querySelector('#photo>footer [data-tab=look]').click(); await sleep(500); $('toLearn').click(); await sleep(500); const i = document.querySelector('#learnBody input'); i.files = dt.files; const t = now0(); i.dispatchEvent(new Event('change', { bubbles: true })); log({ learned: await until(() => document.getElementById('learnPics'), 20000), ms: Math.round(now0() - t), says: document.querySelector('#learnBody>p')?.textContent }); await sleep(400); await snap('6learn');
        document.querySelector('#learnBody .fill').click(); await sleep(1200); log({ strip: [...document.querySelectorAll('#strip button')].slice(0, 4).map(b => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '')) }); await snap('6learned'); document.querySelector('#strip [data-id=base]').click(); await sleep(400);
      }
      document.querySelector('#photo>footer [data-tab=look]').click(); await sleep(300); document.querySelector('#strip [data-id=film]').click(); await sleep(900); await snap('7film'); $('save').click(); await sleep(2500); log({ shared: window.__shared ?? null, page: $('app').dataset.page });
      window.__shared = null; document.querySelector('#photo>footer [data-tab=card]').click(); await sleep(900); await snap('7card'); // 카드로 저장
      document.querySelector('#cardShape [data-id="9:16"]').click(); document.querySelector('#cardPaper [data-id=black]').click(); document.querySelector('#cardLines [data-id="1"]').click(); await sleep(2000); await snap('7story'); $('save').click(); await sleep(2500); log({ card: window.__shared });
      $('toCam').click(); await sleep(1500); $('tools').click(); await sleep(500); await snap('9tools');
      $('toBook').click(); await sleep(600); await snap('book1'); document.querySelectorAll('.shelf button')[13].click(); await sleep(500); await snap('book2'); $('entryUse').click(); await until(() => S.stage === 'fit' && S.lay, 15000); await sleep(500); await snap('book3'); log({ book: S.lay?.kind }); // 도감에서 골라 띄우기
      const f = $('finder') ?? document.querySelector('video').parentNode, b = f.getBoundingClientRect(), at = { bubbles: true, pointerId: 7, isPrimary: true, button: 0, clientX: b.left + b.width * .4, clientY: b.top + b.height * .55 }; f.dispatchEvent(new PointerEvent('pointerdown', at)); f.dispatchEvent(new PointerEvent('pointerup', at)); await sleep(500); await snap('tap1'); // 톡 눌러 초점과 해
      for (let i = 0; i < 2; i++) $('ev').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); await sleep(400); await snap('tap2'); log({ ev: S.ev });
      $('filter').click(); await sleep(500); await snap('filter'); $('filter').click();
    }
    stop = true; await sleep(100); fetch('/finish');
  });
})();
