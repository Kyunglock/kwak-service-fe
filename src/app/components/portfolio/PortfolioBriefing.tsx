import { BalanceMotion } from './BalanceMotion';
import { realizedProfit } from './periodProfit';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Newspaper, X } from 'lucide-react';
import api from '@/app/utils/apiClient';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { DividendHistoryRecord, PortfolioItemResponse, TransactionResponse } from '@/app/types';
import { largestWeightChange, thresholds } from './briefingChanges';
import type { Point } from './portfolioPriceHistory';

import { BriefingBody, SaveBriefing, type Article } from './BriefingHistory';
import './briefingTour.css';
import { BriefingPeriod } from './BriefingPeriod';
import { comparisonPoints, dateRange, previousSession, previousUsDay, shiftDate, todayKst, type BriefRange } from './briefingDates';
import { useCardSpotlight } from './useCardSpotlight';

type Dividends = Record<string, DividendHistoryRecord[]>;
// stock_catalyst: 뉴스 근거로 정리한 종목별 호재(POSITIVE)/악재(NEGATIVE), impact 1~3
type Catalyst = { ticker: string; name: string | null; type: 'POSITIVE' | 'NEGATIVE'; title: string; detail: string | null; impact: number };
type Insight = {
  title: string;
  value: string;
  detail: string;
  direction?: number;
  balance?: { from: number; to: number };
};
type Props = {
  detailCode: string;
  setRange: (range: BriefRange | null) => void;
  pricesReady: boolean;
  priceFailed: boolean;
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

function Report({ grid, detailCode, setRange, pricesReady, priceFailed, portfolioId, cards: visible, trend, rows, trades, byCode, loadDividends, status, fmt, close }: Props & { grid: Element; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { convert } = useCurrency();
  const [today] = useState(todayKst);
  const instruments = rows.length ? rows : trades;
  const usCodes = new Set(instruments.filter(row => row.currency === 'USD').map(row => row.stockCd));
  const usMarket = usCodes.size > 0;
  const histories = usMarket ? [...usCodes].map(code => byCode.get(code) ?? []) : byCode.values();
  const session = previousSession(today, histories, usMarket);
  const presetDate = session ?? (usMarket ? previousUsDay(today) : shiftDate(today, -1));
  const [customRange, changeRange] = useState<BriefRange | null>(null);
  const preset = useMemo(() => dateRange(presetDate, presetDate), [presetDate]);
  const range = customRange ?? preset;
  const resolvingSession = !customRange && !pricesReady && !priceFailed;
  const { start, end, days } = range;
  const [articles, setArticles] = useState<Article[] | null>();
  const [retry, setRetry] = useState(0);
  const [dividends, setDividends] = useState<Dividends | null>();
  const [catalysts, setCatalysts] = useState<Catalyst[] | null>();
  const income = visible.some(c => c.id === 'dividends' || c.id === 'monthlyDividends');

  const [selectedId, selectCard] = useState('');
  // Keep the card being compared in this tour even if it falls below the new range's threshold.
  const [retainedId, retainCard] = useState('');
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const sync = () => setDesktop(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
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
  useEffect(() => {
    if (!income) return;
    let active = true;
    loadDividends().then(data => { if (active) setDividends(data); })
      .catch(() => { if (active) setDividends(null); });
    return () => { active = false; };
  }, [income, loadDividends]);
  useEffect(() => {
    if (resolvingSession) return;
    const controller = new AbortController();
    setArticles(undefined);
    api.get<{ data: Article[] }>('/api/v1/portfolios/' + portfolioId + '/briefing-news',
      { params: { start, end }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setArticles(data.data.sort((a,b) => b.date.localeCompare(a.date)).slice(0,6));
      }).catch(() => { if (!controller.signal.aborted) setArticles(null); });
    return () => controller.abort();
  }, [portfolioId, start, end, retry, resolvingSession]);

  useEffect(() => {
    if (resolvingSession) return;
    const controller = new AbortController();
    setCatalysts(undefined);
    api.get<{ data: Catalyst[] | null }>('/api/v1/portfolios/' + portfolioId + '/briefing-catalysts',
      { params: { start, end }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setCatalysts(data.data ?? []); })
      // 보조 자료라 실패해도 브리핑은 그대로 진행한다.
      .catch(() => { if (!controller.signal.aborted) setCatalysts(null); });
    return () => controller.abort();
  }, [portfolioId, start, end, resolvingSession]);

  const inPeriod = (date: string) => date >= start && date <= end;
  const series = comparisonPoints(trend, range);
  const first = series[0], last = series[series.length - 1];
  const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const moves = rows.flatMap(row => {
    const prices = comparisonPoints(byCode.get(row.stockCd) ?? [], range);
    if (prices.length < 2 || prices[0].close <= 0 || prices[prices.length - 1].close <= 0) return [];
    return [{ ...row, change: (prices[prices.length - 1].close - prices[0].close) / prices[0].close * 100,
      impact: convert((prices[prices.length - 1].close - prices[0].close) * row.holdQty, row.currency) }];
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
  const available = visible.map(c => c.id);
  const weight = pricesReady && series.length >= 2
    ? largestWeightChange(available, rows, trades, byCode, first.date, last.date, convert) : undefined;
  const important = new Set<string>(['summary', retainedId]);
  if (activity.length) important.add('history');
  if (monthly.size) important.add(available.includes('dividends') ? 'dividends' : 'monthlyDividends');
  if (weight) important.add(weight.id);
  if (pricesReady && series.length >= 2 && first.value > 0 &&
      (days > 1 || !available.includes('summary') || activity.length) &&
      Math.abs((last.value - first.value) / first.value * 100) >= thresholds.trend) important.add('trend');
  const mover = moves[0];
  const held = new Set(rows.map(r => r.stockCd));
  const heldCatalysts = (catalysts ?? []).filter(c => held.has(c.ticker));
  const detailCatalysts = heldCatalysts.filter(c => c.ticker === detailCode);
  if ((pricesReady && mover && Math.abs(mover.change) >= thresholds.stock) || heldCatalysts.length) important.add('stocks');
  const detail = moves.find(r => r.stockCd === detailCode);
  if (((pricesReady && detail && Math.abs(detail.change) >= thresholds.stock) || detailCatalysts.length) &&
      (!available.includes('stocks') || (mover ? mover.stockCd !== detailCode : !heldCatalysts.length))) important.add('stockDetail');

  const selected = visible.filter(c => important.has(c.id))
    .sort((a, b) => Number(b.id === 'summary') - Number(a.id === 'summary'));
  const cards = selected.length ? selected : visible.slice(0, 1);
  const step = Math.max(0, cards.findIndex(c => c.id === selectedId));
  const current = cards[step];
  useCardSpotlight(grid, current.id, panel, spotlight);
  const needsPrices = rows.length > 0 && visible.some(c => !['history', 'dividends', 'monthlyDividends'].includes(c.id));
  const pending = (needsPrices && !pricesReady && !priceFailed) || (income && dividends === undefined);
  const failed = (needsPrices && priceFailed) || (income && dividends === null);
  function insight(id: string): Insight {
    if (!selected.length) return { title: '선택 기간', value: pending ? '자료 조회 중…' : failed ? '일부 자료 조회 실패' : '주요 변화 없음', detail: '' };
    const signed = (amount: number) => (amount > 0 ? '+' : '') + fmt(amount);
    const comparisonStatus = days === 1 && pricesReady ? '선택일 또는 직전 거래일의 종가가 없습니다.' : status;
    const period = first && last ? first.date.slice(5) + ' → ' + last.date.slice(5) : '';
    switch (id) {
      case 'summary': {
        // Use the same endpoints as the trend and stock cards, with quantities and FX held constant.
        const dates = new Set(rows.flatMap(row =>
          (byCode.get(row.stockCd) ?? []).map(point => point.date)));
        const sessions = comparisonPoints(Array.from(dates, date => ({ date })), range);
        const title = days === 1 ? start.slice(5).replace('-', '/') + ' 변동' : '기간 변동';
        const unavailable = { title, value: '비교 보류',
          detail: pricesReady ? '선택 기간의 비교 종가가 부족합니다.' : status };
        if (!pricesReady || sessions.length < 2) return unavailable;
        const previous = sessions[0].date;
        const latest = sessions[sessions.length - 1].date;
        let base = 0, current = 0;
        for (const row of rows) {
          const points = byCode.get(row.stockCd) ?? [];
          const before = points.find(p => p.date === previous)?.close;
          const after = points.find(p => p.date === latest)?.close;
          if (!before || !after || before < 0 || after < 0) return unavailable;
          base += convert(before * row.holdQty, row.currency);
          current += convert(after * row.holdQty, row.currency);
        }
        if (!(base > 0)) return unavailable;
        const delta = current - base;
        return {
          balance: { from: base, to: current },
          title: days === 1 ? title : title + ' · ' + previous.slice(5).replace('-', '/') + ' → ' + latest.slice(5).replace('-', '/'),
          value: signed(delta) + ' (' + pct(delta / base * 100) + ')', direction: delta,
          detail: '',
        };
      }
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
          detail: '비중 ' + item.weight.toFixed(1) + '% · ' + (move ? '종가 변화 ' + pct(move.change) : comparisonStatus) };
      }
      case 'stockAllocation':
      case 'currencyAllocation':
      case 'allocation': {
        const change = weight?.id === id ? weight : pricesReady && series.length >= 2
          ? largestWeightChange([id], rows, trades, byCode, first.date, last.date, convert, 0) : undefined;
        if (!change) return { title: '비중 변화', value: '비교 보류', detail: comparisonStatus };
        if (Math.abs(change.delta) < 0.005) return { title: '비중 변화', value: '변동 없음', detail: period };
        return {
          title: change.label + ' 비중 ' + (change.delta > 0 ? '증가' : '감소'),
          value: (change.delta > 0 ? '+' : '') + change.delta.toFixed(2) + '%p',
          detail: change.from.toFixed(2) + '% → ' + change.to.toFixed(2) + '%',
        };
      }
      case 'stocks': {
        if (!mover) return { title: '보유 종목 ' + rows.length + '개', value: '종가 비교 보류', detail: comparisonStatus };
        return {
          title: days === 1 ? '직전 거래일 대비 등락 폭 1위' : days + '일간 등락 폭이 가장 큰 종목',
          value: mover.name + ' ' + pct(mover.change),
          direction: mover.change,
          detail: '현재 ' + mover.holdQty + '주 기준 ' + signed(mover.impact),
        };
      }
      case 'history': {
        const previous = previousTrades.length;
        const buys = activity.filter(t => t.transType === 'BUY').length;
        return {
          title: '선택 기간 거래 · ' + days + '일', value: '매수 ' + buys + '건 · 매도 ' + (activity.length - buys) + '건',
          detail: '직전 ' + days + '일 ' + previous + '건 → 이번 ' + activity.length + '건',
        };
      }
      default: {
        const title = '현재 수량 기준 세전 예상 배당금';
        if (!dividends) return { title, value: dividends === null ? '조회 실패' : '조회 중…', detail: '' };
        if (!monthly.size) return { title, value: '배당 기록 없음', detail: '선택한 기간의 지급·배당락 기록이 없습니다.' };
        if (id === 'monthlyDividends') {
          const [month, amount] = [...monthly].sort(([a],[b]) => a.localeCompare(b)).sort((a,b) => b[1]-a[1])[0];
          return { title: '예상 배당금이 가장 큰 달', value: Number(month.slice(5)) + '월 ' + fmt(amount),
            detail: '선택 기간 중 ' + monthly.size + '개월에 배당 기록 · 현재 수량 기준' };
        }
        const [code, amount] = [...payouts].sort((a,b) => b[1]-a[1])[0];
        return { title, value: fmt([...monthly.values()].reduce((a,b) => a+b,0)),
          detail: payouts.size + '개 종목 · 가장 큰 배당은 ' + code + ' ' + fmt(amount) };
      }
    }
  }

  const insights = cards.map(c => insight(c.id));
  const realized = activity.some(t => t.transType === 'SELL') ? realizedProfit(trades, range, convert) : 0;
  const realizedText = realized === null ? '산출 불가' : (realized > 0 ? '+' : '') + fmt(realized);
  const showProfit = (id: string) => id === (cards.some(c => c.id === 'summary') ? 'summary' : 'history');
  const catalystsOf = (id: string) => id === 'stocks' ? heldCatalysts : id === 'stockDetail' ? detailCatalysts : [];
  const sections = cards.map((c,i) => ({
    label: c.label, text: insights[i].title + ' · ' + insights[i].value,
    note: [insights[i].detail, showProfit(c.id) && '기간 실현손익 ' + realizedText,
      ...catalystsOf(c.id).map(n => (n.type === 'POSITIVE' ? '호재 ' : '악재 ') + (n.name ?? n.ticker) + ': ' + n.title),
    ].filter(Boolean).join(' · '),
  }));
  const focus = insights[step];

  const lastStep = step === cards.length - 1;
  const section = sections[step];
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (dialog.current?.querySelector('dialog[open]')) return;
      if (event.key === 'ArrowRight') selectCard(cards[Math.min(step + 1, cards.length - 1)].id);
      if (event.key === 'ArrowLeft') selectCard(cards[Math.max(step - 1, 0)].id);
    };
    document.addEventListener('keydown', navigate);
    return () => document.removeEventListener('keydown', navigate);
  }, [cards, step]);

  return <dialog ref={dialog} onCancel={close} aria-labelledby="brief-title" className="brief-tour">
    <div className="brief-spot" ref={spotlight} aria-hidden="true" data-target={current.id}/>
    <aside ref={panel} className="brief-panel bg-card text-foreground">
      <header className="flex items-center justify-between gap-2">
        <h2 id="brief-title" className="flex items-center gap-2 text-base font-bold">
          <span className="text-xs font-semibold text-primary">{step + 1}/{cards.length}</span>{section.label}
        </h2>
        <BriefingPeriod range={range} today={today} session={presetDate} apply={next => {
          if ((next ?? preset).start === start && (next ?? preset).end === end) {
            changeRange(next);
            return;
          }
          setArticles(undefined);
          retainCard(current.id);
          selectCard(current.id);
          changeRange(next);
        }}/>
        <button aria-label="브리핑 닫기" onClick={close} className="p-1"><X size={18}/></button>
      </header>
      <nav aria-label="브리핑 카드" className="flex gap-1">{cards.map((card,i) =>
        <button key={card.id} aria-label={card.label} title={card.label} aria-current={i === step ? 'step' : undefined}
          className="flex-1 py-2" onClick={() => selectCard(card.id)}>
          <span className="brief-step-name">{card.label}</span>
          <span className={'block h-1 rounded-full ' + (i === step ? 'bg-primary' : 'bg-border')}/>
        </button>)}</nav>
      <div className="brief-content min-h-0 overflow-y-auto overscroll-contain" key={current.id}>
        <div aria-live="polite" className="brief-insight" data-move={focus.balance && focus.direction ? (focus.direction > 0 ? 'up' : 'down') : undefined}>
          <p className="text-sm font-medium text-muted-foreground">{focus.title}</p>
          {focus.balance && <BalanceMotion key={start + end} {...focus.balance} fmt={fmt} />}
          <strong style={{color: focus.direction ? (focus.direction > 0 ? 'var(--up)' : 'var(--down)') : undefined}}>
            {focus.value}
          </strong>
          {focus.detail && <p className="text-sm">{focus.detail}</p>}
          {showProfit(current.id) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2 text-sm">
              <span>기간 실현손익</span>
              <b style={{ color: realized ? (realized > 0 ? 'var(--up)' : 'var(--down)') : undefined }}>{realizedText}</b>
            </div>
          )}
        </div>
        {(current.id === 'stocks' || current.id === 'stockDetail') && catalystsOf(current.id).length > 0 &&
          <CatalystList items={catalystsOf(current.id)} />}
        {current.id === 'stocks' && articles?.length !== 0 && <details open={desktop} className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">
            보유 종목 뉴스 {articles ? articles.length + '건' : articles === null ? '· 조회 실패' : '조회 중…'}
          </summary>
          <BriefingBody sections={[]} news={articles} retry={() => setRetry(n => n+1)} newsOnly />
        </details>}
      </div>
      <footer className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="text-xs text-muted-foreground">
          <p title={start + ' ~ ' + end}>{days === 1 ? start : start.slice(5) + ' ~ ' + end.slice(5)}</p>
          {failed ? '일부 자료 조회 실패' : !pending && articles !== undefined && catalysts !== undefined ? <SaveBriefing portfolioId={portfolioId} snapshot={{start, end, sections, news: articles}} /> :
            '자료 조회 중…'}
        </div>
        <div className="flex items-center gap-2 text-sm">
          {cards.length > 1 && <button aria-label="이전 카드" disabled={!step} onClick={() => selectCard(cards[step - 1].id)}
            className="rounded-lg border border-border p-2 disabled:opacity-30"><ChevronLeft size={16}/></button>}
          <button onClick={() => lastStep ? close() : selectCard(cards[step + 1].id)}
            aria-label={lastStep ? '완료' : '다음'}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground">
            {lastStep ? '완료' : <>{cards[step + 1].label} <ChevronRight size={16}/></>}
          </button>
        </div>
      </footer>
    </aside>
  </dialog>;
}

function CatalystList({ items }: { items: Catalyst[] }) {
  const strength = ['', '낮음', '보통', '높음'];
  return <ul aria-label="호재·악재" className="mt-2 space-y-2 border-t border-border pt-2 text-sm">
    {items.map((c, i) => {
      const good = c.type === 'POSITIVE';
      return <li key={i}>
        <p className="flex flex-wrap items-center gap-1">
          <b className="rounded px-1 text-xs" style={{ color: good ? 'var(--up)' : 'var(--down)', border: '1px solid currentColor' }}>
            {good ? '호재' : '악재'}
          </b>
          <span className="text-xs text-muted-foreground">{c.name ?? c.ticker} · 영향 {strength[c.impact] ?? '보통'}</span>
        </p>
        <p className="font-medium">{c.title}</p>
        {c.detail && <p className="text-xs text-muted-foreground">{c.detail}</p>}
      </li>;
    })}
  </ul>;
}
