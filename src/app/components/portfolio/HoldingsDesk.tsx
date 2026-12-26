import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { dividendLoader } from '@/app/services/dividendService';
import { DividendCard } from './DividendCard';
import type { PortfolioItemResponse, TransactionResponse, StockPrice } from '@/app/types';
import api from '@/app/utils/apiClient';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import { PortfolioGrid } from './PortfolioGrid';
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';

type Point = { date: string; close: number; stockCd: string };
type Props = {
  onAddClick: () => void;
  portfolioId: number;
  positions: PortfolioItemResponse[];
  transactions: TransactionResponse[];
  stockPrices?: Record<string, StockPrice>;
  children: (history: TransactionResponse[]) => ReactNode;
};
const palette = ['#255ee5', '#539de3', '#8264ce', '#94afd8', '#17a5a2', '#fa9565'];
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
export function HoldingsDesk({ onAddClick, portfolioId, positions, transactions, stockPrices, children }: Props) {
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
  const [sector, setSector] = useState(true);
  const [months, setMonths] = useState(3);
  const [detailMonths, setDetailMonths] = useState(1);
  const [sort, setSort] = useState<{ key: 'value' | 'pct' | 'weight'; dir: number }>({
    key: 'value',
    dir: -1,
  });
  const [points, setPoints] = useState<Point[]>([]);
  const [status, setStatus] = useState('종가를 불러오는 중입니다.');
  const codes = Array.from(new Set([...positions, ...transactions].map((x) => x.stockCd)))
    .sort()
    .join(',');
  useEffect(() => {
    const controller = new AbortController();
    const list = codes.split(',').filter(Boolean);
    const requests = [];
    for (let i = 0; i < list.length; i += 50)
      requests.push(
        api.get<{ data: Point[] }>('/api/v1/stocks/price/history/batch', {
          params: { codes: list.slice(i, i + 50).join(',') },
          signal: controller.signal,
        }),
      );
    Promise.all(requests)
      .then((rs) => {
        if (!controller.signal.aborted) {
          setPoints(rs.flatMap((r) => r.data.data ?? []));
          setStatus('해당 기간의 종가 기록이 부족합니다.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('종가 이력을 불러오지 못했습니다.');
      });
    return () => controller.abort();
  }, [codes]);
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
  const groups = new Map<string, number>();
  for (const p of rows) {
    const key = sector ? p.sectorKo || p.sector || '기타' : p.name;
    groups.set(key, (groups.get(key) || 0) + p.value);
  }
  const parts = [...groups].sort((a, b) => b[1] - a[1]);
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
    if (date < start || !cursor) continue;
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
    <PortfolioGrid portfolioId={portfolioId} onAddClick={onAddClick}>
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
          {period(months, setMonths)}
        </div>
        <div className="min-h-0 flex-1">{chart(trend)}</div>
      </section>
      <section className="desk-panel">
        <div className="flex justify-between items-center">
          <h3>자산 구성</h3>
          <div className="desk-tabs">
            <button aria-pressed={!sector} onClick={() => setSector(false)}>
              종목
            </button>
            <button aria-pressed={sector} onClick={() => setSector(true)}>
              섹터
            </button>
          </div>
        </div>
        <div className="flex gap-0.5 h-5 my-4">
          {parts.map(([key, v], i) => (
            <i key={key} style={{ background: palette[i % 6], flex: v }} />
          ))}
        </div>
        <div>
          {parts.map(([key, v], i) => (
            <div key={key} className="flex items-center gap-2 text-sm py-2 border-b">
              <i className="size-2 rounded-sm" style={{ background: palette[i % 6] }} />
              {key}
              <span className="ml-auto">{fmt(v)}</span>
              <b className="w-16 text-right">{total ? ((v * 100) / total).toFixed(1) : 0}%</b>
            </div>
          ))}
        </div>
      </section>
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
                <th>30일 추이</th>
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
                      values={(byCode.get(p.stockCd) || [])
                        .filter((x) => x.date >= monthly)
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
          <button aria-pressed={!detail || !item} onClick={() => setDetail(false)}>
            매매 내역
          </button>
          <button aria-pressed={detail && !!item} onClick={() => showDetail(item?.stockCd ?? rows[0].stockCd)}>
            종목 상세
          </button>
        </div>
        {detail && item ? (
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
            {item && (
              <div className="mb-3 flex items-center justify-between gap-2 text-sm">
                <strong>{item.name} 매매 내역</strong>
                <button className="text-primary" onClick={() => select('')}>전체 내역 보기</button>
              </div>
            )}
            {children(item ? transactions.filter(tx => tx.stockCd === item.stockCd) : transactions)}
          </>
        )}
      </section>
      <DividendCard positions={positions} load={loadDividends} />
      <DividendCard positions={positions} load={loadDividends} monthly />
    </PortfolioGrid>
  );
}
