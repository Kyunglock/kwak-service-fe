import { useLayoutEffect, type RefObject } from 'react';

// selector picks a whole card ([data-card]) or one holding row inside it ([data-stock]).
export function useCardSpotlight(grid: Element, selector: string | null,
  panel: RefObject<HTMLElement | null>, spot: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const { overflow, paddingBottom } = root.style;
    const originalY = window.scrollY;
    root.style.overflow = 'hidden';
    root.style.paddingBottom = '100dvh';
    return () => {
      root.style.overflow = overflow;
      root.style.paddingBottom = paddingBottom;
      window.scrollTo({ top: originalY, behavior: 'instant' });
    };
  }, []);

  useLayoutEffect(() => {
    if (!selector) return;
    const target = grid.querySelector<HTMLElement>(selector);
    const box = panel.current, ring = spot.current;
    if (!target || !box || !ring) return;
    // A row lives in a scrollable table: bring it into the table's view and keep the ring inside the card.
    const frame = target.matches('[data-card]') ? null : target.closest<HTMLElement>('[data-card]');
    if (frame) target.scrollIntoView({ block: 'nearest', inline: 'start', behavior: 'instant' });
    const place = () => {
      const w = window.innerWidth, h = window.innerHeight;
      const top = w < 1024 ? 88 : 20;
      const card = target.getBoundingClientRect();
      // Narrow the desktop panel only when it lets the entire highlighted card stay visible.
      const sideRoom = Math.max(w - card.right, card.left) - 40;
      box.style.maxWidth = w >= 1024 && sideRoom >= 470 ? sideRoom + 'px' : '';
      const right = w - card.right >= box.offsetWidth + 36;
      const left = card.left >= box.offsetWidth + 36;
      const side = right || left;
      // A highlighted row is short, so the panel below it may use the rest of the screen.
      const below = frame ? h - top - Math.min(card.height, 80) - 46 : 0;
      box.style.maxHeight = (side ? h - 32 : Math.max(196, h * (w >= 1024 ? .51 : .43), below)) + 'px';
      const available = h - top - (side ? 16 : box.offsetHeight + 32);
      const height = Math.min(card.height, Math.max(48, available));
      const y = top + Math.max(0, (available - height) / 2);
      window.scrollBy({ top: card.top - y, behavior: 'instant' });
      const row = target.getBoundingClientRect();
      const clip = frame?.getBoundingClientRect();
      const rect = clip ? { top: row.top, left: Math.max(row.left, clip.left),
        right: Math.min(row.right, clip.right), width: Math.min(row.right, clip.right) - Math.max(row.left, clip.left) } : row;
      Object.assign(ring.style, {
        left: rect.left - 3 + 'px', top: rect.top - 3 + 'px',
        width: rect.width + 6 + 'px', height: height + 6 + 'px',
      });
      const x = right ? rect.right + 20 : left ? rect.left - box.offsetWidth - 20 :
        Math.max(10, Math.min(w - box.offsetWidth - 10, rect.left + (rect.width - box.offsetWidth) / 2));
      box.style.left = x + 'px';
      box.style.top = (side ? (h - box.offsetHeight) / 2 : Math.min(h - box.offsetHeight - 12, rect.top + height + 18)) + 'px';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    observer.observe(target);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      for (const key of ['maxWidth', 'maxHeight', 'left', 'top'] as const) box.style[key] = '';
      window.removeEventListener('resize', place);
    };
  }, [grid, selector, panel, spot]);
}
