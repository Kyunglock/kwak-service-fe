import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Newspaper, X } from 'lucide-react';
import api from '@/app/utils/apiClient';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { DividendHistoryRecord, PortfolioItemResponse, TransactionResponse } from '@/app/types';
import type { Point } from './portfolioPriceHistory';

type Dividends = Record<string, DividendHistoryRecord[]>;
import { BriefingBody, SaveBriefing, type Article } from './BriefingHistory';
type Props = {
  pricesReady: boolean;
  portfolioId: number;
  cards: { id: string; label: string }[];
  trend: { date: string; value: number }[];
  rows: (PortfolioItemResponse & { weight: number; name: string })[];
  trades: TransactionResponse[];
  byCode: Map<string, Point[]>;
  loadDividends: () => Promise<Dividends>;
  status: string;
  fmt: (v: number) => string;
};

export function PortfolioBriefing(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)} aria-haspopup="dialog"
      className="flex h-9 items-center gap-1 rounded-lg bg-accent px-2 text-xs font-semibold text-primary hover:underline sm:px-3 sm:text-sm">
      <Newspaper size={15} className="max-[400px]:hidden" />브리핑
    </button>
    {open && createPortal(<Report {...props} close={() => setOpen(false)} />, document.body)}
  </>;
}

function Report({ pricesReady, portfolioId, cards, trend, rows, trades, byCode, loadDividends, status, fmt, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { convert } = useCurrency();
  const [days, setDays] = useState(7);
  const [news, setNews] = useState<Article[] | null>();
  const [retry, setRetry] = useState(0);
  const [dividends, setDividends] = useState<Dividends | null>();
  const [today] = useState(() => Date.now() + 9 * 3600000);
  const ago = (n: number) => new Date(today - n * 86400000).toISOString().slice(0, 10);
  const start = ago(days - 1), end = ago(0);
  const income = cards.some(c => c.id === 'dividends' || c.id === 'monthlyDividends');

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!income) return;
    let active = true;
    loadDividends().then(data => { if (active) setDividends(data); })
      .catch(() => { if (active) setDividends(null); });
    return () => { active = false; };
  }, [income, loadDividends]);
  useEffect(() => {
    const controller = new AbortController();
    setNews(undefined);
    api.get<{ data: Article[] }>('/api/v1/portfolios/' + portfolioId + '/briefing-news',
      { params: { start, end }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setNews(data.data.sort((a,b) => b.date.localeCompare(a.date)).slice(0,6));
      }).catch(() => { if (!controller.signal.aborted) setNews(null); });
    return () => controller.abort();
  }, [portfolioId, start, end, retry]);

  const inPeriod = (date: string) => date >= start && date <= end;
  const series = trend.filter(p => inPeriod(p.date));
  const first = series[0], last = series[series.length - 1];
  const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const moves = rows.flatMap(row => {
    const prices = (byCode.get(row.stockCd) ?? []).filter(p => inPeriod(p.date))
      .sort((a,b) => a.date.localeCompare(b.date));
    if (prices.length < 2 || prices[0].close <= 0) return [];
    return [{ ...row, change: (prices[prices.length - 1].close / prices[0].close - 1) * 100 }];
  }).sort((a,b) => Math.abs(b.change) - Math.abs(a.change));
  const count = (offset: number, type: string) => trades.filter(t => t.transType === type &&
    t.transDt.slice(0,10) >= ago(offset + days - 1) && t.transDt.slice(0,10) <= ago(offset)).length;
  const leader = [...rows].sort((a,b) => b.weight - a.weight)[0];
  const monthly = new Map<string, number>();
  for (const row of rows) {
    for (const d of dividends?.[row.stockCd] ?? []) {
      const date = (d.paymentDt || d.exDate).slice(0,10);
      if (!inPeriod(date) || !(d.dividend > 0)) continue;
      const month = date.slice(0,7);
      monthly.set(month, (monthly.get(month) ?? 0) + convert(d.dividend * row.holdQty, row.currency));
    }
  }
  function summary(id: string) {
    switch (id) {
      case 'summary':
        if (series.length < 2) return status;
        return fmt(first.value) + ' → ' + fmt(last.value) +
          (first.value > 0 ? ' (' + pct((last.value / first.value - 1) * 100) + ')' : '');
      case 'trend':
        if (series.length < 2) return status;
        return '기간 최저 ' + fmt(Math.min(...series.map(p => p.value))) + ' · 최고 ' + fmt(Math.max(...series.map(p => p.value)));
      case 'allocation':
        return '현재 비중 1위는 ' + leader.name + ' (' + leader.weight.toFixed(1) + '%)입니다.';
      case 'stocks':
        return moves.length ? '종가 변동폭 상위 · ' + moves.slice(0,3).map(m => m.name + ' ' + pct(m.change)).join(' · ') : status;
      case 'history':
        return '직전 ' + days + '일 → 선택 기간 · 매수 ' + count(days,'BUY') + ' → ' + count(0,'BUY') +
          '건 · 매도 ' + count(days,'SELL') + ' → ' + count(0,'SELL') + '건';
      default:
        if (!dividends) return dividends === null ? '배당 내역 조회 실패' : '배당 내역 조회 중…';
        return (id === 'dividends' ? fmt([...monthly.values()].reduce((a,b) => a+b,0)) :
          [...monthly].sort().map(([month,v]) => month + ' ' + fmt(v)).join(' · ') || '배당 기록 없음') +
          ' · 현재 수량 기준 추정, 지급일 미상 시 배당락일 적용';
    }
  }

  const sections = cards.map(c => ({
    label: c.label,
    text: summary(c.id),
    note: c.id === 'summary' && series.length >= 2
      ? first.date + ' ~ ' + last.date + ' · 종가 평가액, 매매 포함' : null,
  }));
  const needsPrices = cards.some(c => ['summary', 'stocks', 'trend'].includes(c.id));
  const ready = (!needsPrices || pricesReady) && (!income || dividends);

  return <dialog ref={dialog} onCancel={close} aria-labelledby="brief-title"
    className="m-auto w-[min(94vw,34rem)] max-h-[88dvh] rounded-2xl bg-card text-foreground shadow-xl backdrop:bg-black/50">
    <header className="sticky top-0 border-b border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 id="brief-title" className="text-lg font-bold">포트폴리오 브리핑</h2>
        <button aria-label="닫기" onClick={close} className="p-2"><X size={18}/></button>
      </div>
      <div className="my-2 flex gap-2">{[7,30,90].map(n =>
        <button key={n} aria-pressed={days === n} onClick={() => days !== n && (setNews(undefined), setDays(n))}
          className="flex-1 rounded-lg bg-muted py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground">최근 {n}일</button>)}</div>
      <p className="text-xs text-muted-foreground">{start} ~ {end} · 기간 내 첫 종가와 마지막 종가 비교</p>
      <div className="mt-2 text-xs text-muted-foreground">
        {ready && news !== undefined ? <SaveBriefing portfolioId={portfolioId} snapshot={{start, end, sections, news}} /> :
          '자료 조회 완료 후 자동 저장됩니다.'}
      </div>
    </header>
    <BriefingBody sections={sections} news={news} retry={() => setRetry(n => n+1)} />
  </dialog>;
}
