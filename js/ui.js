export const $ = id => document.getElementById(id);
export const app = $('app');
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const iphone = /iphone|ipad/i.test(navigator.userAgent), android = /android/i.test(navigator.userAgent);
export const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export function el(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids.filter(k => k != null)); return e; }
export const icon = (name, cls = '') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', 'i ' + cls); u.setAttribute('href', '#i-' + name); s.append(u); return s; };
export const page = name => { app.dataset.page = name; };
export function hint(text = '', on = false) { const h = $('hint'); if (h.textContent !== text) h.textContent = text; h.classList.toggle('on', !!on); h.hidden = !text; }
export function words(box, list, now, pick) { // 하나만 고르는 글자 단추 줄
  box.replaceChildren(...list.map(([id, name]) => el('button', { type: 'button', role: 'radio', textContent: name, 'data-id': id, 'aria-checked': String(String(id) === String(now)), onclick: () => { for (const b of box.children) b.setAttribute('aria-checked', String(b.dataset.id === String(id))); pick(id); } })));
}
export function rise(d) { d.tabIndex = -1; d.showModal(); d.focus({ preventScroll: true }); d.scrollTop = 0; } // 창을 열면 첫 단추에 테두리가 생기지 않게 창이 초점을 받는다
let sw = null;
export function tick() { // 손끝에 오는 짧은 진동. 아이폰은 스위치를 켤 때 나는 진동을 빌린다
  try {
    if (navigator.vibrate) return void navigator.vibrate(8);
    if (!sw) { const i = el('input', { type: 'checkbox' }); i.setAttribute('switch', ''); sw = el('label', { ariaHidden: 'true' }, i); sw.style.display = 'none'; document.body.append(sw); }
    sw.click();
  } catch { /* 진동이 없는 폰 */ }
}
export function sure(text, yes) { // 되돌릴 수 없는 일은 한 번 묻는다
  return new Promise(ok => { const d = $('sure'); $('sureText').textContent = text; $('sureYes').textContent = yes; let v = false; $('sureYes').onclick = () => { v = true; d.close(); }; $('sureNo').onclick = () => d.close(); d.onclose = () => ok(v); rise(d); });
}
export function named(value) { // 남길 이름을 묻는다. 그만두면 빈 글
  return new Promise(ok => { const d = $('naming'), i = d.querySelector('input'); i.value = value; let v = ''; d.querySelector('form').onsubmit = e => { e.preventDefault(); v = i.value.trim() || value; d.close(); }; $('namingNo').onclick = () => d.close(); d.onclose = () => { i.blur(); ok(v); }; rise(d); });
}
export function ruler(label) { // 눈금자 어디를 잡고 밀어도 그만큼 움직이고, 톡 누르면 거기로 간다. 아이폰의 막대는 손잡이를 정확히 잡아야만 움직인다
  const bar = label.querySelector('input'); let from = null; const set = v => { v = clamp(Math.round(v), +bar.min, +bar.max); if (v !== +bar.value) { bar.value = v; bar.dispatchEvent(new Event('input')); } }, wide = () => bar.max - bar.min;
  label.addEventListener('pointerdown', e => { e.preventDefault(); from = { x: e.clientX, v: +bar.value, moved: false }; bar.dispatchEvent(new PointerEvent('pointerdown')); try { label.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } });
  label.addEventListener('pointermove', e => { if (!from) return; const d = e.clientX - from.x; if (Math.abs(d) > 3) from.moved = true; if (from.moved) set(from.v + d / bar.clientWidth * wide()); });
  for (const n of ['pointerup', 'pointercancel']) label.addEventListener(n, e => { if (!from) return; if (!from.moved && n === 'pointerup') { const r = bar.getBoundingClientRect(); set(+bar.min + (e.clientX - r.left) / r.width * wide()); } from = null; bar.dispatchEvent(new Event('change')); });
}
