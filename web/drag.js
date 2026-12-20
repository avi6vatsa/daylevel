import { pause } from './core.js';
const near = 6;
/** Start dragging a copy of `el`. `over(x, y)` is told where the pointer is; `drop(x, y)` when it's let go. */
export function drag(e, { label, over, drop, end }) {
  if (e.button > 0 || e.target.closest('button:not([data-drag]),input,select,textarea,a')) return;
  const sx = e.clientX, sy = e.clientY, id = e.pointerId; let ghost = null;
  const move = v => {
    if (v.pointerId !== id) return;
    if (!ghost) {
      if (Math.hypot(v.clientX - sx, v.clientY - sy) < near) return;
      pause(true); ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.textContent = label; document.body.append(ghost); document.body.classList.add('dragging');
    }
    v.preventDefault(); ghost.style.transform = `translate(${v.clientX + 12}px, ${v.clientY - 14}px)`; over(v.clientX, v.clientY);
  };
  const finish = (v, cancelled) => {
    if (v?.pointerId !== undefined && v.pointerId !== id) return;
    for (const [t, f] of evs) window.removeEventListener(t, f, true);
    if (ghost) { ghost.remove(); document.body.classList.remove('dragging'); const stop = c => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, true), 0); if (!cancelled) drop(v.clientX, v.clientY); end?.(); pause(false); }
  };
  const key = k => { if (k.key === 'Escape') finish({}, true); };
  const evs = [['pointermove', move], ['pointerup', v => finish(v)], ['pointercancel', v => finish(v, true)], ['keydown', key]];
  for (const [t, f] of evs) window.addEventListener(t, f, true);
}
/** Press and hold. Calls `progress(0..1)` while held and `done()` at the end. */
export function hold(e, { ms = 650, done }) {
  if (e.button > 0) return;
  const el = e.currentTarget, t0 = performance.now(); let raf;
  el.classList.add('holding');
  const stop = () => { cancelAnimationFrame(raf); el.classList.remove('holding'); el.style.removeProperty('--hold'); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.removeEventListener(t, stop); };
  const tick = now => { const p = Math.min(1, (now - t0) / ms); el.style.setProperty('--hold', p); if (p >= 1) { stop(); done(); } else raf = requestAnimationFrame(tick); };
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, stop);
  raf = requestAnimationFrame(tick);
}
