import { useEffect, useRef } from 'react';

const panels =
  '.report-totals, .panel, .moment, .league, .dash-leaders, .agenda-lite, .k-list, .deal-card, .metric, .op-board .k-item';
const clamp = (x: number) => Math.max(-1, Math.min(1, x));

// A loose loop in the studio's red thread. Bend both tangents around the cursor.
function thread(x: number, y: number) {
  const knot = Math.round(240 + 114 * x);
  const h = Math.round(43 + 17 * y);
  return `M-12 61 C 65 98 ${knot - 50} ${h - 56} ${knot} ${h} c 18 20 -29 25 -7 -2 C ${knot + 68} ${h - 60} 435 112 622 12`;
}

export function KiraWing({ poster = false }: { poster?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    const parent = node?.closest('main');
    if (!parent || !node) return;
    const wing = node;
    const area = parent;
    const paths = wing.querySelectorAll('path');
    const root = document.documentElement;
    const media = matchMedia(
      '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)',
    );
    let frame = 0,
      x = 0,
      y = 0,
      goalX = 0,
      goalY = 0;
    let card: HTMLElement | null = null;
    let inView = !wing.hasAttribute('data-paused');
    let pointer: PointerEvent | null = null;

    // The sign-in page can appear before the workspace loads its preferences.
    if (poster && !root.dataset.kiraCalm) {
      try {
        root.dataset.kiraCalm = localStorage.getItem('kira-calm') === '1' ? 'yes' : 'no';
      } catch {}
    }

    function draw() {
      frame = 0;
      if (pointer) {
        const { clientX, clientY, target } = pointer;
        pointer = null;
        const box = wing.getBoundingClientRect();
        checkBounds(box);
        if (inView) {
          goalX = clamp((2 * (clientX - box.left)) / box.width - 1);
          goalY = clamp((clientY - box.top - box.height / 2) / Math.max(95, box.height / 2));
        }
        if (!poster)
          illuminate(
            target instanceof Element ? target.closest<HTMLElement>(panels) : null,
            clientX,
            clientY,
          );
      }
      if (!inView) return;
      x += (goalX - x) * 0.16;
      y += (goalY - y) * 0.16;
      if (Math.abs(goalX - x) + Math.abs(goalY - y) > 0.004) {
        frame = requestAnimationFrame(draw);
      } else {
        x = goalX;
        y = goalY;
      }
      wing.style.setProperty('--wing-x', (x * 15).toFixed(2) + 'px');
      wing.style.setProperty('--wing-y', (y * 6).toFixed(2) + 'px');
      const d = thread(x, y);
      paths.forEach((path) => path.setAttribute('d', d));
    }

    function illuminate(next: HTMLElement | null, px = 0, py = 0) {
      if (card !== next) {
        card?.style.removeProperty('--glint-x');
        card?.style.removeProperty('--glint-y');
        card = next;
      }
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--glint-x', Math.round(px - box.left) + 'px');
      card.style.setProperty('--glint-y', Math.round(py - box.top) + 'px');
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      pointer = event;
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function leave() {
      pointer = null;
      illuminate(null);
      goalX = goalY = 0;
      if (!frame && (x || y)) frame = requestAnimationFrame(draw);
    }

    function reset() {
      pointer = null;
      cancelAnimationFrame(frame);
      frame = x = goalX = y = goalY = 0;
      illuminate(null);
      wing.style.removeProperty('--wing-x');
      wing.style.removeProperty('--wing-y');
      paths.forEach((path) => path.setAttribute('d', thread(0, 0)));
    }

    function sync() {
      const active = media.matches && !document.hidden && root.dataset.kiraCalm !== 'yes';
      if (active) area.addEventListener('pointermove', move, { passive: true });
      else {
        area.removeEventListener('pointermove', move);
        reset();
      }
    }

    // The task list can scroll past the wing. Don't animate out-of-view decoration.
    function checkBounds(box: DOMRect) {
      const visible = !!box.width && !!box.height && box.bottom > 0 && box.top < innerHeight;
      if (visible === inView) return;
      inView = visible;
      wing.toggleAttribute('data-paused', !inView);
      if (!inView) reset();
    }
    function visibility() {
      checkBounds(wing.getBoundingClientRect());
    }
    window.addEventListener('scroll', visibility, { passive: true });
    window.addEventListener('resize', visibility);
    visibility();
    const calm = new MutationObserver(sync);
    calm.observe(root, { attributes: true, attributeFilter: ['data-kira-calm'] });
    media.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    area.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    sync();
    return () => {
      calm.disconnect();
      window.removeEventListener('scroll', visibility);
      window.removeEventListener('resize', visibility);
      media.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      reset();
    };
  }, [poster]);

  return (
    <span ref={ref} className="kira-plume" aria-hidden="true">
      <svg viewBox="0 0 600 90" preserveAspectRatio="none" fill="none">
        <path d={thread(0, 0)} />
        <path d={thread(0, 0)} pathLength="100" />
      </svg>
    </span>
  );
}
