// 처음 비춘 화면과 찍은 사진을 겹쳐 놓고, 손잡이를 밀어 견준다
import { el, tick } from './ui.js';
export function versus(view, { pic, ar, tags = ['처음', '찍은 사진'] }) { // pic: 처음 화면(data URL). 닫는 함수를 돌려준다
  const img = el('img', { src: pic, alt: tags[0], draggable: false }), bar = el('i', {}), names = tags.map(t => el('span', { textContent: t })), box = el('div', { className: 'versus', role: 'slider', tabIndex: 0, ariaLabel: '처음 화면과 견주기', ariaValueMin: '0', ariaValueMax: '100' }, img, ...names, bar); box.style.setProperty('--ar', ar); let held = false;
  const set = v => { v = Math.min(1, Math.max(0, v)); box.style.setProperty('--x', `${(v * 100).toFixed(1)}%`); box.setAttribute('aria-valuenow', Math.round(v * 100)); box.at = v; names[0].classList.toggle('off', v < .2); names[1].classList.toggle('off', v > .74); }, at = e => { const r = box.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
  box.addEventListener('pointerdown', e => { e.stopPropagation(); held = true; box.classList.remove('show'); box.setPointerCapture?.(e.pointerId); set(at(e)); }); box.addEventListener('pointermove', e => { if (held) set(at(e)); }); for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, e => { e.stopPropagation(); held = false; });
  box.addEventListener('keydown', e => { const d = { ArrowLeft: -.05, ArrowRight: .05 }[e.key]; if (d) { e.preventDefault(); set(box.at + d); } });
  set(.5); box.classList.add('show'); view.append(box); tick(); return () => box.remove();
}
