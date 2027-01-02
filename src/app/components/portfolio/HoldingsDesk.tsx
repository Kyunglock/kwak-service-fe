import { withExchangeRate } from "@/app/contexts/withExchangeRate";
import { openSessions, openTrades, priceSessions, principalTrend, trendPeriods, trendStart, type TrendPeriod } from './priceTrend';
import { dailySnapshots, type ComparisonPeriod } from './dailyAllocation';
import { valuationQuote } from '../assistant/stockLabel';
import { PortfolioActions } from './PortfolioActions';
import { comparisonPoints, stockPoints, todayKst, type BriefRange } from './briefingDates';
import { AllocationDonut } from './AllocationDonut';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { dividendLoader } from '@/app/services/dividendService';
import { DividendCard } from './DividendCard';
import type { PortfolioItemResponse, TransactionResponse, StockPrice } from '@/app/types';
import { loadOlderCloses, type Point, type PriceHistory } from './portfolioPriceHistory';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import { PortfolioBriefing } from './PortfolioBriefing';
import { PortfolioGrid } from './PortfolioGrid';
import { AreaChart, Area, ReferenceLine, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';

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
function HoldingsDeskView({ onAddClick, portfolioId, history, positions, transactions, stockPrices, children }: Props) {
  const loadDividends = useMemo(() => dividendLoader(portfolioId), [portfolioId]);
  const { convert, currency } = useCurrency();
  const fmt = (v: number) =>
    v.toLocaleString(currency === 'USD' ? 'en-US' : 'ko-KR', { style: 'currency', currency });
  const [selected, select] = useState('');
  const [historyCode, filterHistory] = useState('');
  const [briefRange, setBriefRange] = useState<BriefRange | null>(null);
  const [range, setRange] = useState<TrendPeriod>('3개월');
  const [older, setOlder] = useState<{ key: string; points: Point[] | null }>();
  const [detailMonths, setDetailMonths] = useState(1);
  const [sort, setSort] = useState<{ key: 'value' | 'pct' | 'weight'; dir: number }>({
    key: 'value',
    dir: -1,
  });
  useLayoutEffect(() => {
    select('');
    filterHistory('');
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
    const { price, label } = valuationQuote(p, stockPrices?.[p.stockCd]?.currentPrice);
    const value = convert(price == null ? p.buyAmount : price * p.holdQty, p.currency);
    const cost = convert(p.buyAmount, p.currency);
    return {
      ...p,
      price,
      label,
      value,
      cost,
      pct: cost ? (value / cost - 1) * 100 : 0,
      name: p.stockNmKo || p.stockNm || p.stockCd,
    };
  });
  const snapshots = (range: ComparisonPeriod) =>
    dailySnapshots(holdings, transactions, byCode, convert, todayKst(), range);
  const total = holdings.reduce((a, p) => a + p.value, 0),
    cost = holdings.reduce((a, p) => a + p.cost, 0);
  const rows = holdings
    .map((p) => ({ ...p, weight: total ? (p.value * 100) / total : 0 }))
    .sort((a, b) => (a[sort.key] - b[sort.key]) * sort.dir);
  const item = rows.find((r) => r.stockCd === selected) ?? rows[0];
  const detailStart = cutoff(detailMonths);
  const today = todayKst();
  const activeTrades = useMemo(() => openTrades(positions, transactions, today), [positions, transactions, today]);
  const historyKey = useMemo(() => {
    const jobs = new Map<string, [string, string, number]>();
    for (const t of activeTrades) {
      if (t.transType !== 'BUY' || jobs.has(t.stockCd) || t.transDt >= trendStart(today, '1년')) continue;
      const years = Number(today.slice(0,4)) - Number(t.transDt.slice(0,4)) + 1;
      jobs.set(t.stockCd, [t.stockCd, t.currency, Math.min(20, years)]);
    }
    return JSON.stringify([...jobs.values()]);
  }, [activeTrades, today]);
  const extended = range === '전체' && !briefRange && historyKey !== '[]';
  const loaded = older?.key === historyKey ? older.points : undefined;
  useEffect(() => {
    if (!extended || loaded) return;
    const controller = new AbortController();
    loadOlderCloses(historyKey, controller.signal).then(data => {
      if (!controller.signal.aborted) setOlder({ key: historyKey, points: data });
    }).catch(() => {
      if (!controller.signal.aborted) setOlder({ key: historyKey, points: null });
    });
    return () => controller.abort();
  }, [extended, historyKey, loaded]);
  const trades = [...transactions].sort((a, b) => a.transDt.localeCompare(b.transDt));
  const trend = priceSessions(points, trades, convert);
  const start = trendStart(today, range);
  const chartPoints = extended && loaded ? [...loaded, ...points] : points;
  const currentTrend = openSessions(chartPoints, activeTrades, convert);
  const selectedSessions = briefRange ? comparisonPoints(currentTrend, briefRange) : currentTrend.filter(p => p.date >= start);
  const adjusted = principalTrend(extended && !loaded ? [] : selectedSessions, cost);
  const lastReturn = adjusted[adjusted.length - 1]?.returnPct ?? 0;
  function chart(series: { date: string; value: number }[], principal?: number) {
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
            domain={principal ? ([low, high]: [number, number]) => {
              const pad = Math.max((high - low) * 0.12, principal * 0.001);
              return [low - pad, high + pad];
            } : ['auto', 'auto']}
            width={65}
            tickFormatter={(v) => Number(v).toLocaleString('en', { notation: 'compact' })}
            fontSize={11}
          />
          <Tooltip formatter={(v) => {
            const amount = Number(v);
            return principal ? fmt(amount) + ' (' + ((amount / principal - 1) * 100).toFixed(2) + '%)' : fmt(amount);
          }} />
          <Area
            name={principal ? '원금 기준 환산액' : '평가'}
            baseValue={principal}
            type="linear"
            dataKey="value"
            stroke="#205be1"
            strokeWidth={2}
            fill="#dae7ff"
            isAnimationActive={false}
          />
          {principal != null && <ReferenceLine y={principal} stroke="var(--muted-foreground)" strokeDasharray="5 4" />}
        </AreaChart>
      </ResponsiveContainer>
    );
  }
  const period = (label: string, n: number, set: (v: number) => void) => (
    <select aria-label={label + ' 기간'} value={n} onChange={e => set(Number(e.target.value))}
      className="rounded-lg border border-border bg-card px-2 py-1 text-sm">
      {[1, 3, 12].map(m => <option key={m} value={m}>{m === 12 ? '1년' : m + '개월'}</option>)}
    </select>
  );
  const profit = total - cost;
  const sign = profit > 0 ? '+' : '';

  const tradeCodes = [...new Set(transactions.map(t => t.stockCd))].sort();
  const filter = tradeCodes.includes(historyCode) ? historyCode : '';
  const renderBriefing = (cards: { id: string; label: string }[]) => (
    <PortfolioBriefing key={portfolioId} portfolioId={portfolioId}
      detailCode={item?.stockCd ?? ''}
      setRange={setBriefRange} pricesReady={!!history && !history.failed} priceFailed={!!history?.failed} cards={cards.filter(c => c.id !== 'trend' && c.id !== 'history')} trend={trend} rows={rows} trades={trades} byCode={byCode}
      loadDividends={loadDividends} status={status} fmt={fmt} />
  );
  if (!item) return (
    <div className="holdings space-y-4" style={{ display: 'block' }}>
      <PortfolioActions onAddClick={onAddClick} briefing={renderBriefing([{ id: 'summary', label: '자산 요약' }])} />
      <div data-card="history">{children(transactions)}</div>
    </div>
  );
  const detailPoints = byCode.get(item.stockCd) ?? [];
  return (
    <PortfolioGrid renderBriefing={renderBriefing} portfolioId={portfolioId} onAddClick={onAddClick}>
      <section className="desk-panel totals" aria-label="자산 요약">
        <div className="asset-profit">
          <small>총 평가손익</small>
          <b style={{ color: profit > 0 ? 'var(--up)' : profit < 0 ? 'var(--down)' : undefined }}>
            {sign}{fmt(profit)}
            {cost > 0 && <span aria-label="평가수익률">{sign}{(profit / cost * 100).toFixed(2)}%</span>}
          </b>
        </div>
        <div className="asset-meta">
          <div><small>매입금액</small><b>{fmt(cost)}</b></div>
          <div><small>평가금액</small><b>{fmt(total)}</b></div>
        </div>
      </section>
      <section className="desk-panel trend-card">
        <div className="flex justify-between items-center">
          <h3>
            자산 추이 <small>주가 등락률 기준</small>
          </h3>
          {briefRange ? <small>{briefRange.days === 1 ? '직전 거래일 대비' : briefRange.end === todayKst() ? '최근 ' + briefRange.days + '일' : briefRange.start.slice(5) + ' ~ ' + briefRange.end.slice(5)}</small> :
            <select aria-label="자산 추이 기간" value={range} onChange={e => setRange(e.target.value as TrendPeriod)}
              className="rounded-lg border border-border bg-card px-2 py-1 text-sm">
              {trendPeriods.map(label => <option key={label}>{label}</option>)}
            </select>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm tabular-nums">
          <small>┄ 투자원금 {fmt(cost)}</small>
          {adjusted.length > 1 && cost > 0 && <strong style={{ color: lastReturn > 0 ? 'var(--up)' : lastReturn < 0 ? 'var(--down)' : undefined }}>
            기간 수익률 {lastReturn > 0 ? '+' : ''}{lastReturn.toFixed(2)}%
          </strong>}
        </div>
        <div className="min-h-0 flex-1">{extended && !loaded ?
          <p className="py-12 text-center text-sm">{loaded === null ? '과거 종가를 불러오지 못했습니다.' : '전체 기간 종가를 불러오는 중입니다.'}</p>
          : cost > 0 ? chart(adjusted, cost) :
          <small>투자원금이 없어 환산액을 계산할 수 없습니다.</small>}</div>
        <small>{adjusted.length > 0 && adjusted[0].date + ' ~ ' + adjusted[adjusted.length - 1].date + ' · '}
          현재 보유 종목의 매수 이후 등락률을 원금에 누적합니다. 매매는 다음 거래일부터 반영하고 환율은 고정합니다.</small>
      </section>
      <AllocationDonut snapshots={snapshots} mode="섹터" briefing={!!briefRange} holdings={holdings} format={fmt} />
      <section className="desk-panel">
        <h3>
          보유 종목 <small>선택한 종목은 종목 상세 카드에 표시됩니다.</small>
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
                  data-stock={p.stockCd}
                  className={selected === p.stockCd ? 'bg-accent' : ''}
                  onClick={() => select(p.stockCd)}
                >
                  <td>
                    <button className="font-semibold">
                      <span className="stock-mark">{p.stockCd.slice(0, 1)}</span> {p.name}{' '}
                      {p.name !== p.stockCd && <small>{p.stockCd}</small>}
                    </button>
                  </td>
                  <td>{p.holdQty}</td>
                  <td>{fmt(convert(p.buyPrice, p.currency))}</td>
                  <td>{p.price == null ? '—' : fmt(convert(p.price, p.currency))}{p.label.endsWith(" 종가") && p.priceDt && <small className="block">{p.label}</small>}</td>
                  <td>
                    <Spark
                      values={(briefRange ? stockPoints(p, byCode.get(p.stockCd) ?? [], briefRange)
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
        {!briefRange && <select aria-label="매매 내역 종목" value={filter}
          onChange={e => filterHistory(e.target.value)} className="mb-3 max-w-full rounded-lg border border-border bg-card px-2 py-1 text-sm">
          <option value="">전체 종목</option>
          {tradeCodes.map(code => <option key={code} value={code}>{code}</option>)}
        </select>}
        {children(briefRange ? transactions.filter(tx => tx.transDt.slice(0,10) >= briefRange.start && tx.transDt.slice(0,10) <= briefRange.end)
          : filter ? transactions.filter(tx => tx.stockCd === filter) : transactions)}
      </section>
      <DividendCard range={briefRange} key={"dividends-" + portfolioId} positions={positions} load={loadDividends} />
      <DividendCard range={briefRange} key={"monthly-" + portfolioId} positions={positions} load={loadDividends} monthly />
      <AllocationDonut snapshots={snapshots} mode="종목" briefing={!!briefRange} holdings={holdings} format={fmt} />
      <AllocationDonut snapshots={snapshots} mode="통화" briefing={!!briefRange} holdings={holdings} format={fmt} />
      <section className="desk-panel" aria-label="종목 상세">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>종목 상세</h3>
          {!briefRange && period('종목 상세', detailMonths, setDetailMonths)}
        </div>
        <select aria-label="상세 종목" value={item.stockCd} onChange={e => select(e.target.value)}
          className="my-3 w-full rounded-lg border border-border bg-card px-2 py-2 text-sm">
          {rows.map(r => <option key={r.stockCd} value={r.stockCd}>{r.name}{r.name === r.stockCd ? '' : ' · ' + r.stockCd}</option>)}
        </select>
        <small>{item.holdQty}주 · 비중 {item.weight.toFixed(1)}%</small>
        <div className="h-[205px]">{chart(
          (briefRange ? stockPoints(item, detailPoints, briefRange) : detailPoints.filter(p => p.date >= detailStart))
            .map(p => ({ date: p.date, value: convert(p.close, item.currency) })),
        )}</div>
        <p className="text-sm">평가금액 <b>{fmt(item.value)}</b> · 평가 손익 {fmt(item.value - item.cost)}</p>
      </section>
    </PortfolioGrid>
  );
}

export const HoldingsDesk = withExchangeRate(HoldingsDeskView);
