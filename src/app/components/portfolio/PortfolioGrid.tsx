import { getPortfolioLayout, savePortfolioLayout, type PortfolioLayout } from '@/app/services/portfolioService';
import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';
import { PortfolioActions } from "./PortfolioActions";
import { Check, GripHorizontal, Plus, RotateCcw } from 'lucide-react';
import 'react-grid-layout/css/styles.css';
import './portfolioGrid.css';

const labels = ['자산 요약', '자산 추이', '섹터별 비중', '보유 종목', '매매 내역', '배당금', '월별 배당 내역',
  '종목별 비중', '통화별 비중', '종목 상세'];
const originalIds = ['summary', 'trend', 'allocation', 'stocks', 'history'];
const ids = [...originalIds, 'dividends', 'monthlyDividends', 'stockAllocation', 'currencyAllocation', 'stockDetail'];

function defaults(cols: number): CardLayout[] {
  const wide = cols === 12;
  const summary = wide ? 4 : cols === 6 ? 6 : 10;
  const donuts = summary + 10;
  const holdings = donuts + (wide ? 10 : 30);
  const history = holdings + (wide ? 16 : 30);
  const income = history + 14;
  const third = wide ? 4 : cols;
  const sizes = [
    [0, 0, cols, summary],
    [0, summary, cols, 10],
    [0, donuts, third, 10],
    [0, holdings, wide ? 8 : cols, 16],
    [0, history, cols, 14],
    [0, income, third, 13],
    [wide ? 4 : 0, wide ? income : income + 13, wide ? 8 : cols, 13],
    [wide ? 4 : 0, wide ? donuts : donuts + 10, third, 10],
    [wide ? 8 : 0, wide ? donuts : donuts + 20, third, 10],
    [wide ? 8 : 0, wide ? holdings : holdings + 16, third, wide ? 16 : 14],
  ];
  return sizes.map(([x, y, w, h], i) => ({
    i: ids[i], x, y, w, h, hidden: ids[i] === 'dividends' || ids[i] === 'monthlyDividends',
    minW: cols === 2 ? 1 : 3, minH: i === 0 ? 3 : 6,
  }));
}

type CardLayout = Layout & { hidden?: boolean };

function pack(cols: number, layout: CardLayout[]): PortfolioLayout {
  return { cols, cards: layout.map(({ i, x, y, w, h, hidden = false }) => ({ i, x, y, w, h, hidden })) };
}

function adapt(saved: PortfolioLayout, cols: number): CardLayout[] {
  const base = defaults(cols);
  // Keep existing positions. New cards inherit visibility from the former tab group.
  const old = new Map(saved.cards.map(card => [card.i, card]));
  let nextY = Math.max(0, ...saved.cards.filter(c => !c.hidden).map(c => c.y + c.h));
  const cards = defaults(saved.cols).map(spec => {
    const existing = old.get(spec.i);
    if (existing) return { ...spec, ...existing };
    if (spec.hidden) return spec;
    const parent = spec.i === 'stockDetail' ? 'history' : 'allocation';
    const card = { ...spec, x: 0, y: nextY, hidden: !!old.get(parent)?.hidden };
    nextY += card.h;
    return card;
  });
  if (saved.cols === cols) return cards;
  let bottom = 0;
  return cards.sort((a, b) => a.y - b.y || a.x - b.x).map(card => {
    const spec = base.find(c => c.i === card.i)!;
    const w = cols === 2 ? cols : Math.min(cols, Math.max(spec.minW!, Math.round(card.w * cols / saved.cols)));
    const x = Math.min(cols - w, Math.round(card.x * cols / saved.cols));
    const h = card.i === 'summary' ? Math.max(card.h, spec.h) : card.h;
    const y = cols === 2 ? bottom : card.y;
    bottom = y + h;
    return { ...spec, x, y, w, h, hidden: card.hidden };
  });
}

function legacy(id: number, cols: number) {
  for (const size of new Set([cols, 12, 6, 2])) {
    try {
      const rows = JSON.parse(localStorage.getItem('portfolio-layout:v1:' + id + ':' + size) || 'null');
      if (Array.isArray(rows) && rows.length === originalIds.length && originalIds.every(i => rows.some(c => c.i === i))) {
        return pack(size, rows);
      }
    } catch { /* Storage may be unavailable. */ }
  }
  return null;
}

type PortfolioGridProps = { children: ReactNode; renderBriefing: (cards: {id:string; label:string}[]) => ReactNode; portfolioId: number; onAddClick: () => void };
type GridProps = PortfolioGridProps & { width: number; cols: number };

function Cards({ children, width, cols, portfolioId, onAddClick, renderBriefing }: GridProps) {
  const [layout, setLayout] = useState<CardLayout[]>(() => defaults(cols));
  const [draft, setDraft] = useState<CardLayout[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'loadError' | 'saveError'>('loading');
  const [retry, setRetry] = useState(0);
  const layoutOwner = useRef(0);
  const editing = draft !== null;
  const saving = status === 'saving';
  const visible = (draft ?? layout).filter(card => !card.hidden);
  const shown = new Set(visible.map(card => card.i));

  function updatePositions(next: Layout[]) {
    setDraft(current => current?.map(card => next.find(item => item.i === card.i) ?? card) ?? null);
  }

  useLayoutEffect(() => {
    // 계좌가 바뀌어도 차트는 유지하고 이전 계좌의 편집과 저장 응답만 분리한다.
    layoutOwner.current++;
    setDraft(null);
    let active = true;
    async function load() {
      setStatus('loading');
      let saved = await getPortfolioLayout(portfolioId);
      if (!active) return;
      if (!saved) {
        const previous = legacy(portfolioId, cols);
        if (previous) saved = await savePortfolioLayout(portfolioId, previous, true);
      }
      if (!active) return;
      setLayout(saved ? adapt(saved, cols) : defaults(cols));
      setStatus('ready');
    }
    load().catch(() => {
      if (active) {
        setLayout(defaults(cols));
        setStatus('loadError');
      }
    });
    return () => { active = false; };
  }, [portfolioId, cols, retry]);

  async function save() {
    if (!draft || saving) return;
    const owner = layoutOwner.current;
    setStatus('saving');
    try {
      const saved = await savePortfolioLayout(portfolioId, pack(cols, draft));
      if (owner !== layoutOwner.current) return;
      setLayout(adapt(saved, cols));
      setDraft(null);
      setStatus('ready');
    } catch {
      if (owner === layoutOwner.current) setStatus('saveError');
    }
  }

  return <div className="holdings" data-editing={editing}>
    <div className="mb-2.5">
      <PortfolioActions
        briefing={!editing && status === 'ready' && renderBriefing(visible
          .sort((a,b) => a.y - b.y || a.x - b.x)
          .map(card => ({id: card.i, label: labels[ids.indexOf(card.i)]})))}
        onAddClick={onAddClick} editDisabled={status !== "ready"}
        onEdit={editing ? undefined : () => setDraft(layout)} />
    </div>
    {editing && <div className="portfolio-tools">
        <span>상단을 끌어 이동 · 오른쪽 아래로 크기 조절</span>
        <button disabled={saving} onClick={() => setDraft(defaults(cols))}><RotateCcw size={14} />기본 배치</button>
        <button disabled={saving} onClick={() => { setDraft(null); setStatus("ready"); }}>취소</button>
        <button className="apply-layout" disabled={saving} onClick={save}>{saving ? "저장 중…" : "배치 저장"}</button>
    </div>}
    {draft && <div className="portfolio-tools card-picker" role="group" aria-label="카드 표시 설정">
      <strong>표시할 카드</strong>
      {ids.map((id, index) => (
        <button key={id} disabled={saving} aria-pressed={shown.has(id)}
          aria-label={labels[index] + (shown.has(id) ? ' 숨기기' : ' 추가')}
          onClick={() => setDraft(draft.map(card => card.i === id ? { ...card, hidden: !card.hidden } : card))}>
          {shown.has(id) ? <Check size={15} /> : <Plus size={15} />}{labels[index]}
        </button>
      ))}
    </div>}
    {!visible.length && <p className="desk-panel text-center text-sm text-muted-foreground">
      {editing ? '위에서 추가할 카드를 선택하세요.' : '모든 카드가 숨겨져 있습니다. 배치 편집에서 카드를 추가하세요.'}
    </p>}
    {status === 'loadError' && <p role="alert">계정 배치를 불러오지 못했습니다. <button onClick={() => setRetry(n => n + 1)}>다시 시도</button></p>}
    {status === 'saveError' && <p role="alert">저장하지 못했습니다. 배치 저장을 다시 눌러 주세요.</p>}
    {width > 0 && <GridLayout width={width} cols={cols} rowHeight={20} margin={[12, 12]}
      containerPadding={[0, 0]} layout={visible}
      isDraggable={editing && !saving} isResizable={editing && !saving} draggableHandle=".card-grip"
      onDragStop={updatePositions} onResizeStop={updatePositions}>
      {Children.toArray(children).map((child, i) => shown.has(ids[i]) && (
        <div key={ids[i]} data-card={ids[i]} className="portfolio-slot">
          {editing && <div className="card-grip"><GripHorizontal size={16} />{labels[i]}</div>}
          {child}
        </div>
      ))}
    </GridLayout>}
  </div>;
}

export function PortfolioGrid({ children, portfolioId, onAddClick, renderBriefing }: PortfolioGridProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const cols = width >= 1000 ? 12 : width >= 610 ? 6 : 2;
  useLayoutEffect(() => {
    // 전환 직후 첫 페인트에도 카드가 보이도록 ResizeObserver 통지 전에 측정한다.
    setWidth(ref.current!.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width) setWidth(width);
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref}>{width > 0 && <Cards renderBriefing={renderBriefing} onAddClick={onAddClick} width={width} key={cols} cols={cols} portfolioId={portfolioId}>{children}</Cards>}</div>;
}
