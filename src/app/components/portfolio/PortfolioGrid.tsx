import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';
import { GripHorizontal, PanelsTopLeft, RotateCcw } from 'lucide-react';
import 'react-grid-layout/css/styles.css';
import './portfolioGrid.css';

const labels = ['자산 요약', '자산 추이', '자산 구성', '보유 종목', '매매 내역'];
const ids = ['summary', 'trend', 'allocation', 'stocks', 'history'];

function defaults(cols: number): Layout[] {
  const wide = cols === 12;
  const summary = wide ? 4 : cols === 6 ? 6 : 10;
  const split = wide ? 8 : cols;
  const bottom = summary + (wide ? 10 : 20);
  const sizes = [
    [0, 0, cols, summary],
    [0, summary, split, 10],
    [wide ? split : 0, wide ? summary : summary + 10, wide ? 4 : cols, 10],
    [0, bottom, split, 16],
    [wide ? split : 0, wide ? bottom : bottom + 16, wide ? 4 : cols, 16],
  ];
  return sizes.map(([x, y, w, h], i) => ({
    i: ids[i], x, y, w, h, minW: cols === 2 ? 1 : 3, minH: i === 0 ? 3 : 6,
  }));
}

function readLayout(key: string, cols: number) {
  const base = defaults(cols);
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null');
    if (!Array.isArray(data)) return base;
    return base.map(card => {
      const saved = data.find(entry => entry.i === card.i);
      if (!saved) return card;
      const { x, y, w, h } = saved;
      if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 ||
          w < card.minW! || h < card.minH! || x + w > cols) return card;
      return { ...card, x, y, w, h };
    });
  } catch {
    return base;
  }
}

type GridProps = { children: ReactNode; width: number; cols: number; storageKey: string };

function Cards({ children, width, cols, storageKey }: GridProps) {
  const [layout, setLayout] = useState(() => readLayout(storageKey, cols));
  const [draft, setDraft] = useState<Layout[] | null>(null);
  const [error, setError] = useState(false);
  const editing = draft !== null;
  function save() {
    if (!draft) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      setError(false);
    } catch {
      setError(true);
    }
    setLayout(draft);
    setDraft(null);
  }

  return <div className="holdings" data-editing={editing}>
    <div className="portfolio-tools">
      {editing ? <>
        <span>상단을 끌어 이동 · 오른쪽 아래로 크기 조절</span>
        <button onClick={() => setDraft(defaults(cols))}><RotateCcw size={14} />기본 배치</button>
        <button onClick={() => setDraft(null)}>취소</button>
        <button className="apply-layout" onClick={save}>배치 저장</button>
      </> : <button onClick={() => setDraft(layout)}><PanelsTopLeft size={15} />배치 편집</button>}
    </div>
    {error && <p role="alert">브라우저 저장소를 사용할 수 없어 현재 화면에만 적용했습니다.</p>}
    {width > 0 && <GridLayout width={width} cols={cols} rowHeight={20} margin={[12, 12]}
      containerPadding={[0, 0]} layout={draft ?? layout}
      isDraggable={editing} isResizable={editing} draggableHandle=".card-grip"
      onDragStop={next => setDraft(next)} onResizeStop={next => setDraft(next)}>
      {Children.toArray(children).map((child, i) => (
        <div key={ids[i]} data-card={ids[i]} className="portfolio-slot">
          {editing && <div className="card-grip"><GripHorizontal size={16} />{labels[i]}</div>}
          {child}
        </div>
      ))}
    </GridLayout>}
  </div>;
}

export function PortfolioGrid({ children, portfolioId }: { children: ReactNode; portfolioId: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const cols = width >= 1000 ? 12 : width >= 610 ? 6 : 2;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width) setWidth(width);
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const key = 'portfolio-layout:v1:' + portfolioId + ':' + cols;
  return <div ref={ref}>{width > 0 && <Cards width={width} key={key} cols={cols} storageKey={key}>{children}</Cards>}</div>;
}
