import { dailyChanges, type DailyResult } from './dailyAllocation';
import { useState } from 'react';
import { breakdown, type Holding, type Mode } from './allocationBreakdown';
import './allocationDonut.css';

export function AllocationDonut({ snapshots, holdings, format, mode, briefing }: { snapshots: DailyResult; mode: Mode; briefing: boolean; holdings: Holding[]; format: (value: number) => string }) {
  const [showChanges, setShowChanges] = useState(false);
  const [selected, setSelected] = useState('');
  const parts = breakdown(holdings, mode);
  const active = briefing ? parts[0] : parts.find(p => p.key === selected) ?? parts[0];

  return (
    <section className="desk-panel allocation-donut" aria-label={mode + '별 비중'}>
      <div className="flex items-center justify-between gap-2">
        <h3>{mode}별 비중</h3>
        {!briefing && <button type="button" className="rounded-md bg-accent px-2 py-1 text-xs font-semibold"
          aria-pressed={showChanges} onClick={() => setShowChanges(!showChanges)}>
          {showChanges ? '현재 비중' : '하루 변화'}
        </button>}
      </div>
      {showChanges && !briefing ? <Changes data={snapshots} mode={mode} /> : !active ? <p className="py-10 text-center text-sm text-muted-foreground">평가금액이 있는 종목이 없습니다.</p> : (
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

function change(value: number) {
  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  return <span style={{ color: rounded > 0 ? 'var(--up)' : rounded < 0 ? 'var(--down)' : undefined }}>
    {rounded > 0 ? '+' : ''}{rounded.toFixed(2)}%p
  </span>;
}

function Changes({ data, mode }: { data: DailyResult; mode: Mode }) {
  if ('error' in data) return <p className="my-auto py-5 text-sm text-muted-foreground">{data.error}</p>;
  if (mode === '섹터' && data.unknownSector)
    return <p className="my-auto py-5 text-sm text-muted-foreground">전량 매도한 종목의 섹터 정보가 없어 비교하기 어렵습니다. 종목별·통화별 변화는 확인할 수 있습니다.</p>;
  return <div className="mt-2 min-h-0 overflow-auto text-sm tabular-nums">
    <small>{data.dates} 종가 → 현재 · 변동 폭 순</small>
    {dailyChanges(data, mode).map(row => <div key={row.key} className="border-b border-border py-2">
      <div className="flex justify-between gap-2 font-semibold">
        <span className="truncate" title={row.label}>{row.label}</span>{change(row.delta)}
      </div>
      <div className="text-xs">{row.from.toFixed(2)}% → {row.to.toFixed(2)}%</div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        <span>매매 {change(row.trade)}</span><span>주가 {change(row.price)}</span>
      </div>
    </div>)}
    <small className="mt-2 block">환율은 현재 기준으로 고정하고 현금은 제외했습니다. 직전 종가에 매매 수량을 먼저 반영한 뒤 주가 변화를 계산합니다.</small>
  </div>;
}
