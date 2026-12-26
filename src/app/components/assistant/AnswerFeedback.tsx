import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import api from "@/app/utils/apiClient";
import { conversationPath, type Vote } from "@/app/services/conversationService";

export function AnswerFeedback({ conversation, replyId, initial, disabled }: {
  conversation: string; replyId: string; initial?: Vote; disabled: boolean;
}) {
  const [vote, setVote] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function rate(choice: Vote) {
    const next = vote === choice ? "NONE" : choice;
    setBusy(true);
    setError(false);
    try {
      await api.post(conversationPath + "/" + conversation + "/feedback/" + replyId, null, { params: { vote: next } });
      setVote(next);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div className="flex items-center gap-1 text-xs text-muted-foreground">
    {([["UP", "도움이 됐어요", ThumbsUp], ["DOWN", "질문과 맞지 않아요", ThumbsDown]] as const).map(([key, label, Icon]) =>
      <button key={key} aria-label={label} title={label} disabled={disabled || busy} aria-pressed={vote === key}
        className="rounded-md p-2 hover:bg-accent aria-pressed:bg-accent aria-pressed:text-primary"
        onClick={() => rate(key)}><Icon size={15} /></button>)}
    {error ? <span role="alert">평가를 저장하지 못했어요.</span>
      : vote === "DOWN" ? <span role="status">검토 대상으로 저장했어요. 다시 질문하면 함께 검토할 수 있어요.</span>
      : vote === "UP" && <span role="status">평가를 저장했어요.</span>}
  </div>;
}
