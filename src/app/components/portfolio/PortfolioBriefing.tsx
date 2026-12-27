import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Newspaper, X } from 'lucide-react';
import api from '@/app/utils/apiClient';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { DividendHistoryRecord, PortfolioItemResponse, TransactionResponse } from '@/app/types';
import type { Point } from './portfolioPriceHistory';

import { BriefingBody, SaveBriefing, type Article } from './BriefingHistory';
import './briefingTour.css';
import { useCardSpotlight } from './useCardSpotlight';

type Dividends = Record<string, DividendHistoryRecord[]>;
type Props = {
  setRange: (range: {start:string; end:string; days:number} | null) => void;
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
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button ref={trigger} disabled={!props.cards.length} title={props.cards.length ? undefined : "배치 편집에서 카드를 추가하세요"} onClick={() => setOpen(true)} aria-haspopup="dialog"
      className="flex h-9 items-center gap-1 rounded-lg bg-accent px-2 text-xs font-semibold text-primary hover:underline sm:px-3 sm:text-sm">
      <Newspaper size={15} className="max-[400px]:hidden" />브리핑
    </button>
    {open && createPortal(<Report {...props} grid={trigger.current!.closest('.holdings')!} close={() => setOpen(false)} />, document.body)}
  </>;
}

function Report({ grid, setRange, pricesReady, portfolioId, cards, trend, rows, trades, byCode, loadDividends, status, fmt, close }: Props & { grid: Element; close: () => void }) {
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

  const [step, setStep] = useState(0);
  const current = cards[step];
  const panel = useRef<HTMLElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setRange({ start, end, days });
    return () => setRange(null);
  }, [setRange, start, end, days]);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useCardSpotlight(grid, current.id, panel, spotlight);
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

  const lastStep = step === cards.length - 1;
  const section = sections[step];
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setStep(i => Math.min(i + 1, cards.length - 1));
      if (event.key === 'ArrowLeft') setStep(i => Math.max(i - 1, 0));
    };
    document.addEventListener('keydown', navigate);
    return () => document.removeEventListener('keydown', navigate);
  }, [cards.length]);

  return <dialog ref={dialog} onCancel={close} aria-labelledby="brief-title" className="brief-tour">
    <div className="brief-spot" ref={spotlight} aria-hidden="true" data-target={current.id}/>
    <aside ref={panel} className="brief-panel bg-card text-foreground">
      <header className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-primary">브리핑 {step + 1} / {cards.length}</span>
        <div className="flex gap-1">{[7,30,90].map(n =>
          <button key={n} aria-pressed={days === n} onClick={() => {
            if (days !== n) { setNews(undefined); setDays(n); }
          }} className="rounded-md bg-muted px-2 py-1.5 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground">{n}일</button>)}</div>
        <button aria-label="브리핑 닫기" onClick={close} className="p-1"><X size={18}/></button>
      </header>
      <nav aria-label="브리핑 카드" className="flex gap-1">{cards.map((card,i) =>
        <button key={card.id} aria-label={card.label} title={card.label} aria-current={i === step ? 'step' : undefined}
          className="flex-1 py-2" onClick={() => setStep(i)}>
          <span className={'block h-1 rounded-full ' + (i === step ? 'bg-primary' : 'bg-border')}/>
        </button>)}</nav>
      <div className="min-h-0 overflow-y-auto overscroll-contain" key={current.id}>
        <div aria-live="polite">
          <h2 id="brief-title" className="text-lg font-bold">{section.label}</h2>
          <p className="mt-1 text-sm leading-relaxed">{section.text}</p>
          {section.note && <p className="text-xs text-muted-foreground">{section.note}</p>}
        </div>
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer font-medium text-primary">관련 뉴스 {news ? news.length + '건' : ''}</summary>
          <BriefingBody sections={[]} news={news} retry={() => setRetry(n => n+1)} newsOnly />
        </details>
      </div>
      <footer className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="text-xs text-muted-foreground">
          <p title={start + ' ~ ' + end}>{start.slice(5)} ~ {end.slice(5)}</p>
          {ready && news !== undefined ? <SaveBriefing portfolioId={portfolioId} snapshot={{start, end, sections, news}} /> :
            '자료 조회 중…'}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button aria-label="이전 카드" disabled={!step} onClick={() => setStep(step - 1)}
            className="rounded-lg border border-border p-2 disabled:opacity-30"><ChevronLeft size={16}/></button>
          <button onClick={() => lastStep ? close() : setStep(step + 1)}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground">
            {lastStep ? '완료' : <>다음 <ChevronRight size={16}/></>}
          </button>
        </div>
      </footer>
    </aside>
  </dialog>;
}
