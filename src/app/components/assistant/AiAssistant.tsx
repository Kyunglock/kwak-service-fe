import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ExternalLink, ImagePlus, Loader2, TriangleAlert, X } from "lucide-react";
import type {
  MarketQuestionFollowUp,
  MarketQuestionSource,
  PortfolioResponse,
  PortfolioItemResponse,
  TradeConfirmResponse,
  TradeDraftResponse,
} from "@/app/types";
import { getPortfoliosByUser, getPortfolioDetail } from "@/app/services/portfolioService";
import { captureTradeImage, captureTradeText } from "@/app/services/tradeCaptureService";
import { askMarketQuestion } from "@/app/services/marketQuestionService";
import { SUPPORTED_QUESTIONS_GUIDE, isHoldingsNewsQuestion, isMarketBriefingQuestion, mentionsAlphabet, looksLikeQuestion, routeInput } from "./questionIntent";
import { TradeDraftCard } from "./TradeDraftCard";
import { MiniPortfolio } from "./MiniPortfolio";
import { ConversationHistory } from "./ConversationHistory";
import { appendTurn, type Turn } from "@/app/services/conversationService";
import type { StockPrice } from "@/app/types";

/** 서버 상한(4MB)과 맞춘다 — 올리기 전에 걸러 왕복을 줄인다. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];

import { AnalysisPanel } from "./AnalysisPanel";
const EXAMPLES = ["보유 종목 하루 뉴스", "배당 분석해줘", "투자 성향을 점검해 줘", "리밸런싱 제안해줘"];

type Message =
  | { id: string; role: "user"; text: string; imageUrl?: string }
  | {
      id: string;
      role: "assistant";
      kind: "text";
      text: string;
      tone?: "error";
      analysis?: string;
      sources?: MarketQuestionSource[];
    }
  | {
      id: string;
      role: "assistant";
      kind: "draft";
      text: string;
      draft: TradeDraftResponse;
    };

/** 되묻는 칸별 입력 안내 */
const FOLLOW_UP_HINTS: Record<MarketQuestionFollowUp["awaiting"], { label: string; placeholder: string }> = {
  DATE: { label: "날짜를 알려주세요", placeholder: "예: 어제, 12월 15일, 지난 금요일" },
  STOCK: { label: "종목을 알려주세요", placeholder: "예: 애플, AAPL, 삼성전자" },
  PERIOD: { label: "기간을 알려주세요", placeholder: "예: 올해, 최근 3개월, 작년" },
};

let messageSeq = 0;
const nextId = () => `m${++messageSeq}`;

export function AiAssistant({ stockPrices }: { stockPrices?: Record<string, StockPrice> }) {
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([]);
  const [portfolioId, setPortfolioId] = useState<number>(0);
  const [portfolioLoaded, setPortfolioLoaded] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState("");
  const [writing, setWriting] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const writes = useRef(Promise.resolve());
  const [input, setInput] = useState("");
  // 되물은 질문의 문맥. 다음 입력 한 번에만 쓰고 바로 잊는다
  const [followUp, setFollowUp] = useState<MarketQuestionFollowUp | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const [showResults, setShowResults] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = shellRef.current;
    if (!viewport || !shell) return;
    const resize = () => {
      if (viewport.scale !== 1) return;
      shell.style.setProperty("--visible-height", viewport.height + "px");
    };
    resize();
    viewport.addEventListener("resize", resize);
    return () => viewport.removeEventListener("resize", resize);
  }, []);
  // 미리보기용 objectURL 은 컴포넌트가 사라질 때 함께 해제한다
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    getPortfoliosByUser()
      .then((res) => {
        const list: PortfolioResponse[] = res.data.data ?? [];
        setPortfolios(list);
        setPortfolioId(list[0]?.portfolioId ?? 0);
      })
      .catch(() => {
        // apiClient 인터셉터에서 처리됨
      })
      .finally(() => setPortfolioLoaded(true));
  }, []);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    const chat = chatRef.current;
    if (chat && chat.clientHeight) chat.scrollTop = chat.scrollHeight;
  }, [messages, pending, showResults]);

  const push = useCallback((message: Message) => {
    setMessages((prev) => [...prev, message]);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setInputError(null);
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setInputError("png, jpg, webp, gif 이미지만 올릴 수 있어요.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setInputError("이미지는 4MB 이하만 올릴 수 있어요.");
      e.target.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    setImageFile(file);
    setImagePreview(url);
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const [stocks, setStocks] = useState<PortfolioItemResponse[]>([]);
  const [stockStatus, setStockStatus] = useState<"loading" | "ready" | "error">("loading");
  const holdings = stocks.filter((stock) => stock.holdQty > 0);
  const [scope, setScope] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!portfolioId) return;
    let valid = true;
    setStockStatus("loading");
    getPortfolioDetail(portfolioId)
      .then((r) => {
        if (!valid) return;
        setStocks(r.data.data.positions ?? []);
        setStockStatus("ready");
      })
      .catch(() => {
        if (!valid) return;
        setStocks([]);
        setStockStatus("error");
      });
    return () => {
      valid = false;
    };
  }, [portfolioId, revision]);
  const examples = scope ? ["보유 비중 확인", "손익 분석", "1주 매수 미리보기"] : EXAMPLES;
  const [panels, setPanels] = useState<string[]>([]);
  const [active, setActive] = useState("");
  useEffect(() => {
    const panel = resultRef.current;
    if (!panel || !showResults) return;
    panel.scrollTop = 0;
    const current = panel.querySelector<HTMLElement>('[aria-pressed="true"]');
    current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, showResults]);
  const openPanel = (name: string, showOnMobile = true) => {
    setPanels((prev) => (prev.includes(name) ? prev : [...prev, name]));
    setActive(name);
    setShowResults(showOnMobile);
  };
  function record(turn: Turn) {
    const id = conversation || crypto.randomUUID();
    setConversation(id);
    setWriting(n => n + 1);
    writes.current = writes.current
      .then(async () => { await appendTurn(id, { ...turn, portfolioId, scope }); })
      .catch(() => setHistoryError(true))
      .finally(() => setWriting(n => n - 1));
  }

  function openConversation(id: string, turns: Turn[]) {
    const last = turns[turns.length - 1];
    if (last?.portfolioId && portfolios.some(p => p.portfolioId === last.portfolioId)) {
      setPortfolioId(last.portfolioId);
    }
    setConversation(id);
    setHistoryError(false);
    setScope(last?.scope || "");
    setFollowUp(last?.followUp ?? null);
    setActive("");
    setPanels([]);
    setShowResults(false);
    setSavedCodes([]);
    setInput("");
    setInputError(null);
    clearImage();
    setMessages(turns.flatMap<Message>(turn => [
      { id: nextId(), role: "user", text: turn.question },
      { id: nextId(), role: "assistant", kind: "text", text: turn.answer,
        sources: turn.sources, analysis: turn.analysis },
    ]));
  }
  const send = async (overrideText?: string) => {
    if (pending) return;
    const text = (overrideText ?? input).trim();
    const file = imageFile;
    if (!text && !file) return;
    const stockAnalysis = scope && !(mentionsAlphabet(text) && /수익률/.test(text))
      ? /매수.*미리보기/.test(text)
        ? "매수 미리보기"
        : /손익|수익률/.test(text)
          ? "손익 분석"
          : /비중|종목 개요/.test(text)
            ? "종목 개요"
            : ""
      : "";
    const analysis = stockAnalysis
      ? scope + " · " + stockAnalysis
      : /리밸런|비중.*(조정|변경|분석)/.test(text)
        ? "리밸런싱 제안"
        : /배당.*(분석|예상|내역|얼마|많은|보여)|예상.*배당/.test(text)
          ? "배당 분석"
          : /투자.*성향|성향.*점검/.test(text)
            ? "투자 성향 점검"
            : "";
    if (analysis && !file && (stockAnalysis === "매수 미리보기" || !/매수|매도|샀어|팔았/.test(text))) {
      push({ id: nextId(), role: "user", text });
      push({ id: nextId(), role: "assistant", kind: "text", text: analysis + " 탭을 열었어요.", analysis });
      record({ question: text, answer: analysis + " 탭을 열었어요.", analysis });
      openPanel(analysis);
      setInput("");
      setInputError(null);
      setFollowUp(null);
      return;
    }

    // 이미지가 있으면 항상 매매기록 경로(스크린샷은 질문일 수 없다).
    // 되묻기에 답하는 중이면 짧은 답도 질문 경로로 간다(routeInput 참고).
    const route = routeInput({ text, hasImage: !!file, hasFollowUp: !!followUp });
    const isQuestion = route !== "trade";
    const holdingsNews = isQuestion && isHoldingsNewsQuestion(text);
    const carriedFollowUp = isQuestion && !holdingsNews ? followUp : null;

    if ((!isQuestion || holdingsNews) && !portfolioId) {
      push({
        id: nextId(),
        role: "assistant",
        kind: "text",
        text: holdingsNews ? "보유 종목을 조회할 포트폴리오를 선택해 주세요." : "기록을 담을 포트폴리오를 준비하지 못했어요. 화면을 새로고침한 뒤 다시 시도해 주세요.",
        tone: "error",
      });
      return;
    }

    push({
      id: nextId(),
      role: "user",
      text: text || "(화면 캡처)",
      imageUrl: imagePreview ?? undefined,
    });
    setInput("");
    setInputError(null);
    // 문맥은 이번 한 번만 — 답이 또 되묻기면 응답의 followUp 으로 다시 채워진다
    setFollowUp(null);
    // 파일 핸들은 요청에 쓰이므로 미리보기 URL은 남기고 선택만 해제한다
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setPending(true);

    try {
      if (isQuestion) {
        const res = await askMarketQuestion(
          route === "question" && scope && !holdingsNews && !carriedFollowUp && !text.includes(scope) && !isMarketBriefingQuestion(text) && !mentionsAlphabet(text)
            ? scope + " " + text
            : text,
          carriedFollowUp,
          holdingsNews ? portfolioId : undefined,
          route === "ambiguous" ? { portfolioId: portfolioId || undefined, stockCd: scope || undefined } : undefined,
        );
        setFollowUp(res.data.data.followUp ?? null);
        const { answer, sources, followUp: nextFollowUp } = res.data.data;
        record({ question: text, answer, sources, followUp: nextFollowUp });
        push({
          id: nextId(),
          role: "assistant",
          kind: "text",
          text: res.data.data.answer,
          sources: res.data.data.sources ?? [],
        });
        return;
      }

      // 이미지가 있으면 이미지를 우선한다 — 스크린샷 쪽이 정보량이 많다
      const res = file
        ? await captureTradeImage(portfolioId, file)
        : await captureTradeText(portfolioId, text);
      const draft = res.data.data;

      if (draft.items.length === 0) {
        // 질문 트리거엔 안 걸렸지만 질문처럼 보이는 문장이면 "매매 내역을 찾지 못했다"
        // 대신 물어볼 수 있는 질문 예시를 보여 준다.
        push({
          id: nextId(),
          role: "assistant",
          kind: "text",
          text: !file && looksLikeQuestion(text) ? SUPPORTED_QUESTIONS_GUIDE : draft.notice,
        });
      } else {
        push({
          id: nextId(),
          role: "assistant",
          kind: "draft",
          text: draft.notice,
          draft,
        });
      }
    } catch {
      // 인터셉터가 토스트를 띄우지만, 대화가 응답 없이 끊긴 것처럼 보이면 안 된다
      push({
        id: nextId(),
        role: "assistant",
        kind: "text",
        text: "지금은 내용을 읽지 못했어요. 잠시 후 다시 시도해 주세요.",
        tone: "error",
      });
    } finally {
      setPending(false);
    }
  };

  const handleSaved = (result: TradeConfirmResponse) => {
    if (result.savedCount > 0) {
      setSavedCodes(result.results.filter(r => r.saved).map(r => r.stockCd));
      setStockStatus("loading");
      refresh((n) => n + 1);
      openPanel("보유 종목", result.failedCount === 0);
    }
    push({
      id: nextId(),
      role: "assistant",
      kind: "text",
      text:
        result.failedCount === 0
          ? `${result.savedCount}건을 기록했어요. 포트폴리오에서 확인하실 수 있습니다.`
          : `${result.savedCount}건을 기록했고 ${result.failedCount}건은 저장하지 못했어요. 남은 항목을 고쳐서 다시 저장해 주세요.`,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter 전송 / Shift+Enter 줄바꿈. 한글 조합 중 Enter는 무시한다.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const quickLabels = scope
    ? ["보유 비중", "손익 분석", "매수 미리보기"]
    : ["하루 뉴스", "배당 분석", "투자 성향", "리밸런싱"];
  const picker = portfolios.length > 0 && (
    <div className="desk-tabs ai-picker justify-center">
      <select
        aria-label="기록할 포트폴리오"
        className="border rounded p-2 text-sm"
        disabled={pending}
        value={portfolioId}
        onChange={(e) => {
          setPortfolioId(Number(e.target.value));
          setScope("");
          setStocks([]);
          setPanels([]);
          setActive("");
          setShowResults(false);
          setFollowUp(null);
          setMessages([]);
          setConversation("");
          setHistoryError(false);
          setSavedCodes([]);
        }}
      >
        {portfolios.map((p) => (
          <option key={p.portfolioId} value={p.portfolioId}>
            {p.portfolioNm}
          </option>
        ))}
      </select>
      <select
        aria-label="분석 대상"
        className="border rounded p-2 text-sm"
        disabled={pending}
        value={scope}
        onChange={(e) => {
          setScope(e.target.value);
          setFollowUp(null);
        }}
      >
        <option value="">전체 포트폴리오</option>
        {stocks.map((s) => (
          <option key={s.stockCd} value={s.stockCd}>
            {s.stockNmKo || s.stockCd}
          </option>
        ))}
      </select>
    </div>
  );
  const isEmpty = messages.length === 0;

  const composer = (
    <div className="space-y-2">
      {imagePreview && (
        <div className="relative inline-block">
          <img
            src={imagePreview}
            alt="첨부한 화면 캡처"
            className="max-h-32 rounded-lg border border-border"
          />
          <button
            type="button"
            onClick={clearImage}
            className="absolute top-1 right-1 p-1 rounded-md bg-card text-muted-foreground hover:text-foreground"
            aria-label="이미지 제거"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {followUp && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-1.5">
          <p className="text-xs text-muted-foreground truncate">
            <span className="text-faint-foreground">이어서 답하는 중 · </span>
            {followUp.stockName ? `${followUp.stockName} · ` : ""}
            {FOLLOW_UP_HINTS[followUp.awaiting]?.label ?? "이어서 알려주세요"}
          </p>
          <button
            type="button"
            onClick={() => setFollowUp(null)}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground flex-shrink-0"
            aria-label="이어서 답하기 취소"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="ai-composer rounded-2xl border border-border bg-card focus-within:border-primary/40 transition-colors">
        <textarea
          aria-label="메시지 입력"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          maxLength={2000}
          disabled={pending}
          placeholder={
            (followUp && FOLLOW_UP_HINTS[followUp.awaiting]?.placeholder) ||
            "매매 내역이나 질문을 입력하세요."
          }
          className="w-full bg-transparent px-4 pt-3 pb-1 text-sm text-foreground placeholder-faint-foreground resize-none focus:outline-none disabled:opacity-60"
        />
        <div className="flex items-center justify-between px-3 pb-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={pending}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            화면 캡처
          </button>
          <button
            type="button"
            onClick={() => send()}
            disabled={pending || (!input.trim() && !imageFile)}
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary hover:bg-primary-strong disabled:opacity-40 disabled:hover:bg-primary-strong text-primary-foreground transition-colors"
            aria-label="보내기"
          >
            {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {inputError && <p className="text-xs text-destructive px-1">{inputError}</p>}
    </div>
  );

  return (
    <div
      ref={shellRef}
      className={active ? "ai-split" : "ai-solo"}
      data-view={active && showResults ? "result" : "chat"}
    >
      {active && (
        <div className="ai-mobile-switch" role="group" aria-label="어시스턴트 화면">
          <button aria-pressed={!showResults} onClick={() => setShowResults(false)}>
            대화
          </button>
          <button aria-pressed={showResults} onClick={() => setShowResults(true)}>
            {active === "보유 종목" ? active : "분석 결과"} <span>{panels.length}</span>
          </button>
        </div>
      )}
      <div className="desk-panel flex flex-col min-w-0 h-[calc(100dvh-7rem)] lg:h-[calc(100dvh-3rem)]">
        <ConversationHistory current={conversation} disabled={pending || writing > 0 || !portfolioLoaded} onOpen={openConversation} />
        {historyError && <p role="alert" className="mb-2 text-xs text-destructive">일부 질문을 대화 기록에 저장하지 못했습니다.</p>}
        {!isEmpty && <div className="mb-3">{picker}</div>}
        {portfolioLoaded && portfolios.length === 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-warning flex-shrink-0">
            <TriangleAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
            포트폴리오를 불러오지 못했어요. 새로고침하면 기본 포트폴리오가 만들어집니다.
          </div>
        )}

        {isEmpty ? (
          /* 빈 화면 — 입력창을 가운데 두고 예시를 보여준다 */
          <div className="ai-welcome flex-1 flex flex-col justify-center min-h-0">
            <h2 className="text-center text-3xl font-bold mb-5">AI 어시스턴트</h2>
            <div className="mb-4">{picker}</div>
            {composer}

            <div className="ai-examples mt-4 flex flex-wrap gap-2 justify-center">
              {examples.map((example, i) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => send(example)}
                  disabled={pending}
                  className="px-3 py-1.5 rounded-full border border-border bg-card text-xs text-muted-foreground hover:text-foreground hover:border-border disabled:opacity-50 transition-colors"
                >
                  <span className="lg:hidden">{quickLabels[i]}</span>
                  <span className="hidden lg:inline">{example}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* 대화 */}
            <div ref={chatRef} className="flex-1 overflow-y-auto min-h-0 space-y-4 pr-1">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground space-y-2">
                      {m.imageUrl && (
                        <img
                          src={m.imageUrl}
                          alt="첨부한 화면 캡처"
                          className="max-h-48 rounded-lg border border-primary/40"
                        />
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="space-y-2">
                    <p
                      className={`text-sm whitespace-pre-wrap break-words ${
                        m.kind === "text" && m.tone === "error" ? "text-destructive" : "text-muted-foreground"
                      }`}
                    >
                      {m.text}
                    </p>
                    {m.kind === "text" && m.analysis && (
                      <button className="text-primary text-sm" onClick={() => openPanel(m.analysis!)}>
                        {m.analysis} 다시 보기 →
                      </button>
                    )}
                    {m.kind === "text" && m.sources && m.sources.length > 0 && (
                      <SourceList sources={m.sources} />
                    )}
                    {m.kind === "draft" && <TradeDraftCard draft={m.draft} onSaved={handleSaved} holdings={holdings} />}
                  </div>
                ),
              )}

              {pending && (
                <p className="flex items-center gap-2 text-sm text-faint-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  읽는 중...
                </p>
              )}
            </div>

            {/* 입력창 */}
            <div className="desk-tabs ai-examples">
              {examples.map((x, i) => (
                <button key={x} disabled={pending || !!imageFile} onClick={() => send(x)}>
                  <span className="lg:hidden">{quickLabels[i]}</span>
                  <span className="hidden lg:inline">{x}</span>
                </button>
              ))}
            </div>
            <div className="pt-3 flex-shrink-0">{composer}</div>
          </>
        )}
      </div>
      {active && (
        <section ref={resultRef} className="desk-panel overflow-auto lg:h-[calc(100dvh-3rem)]">
          <div className="desk-tabs ai-results mb-5 border-b pb-2">
            {panels.map((name) => (
              <div className="flex items-center" key={name}>
                <button aria-pressed={active === name} onClick={() => setActive(name)}>
                  {name}
                </button>
                <button
                  aria-label={name + " 닫기"}
                  onClick={() => {
                    const rest = panels.filter((x) => x !== name);
                    setPanels(rest);
                    if (!rest.length) setShowResults(false);
                    if (active === name) setActive(rest[rest.length - 1] ?? "");
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
          {active !== "보유 종목" ? (
            <AnalysisPanel title={active} key={active + portfolioId + ":" + revision} id={portfolioId} />
          ) : stockStatus === "loading" ? (
            <p>보유 종목을 불러오는 중입니다.</p>
          ) : stockStatus === "error" ? (
            <button onClick={() => refresh((n) => n + 1)}>보유 종목 다시 불러오기</button>
          ) : (
            <MiniPortfolio holdings={holdings} savedCodes={savedCodes} prices={stockPrices} />
          )}
        </section>
      )}
    </div>
  );
}

/** 답변 근거(기사·공시) 목록. 주소가 없는 근거는 제목만 보여 준다. */
function SourceList({ sources }: { sources: MarketQuestionSource[] }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <p className="text-xs font-medium text-faint-foreground mb-1">근거</p>
      <ul className="space-y-1">
        {sources.slice(0, 2).map((s, i) => {
          const meta = [s.kind === "FILING" ? "공시" : s.source, s.publishedAt].filter(Boolean).join(" · ");
          return (
            <li key={`${s.kind}-${i}`} className="text-xs leading-relaxed">
              {s.url ? (
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-1 text-muted-foreground hover:text-foreground underline-offset-2 hover:underline break-words"
                >
                  <span>{s.title}</span>
                  <ExternalLink className="w-3 h-3 mt-0.5 flex-shrink-0" />
                </a>
              ) : (
                <span className="text-muted-foreground break-words">{s.title}</span>
              )}
              {meta && <span className="ml-1 text-faint-foreground">({meta})</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
