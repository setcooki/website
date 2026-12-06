// Pixel-sparkle mouse trail over the desktop margins (never over the window's content).
// Off on touch devices and with prefers-reduced-motion. No storage, nothing leaves the page.

const fine = matchMedia('(hover: hover) and (pointer: fine)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const POOL = 12;
const GAP = 14; // px of cursor travel between sparkles

if (fine.matches) {
  const sparks = Array.from({ length: POOL }, (_, i) => {
    const el = document.createElement('i');
    el.className = `spark s${i % 3}`;
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
    return el;
  });
  let next = 0;
  let lastX = -99;
  let lastY = -99;

  document.addEventListener(
    'pointermove',
    (e) => {
      if (still.matches || e.pointerType !== 'mouse') return;
      // only on the bare desktop: the scene ignores the pointer, so the target is <html> or <body>
      if (e.target !== document.body && e.target !== document.documentElement) return;
      if (Math.hypot(e.clientX - lastX, e.clientY - lastY) < GAP) return;
      lastX = e.clientX;
      lastY = e.clientY;
      const el = sparks[next];
      next = (next + 1) % POOL;
      el.style.left = `${Math.round(e.clientX / 2) * 2}px`; // snap to a 2px grid so it stays pixel-y
      el.style.top = `${Math.round(e.clientY / 2) * 2}px`;
      el.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 6) * 2}px`);
      el.classList.remove('on');
      void el.offsetWidth; // restart the animation on a reused sparkle
      el.classList.add('on');
    },
    { passive: true },
  );
}
