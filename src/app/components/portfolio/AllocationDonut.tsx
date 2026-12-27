import { useState } from 'react';
import type { PortfolioItemResponse } from '@/app/types';
import './allocationDonut.css';

type Holding = Pick<PortfolioItemResponse, 'stockCd' | 'sectorKo' | 'sector' | 'currency'> & {
  name: string;
  value: number;
};
const modes = ['종목', '섹터', '통화'] as const;
type Mode = typeof modes[number];
const colors = ['#255ee5', '#16a394', '#f3a53c', '#8964d7', '#e36678', '#44a5d3', '#667a42', '#bf668d'];

function breakdown(holdings: Holding[], mode: Mode) {
  const groups = new Map<string, { label: string; value: number }>();
  for (const p of holdings) {
    if (!Number.isFinite(p.value) || p.value <= 0) continue;
    const key = mode === '종목' ? p.stockCd : mode === '통화'
      ? p.currency?.trim().toUpperCase() || '기타' : p.sectorKo || p.sector || '기타';
    const label = mode === '종목' ? p.name : key;
    groups.set(key, { label, value: (groups.get(key)?.value ?? 0) + p.value });
  }
  const parts = [...groups].sort((a, b) => b[1].value - a[1].value);
  const total = parts.reduce((sum, [, p]) => sum + p.value, 0);
  let offset = 0;
  return parts.map(([key, p], i) => {
    const share = p.value / total * 100;
    const color = colors[i] ?? 'hsl(' + (i * 137.508 % 360) + ' 54% 48%)';
    const slice = { ...p, key, share, color, offset, percent: share < 0.1 ? '<0.1%' : share.toFixed(1) + '%' };
    offset += share;
    return slice;
  });
}

export function AllocationDonut({ holdings, format }: { holdings: Holding[]; format: (value: number) => string }) {
  const [mode, setMode] = useState<Mode>('섹터');
  const [selected, setSelected] = useState('');
  const parts = breakdown(holdings, mode);
  const active = parts.find(p => p.key === selected) ?? parts[0];

  return (
    <section className="desk-panel allocation-donut" aria-label="자산 구성">
      <div className="flex justify-between items-center">
        <h3>자산 구성</h3>
        <div className="desk-tabs" role="group" aria-label="구성 기준">
          {modes.map(m => (
            <button key={m} aria-pressed={mode === m} onClick={() => { setMode(m); setSelected(''); }}>{m}</button>
          ))}
        </div>
      </div>
      {!active ? <p className="py-10 text-center text-sm text-muted-foreground">평가금액이 있는 종목이 없습니다.</p> : (
        <div className="allocation-body">
          <div className="allocation-ring">
            <svg viewBox="0 0 100 100" role="img" aria-label={mode + '별 평가금액 비중'}>
              {parts.map(p => {
                const gap = parts.length === 1 ? 0 : Math.min(0.45, p.share * 0.1);
                return (
                  <circle key={p.key} cx="50" cy="50" r="41" pathLength="100" fill="none"
                    stroke={p.color} strokeWidth={active === p ? 15 : 12} transform="rotate(-90 50 50)"
                    strokeDasharray={[p.share - gap, 100].join(' ')} strokeDashoffset={-p.offset}
                    onPointerEnter={() => setSelected(p.key)} onClick={() => setSelected(p.key)}>
                    <title>{p.label} · {p.percent} · {format(p.value)}</title>
                  </circle>
                );
              })}
            </svg>
            <div className="allocation-center">
              <span className="truncate">{active.label}</span>
              <strong>{active.percent}</strong>
            </div>
          </div>
          <div key={mode} className="allocation-legend">
            {parts.map(p => (
              <button key={p.key} aria-pressed={p === active} onClick={() => setSelected(p.key)}
                title={p.label + ' · ' + format(p.value)}>
                <i style={{ background: p.color }} />
                <span className="truncate">{p.label}</span>
                <b>{p.percent}</b>
                <small>{format(p.value)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
