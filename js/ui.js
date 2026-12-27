export const $ = id => document.getElementById(id);
export const app = $('app');
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const iphone = /iphone|ipad/i.test(navigator.userAgent), android = /android/i.test(navigator.userAgent);
export const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export function el(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids.filter(k => k != null)); return e; }
export const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', 'i'); u.setAttribute('href', '#i-' + name); s.append(u); return s; };
const put = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
export function say(tag = '', msg = '', why = '', ok = false) { put('tag', tag); put('msg', msg); put('why', why); $('say').classList.toggle('ok', !!ok); }
export const page = name => { app.dataset.page = name; };
export function chips(box, list, now, pick) { // 하나만 고르는 단추 줄
  box.replaceChildren(...list.map(([id, name]) => el('button', { type: 'button', textContent: name, 'data-id': id, 'aria-pressed': String(id === now), onclick: () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.id === String(id))); pick(id); } })));
}
