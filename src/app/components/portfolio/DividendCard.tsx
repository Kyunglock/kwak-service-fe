import { withExchangeRate } from "@/app/contexts/withExchangeRate";
import { useEffect, useState } from 'react';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { DividendHistoryRecord, PortfolioItemResponse } from '@/app/types';

type History = Record<string, DividendHistoryRecord[]>;

type Props = {
  positions: PortfolioItemResponse[];
  load: () => Promise<History>;
  monthly?: boolean;
  range?: {start:string; end:string; days:number} | null;
};

function DividendCardView({ positions, load, monthly, range }: Props) {
  const { convert, currency } = useCurrency();
  const [history, setHistory] = useState<History | null>();
  const [retry, setRetry] = useState(0);
  const [selected, select] = useState('');
  useEffect(() => {
    let active = true;
    setHistory(undefined);
    load().then(data => { if (active) setHistory(data); })
      .catch(() => { if (active) setHistory(null); });
    return () => { active = false; };
  }, [load, retry]);

  const title = monthly ? '월별 배당 내역' : '배당금';
  if (!history) return <section className="desk-panel">
    <h3>{title}</h3>
    {history === null
      ? <button className="mt-4 text-sm text-primary" onClick={() => setRetry(n => n + 1)}>배당 내역 다시 불러오기</button>
      : <p className="mt-4 text-sm">배당 내역을 불러오는 중…</p>}
  </section>;

  const fmt = (value: number) => value.toLocaleString(currency === 'USD' ? 'en-US' : 'ko-KR', { style: 'currency', currency });
  const now = range ? new Date(range.end + 'T00:00:00Z') : new Date(Date.now() + 9 * 60 * 60 * 1000);
  const firstMonth = range ? new Date(range.start + 'T00:00:00Z') : null;
  const length = firstMonth ? 1 + (now.getUTCFullYear() - firstMonth.getUTCFullYear()) * 12 +
    now.getUTCMonth() - firstMonth.getUTCMonth() : 12;
  const months = Array.from({ length }, (_, i) => {
    const key = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - length + 1 + i, 1)).toISOString().slice(0, 7);
    return { key, total: 0, entries: [] as { date: string; code: string; value: number; fallback: boolean }[] };
  });
  const stocks = positions.filter(p => p.holdQty > 0).map(p => {
    let total = 0;
    for (const row of history[p.stockCd] ?? []) {
      const date = row.paymentDt || row.exDate;
      if (range && (!date || date.slice(0,10) < range.start || date.slice(0,10) > range.end)) continue;
      const month = months.find(m => m.key === date?.slice(0, 7));
      if (!month || !(Number(row.dividend) > 0)) continue;
      const value = convert(Number(row.dividend) * p.holdQty, p.currency);
      month.entries.push({ date, code: p.stockCd, value, fallback: !row.paymentDt });
      month.total += value;
      total += value;
    }
    return { code: p.stockCd, name: p.stockNmKo || p.stockNm || p.stockCd, total };
  }).filter(p => p.total > 0).sort((a, b) => b.total - a.total);
  const annual = months.reduce((sum, m) => sum + m.total, 0);
  const peak = Math.max(...months.map(m => m.total));
  const current = range ? months.find(m => m.total === peak)! : months.find(m => m.key === selected) ?? [...months].reverse().find(m => m.total > 0) ?? months[11];

  return <section className="desk-panel tabular-nums">
    <div className="flex flex-wrap justify-between items-center gap-1">
      <h3>{title}</h3><small>{range?.start ?? months[0].key} ~ {range?.end ?? months[length-1].key}</small>
    </div>
    <p className="mt-1 text-xs text-muted-foreground">현재 보유량 기준 세전 예상액 · 지급일이 없으면 배당락일 적용</p>
    {!annual ? <p className="py-10 text-center text-sm">해당 기간의 배당 기록이 없습니다.</p> : monthly ? <>
      <div className="mt-4 overflow-x-auto">
        <div className="grid gap-1 min-w-[240px]" style={{gridTemplateColumns: "repeat(" + length + ", 1fr)"}} role="group" aria-label="배당 월 선택">
          {months.map(m => <button key={m.key} aria-pressed={m === current}
            aria-label={m.key + ' 예상 배당금 ' + fmt(m.total)} title={m.key + ' · ' + fmt(m.total)}
            className="flex flex-col items-center justify-end gap-1 rounded py-1 text-xs hover:bg-accent"
            onClick={() => select(m.key)}>
            <span className="w-3/5 max-w-8 rounded-t" style={{
              height: Math.max(3, 90 * m.total / peak),
              background: m === current ? '#255ee5' : m.total ? '#96baff' : '#dce3ef',
            }} />
            <span className={m === current ? 'font-bold text-primary' : ''}>{Number(m.key.slice(5))}월</span>
          </button>)}
        </div>
      </div>
      <div className="mt-3 flex justify-between rounded-lg bg-accent p-3 text-sm font-semibold">
        <span>{current.key} 예상 배당금</span><span>{fmt(current.total)}</span>
      </div>
      {!current.entries.length && <p className="mt-3 text-sm">이달의 배당 기록이 없습니다.</p>}
      {current.entries.sort((a, b) => a.date.localeCompare(b.date)).map((entry, i) =>
        <div key={i} className="flex items-center gap-3 border-b py-2 text-sm">
          <small>{entry.date.slice(5)} {entry.fallback ? '배당락' : '지급'}</small>
          <b>{entry.code}</b><span className="ml-auto">{fmt(entry.value)}</span>
        </div>)}
    </> : <>
      <div className="my-4 rounded-xl bg-accent p-4">
        <small>{range ? '선택 기간' : '최근 12개월'} 예상 배당금</small>
        <strong className="block text-2xl text-primary">{fmt(annual)}</strong>
        {!range && <div className="mt-2 text-sm">월평균 {fmt(annual / 12)}</div>}
      </div>
      <div className="flex justify-between"><small>배당 종목 {stocks.length}개</small><small>예상 배당금</small></div>
      {stocks.map(stock => <div key={stock.code} className="flex justify-between gap-2 border-b py-2 text-sm">
        <span className="truncate" title={stock.code}>{stock.name}</span><b>{fmt(stock.total)}</b>
      </div>)}
    </>}
  </section>;
}

export const DividendCard = withExchangeRate(DividendCardView);
