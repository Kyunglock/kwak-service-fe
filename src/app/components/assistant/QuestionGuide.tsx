import { ArrowUpRight, CalendarDays, ChartNoAxesCombined, Newspaper } from "lucide-react";
import type { PortfolioItemResponse } from "@/app/types";

const icons = [Newspaper, ChartNoAxesCombined, CalendarDays];

export function QuestionGuide({ question, scope, holdings, onPick }: {
  question: string;
  scope?: string;
  holdings: PortfolioItemResponse[];
  onPick?: (text: string) => void;
}) {
  const prediction = /오를까|내릴까|떨어질까|주가.*예측|예상\s*주가/.test(question);
  const words = question.toUpperCase().match(/[A-Z0-9.-]+/g) ?? [];
  const named = holdings.find(s => words.some(word => word === s.stockCd) ||
    (s.stockNmKo && question.includes(s.stockNmKo)));
  const subject = named?.stockNmKo || named?.stockCd ||
    (prediction && question.match(/^([가-힣A-Za-z0-9.]+)\s+내일\s*(?:오를까|내릴까|떨어질까)/)?.[1]) || scope;
  const title = prediction
    ? (/내일/.test(question) ? "내일 주가는 예측하기 어려워요." : "앞으로의 주가는 예측하기 어려워요.")
    : "이 질문에는 아직 답하기 어려워요.";
  const questions = subject
    ? [`${subject} 최근 뉴스 알려줘`, `${subject} 올해 수익률은?`, `${subject} 올해 최고가는?`]
    : ["오늘 미장 어땠어?", "내 포트폴리오 요약", "올해 받은 배당금은 얼마야?"];

  return <div className="max-w-md space-y-3 [word-break:keep-all]">
    <div>
      <p className="text-base font-semibold leading-6 text-foreground">{title}</p>
      {onPick && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {subject ? "최근 소식과 주가 흐름은 확인할 수 있어요." : "시장 소식이나 내 투자에 대해 물어보세요."}
      </p>}
    </div>
    {onPick && <div role="group" aria-label="이어서 물어볼 질문" className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
      {questions.map((text, i) => {
        const Icon = icons[i];
        return <button key={text} type="button" onClick={() => onPick(text)}
          className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm text-foreground hover:bg-accent focus-visible:bg-accent">
          <Icon aria-hidden size={17} className="shrink-0 text-primary" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
          <ArrowUpRight aria-hidden size={16} className="ml-auto shrink-0 text-muted-foreground" />
        </button>;
      })}
    </div>}
  </div>;
}
