import { Newspaper } from "lucide-react";
import { reviewCard } from "./ReviewAnswer";
const changeRow = /^(.+?)\s{2}([+-]?\d+\.\d+%)\s{2}\((\d{4}-\d\d-\d\d → \d{4}-\d\d-\d\d)\)$/;

export function AnswerText({ text, news }: { text: string; news?: boolean }) {
  const blocks = text.trim().split(/\r?\n(?:[ \t]*\r?\n)+/);
  return (
    <div className="ai-answer max-w-[42rem] space-y-5 text-[15px] leading-[1.8] text-foreground tabular-nums [overflow-wrap:anywhere] [word-break:keep-all] md:text-base">
      {blocks.map((block, i) => {
        const lines = block.split(/\r?\n/);
        const card = reviewCard(lines);
        if (card) return <div key={i}>{card}</div>;
        const isNews = news || block.startsWith("최근 보유 종목 뉴스 ·");
        const rows = lines.map(line => line.match(changeRow));
        const dates = rows[0]?.[3];
        const shared = dates && rows.every(row => !row || row[3] === dates);
        return <div key={i} className={isNews ? "answer-news" : "space-y-1.5"}>
          {isNews && !i && <div className="review-label"><Newspaper size={16} aria-hidden />종목 뉴스</div>}
          {shared && <p className="text-sm text-muted-foreground">{dates}</p>}
          {lines.map((line, j) => {
            const row = rows[j];
            if (row) {
              const [, name, change, period] = row;
              const value = parseFloat(change);
              return <div key={j} className="flex items-baseline justify-between gap-3 border-b border-border pb-1.5">
                <div className="min-w-0 font-medium">{name}
                  {!shared && <div className="text-sm font-normal text-muted-foreground">{period}</div>}
                </div>
                <strong className="shrink-0 font-semibold" style={{ color: value ? (value > 0 ? 'var(--up)' : 'var(--down)') : undefined }}>{change}</strong>
              </div>;
            }
            if (/^(현재 보유 수량과 종가 기준|종가 부족으로 제외)/.test(line)) {
              return <p key={j} className="text-sm leading-relaxed text-muted-foreground">{line}</p>;
            }
            const title = !j && line.length <= 52 && (lines.length > 1 || (!i && blocks.length > 1)) && !/[.?!。]$/.test(line);
            return <p key={j} className={title
              ? "pb-1 text-[17px] font-semibold leading-snug md:text-lg"
              : "whitespace-pre-wrap"}>{line}</p>;
          })}
        </div>;
      })}
    </div>
  );
}
