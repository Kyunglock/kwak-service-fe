import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Newspaper, X } from 'lucide-react';
import api from '@/app/utils/apiClient';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { DividendHistoryRecord, PortfolioItemResponse, TransactionResponse } from '@/app/types';
import { allocationKey, breakdown } from './allocationBreakdown';
import type { Point } from './portfolioPriceHistory';

import { BriefingBody, SaveBriefing, type Article } from './BriefingHistory';
import './briefingTour.css';
import { BriefingPeriod } from './BriefingPeriod';
import { comparisonPoints, dateRange, shiftDate, todayKst, type BriefRange } from './briefingDates';
import { useCardSpotlight } from './useCardSpotlight';

type Dividends = Record<string, DividendHistoryRecord[]>;
type Insight = {
  title: string;
  value: string;
  detail: string;
  direction?: number;
  tickers?: string[];
};
type Props = {
  detailCode: string;
  total: number;
  cost: number;
  setRange: (range: BriefRange | null) => void;
  pricesReady: boolean;
  portfolioId: number;
  cards: { id: string; label: string }[];
  trend: { date: string; value: number }[];
  rows: (PortfolioItemResponse & { weight: number; value: number; name: string })[];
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

function Report({ grid, total, cost, detailCode, setRange, pricesReady, portfolioId, cards, trend, rows, trades, byCode, loadDividends, status, fmt, close }: Props & { grid: Element; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { convert } = useCurrency();
  const [today] = useState(todayKst);
  const [range, changeRange] = useState(() => {
    const yesterday = shiftDate(today, -1);
    return dateRange(yesterday, yesterday);
  });
  const { start, end, days } = range;
  const [news, setNews] = useState<Article[] | null>();
  const [retry, setRetry] = useState(0);
  const [dividends, setDividends] = useState<Dividends | null>();
  const income = cards.some(c => c.id === 'dividends' || c.id === 'monthlyDividends');

  const [step, setStep] = useState(0);
  const current = cards[step];
  const panel = useRef<HTMLElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setRange(range);
    return () => setRange(null);
  }, [setRange, range]);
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
  const series = comparisonPoints(trend, range);
  const first = series[0], last = series[series.length - 1];
  const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const moves = rows.flatMap(row => {
    const prices = comparisonPoints(byCode.get(row.stockCd) ?? [], range);
    if (prices.length < 2 || prices[0].close <= 0) return [];
    return [{ ...row, change: (prices[prices.length - 1].close / prices[0].close - 1) * 100 }];
  }).sort((a,b) => Math.abs(b.change) - Math.abs(a.change));
  const previousStart = shiftDate(start, -days);
  const previousTrades = trades.filter(t => t.transDt.slice(0,10) >= previousStart && t.transDt.slice(0,10) < start);
  const payouts = new Map<string, number>();
  const activity = trades.filter(t => inPeriod(t.transDt.slice(0,10)));
  const monthly = new Map<string, number>();
  for (const row of rows) {
    for (const d of dividends?.[row.stockCd] ?? []) {
      const date = (d.paymentDt || d.exDate).slice(0,10);
      if (!inPeriod(date) || !(d.dividend > 0)) continue;
      const month = date.slice(0,7);
      const value = convert(d.dividend * row.holdQty, row.currency);
      monthly.set(month, (monthly.get(month) ?? 0) + value);
      payouts.set(row.stockCd, (payouts.get(row.stockCd) ?? 0) + value);
    }
  }
  function insight(id: string): Insight {
    const signed = (amount: number) => (amount > 0 ? '+' : '') + fmt(amount);
    const comparisonStatus = days === 1 && pricesReady ? '선택일 또는 직전 거래일의 종가가 없습니다.' : status;
    const period = first && last ? first.date.slice(5) + ' → ' + last.date.slice(5) : '';
    switch (id) {
      case 'summary':
        return {
          title: '현재 총 평가금액', value: fmt(total),
          detail: '원금 ' + fmt(cost) + ' · 평가 손익 ' + signed(total - cost) +
            (cost ? ' (' + pct((total / cost - 1) * 100) + ')' : ''),
        };
      case 'trend': {
        if (series.length < 2) return { title: '평가액 변화', value: '비교 보류', detail: comparisonStatus };
        const delta = last.value - first.value;
        return {
          title: period + ' 평가액 변화 · 매매 포함',
          value: signed(delta), direction: delta,
          detail: fmt(first.value) + ' → ' + fmt(last.value) +
            (first.value ? ' (' + pct(delta / first.value * 100) + ')' : ''),
        };
      }
      case 'stockDetail': {
        const item = rows.find(r => r.stockCd === detailCode)!;
        const move = moves.find(r => r.stockCd === detailCode);
        return { title: item.name + ' · ' + item.holdQty + '주', value: fmt(item.value),
          detail: '비중 ' + item.weight.toFixed(1) + '% · ' + (move ? '종가 변화 ' + pct(move.change) : comparisonStatus),
          tickers: [detailCode] };
      }
      case 'stockAllocation':
      case 'currencyAllocation':
      case 'allocation': {
        const allocationMode = id === 'allocation' ? '섹터' : id === 'stockAllocation' ? '종목' : '통화';
        const [top, next] = breakdown(rows, allocationMode);
        if (!top) return { title: '자산 구성', value: '비중 미산정', detail: '평가금액이 있는 종목이 없습니다.' };
        return {
          title: allocationMode + '별 비중 1위', value: top.label + ' ' + top.percent,
          detail: '평가액 ' + fmt(top.value) + (next ? ' · 2위 ' + next.label + ' ' + next.percent : ' · 전체 보유 자산'),
          tickers: rows.filter(r => allocationKey(r, allocationMode) === top.key).map(r => r.stockCd),
        };
      }
      case 'stocks': {
        const mover = moves[0];
        if (!mover) return { title: '보유 종목 ' + rows.length + '개', value: '종가 비교 보류', detail: comparisonStatus };
        const up = moves.filter(m => m.change > 0).length;
        const down = moves.filter(m => m.change < 0).length;
        return {
          title: days === 1 ? '직전 거래일 대비 등락 폭 1위' : days + '일간 등락 폭이 가장 큰 종목', value: mover.name + ' ' + pct(mover.change),
          direction: mover.change, tickers: [mover.stockCd],
          detail: '상승 ' + up + '개 · 하락 ' + down + '개 · 보합 ' + (moves.length - up - down) + '개' +
            (moves.length < rows.length ? ' · 미집계 ' + (rows.length - moves.length) + '개' : ''),
        };
      }
      case 'history': {
        const previous = previousTrades.length;
        const buys = activity.filter(t => t.transType === 'BUY').length;
        return {
          title: '선택 기간 거래 · ' + days + '일', value: '매수 ' + buys + '건 · 매도 ' + (activity.length - buys) + '건',
          detail: '직전 ' + days + '일 ' + previous + '건 → 이번 ' + activity.length + '건',
          tickers: activity.map(t => t.stockCd),
        };
      }
      default: {
        const tickers = [...payouts.keys()];
        const title = '현재 수량 기준 세전 예상 배당금';
        if (!dividends) return { title, value: dividends === null ? '조회 실패' : '조회 중…', detail: '', tickers };
        if (!monthly.size) return { title, value: '배당 기록 없음', detail: '선택한 기간의 지급·배당락 기록이 없습니다.', tickers };
        if (id === 'monthlyDividends') {
          const [month, amount] = [...monthly].sort(([a],[b]) => a.localeCompare(b)).sort((a,b) => b[1]-a[1])[0];
          return { title: '예상 배당금이 가장 큰 달', value: Number(month.slice(5)) + '월 ' + fmt(amount),
            detail: '선택 기간 중 ' + monthly.size + '개월에 배당 기록 · 현재 수량 기준', tickers };
        }
        const [code, amount] = [...payouts].sort((a,b) => b[1]-a[1])[0];
        return { title, value: fmt([...monthly.values()].reduce((a,b) => a+b,0)),
          detail: tickers.length + '개 종목 · 가장 큰 배당은 ' + code + ' ' + fmt(amount), tickers };
      }
    }
  }

  const insights = cards.map(c => insight(c.id));
  const sections = cards.map((c,i) => ({
    label: c.label, text: insights[i].title + ' · ' + insights[i].value, note: insights[i].detail,
  }));
  const focus = insights[step];
  const related = focus.tickers && news ? news.filter(n => focus.tickers?.includes(n.ticker)) : news;
  const needsPrices = cards.some(c => ['stocks', 'trend', 'stockDetail'].includes(c.id));
  const ready = (!needsPrices || pricesReady) && (!income || dividends);

  const lastStep = step === cards.length - 1;
  const section = sections[step];
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (dialog.current?.querySelector('dialog[open]')) return;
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
        <h2 id="brief-title" className="flex items-center gap-2 text-base font-bold">
          <span className="text-xs font-semibold text-primary">{step + 1}/{cards.length}</span>{section.label}
        </h2>
        <BriefingPeriod range={range} today={today} apply={next => {
          if (next.start === start && next.end === end) return;
          setNews(undefined);
          changeRange(next);
        }}/>
        <button aria-label="브리핑 닫기" onClick={close} className="p-1"><X size={18}/></button>
      </header>
      <nav aria-label="브리핑 카드" className="flex gap-1">{cards.map((card,i) =>
        <button key={card.id} aria-label={card.label} title={card.label} aria-current={i === step ? 'step' : undefined}
          className="flex-1 py-2" onClick={() => setStep(i)}>
          <span className={'block h-1 rounded-full ' + (i === step ? 'bg-primary' : 'bg-border')}/>
        </button>)}</nav>
      <div className="min-h-0 overflow-y-auto overscroll-contain" key={current.id}>
        <div aria-live="polite" className="brief-insight">
          <p className="text-sm font-medium text-muted-foreground">{focus.title}</p>
          <strong style={{color: focus.direction ? (focus.direction > 0 ? 'var(--up)' : 'var(--down)') : undefined}}>
            {focus.value}
          </strong>
          <p className="text-sm">{focus.detail}</p>
        </div>
        {(!focus.tickers || focus.tickers.length > 0) && <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">
            {focus.tickers ? '관련 종목 뉴스' : '보유 종목 뉴스'} {related ? related.length + '건' : related === null ? '· 조회 실패' : '조회 중…'}
          </summary>
          <BriefingBody sections={[]} news={related} retry={() => setRetry(n => n+1)} newsOnly />
        </details>}
      </div>
      <footer className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="text-xs text-muted-foreground">
          <p title={start + ' ~ ' + end}>{days === 1 ? start : start.slice(5) + ' ~ ' + end.slice(5)}</p>
          {ready && news !== undefined ? <SaveBriefing portfolioId={portfolioId} snapshot={{start, end, sections, news}} /> :
            '자료 조회 중…'}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button aria-label="이전 카드" disabled={!step} onClick={() => setStep(step - 1)}
            className="rounded-lg border border-border p-2 disabled:opacity-30"><ChevronLeft size={16}/></button>
          <button onClick={() => lastStep ? close() : setStep(step + 1)}
            aria-label={lastStep ? '완료' : '다음'}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground">
            {lastStep ? '완료' : <>{cards[step + 1].label} <ChevronRight size={16}/></>}
          </button>
        </div>
      </footer>
    </aside>
  </dialog>;
}
