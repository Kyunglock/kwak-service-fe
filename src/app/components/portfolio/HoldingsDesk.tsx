import { comparisonPoints, todayKst, type BriefRange } from './briefingDates';
import { AllocationDonut } from './AllocationDonut';
import { breakdown, type Mode } from './allocationBreakdown';
import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { dividendLoader } from '@/app/services/dividendService';
import { DividendCard } from './DividendCard';
import type { PortfolioItemResponse, TransactionResponse, StockPrice } from '@/app/types';
import type { Point, PriceHistory } from './portfolioPriceHistory';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import { PortfolioBriefing } from './PortfolioBriefing';
import { PortfolioGrid } from './PortfolioGrid';
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';

type Props = {
  onAddClick: () => void;
  portfolioId: number;
  history?: PriceHistory;
  positions: PortfolioItemResponse[];
  transactions: TransactionResponse[];
  stockPrices?: Record<string, StockPrice>;
  children: (history: TransactionResponse[]) => ReactNode;
};
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <>—</>;
  const low = Math.min(...values),
    range = Math.max(...values) - low;
  return (
    <svg width="80" height="24" aria-label="최근 30일 종가 추이">
      <polyline
        fill="none"
        strokeWidth="1.7"
        stroke={values[values.length - 1] >= values[0] ? 'var(--up)' : 'var(--down)'}
        points={values
          .map(
            (v, i) =>
              (i * 79) / (values.length - 1) + ',' + (range ? 22 - (20 * (v - low)) / range : 12),
          )
          .join(' ')}
      />
    </svg>
  );
}
export function HoldingsDesk({ onAddClick, portfolioId, history, positions, transactions, stockPrices, children }: Props) {
  const loadDividends = useMemo(() => dividendLoader(portfolioId), [portfolioId]);
  const { convert, currency } = useCurrency();
  const fmt = (v: number) =>
    v.toLocaleString(currency === 'USD' ? 'en-US' : 'ko-KR', { style: 'currency', currency });
  const [selected, select] = useState('');
  const [detail, setDetail] = useState(false);
  function showDetail(code: string) {
    select(code);
    setDetail(true);
  }
  const [allocationMode, setAllocationMode] = useState<Mode>('섹터');
  const [briefRange, setBriefRange] = useState<BriefRange | null>(null);
  const [months, setMonths] = useState(3);
  const [detailMonths, setDetailMonths] = useState(1);
  const [sort, setSort] = useState<{ key: 'value' | 'pct' | 'weight'; dir: number }>({
    key: 'value',
    dir: -1,
  });
  useLayoutEffect(() => {
    select('');
    setDetail(false);
  }, [portfolioId]);
  const points = history?.points ?? [];
  const status = !history ? '종가를 불러오는 중입니다.'
    : history.failed ? '종가 이력을 불러오지 못했습니다.' : '해당 기간의 종가 기록이 부족합니다.';
  const cutoff = (m: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - m);
    return d.toLocaleDateString('sv-SE');
  };
  const monthly = cutoff(1);
  const byCode = new Map<string, Point[]>();
  for (const p of points) {
    if (!byCode.has(p.stockCd)) byCode.set(p.stockCd, []);
    byCode.get(p.stockCd)!.push(p);
  }
  const holdings = positions.map((p) => {
    const price = stockPrices?.[p.stockCd]?.currentPrice ?? p.closePrice;
    const value = convert(price == null ? p.buyAmount : price * p.holdQty, p.currency);
    const cost = convert(p.buyAmount, p.currency);
    return {
      ...p,
      price,
      value,
      cost,
      pct: cost ? (value / cost - 1) * 100 : 0,
      name: p.stockNmKo || p.stockNm || p.stockCd,
    };
  });
  const total = holdings.reduce((a, p) => a + p.value, 0),
    cost = holdings.reduce((a, p) => a + p.cost, 0);
  const rows = holdings
    .map((p) => ({ ...p, weight: total ? (p.value * 100) / total : 0 }))
    .sort((a, b) => (a[sort.key] - b[sort.key]) * sort.dir);
  const item = rows.find((r) => r.stockCd === selected);
  const start = cutoff(months),
    detailStart = cutoff(detailMonths);
  const dates = [...new Set(points.map((p) => p.date))].sort();
  const trades = [...transactions].sort((a, b) => a.transDt.localeCompare(b.transDt));
  const quantities = new Map<string, number>(),
    currencies = new Map(trades.map((t) => [t.stockCd, t.currency]));
  const prices = new Map<string, number>();
  const daily = new Map<string, Point[]>();
  for (const p of points) {
    if (!daily.has(p.date)) daily.set(p.date, []);
    daily.get(p.date)!.push(p);
  }
  let cursor = 0;
  const trend: { date: string; value: number }[] = [];
  for (const date of dates) {
    for (const p of daily.get(date)!) prices.set(p.stockCd, p.close);
    while (cursor < trades.length && trades[cursor].transDt.slice(0, 10) <= date) {
      const t = trades[cursor++];
      quantities.set(
        t.stockCd,
        (quantities.get(t.stockCd) || 0) + (t.transType === 'BUY' ? t.qty : -t.qty),
      );
    }
    if (!cursor) continue;
    let value = 0,
      complete = true;
    for (const [code, qty] of quantities) {
      if (qty <= 0) continue;
      const price = prices.get(code);
      if (price == null) {
        complete = false;
        break;
      }
      value += convert(price * qty, currencies.get(code)!);
    }
    if (complete) trend.push({ date, value });
  }
  function chart(series: typeof trend) {
    return series.length < 2 ? (
      <p className="text-sm text-muted-foreground py-16 text-center">{status}</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%" minHeight={140}>
        <AreaChart data={series} margin={{ right: 10, top: 15 }}>
          <CartesianGrid vertical={false} strokeDasharray="4 5" stroke="#d9e4f3" />
          <XAxis
            dataKey="date"
            tickFormatter={(x) => String(x).slice(5)}
            minTickGap={40}
            fontSize={11}
          />
          <YAxis
            domain={['auto', 'auto']}
            width={65}
            tickFormatter={(v) => Number(v).toLocaleString('en', { notation: 'compact' })}
            fontSize={11}
          />
          <Tooltip formatter={(v) => fmt(Number(v))} />
          <Area
            name="평가"
            type="linear"
            dataKey="value"
            stroke="#205be1"
            strokeWidth={2}
            fill="#dae7ff"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }
  const period = (n: number, set: (v: number) => void) => (
    <div className="desk-tabs">
      {[1, 3, 12].map((m) => (
        <button key={m} aria-pressed={n === m} onClick={() => set(m)}>
          {m === 12 ? '1년' : m + '개월'}
        </button>
      ))}
    </div>
  );
  return (
    <PortfolioGrid renderBriefing={cards => <PortfolioBriefing key={portfolioId} portfolioId={portfolioId}
      allocationMode={allocationMode} allocation={breakdown(holdings, allocationMode)}
      total={total} cost={cost} setRange={setBriefRange} pricesReady={!!history && !history.failed} cards={cards} trend={trend} rows={rows} trades={trades} byCode={byCode}
      loadDividends={loadDividends} status={status} fmt={fmt} />} portfolioId={portfolioId} onAddClick={onAddClick}>
      <div className="desk-panel totals">
        {[
          ['총 평가금액', fmt(total)],
          ['투자 원금', fmt(cost)],
          ['평가 손익', fmt(total - cost)],
          ['누적 수익률', cost ? ((total / cost - 1) * 100).toFixed(2) + '%' : '—'],
          ['보유 종목', rows.length + '개'],
        ].map(([label, value], i) => (
          <div key={label}>
            <small>{label}</small>
            <b
              style={{
                color: i === 2 || i === 3 ? (total >= cost ? 'var(--up)' : 'var(--down)') : undefined,
              }}
            >
              {value}
            </b>
          </div>
        ))}
      </div>
      <section className="desk-panel trend-card">
        <div className="flex justify-between items-center">
          <h3>
            자산 추이 <small>종가 기준</small>
          </h3>
          {briefRange ? <small>{briefRange.days === 1 ? '직전 거래일 대비' : briefRange.end === todayKst() ? '최근 ' + briefRange.days + '일' : briefRange.start.slice(5) + ' ~ ' + briefRange.end.slice(5)}</small> : period(months, setMonths)}
        </div>
        <div className="min-h-0 flex-1">{chart(briefRange ? comparisonPoints(trend, briefRange) : trend.filter(point => point.date >= start))}</div>
      </section>
      <AllocationDonut mode={allocationMode} setMode={setAllocationMode} briefing={!!briefRange} holdings={holdings} format={fmt} />
      <section className="desk-panel">
        <h3>
          보유 종목 <small>종목을 선택하면 상세 차트가 열립니다.</small>
        </h3>
        <div className="overflow-auto mt-3">
          <table>
            <thead>
              <tr>
                <th>종목명 / 코드</th>
                <th>수량</th>
                <th>평균단가</th>
                <th>현재가</th>
                <th>{briefRange?.days ?? 30}일 추이</th>
                {(['value', 'pct', 'weight'] as const).map((key, i) => (
                  <th key={key}>
                    <button onClick={() => setSort({ key, dir: key === sort.key ? -sort.dir : -1 })}>
                      {['평가금액', '수익률', '비중'][i]}{' '}
                      {sort.key === key ? (sort.dir === 1 ? '↑' : '↓') : '↕'}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr
                  key={p.stockCd}
                  className={selected === p.stockCd ? 'bg-accent' : ''}
                  onClick={() => showDetail(p.stockCd)}
                >
                  <td>
                    <button className="font-semibold">
                      <span className="stock-mark">{p.stockCd.slice(0, 1)}</span> {p.name}{' '}
                      {p.name !== p.stockCd && <small>{p.stockCd}</small>}
                    </button>
                  </td>
                  <td>{p.holdQty}</td>
                  <td>{fmt(convert(p.buyPrice, p.currency))}</td>
                  <td>{p.price == null ? '—' : fmt(convert(p.price, p.currency))}</td>
                  <td>
                    <Spark
                      values={(briefRange ? comparisonPoints(byCode.get(p.stockCd) ?? [], briefRange)
                        : (byCode.get(p.stockCd) ?? []).filter(x => x.date >= monthly))
                        .map((x) => x.close)}
                    />
                  </td>
                  <td>
                    <b>{fmt(p.value)}</b>
                  </td>
                  <td style={{ color: p.pct >= 0 ? 'var(--up)' : 'var(--down)' }}>
                    {p.price == null ? '—' : p.pct.toFixed(2) + '%'}
                    <small className="block">{p.price == null ? '' : fmt(p.value - p.cost)}</small>
                  </td>
                  <td>
                    <span className="desk-weight">
                      <i style={{ width: p.weight + '%' }} />
                    </span>
                    {p.weight.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="desk-panel tx">
        <div className="desk-tabs mb-3">
          <button aria-pressed={!!briefRange || !detail || !item} onClick={() => setDetail(false)}>
            매매 내역
          </button>
          <button aria-pressed={!briefRange && detail && !!item} onClick={() => showDetail(item?.stockCd ?? rows[0].stockCd)}>
            종목 상세
          </button>
        </div>
        {!briefRange && detail && item ? (
          <>
            <h3>
              {item.name}{' '}
              <small>
                {item.stockCd} · {item.holdQty}주
              </small>
            </h3>
            {period(detailMonths, setDetailMonths)}
            <div className="h-[205px]">{chart(
              (byCode.get(selected) || [])
                .filter((p) => p.date >= detailStart)
                .map((p) => ({ date: p.date, value: convert(p.close, item.currency) })),
            )}</div>
            <p>
              평가금액 {fmt(item.value)} · 비중 {item.weight.toFixed(1)}%
            </p>
          </>
        ) : (
          <>
            {!briefRange && item && (
              <div className="mb-3 flex items-center justify-between gap-2 text-sm">
                <strong>{item.name} 매매 내역</strong>
                <button className="text-primary" onClick={() => select('')}>전체 내역 보기</button>
              </div>
            )}
            {children(briefRange ? transactions.filter(tx => tx.transDt.slice(0,10) >= briefRange.start && tx.transDt.slice(0,10) <= briefRange.end) : item ? transactions.filter(tx => tx.stockCd === item.stockCd) : transactions)}
          </>
        )}
      </section>
      <DividendCard range={briefRange} key={"dividends-" + portfolioId} positions={positions} load={loadDividends} />
      <DividendCard range={briefRange} key={"monthly-" + portfolioId} positions={positions} load={loadDividends} monthly />
    </PortfolioGrid>
  );
}
