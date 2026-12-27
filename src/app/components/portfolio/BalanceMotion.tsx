import { useLayoutEffect, useRef } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

type Props = { from: number; to: number; fmt: (value: number) => string };

export function BalanceMotion({ from, to, fmt }: Props) {
  const counter = useRef<HTMLSpanElement>(null);
  const direction = to > from ? 'up' : to < from ? 'down' : 'flat';
  const Arrow = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  const formatter = useRef(fmt);
  useLayoutEffect(() => { formatter.current = fmt; }, [fmt]);

  useLayoutEffect(() => {
    const node = counter.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (from === to || motion.matches) return;
    const start = performance.now() + 180;
    let frame = 0;
    function tick(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 950));
      const value = to + (from - to) * (1 - progress) ** 3;
      node.textContent = formatter.current(progress === 1 ? to : value);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    function finish() {
      cancelAnimationFrame(frame);
      node.textContent = formatter.current(to);
    }
    tick(performance.now());
    motion.addEventListener('change', finish);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', finish);
    };
  }, [from, to]);

  return (
    <div className="balance-motion" data-direction={direction}>
      <span className="sr-only">평가금액 {fmt(from)}에서 {fmt(to)}로 변동</span>
      <div aria-hidden="true" className="balance-path">
        <span>{fmt(from)}</span>
        <Arrow size={20} strokeWidth={2.5} />
        <b ref={counter}>{fmt(to)}</b>
      </div>
    </div>
  );
}
