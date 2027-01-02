import { savedTradeTurn } from "./savedTradeTurn";
import type { Turn } from "@/app/services/conversationService";
import { domesticCode, tickerLabel } from "./stockLabel";
import { useMemo, useState } from "react";
import { BuyPreview } from "./MiniPortfolio";
import { Input } from "@/app/components/ui/form/input";
import { Label } from "@/app/components/ui/form/label";
import { AlertTriangle, Check, Loader2, Trash2 } from "lucide-react";
import type {
  PortfolioItemResponse,
  TradeConfirmItem,
  TradeConfirmResponse,
  TradeDraftItem,
  TradeDraftResponse,
} from "@/app/types";
import { confirmTradeDraft } from "@/app/services/tradeCaptureService";

/**
 * 입력칸 스타일.
 *
 * <p>Input 기본 배경(--input-background)은 카드보다 한 톤 어둡다. 같은 카드 안의
 * select 와 톤을 맞추려고 배경까지 직접 지정한다.
 */
const FIELD_CLASS =
  "bg-card border-border text-foreground placeholder:text-faint-foreground";

/** 대화 안에서 수정 가능한 행. 초안 응답을 편집 가능한 형태로 펼친 것. */
interface EditableRow {
  lineNo: number;
  rawName: string;
  stockCd: string;
  stockNm: string;
  transType: "BUY" | "SELL";
  transDt: string;
  qty: string;
  price: string;
  currency: string;
  issue: string | null;
  candidates: { stockCd: string; stockNm: string }[];
  include: boolean;
}

function toRow(item: TradeDraftItem): EditableRow {
  return {
    lineNo: item.lineNo,
    rawName: item.rawName,
    stockCd: item.stockCd ?? "",
    stockNm: item.stockNm ?? "",
    transType: item.transType === "SELL" ? "SELL" : "BUY",
    transDt: item.transDt ?? "",
    qty: item.qty != null ? String(item.qty) : "",
    price: item.price != null ? String(item.price) : "",
    currency: item.currency ?? "USD",
    issue: item.issue,
    candidates: item.candidates ?? [],
    // 확인이 필요한 줄도 기본 체크해 둔다 — 빠진 값을 채우면 바로 저장할 수 있다
    include: true,
  };
}

/** 저장 가능한 줄인지. 서버가 확정 시점에 다시 검증하지만 여기서 먼저 걸러 왕복을 줄인다. */
function isRowValid(row: EditableRow): boolean {
  return (
    row.stockCd.trim() !== "" &&
    row.transDt.trim() !== "" &&
    Number(row.qty) > 0 &&
    Number(row.price) > 0
  );
}

interface TradeDraftCardProps {
  draft: TradeDraftResponse;
  /** 저장이 끝나면 대화에 결과 메시지를 붙이기 위해 호출된다. */
  onSaved: (result: TradeConfirmResponse, bought: string[], turn?: Turn) => void;
  holdings: PortfolioItemResponse[];
}

export function TradeDraftCard({ draft, onSaved, holdings }: TradeDraftCardProps) {
  const [rows, setRows] = useState<EditableRow[]>(() => draft.items.map(toRow));
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateRow = (lineNo: number, patch: Partial<EditableRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.lineNo === lineNo ? { ...r, ...patch } : r)),
    );
  };

  const items = useMemo<TradeConfirmItem[]>(() => rows
      .filter((r) => r.include && isRowValid(r))
      .map((r) => ({
        lineNo: r.lineNo,
        stockCd: r.stockCd.trim().toUpperCase(),
        transType: r.transType,
        transDt: r.transDt,
        qty: Number(r.qty),
        price: Number(r.price),
        currency: r.currency || undefined,
      })), [rows]);
  const validCount = items.length;
  const incomplete = !!draft.positionDetails && rows.some(r => r.include && !isRowValid(r));


  const handleSave = async () => {
    if (items.length === 0) {
      setError("저장할 항목이 없습니다.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await confirmTradeDraft(draft.draftId, items);
      const result = res.data.data;
      const buys = new Set(items.filter(item => item.transType === "BUY").map(item => item.lineNo));
      const bought = result.results.filter(row => row.saved && buys.has(row.lineNo)).map(row => row.stockCd);
      const names = new Map(rows.map(r => [r.lineNo, r.stockNm || holdings.find(p => p.stockCd === r.stockCd)?.stockNmKo || r.rawName]));
      onSaved(result, [...new Set(bought)], savedTradeTurn(result, items, names));

      if (result.failedCount === 0) {
        setDone(true);
        return;
      }

      // 일부만 실패한 경우 — 실패한 줄만 남겨 고쳐서 다시 시도하게 한다
      const failed = new Map(
        result.results.filter((r) => !r.saved).map((r) => [r.lineNo, r.message]),
      );
      setRows((prev) =>
        prev
          .filter((r) => failed.has(r.lineNo))
          .map((r) => ({ ...r, issue: failed.get(r.lineNo) ?? r.issue })),
      );
    } catch {
      // apiClient 인터셉터가 토스트를 띄운다
    } finally {
      setSaving(false);
    }
  };

  if (draft.items.length === 0) {
    return null;
  }

  if (done) {
    // 상세 안내는 뒤따르는 어시스턴트 메시지가 하므로 여기서는 짧게 끝낸다
    return (
      <div className="flex items-center gap-1.5 text-xs text-success">
        <Check className="w-3.5 h-3.5 flex-shrink-0" />
        저장 완료
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3 sm:p-4 space-y-3">
      {draft.positionDetails && (
        <div className="space-y-2 text-sm">
          <p>캡처와 수량·평단을 대조하고 기록할 종목만 체크해 주세요. 매도 단가는 실제 체결가를 입력해 주세요.</p>
          <label className="block">공통 거래일
            <Input type="date" className={FIELD_CLASS} onChange={event => {
              const transDt = event.target.value;
              setRows(prev => prev.map(row => ({ ...row, transDt })));
            }} />
          </label>
          <p className="text-xs text-muted-foreground">모든 행에 적용됩니다. 날짜가 다른 종목은 아래에서 수정하세요.</p>
        </div>
      )}
      <div className="space-y-3">
        {rows.map((row) => {
          const valid = isRowValid(row);
          const resolvedName = row.stockNm || holdings.find(p => p.stockCd === row.stockCd)?.stockNmKo || row.rawName;
          const korean = domesticCode(row.stockCd) && resolvedName && !domesticCode(resolvedName);
          return (
            <div
              key={row.lineNo}
              className={`rounded-lg border p-3 space-y-3 ${
                row.include && !valid
                  ? "border-warning/40 bg-warning/5"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                  <input
                    type="checkbox"
                    checked={row.include}
                    onChange={(e) =>
                      updateRow(row.lineNo, { include: e.target.checked })
                    }
                    className="accent-indigo-500 flex-shrink-0"
                  />
                  <span className="text-faint-foreground flex-shrink-0">읽은 내용:</span>
                  <span className="font-medium truncate">{korean ? resolvedName : row.rawName}</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) => prev.filter((r) => r.lineNo !== row.lineNo))
                  }
                  className="p-1 text-faint-foreground hover:text-destructive flex-shrink-0"
                  aria-label="이 항목 빼기"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {draft.positionDetails && <p className="text-sm break-words">{draft.positionDetails[row.lineNo]}</p>}
              {row.issue && (!draft.positionDetails || !valid || row.issue !== draft.items.find(item => item.lineNo === row.lineNo)?.issue) && (
                <p className="flex items-start gap-1.5 text-xs text-warning">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  {row.issue}
                </p>
              )}

              {row.candidates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {row.candidates.map((c) => (
                    <button
                      key={c.stockCd}
                      type="button"
                      onClick={() =>
                        updateRow(row.lineNo, {
                          stockCd: c.stockCd,
                          stockNm: c.stockNm,
                          issue: null,
                        })
                      }
                      className={`px-2 py-1 rounded-md text-xs border transition-colors ${
                        row.stockCd === c.stockCd
                          ? "bg-accent border-primary/40 text-primary"
                          : "bg-card border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {domesticCode(c.stockCd) ? tickerLabel(c) : c.stockNm + " (" + c.stockCd + ")"}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <div className="col-span-2">
                  {korean ? <>
                    <Label className="text-xs text-faint-foreground">종목명</Label>
                    <div className="flex items-center justify-between gap-2 min-h-9 text-sm">
                      <strong>{resolvedName}</strong>
                      <button hidden={draft.positionSync} type="button" className="text-xs text-primary" onClick={() =>
                        updateRow(row.lineNo, { stockCd: "", stockNm: "", rawName: "" })}>변경</button>
                    </div>
                  </> : <>
                  <Label className="text-xs text-faint-foreground">종목코드</Label>
                  <Input
                    readOnly={draft.positionSync}
                    value={row.stockCd}
                    onChange={(e) =>
                      updateRow(row.lineNo, {
                        stockCd: e.target.value.toUpperCase(), stockNm: "", rawName: "",
                      })
                    }
                    placeholder="종목코드"
                    className={FIELD_CLASS}
                  />
                  {row.stockNm && (
                    <p className="mt-1 text-xs text-faint-foreground truncate">
                      {row.stockNm}
                    </p>
                  )}
                  </>}
                </div>
                <div>
                  <Label className="text-xs text-faint-foreground">유형</Label>
                  <select
                    disabled={draft.positionSync}
                    value={row.transType}
                    onChange={(e) =>
                      updateRow(row.lineNo, {
                        transType: e.target.value as "BUY" | "SELL",
                      })
                    }
                    className="w-full h-9 rounded-md bg-card border border-border text-sm px-2 text-foreground"
                  >
                    <option value="BUY">매수</option>
                    <option value="SELL">매도</option>
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-faint-foreground">날짜</Label>
                  <Input
                    type="date"
                    value={row.transDt}
                    onChange={(e) =>
                      updateRow(row.lineNo, { transDt: e.target.value })
                    }
                    className={FIELD_CLASS}
                  />
                </div>
                <div>
                  <Label className="text-xs text-faint-foreground">수량</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    readOnly={draft.positionSync}
                    value={row.qty}
                    onChange={(e) => updateRow(row.lineNo, { qty: e.target.value })}
                    className={FIELD_CLASS}
                  />
                </div>
                <div>
                  <Label className="text-xs text-faint-foreground">{draft.positionSync && row.transType === "BUY" ? "추정 단가" : "단가"}</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    readOnly={draft.positionSync && row.transType === "BUY"}
                    value={row.price}
                    onChange={(e) =>
                      updateRow(row.lineNo, { price: e.target.value })
                    }
                    className={FIELD_CLASS}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <BuyPreview holdings={holdings} buys={items} names={new Map(rows.map(r => [r.stockCd, r.stockNm || r.rawName]))} />
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center justify-end gap-3">
        <span className="text-xs text-faint-foreground">{incomplete ? "선택한 항목의 날짜와 단가를 확인하세요" : validCount + "건 저장 가능"}</span>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || incomplete || validCount === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-primary hover:bg-primary-strong disabled:opacity-50 text-primary-foreground rounded-lg text-sm font-medium transition-colors"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          {saving ? "저장 중..." : "저장"}
        </button>
      </div>
    </div>
  );
}
