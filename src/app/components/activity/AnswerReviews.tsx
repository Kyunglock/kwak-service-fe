import { useCallback, useEffect, useState } from "react";
import api from "@/app/utils/apiClient";
import { conversationPath } from "@/app/services/conversationService";

const endpoint = conversationPath + "/reviews";
const labels = {
  PENDING: "검토 대기", PORTFOLIO_OVERVIEW: "보유 종목 종합 분석",
  HOLDINGS_NEWS: "보유 종목 하루 뉴스", MARKET_BRIEFING: "미국 시장 브리핑", STOCK_NEWS: "종목 기간 뉴스", DAY_NEWS: "종목 하루 뉴스",
  PERIOD_RETURN: "기간 수익률", DIVIDEND_SUMMARY: "배당 정보", PERIOD_HIGH_LOW: "기간 최고·최저가",
  MAX_DROP_DAY: "최대 하락일", MAX_GAIN_DAY: "최대 상승일", IGNORE: "학습 제외",
};
type Decision = keyof typeof labels;
type Review = {
  id: number; question: string; answer: string; failed: boolean; intent?: string;
  nextQuestion?: string; nextIntent?: string; decision?: Decision; vote?: string; timestamp: number;
};

export default function AnswerReviews() {
  const [rows, setRows] = useState<Review[]>([]);
  const [more, setMore] = useState(false);
  const [pending, setPending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async (before = 0) => {
    setBusy(true);
    setMessage("");
    try {
      const { data } = await api.get<{ data: Review[] }>(endpoint, { params: { before } });
      setRows(old => before ? [...old, ...data.data] : data.data);
      setMore(data.data.length === 50);
    } catch { setMessage("검토 목록을 불러오지 못했습니다."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function save(id: number, decision: Decision) {
    setBusy(true);
    try {
      await api.post(endpoint + "/" + id, null, { params: { decision } });
      setRows(old => old.map(r => r.id === id ? { ...r, decision } : r));
      setMessage(labels[decision] + " 상태로 저장했습니다.");
    } catch { setMessage("저장하지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  const visible = rows.filter(r => !pending || !r.decision || r.decision === "PENDING");
  return <section className="mx-auto max-w-3xl space-y-4 p-5 text-sm">
    <h1 className="text-xl font-bold">답변 검토</h1>
    <p className="text-muted-foreground">실패하거나 평가받은 답변입니다. 다음 질문은 정정 예시인지 확인해 주세요. 승인한 분류는 해당 사용자가 어시스턴트를 다시 열 때부터 유사한 표현에 적용됩니다.</p>
    <div className="flex justify-between">
      <label><input type="checkbox" checked={pending} onChange={e => setPending(e.target.checked)} /> 검토 대기만 보기</label>
      <button disabled={busy} onClick={() => load()}>새로고침</button>
    </div>
    <p role="status">{busy ? "처리 중…" : message}</p>
    {!busy && !visible.length && <p>불러온 항목 중 검토할 답변이 없습니다.</p>}
    {visible.map(row => <article key={row.id} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{new Date(row.timestamp).toLocaleString("ko-KR")} · {row.intent || "미분류"}
        {row.failed && " · 응답 실패 또는 재질문"} {row.vote === "UP" ? " · 도움 됨" : row.vote === "DOWN" ? " · 불만족" : ""}</div>
      <h2 className="break-words font-semibold">{row.question}</h2>
      <p className="whitespace-pre-wrap break-words text-muted-foreground">{row.answer}</p>
      {row.nextQuestion && <div className="rounded-md bg-muted p-3">다음 질문 · {row.nextIntent || "미분류"}<p className="break-words">{row.nextQuestion}</p></div>}
      <form className="flex flex-wrap gap-2" onSubmit={e => {
        e.preventDefault();
        void save(row.id, new FormData(e.currentTarget).get("decision") as Decision);
      }}>
        <select key={row.decision} name="decision" aria-label="올바른 분류" className="rounded border bg-background p-2" defaultValue={row.decision || "PENDING"}>
          {Object.entries(labels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
        <button className="rounded bg-primary px-4 py-2 text-primary-foreground" disabled={busy}>저장</button>
      </form>
    </article>)}
    {more && <button disabled={busy} onClick={() => load(rows[rows.length - 1]?.id)}>이전 답변 더 보기</button>}
  </section>;
}
