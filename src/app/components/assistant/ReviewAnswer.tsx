import { Activity, ChartPie, Coins, History, Scale } from "lucide-react";
import "./reviewAnswer.css";

const formats = [
  { pattern: /^\d{4}-\d\d-\d\d (보유 종목 등락 추정|(상승|하락) 종목 합계)/, title: "보유 종목 등락", Icon: Activity },
  { pattern: /^(전체 |분석 가능 종목 )?누적 손익 추정 /, title: "투자 손익", Icon: Coins },
  { pattern: /^(QQQ|SPY) 평가액 /, title: "지수 투자 시뮬레이션", Icon: Scale },
  { pattern: /^매도 수량을 보유했다면 /, title: "매도 복기", Icon: History },
  { pattern: /^누적 매수금의 /, title: "매매 습관", Icon: ChartPie },
];
const amount = /(-?[₩$][\d,]+(?:\.\d+)?|-?\d+(?:\.\d+)?%)/;
const stock = /^(.+?)\s{2,}(-?[₩$][\d,.]+)$/;
const note = /^(현재 보유량|종가 부족|각 매수금|거래 금액 기준|Frankfurter|매매일과|일별 환율|지급일 미확인)/;
const numeric = (value: string) => Number(value.replace(/[₩$,%]/g, ""));

function highlighted(text: string) {
  const [label, value, ...rest] = text.split(amount);
  if (!value) return text;
  const signed = /손익|등락|종목 합계|차이|대비|수익률/.test(label);
  const n = numeric(value);
  return <>{label}<strong style={{ color: signed && n ? (n > 0 ? "var(--up)" : "var(--down)") : undefined }}>{value}</strong>{rest.join("")}</>;
}

export function reviewCard(lines: string[]) {
  const currency = /^\[(원화|달러) 종목\]$/.test(lines[0]) ? lines[0] : "";
  const [lead, ...body] = currency ? lines.slice(1) : lines;
  const format = formats.find(f => f.pattern.test(lead));
  if (!format) return null;
  const { title, Icon } = format;
  const [main, ...details] = lead.split(" · ");
  const max = Math.max(0, ...body.map(line => Math.abs(numeric(line.match(stock)?.[2] ?? "0"))));
  return <section className="review-card">
    <header>
      <div className="review-label"><Icon size={16} aria-hidden />{title} {currency}</div>
      <p className="review-lead">{highlighted(main)}</p>
      {details.map((detail, i) => <p key={i}>{highlighted(detail)}</p>)}
    </header>
    {body.map((line, i) => {
      if (note.test(line)) return <p className="review-note" key={i}>{line}</p>;
      const row = line.match(stock);
      if (row) {
        const value = numeric(row[2]);
        const color = value ? (value > 0 ? "var(--up)" : "var(--down)") : "var(--muted-foreground)";
        return <div className="review-stock" key={i}>
          <p><span>{row[1]}</span>{"  "}<strong style={{ color }}>{row[2]}</strong></p>
          <div aria-hidden><div style={{ background: color, width: (max ? Math.abs(value) / max * 100 : 0) + "%" }} /></div>
        </div>;
      }
      return <div className="review-detail" key={i}>
        {line.split(" · ").map((part, j) => <span key={j}>{highlighted(part)}</span>)}
      </div>;
    })}
  </section>;
}
