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
