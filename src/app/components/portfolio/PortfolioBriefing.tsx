import { BalanceMotion } from './BalanceMotion';
import { realizedProfit } from './periodProfit';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Newspaper, Pause, Play, X } from 'lucide-react';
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
type Step = { id: string; label: string; code?: string; name?: string; index?: number };
type Props = {
  detailCode: string;
  setRange: (range: BriefRange | null) => void;
  pricesReady: boolean;
  priceFailed: boolean;
  portfolioId: number;
  cards: { id: string; label: string }[];
  trend: { date: string; value: number }[];
  rows: (PortfolioItemResponse & { weight: number; value: number; name: string; price?: number })[];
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
  // The holdings card walks through every holding, so the detail card would only repeat one of them.
  if (((pricesReady && detail && Math.abs(detail.change) >= thresholds.stock) || detailCatalysts.length) &&
      !(available.includes('stocks') && important.has('stocks'))) important.add('stockDetail');

  const selected = visible.filter(c => important.has(c.id))
    .sort((a, b) => Number(b.id === 'summary') - Number(a.id === 'summary'));
  const cards = selected.length ? selected : visible.slice(0, 1);
  // The holdings card becomes one step per holding, in the table's default order (value, high to low).
  const holdings = [...rows].sort((a, b) => b.value - a.value);
  const steps: Step[] = cards.flatMap(c => c.id === 'stocks' && holdings.length
    ? holdings.map((r, i) => ({ id: c.id, label: c.label, code: r.stockCd, name: r.name, index: i }))
    : [{ id: c.id, label: c.label }]);
  const keyOf = (s: Step) => s.code ? s.id + ':' + s.code : s.id;
  const exact = steps.findIndex(s => keyOf(s) === selectedId);
  const position = Math.max(0, exact >= 0 ? exact : steps.findIndex(s => s.id === selectedId));
  const current = steps[position];
  const step = cards.findIndex(c => c.id === current.id);
  const split = desktop && current.code !== undefined;
  const periodMoves = new Map(moves.map(move => [move.stockCd, move]));
  const stock = split ? holdings[current.index!] : undefined;
  const activeRow = useRef<HTMLButtonElement>(null);
  const [playing, setPlaying] = useState(false);
  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [split, current.code]);
  const following = steps[position + 1];
  const autoNext = following?.code ? keyOf(following) : null;
  useEffect(() => {
    if (!split || !autoNext) {
      setPlaying(false);
      return;
    }
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (dialog.current?.querySelector('dialog[open]') || document.hidden) setPlaying(false);
      else selectCard(autoNext);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [playing, split, autoNext, current.code, start, end]);
  useCardSpotlight(grid, split ? null : '[data-card="' + current.id + '"]' +
    (current.code ? ' [data-stock="' + current.code.replace(/["\\]/g, '\\$&') + '"]' : ''), panel, spotlight);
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
  function stockInsight(code: string): Insight {
    const item = rows.find(r => r.stockCd === code)!;
    const move = moves.find(r => r.stockCd === code);
    const signed = (amount: number) => (amount > 0 ? '+' : '') + fmt(amount);
    return {
      title: (current.index ?? 0) + 1 + '/' + holdings.length + ' · ' + item.name + ' · ' + item.holdQty + '주 · 비중 ' + item.weight.toFixed(1) + '%',
      value: move ? pct(move.change) : '종가 비교 보류', direction: move?.change,
      detail: move ? (days === 1 ? '직전 거래일 대비' : days + '일간') + ' · 현재 수량 기준 ' + signed(move.impact)
        : days === 1 && pricesReady ? '선택일 또는 직전 거래일의 종가가 없습니다.' : status,
    };
  }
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
  const focus = current.code ? stockInsight(current.code) : insights[step];
  const go = (i: number) => selectCard(keyOf(steps[i]));
  const lastStep = position === steps.length - 1;
  const next = steps[position + 1];
  const section = sections[step];
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (dialog.current?.querySelector('dialog[open]')) return;
      if (event.key === 'ArrowRight') selectCard(keyOf(steps[Math.min(position + 1, steps.length - 1)]));
      if (event.key === 'ArrowLeft') selectCard(keyOf(steps[Math.max(position - 1, 0)]));
    };
    document.addEventListener('keydown', navigate);
    return () => document.removeEventListener('keydown', navigate);
  });

  return <dialog ref={dialog} onCancel={close} aria-labelledby="brief-title" className="brief-tour" data-split={split || undefined}>
    <div className="brief-spot" ref={spotlight} aria-hidden="true" data-target={current.id} data-stock={current.code}/>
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
          selectCard(keyOf(current));
          changeRange(next);
        }}/>
        <button aria-label="브리핑 닫기" onClick={close} className="p-1"><X size={18}/></button>
      </header>
      <nav aria-label="브리핑 카드" className="flex gap-1">{cards.map((card,i) =>
        <button key={card.id} aria-label={card.label} title={card.label} aria-current={i === step ? 'step' : undefined}
          className="flex-1 py-2" onClick={() => i !== step && selectCard(card.id)}>
          <span className="brief-step-name">{card.label}</span>
          <span className={'block h-1 rounded-full ' + (i === step ? 'bg-primary' : 'bg-border')}/>
        </button>)}</nav>
      {stock && <section className="holding-picker" aria-label="보유 종목 목록">
        <div className="holding-caption"><b>보유 종목 {holdings.length}</b><span>평가액 · 기간 수익률</span></div>
        <div className="holding-scroll">
          {holdings.map((item, index) => {
            const active = item === stock;
            const change = periodMoves.get(item.stockCd)?.change;
            return <button key={item.stockCd} ref={active ? activeRow : undefined}
              aria-current={active || undefined} onClick={() => selectCard('stocks:' + item.stockCd)}>
              <span className="holding-rank">{index + 1}</span>
              <span className="holding-name"><b>{item.name}</b><small>{item.stockCd} · {item.holdQty}주</small></span>
              <span className="holding-amount">{item.price == null ? '—' : fmt(item.value)}
                <small style={{color: change ? (change > 0 ? 'var(--up)' : 'var(--down)') : undefined}}>
                  {change == null ? '—' : pct(change)}
                </small>
              </span>
            </button>;
          })}
        </div>
      </section>}
      <div className="brief-content min-h-0 overflow-y-auto overscroll-contain" key={keyOf(current)}>
        <div aria-live="polite" className="brief-insight" data-move={focus.balance && focus.direction ? (focus.direction > 0 ? 'up' : 'down') : undefined}>
          {stock ? <StockHeading item={stock} index={current.index!} count={holdings.length}
            fmt={fmt} pct={pct} move={periodMoves.get(stock.stockCd)} price={stock.price == null ? '—' : fmt(convert(stock.price, stock.currency))} />
            : <>
              <p className="text-sm font-medium text-muted-foreground">{focus.title}</p>
              {focus.balance && <BalanceMotion key={start + end} {...focus.balance} fmt={fmt} />}
              <strong style={{color: focus.direction ? (focus.direction > 0 ? 'var(--up)' : 'var(--down)') : undefined}}>
                {focus.value}
              </strong>
              {focus.detail && <p className="text-sm">{focus.detail}</p>}
            </>}
          {showProfit(current.id) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2 text-sm">
              <span>기간 실현손익</span>
              <b style={{ color: realized ? (realized > 0 ? 'var(--up)' : 'var(--down)') : undefined }}>{realizedText}</b>
            </div>
          )}
        </div>
        {current.code && <CatalystList items={heldCatalysts.filter(c => c.ticker === current.code)}
          state={catalysts === undefined ? '호재·악재 조회 중…' : catalysts === null ? '호재·악재 조회 실패' : '저장된 호재·악재가 없습니다.'} />}
        {current.id === 'stockDetail' && detailCatalysts.length > 0 && <CatalystList items={detailCatalysts} state="" />}
        {current.code && articles?.some(a => a.ticker === current.code) !== false && <details open={desktop} className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-primary">
            {current.name} 뉴스 {articles ? articles.filter(a => a.ticker === current.code).length + '건' : articles === null ? '· 조회 실패' : '조회 중…'}
          </summary>
          <BriefingBody sections={[]} news={articles?.filter(a => a.ticker === current.code) ?? articles}
            retry={() => setRetry(n => n+1)} newsOnly />
        </details>}
      </div>
      <footer className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="text-xs text-muted-foreground">
          <p title={start + ' ~ ' + end}>{days === 1 ? start : start.slice(5) + ' ~ ' + end.slice(5)}</p>
          {failed ? '일부 자료 조회 실패' : !pending && articles !== undefined && catalysts !== undefined ? <SaveBriefing portfolioId={portfolioId} snapshot={{start, end, sections, news: articles}} /> :
            '자료 조회 중…'}
        </div>
        <div className="flex items-center gap-2 text-sm">
          {stock && holdings.length > 1 && <button className="holding-play" aria-pressed={playing}
            onClick={() => {
              if (!autoNext) selectCard('stocks:' + holdings[0].stockCd);
              setPlaying(!playing);
            }}>
            {playing ? <Pause size={18}/> : <Play size={18}/>}
            {playing ? '일시정지' : '자동 재생 · 8초'}
          </button>}
          {steps.length > 1 && <button aria-label="이전 카드" disabled={!position} onClick={() => go(position - 1)}
            className="rounded-lg border border-border p-2 disabled:opacity-30"><ChevronLeft size={16}/></button>}
          <button onClick={() => lastStep ? close() : go(position + 1)}
            aria-label={lastStep ? '완료' : '다음'}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground">
            {lastStep ? '완료' : <>{next.code ? next.name : next.label} <ChevronRight size={16}/></>}
          </button>
        </div>
      </footer>
    </aside>
  </dialog>;
}

function StockHeading({ item, index, count, fmt, pct, move, price }: {
  item: Props['rows'][number]; index: number; count: number;
  fmt: Props['fmt']; pct: (value: number) => string; price: string;
  move?: { change: number; impact: number };
}) {
  const color = move?.change ? (move.change > 0 ? 'var(--up)' : 'var(--down)') : undefined;
  return <>
    <h3>{item.name}</h3>
    <p>{index + 1}/{count} · {item.stockCd} · {item.holdQty}주 · 현재가 {price}</p>
    <dl className="holding-return">
      <div>
        <dt>기간 평가손익</dt>
        <dd style={{ color }}>{move ? (move.impact > 0 ? '+' : '') + fmt(move.impact) : '—'}</dd>
      </div>
      <div>
        <dt>기간 수익률</dt>
        <dd style={{ color }}>{move ? pct(move.change) : '—'}</dd>
      </div>
    </dl>
  </>;
}

function CatalystList({ items, state }: { items: Catalyst[]; state: string }) {
  const strength = ['', '낮음', '보통', '높음'];
  if (!items.length) return state ? <p className="mt-2 text-xs text-muted-foreground">{state}</p> : null;
  const groups = [['POSITIVE', '호재', 'var(--up)'], ['NEGATIVE', '악재', 'var(--down)']] as const;
  return <div aria-label="호재·악재" className="mt-2 space-y-2 border-t border-border pt-2 text-sm">
    {groups.map(([type, label, color]) => {
      const list = items.filter(c => c.type === type).sort((a, b) => b.impact - a.impact);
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
