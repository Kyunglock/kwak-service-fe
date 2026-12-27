import { useState } from 'react';
import { breakdown, modes, type Holding, type Mode } from './allocationBreakdown';
import './allocationDonut.css';

export function AllocationDonut({ holdings, format, mode, setMode, briefing }: { mode: Mode; setMode: (mode: Mode) => void; briefing: boolean; holdings: Holding[]; format: (value: number) => string }) {
  const [selected, setSelected] = useState('');
  const parts = breakdown(holdings, mode);
  const active = briefing ? parts[0] : parts.find(p => p.key === selected) ?? parts[0];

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
