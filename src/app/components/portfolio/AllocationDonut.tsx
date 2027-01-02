import { dailyChanges, type ComparisonPeriod, type DailyResult } from './dailyAllocation';
import { useState } from 'react';
import { breakdown, type Holding, type Mode } from './allocationBreakdown';
import './allocationDonut.css';

export function AllocationDonut({ snapshots, holdings, format, mode, briefing }: { snapshots: (range: ComparisonPeriod) => DailyResult; mode: Mode; briefing: boolean; holdings: Holding[]; format: (value: number) => string }) {
  const [range, setRange] = useState<ComparisonPeriod | ''>('');
  const [selected, setSelected] = useState('');
  const parts = breakdown(holdings, mode);
  const active = briefing ? parts[0] : parts.find(p => p.key === selected) ?? parts[0];

  return (
    <section className="desk-panel allocation-donut" aria-label={mode + '별 비중'}>
      <div className="flex items-center justify-between gap-2">
        <h3>{mode}별 비중</h3>
        {!briefing && <select aria-label={mode + '별 비중 기간'} value={range}
          className="rounded-md border border-border bg-card px-2 py-1 text-xs font-semibold"
          onChange={event => setRange(event.target.value as ComparisonPeriod | '')}>
          <option value="">현재 비중</option>
          {(['하루', '일주일', '한 달'] as const).map(period =>
            <option key={period} value={period}>{period} 변화</option>)}
        </select>}
      </div>
      {range && !briefing ? <Changes data={snapshots(range)} mode={mode} /> : !active ? <p className="py-10 text-center text-sm text-muted-foreground">평가금액이 있는 종목이 없습니다.</p> : (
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

const metrics = { delta: '전체 변화', trade: '매매', price: '주가' } as const;
type Metric = keyof typeof metrics;

function Changes({ data, mode }: { data: DailyResult; mode: Mode }) {
  const [metric, setMetric] = useState<Metric>('delta');
  if ('error' in data) return <p className="my-auto py-5 text-sm text-muted-foreground">{data.error}</p>;
  if (mode === '섹터' && data.unknownSector)
    return <p className="my-auto py-5 text-sm text-muted-foreground">전량 매도한 종목의 섹터 정보가 없어 비교하기 어렵습니다. 종목별·통화별 변화는 확인할 수 있습니다.</p>;
  const rows = dailyChanges(data, mode).sort((a,b) => Math.abs(b[metric]) - Math.abs(a[metric]));
  const max = Math.max(0, ...rows.map(row => Math.abs(row[metric])));
  return <div className="weight-chart">
    <small>{data.dates} 종가 → 현재</small>
    <div className="weight-metrics" role="group" aria-label="비중 변화 원인">
      {(Object.keys(metrics) as Metric[]).map(key =>
        <button type="button" key={key} aria-pressed={metric === key} onClick={() => setMetric(key)}>
          {metrics[key]}
        </button>)}
    </div>
    <div className="weight-axis" aria-hidden="true">
      <span>← 감소</span><span>0</span><span>증가 →</span>
    </div>
    <div key={metric + data.dates} className="weight-bars" role="list" aria-label={mode + '별 ' + metrics[metric] + ' 막대그래프'}>
      {rows.map(row => {
        const value = row[metric];
        const width = Math.abs(value) < 0.005 ? 0 : 50 * Math.abs(value) / max;
        const summary = row.label + ' ' + row.from.toFixed(2) + '% → ' + row.to.toFixed(2) + '%';
        return <div key={row.key} role="listitem" className="weight-row">
          <div className="weight-caption">
            <strong title={row.label} className="truncate">{row.label}</strong>
            <small>{row.from.toFixed(2)}% → {row.to.toFixed(2)}%</small>
            <b>{change(value)}</b>
          </div>
          <div className="weight-track" role="img" aria-label={summary + ' · ' + metrics[metric] + ' ' + (width ? value : 0).toFixed(2) + '%p'}>
            <i style={{ width: width + '%', left: (value < 0 ? 50 - width : 50) + '%',
              background: value < 0 ? 'var(--down)' : 'var(--up)' }} />
          </div>
        </div>;
      })}
      {max < 0.005 && <small className="block py-2 text-center">{metrics[metric]}에 따른 비중 변동이 없습니다.</small>}
      <small className="mt-2 block">막대는 {metric === 'delta' ? '전체 비중 변화' : metrics[metric] + '에 따른 변화'}(%p)를 나타냅니다. 환율은 고정하고 현금은 제외했습니다. 기준일 종가에 매매 수량을 먼저 반영한 뒤 주가 변화를 계산합니다.</small>
    </div>
  </div>;
}
