import { appendTurn } from "@/app/services/conversationService";
import { showAlert } from "@/app/utils/alertEvent";
import { useState } from "react";
import { ArrowUp, Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/components/ui/overlay/dialog";
import { PurchaseCatalysts } from "../assistant/PurchaseCatalysts";
import { TradeDraftCard } from "@/app/components/assistant/TradeDraftCard";
import { captureTradeText } from "@/app/services/tradeCaptureService";
import type { PortfolioItemResponse, TradeDraftResponse } from "@/app/types";

interface Props {
  portfolioId: number;
  portfolioName?: string;
  holdings: PortfolioItemResponse[];
  onClose: () => void;
  onManual: () => void;
  onSaved: () => void;
}

export function TradeAssistantDialog({ portfolioId, portfolioName, holdings, onClose, onManual, onSaved }: Props) {
  const [conversationId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [bought, setBought] = useState<string[]>([]);
  const [draft, setDraft] = useState<TradeDraftResponse>();

  async function analyze() {
    if (!text.trim() || pending) return;
    setPending(true);
    setNotice("");
    try {
      const { data: { data } } = await captureTradeText(portfolioId, text.trim());
      if (data.items.length) setDraft(data);
      setNotice(data.notice);
    } catch {
      setNotice("매매 내역을 확인하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className={`max-h-[85dvh] overflow-y-auto grid-cols-1 p-5 ${draft ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 pr-6">
            <Sparkles size={18} className="text-primary" /> AI 어시스턴트
          </DialogTitle>
          <DialogDescription className="break-words">
            {portfolioName && portfolioName + " · "}매수/매도 기록
          </DialogDescription>
        </DialogHeader>
        {draft ? (
          <>
            {notice && <p className="text-sm break-words">{notice}</p>}
            {bought.length > 0 && <PurchaseCatalysts portfolioId={portfolioId} codes={bought} />}
            <TradeDraftCard draft={draft} holdings={holdings} onSaved={(result, codes, turn) => {
              if (turn) {
                void appendTurn(conversationId, { ...turn, portfolioId })
                  .then(() => window.dispatchEvent(new Event("assistant-history-updated")))
                  .catch(() => showAlert("매매는 저장됐지만 대화 기록을 저장하지 못했어요.", "warning"));
              }
              if (result.savedCount) onSaved();
              if (codes.length) setBought(prev => [...new Set([...prev, ...codes])]);
              if (!result.failedCount && !codes.length && !bought.length) onClose();
              else if (!result.failedCount) setNotice("");
              else setNotice("저장하지 못한 항목을 수정한 뒤 다시 저장해 주세요.");
            }} />
          </>
        ) : (
          <>
            <label htmlFor="trade-message" className="text-sm">어떤 거래를 기록할까요?</label>
            <div className="relative rounded-xl border focus-within:border-primary">
              <textarea id="trade-message" rows={3} autoFocus readOnly={pending}
                className="block w-full resize-none bg-transparent p-3 pr-12 text-sm outline-none"
                placeholder="예) 삼성전자 10주 7만원에 매수"
                value={text} onChange={event => setText(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void analyze();
                  }
                }} />
              <button type="button" aria-label="매매 내역 분석" disabled={pending || !text.trim()}
                onClick={analyze} className="absolute bottom-2 right-2 rounded-full bg-primary p-2 text-primary-foreground disabled:opacity-40">
                {pending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={16} />}
              </button>
            </div>
            <p role="status" className="text-xs text-muted-foreground">
              {pending ? "거래 내용을 확인하고 있어요…" : notice || "분석한 내용을 확인한 뒤 저장할 수 있어요."}
            </p>
            <button type="button" onClick={onManual} className="justify-self-start text-sm text-primary hover:underline">
              직접 입력하기
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
