// 화면 안에서 스스로 눌러 보고 기록을 남긴다
(() => {
  const log = o => fetch('/log', { method: 'POST', body: JSON.stringify({ t: Math.round(performance.now()), ...o }) }).catch(() => {}), snap = n => fetch(`/snap?name=${window.__CFG.tag}-${n}`), sleep = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id);
  addEventListener('error', e => log({ err: e.message, at: `${e.filename}:${e.lineno}` })); addEventListener('unhandledrejection', e => log({ rej: String(e.reason?.stack ?? e.reason).slice(0, 500) }));
  const w = console.warn; console.warn = (...a) => { log({ warn: a.map(x => String(x?.message ?? x) + ' ' + String(x?.stack ?? '').slice(0, 300)).join(' ') }); w(...a); };
  log({ ua: navigator.userAgent, size: [innerWidth, innerHeight, devicePixelRatio], secure: isSecureContext, cores: navigator.hardwareConcurrency, gpu: !!navigator.gpu });
  const until = async (f, ms = 40000) => { const t = performance.now(); while (performance.now() - t < ms) { try { if (f()) return true; } catch {} await sleep(50); } return false; };
  addEventListener('load', async () => {
    if (!await until(() => window.__S, 15000)) { log({ fail: '앱이 안 켜짐' }); return fetch('/finish'); }
    let last = ''; const seen = new Set(); let stop = false;
    (async () => { while (!stop) { const S = window.__S, s = [document.getElementById('app').dataset.page, S.stage, window.__focus.state, $('hint').hidden ? '' : $('hint').textContent, $('cardText').textContent, S.ready, S.places.filter(q => q.move).length].join('|'); if (s !== last) { last = s; log({ s, zoom: +window.__cam.zoom.toFixed(2), r: +(window.__focus.r ?? 0).toFixed(2), cost: +window.__cost().toFixed(1), slip: +S.slip.toFixed(2), ms: window.__ai.ms, frames: window.__cam.frames }); } await sleep(60); } })();
    const how = window.__CFG.robot;
    await until(() => window.__S.stage === 'aim' || window.__S.stage === 'fit'); if (window.__S.stage === 'aim') { await sleep(150); await snap('1aim'); }
    await until(() => window.__S.stage === 'fit' && $('cardText').textContent); await sleep(500); await snap('2fit');
    log({ ready: await until(() => window.__S.ready, 25000) }); await snap('3ready');
    if (how === 'shoot') {
      const t = performance.now(); $('shutter').click(); log({ shot: await until(() => window.__roll.list.length > 0 && !window.__S.busy, 20000), ms: Math.round(performance.now() - t) }); await sleep(700); await snap('4after');
      $('last').click(); const t2 = performance.now(); log({ open: await until(() => document.querySelector('#view canvas') && !$('save').disabled, 25000), ms: Math.round(performance.now() - t2) }); await sleep(2500); await snap('5photo'); log({ note: $('note').textContent });
      document.querySelector('#strip [data-id=film]').click(); await sleep(900); await snap('6film'); $('toCam').click(); await sleep(1500); $('more').click(); await sleep(500); await snap('7menu');
    }
    stop = true; await sleep(100); fetch('/finish');
  });
})();
