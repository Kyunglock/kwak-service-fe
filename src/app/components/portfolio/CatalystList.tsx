import './briefingTour.css';

// stock_catalyst: 뉴스 근거로 정리한 종목별 호재(POSITIVE)/악재(NEGATIVE), impact 1~3
export type Catalyst = { ticker: string; name: string | null; type: 'POSITIVE' | 'NEGATIVE'; title: string; detail: string | null; impact: number; baseDt?: string | null };

export function CatalystList({ items, state, layout }: { items: Catalyst[]; state: string; layout?: 'columns' | 'accordion' }) {
  const strength = ['', '낮음', '보통', '높음'];
  if (!items.length) return state ? <p className="mt-2 text-xs text-muted-foreground">{state}</p> : null;
  const sorted = [...items].sort((a, b) => b.impact - a.impact);
  if (layout === 'accordion') {
    const first = sorted.findIndex(c => c.detail);
    return <section aria-label="호재·악재" className="holding-issues">
      <h4>주요 이슈 {items.length}건</h4>
      <div className="issue-box">
        {sorted.map((c, i) => {
          const positive = c.type === 'POSITIVE';
          const title = <>
            <span className="issue-tag" data-type={c.type}>{positive ? '호재' : '악재'}</span>
            <b>{c.title}</b><small>영향 {strength[c.impact] ?? '보통'}</small>
          </>;
          return c.detail ? <details key={i} open={i === first}>
            <summary>{title}</summary>
            <p>{c.detail}</p>
          </details> : <div className="issue-title" key={i}>{title}</div>;
        })}
      </div>
    </section>;
  }
  const groups = [['POSITIVE', '호재', 'var(--up)'], ['NEGATIVE', '악재', 'var(--down)']] as const;
  if (layout === 'columns') return <section aria-label="호재·악재" className="holding-issues">
    <h4>호재와 악재</h4>
    <div className="issue-columns">
      {groups.map(([type, label]) => {
        const list = sorted.filter(c => c.type === type);
        if (!list.length) return null;
        return <section className="issue-box" data-type={type} key={type}>
          <h5>{label} {list.length}건</h5>
          {list.map((c, i) => <article key={i}>
            <div className="issue-title"><b>{c.title}</b><small>영향 {strength[c.impact] ?? '보통'}</small></div>
            {c.detail && <p>{c.detail}</p>}
          </article>)}
        </section>;
      })}
    </div>
  </section>;
  return <div aria-label="호재·악재" className="mt-2 space-y-2 border-t border-border pt-2 text-sm">
    {groups.map(([type, label, color]) => {
      const list = sorted.filter(c => c.type === type);
      if (!list.length) return null;
      return <section key={type} className="catalyst-group">
        <h4 style={{ color }}>{label} {list.length}건</h4>
        <ul className="space-y-1">{list.map((c, i) => <li key={i} className="border-l-2 pl-2" style={{ borderColor: color }}>
          <p className="font-medium">{c.title} <small className="text-xs font-normal text-muted-foreground">영향 {strength[c.impact] ?? '보통'}</small></p>
          {c.detail && <p className="catalyst-detail text-xs text-muted-foreground">{c.detail}</p>}
        </li>)}</ul>
      </section>;
    })}
  </div>;
}
