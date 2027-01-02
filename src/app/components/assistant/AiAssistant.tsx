import { displayStockText, tickerLabel } from "./stockLabel";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles, ArrowUpRight, ArrowUp, ExternalLink, Loader2, TriangleAlert, X } from "lucide-react";
import type {
  MarketQuestionFollowUp,
  MarketQuestionSource,
  TransactionResponse,
  PortfolioResponse,
  PortfolioItemResponse,
  TradeConfirmResponse,
  TradeDraftResponse,
} from "@/app/types";
import { getPortfoliosByUser, getPortfolioDetail } from "@/app/services/portfolioService";
import { BalanceUpload } from "./BalanceUpload";
import { captureTradeText, capturePositions } from "@/app/services/tradeCaptureService";
import { askMarketQuestion } from "@/app/services/marketQuestionService";
import { QuestionGuide } from "./QuestionGuide";
import { AnswerText } from "./AnswerText";
import { guideFor, isDividendAnalysisQuestion, isHoldingsNewsQuestion, isMarketBriefingQuestion, mentionsAlphabet, looksLikeQuestion, isPositionSync, routeInput } from "./questionIntent";
import { TradeDraftCard } from "./TradeDraftCard";
import { MiniPortfolio } from "./MiniPortfolio";
import { approvedIntent, overview, overviewIntent, period, type Rule } from "./overview";
import { asksForDetail, detailRequest, newsFromTurn } from "./newsDetail";
import { NewsDetailButton } from "./NewsDetailButton";
import type { NewsRequest } from "@/app/services/conversationService";
import { AnswerFeedback } from "./AnswerFeedback";
import api from "@/app/utils/apiClient";
import { appendTurn, conversationPath, type OverviewContext, type Turn } from "@/app/services/conversationService";
import type { StockPrice } from "@/app/types";

import { loadReview } from "./loadReview";
import { type Point, prompts, reviewTopic, type Topic } from "./portfolioReview";
import { asksReceivedDividends } from "./receivedDividends";
import { AnalysisPanel } from "./AnalysisPanel";

import { exampleReturn, firstExamples, holdingExamples, purchaseStart, purchaseValue, simulation, type Purchase, type Suggestion } from "./welcome";

type Message =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      kind: "text";
      text: string;
      tone?: "error";
      clarify?: boolean;
      guide?: ReturnType<typeof guideFor>;
      replyId?: string;
      vote?: Turn["vote"];
      analysis?: string;
      sources?: MarketQuestionSource[];
      isNews?: boolean;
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

export function AiAssistant({ stockPrices, selection, onStatus, onSaved }: {
  stockPrices?: Record<string, StockPrice>;
  selection?: { id: string; turns: Turn[] };
  onStatus: (status: { current: string; disabled: boolean }) => void;
  onSaved: () => void;
}) {
  const [boughtCodes, setBoughtCodes] = useState<string[]>([]);
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([]);
  const [portfolioId, setPortfolioId] = useState<number>(0);
  const [portfolioLoaded, setPortfolioLoaded] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState("");
  const [lastNews, setLastNews] = useState<NewsRequest>();
  const [context, setContext] = useState<OverviewContext>();
  const [rules, setRules] = useState<Rule[]>([]);
  useEffect(() => {
    let active = true;
    api.get(conversationPath + "/rules").then(res => {
      if (active && Array.isArray(res.data.data)) setRules(res.data.data.filter((r: Rule) => r.intent));
    }).catch(() => { /* 승인된 예시 조회 실패 시 기본 분류 유지 */ });
    return () => { active = false; };
  }, []);
  const [writing, setWriting] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const writes = useRef(Promise.resolve());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState("");
  // 되물은 질문의 문맥. 다음 입력 한 번에만 쓰고 바로 잊는다
  const [followUp, setFollowUp] = useState<MarketQuestionFollowUp | null>(null);
  const [pending, setPending] = useState(false);

  const chatRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const [showResults, setShowResults] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = shellRef.current?.closest<HTMLElement>(".assistant-page") ?? shellRef.current;
    if (!viewport || !shell) return;
    const resize = () => {
      if (viewport.scale !== 1) return;
      shell.style.setProperty("--visible-height", viewport.height + "px");
    };
    resize();
    viewport.addEventListener("resize", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      shell.style.removeProperty("--visible-height");
    };
  }, []);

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
    const chat = chatRef.current;
    if (!chat || !chat.clientHeight) return;
    const last = chat.firstElementChild?.lastElementChild;
    const visibleHeight = chat.clientHeight - (chat.lastElementChild?.clientHeight ?? 0);
    chat.scrollTop = chat.scrollHeight;
    if (!pending && last && last.clientHeight > visibleHeight) {
      chat.scrollTop += last.getBoundingClientRect().top - chat.getBoundingClientRect().top;
    }
  }, [messages, pending, showResults]);

  const push = useCallback((message: Message) => {
    setMessages((prev) => [...prev, message]);
  }, []);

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
        setTrades(r.data.data.transactions ?? []);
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
  const [trades, setTrades] = useState<TransactionResponse[]>([]);
  const [purchase, setPurchase] = useState<Purchase>();
  const [invalid, setInvalid] = useState(false);
  const first = stockStatus === "ready" && !holdings.length && !scope;
  function changePurchase(next?: Purchase) {
    setPurchase(next);
    setInvalid(false);
    setInput("");
    inputRef.current?.focus();
  }
  const [topic, setTopic] = useState<Topic>();
  const latest = messages[messages.length - 1];
  const showGuide = latest?.role === "assistant" && latest.kind === "text" && latest.guide;
  const examples = topic ? prompts[topic] : scope ? ["보유 비중 확인", "손익 분석", "1주 매수 미리보기"] : [];
  const showExamples = !showGuide && examples.length > 0;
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
  function reply(turn: Turn) {
    const replyId = crypto.randomUUID();
    const failed = !!turn.failed || !!turn.followUp || turn.intent === "UNKNOWN" ||
      /찾지 못했|이해하지 못했|조회할 수 없|지원하지 않|읽지 못했|다시 시도해/.test(turn.answer);
    setLastNews(newsFromTurn(turn));
    setContext(turn.context);
    record({ ...turn, replyId, failed });
    push({ id: nextId(), role: "assistant", kind: "text", text: turn.answer,
      analysis: turn.analysis, sources: turn.sources, isNews: !!turn.news || !!turn.intent?.endsWith("_NEWS"), replyId, guide: guideFor({ scope, ...turn }),
      clarify: turn.followUp?.awaiting === "STOCK" || (turn.intent === "UNKNOWN" && /어떤 종목/.test(turn.answer)),
      tone: turn.intent === "FAILED" ? "error" : undefined });
  }

  function record(turn: Turn) {
    const id = conversation || crypto.randomUUID();
    setConversation(id);
    setWriting(n => n + 1);
    writes.current = writes.current
      .then(async () => { await appendTurn(id, { portfolioId, scope, ...turn }); onSaved(); })
      .catch(() => setHistoryError(true))
      .finally(() => setWriting(n => n - 1));
  }

  useEffect(() => {
    onStatus({ current: conversation, disabled: pending || writing > 0 || !portfolioLoaded });
  }, [conversation, pending, writing, portfolioLoaded, onStatus]);

  useEffect(() => {
    if (!portfolioLoaded || !selection) return;
    const { id, turns } = selection;
    const last = turns[turns.length - 1];
    if (last?.portfolioId && portfolios.some(p => p.portfolioId === last.portfolioId)) {
      setPortfolioId(last.portfolioId);
    }
    setConversation(id);
    setHistoryError(false);
    setTopic(turns.reduce<Topic | undefined>((prev, turn) =>
      reviewTopic(turn.question, prev) ?? (asksReceivedDividends(turn.question) ? "dividend" : undefined), undefined));
    setPurchase(undefined);
    setScope(last?.scope || "");
    const available = !last?.portfolioId || portfolios.some(p => p.portfolioId === last.portfolioId);
    setContext(available ? last?.context : undefined);
    setLastNews(available ? newsFromTurn(last) : undefined);
    setFollowUp(last?.followUp ?? null);
    setActive("");
    setPanels([]);
    setShowResults(false);
    setBoughtCodes([]);
    setSavedCodes([]);
    setInput("");
    setMessages(turns.flatMap<Message>(turn => [
      { id: nextId(), role: "user", text: turn.question },
      { id: nextId(), role: "assistant", kind: "text", text: turn.answer,
        guide: guideFor(turn), replyId: turn.replyId, vote: turn.vote, sources: turn.sources, isNews: !!turn.news || !!turn.intent?.endsWith("_NEWS"), analysis: turn.analysis },
    ]));
  }, [selection, portfolioLoaded, portfolios]);
  const send = async (overrideText?: string, requestedNews?: NewsRequest) => {
    if (pending) return;
    let text = (overrideText ?? input).trim();
    if (!text) return;
    const syncing = isPositionSync(text);
    if (syncing) setPurchase(undefined);
    if (!syncing && !messages.length && !scope && !requestedNews && portfolioId) {
      if (purchase) {
        const value = purchaseValue(text, purchase);
        if (!value) {
          setInvalid(true);
          inputRef.current?.focus();
          return;
        }
        if (!purchase.qty) return changePurchase({ ...purchase, qty: value });
        text = purchase.name + " " + purchase.qty + "주 " + value + "에 매수";
        setPurchase(undefined);
      } else {
        const next = purchaseStart(text, first);
        if (next) {
          const holding = holdings.find(p => p.stockCd === next.name || p.stockNmKo === next.name);
          if (holding) next.name = holding.stockCd;
          if (holding?.currency === "USD" || /^(애플|엔비디아|AAPL|NVDA)$/i.test(next.name)) next.currency = "달러";
          if (holding?.currency === "KRW" || /^(삼성전자|005930(?:\.KS)?)$/i.test(next.name)) next.currency = "원";
          return changePurchase(next);
        }
      }
    }
    const detail = syncing ? undefined : requestedNews ?? detailRequest(text, lastNews, holdings);
    const route = routeInput({ text, hasFollowUp: !!followUp });
    const rule = route === "trade" ? undefined : approvedIntent(text, rules);
    const plan: OverviewContext | undefined = rule === "PORTFOLIO_OVERVIEW"
      ? { days: period(text), purpose: "overview" }
      : !syncing && !rule ? overviewIntent(text, context, holdings) : undefined;
    const stockAnalysis = scope && !(mentionsAlphabet(text) && /수익률/.test(text))
      ? /매수.*미리보기/.test(text)
        ? "매수 미리보기"
        : /손익|수익률/.test(text)
          ? "손익 분석"
          : /비중|종목 개요/.test(text)
            ? "종목 개요"
            : ""
      : "";
    const reviewRequest = syncing || plan || rule ? undefined : reviewTopic(text, topic) ?? (asksReceivedDividends(text) ? "dividend" : undefined);
    setTopic(undefined);
    const analysis = stockAnalysis
      ? scope + " · " + stockAnalysis
      : /리밸런|비중.*(조정|변경|분석)/.test(text)
        ? "리밸런싱 제안"
        : isDividendAnalysisQuestion(text)
          ? "배당 분석"
          : /투자.*성향|성향.*점검/.test(text)
            ? "투자 성향 점검"
            : "";
    if (!syncing && !detail && !plan && !rule && !reviewRequest && analysis && (stockAnalysis === "매수 미리보기" || !/매수|매도|샀어|팔았/.test(text))) {
      push({ id: nextId(), role: "user", text });
      reply({ question: text, answer: analysis + " 탭을 열었어요.", analysis, intent: "PANEL" });
      openPanel(analysis);
      setInput("");
      setFollowUp(null);
      return;
    }

    // 되묻기에 답하는 중이면 짧은 답도 질문 경로로 간다(routeInput 참고).
    const isQuestion = !!detail || !!plan || !!reviewRequest || route !== "trade";
    const holdingsNews = rule ? rule === "HOLDINGS_NEWS" : isQuestion && isHoldingsNewsQuestion(text);
    const briefing = rule === "MARKET_BRIEFING" || isMarketBriefingQuestion(text);
    const portfolioQuery = /포트폴리오|보유|내\s*계좌|(?:가진|들고\s*있는)\s*(주식|종목)/.test(text);
    const namedNews = /^.+?\s+(?:최근|최신)\s*(?:뉴스|소식|이슈)/.test(text);
    const carriedFollowUp = isQuestion && !namedNews && !rule && !holdingsNews && !briefing && !portfolioQuery ? followUp : null;

    if ((!isQuestion || detail?.holdings || plan || holdingsNews || reviewRequest) && !portfolioId) {
      push({
        id: nextId(),
        role: "assistant",
        kind: "text",
        text: plan || reviewRequest ? "분석할 포트폴리오를 선택해 주세요." : holdingsNews ? "보유 종목을 조회할 포트폴리오를 선택해 주세요." : "기록을 담을 포트폴리오를 준비하지 못했어요. 화면을 새로고침한 뒤 다시 시도해 주세요.",
        tone: "error",
      });
      return;
    }

    push({
      id: nextId(),
      role: "user",
      text,
    });
    setInput("");
    // 문맥은 이번 한 번만 — 답이 또 되묻기면 응답의 followUp 으로 다시 채워진다
    setFollowUp(null);
    setPending(true);

    try {
      if (text === simulation) {
        const res = await api.get<{ data: Point[] }>("/api/v1/stocks/price/history/batch",
          { params: { codes: "NVDA", years: 2 } });
        const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
        reply({ question: text, answer: exampleReturn(res.data.data, today), intent: "PERIOD_RETURN" });
        return;
      }
      if (detail) {
        const { data: { data } } = await askMarketQuestion(detail.query, null,
          detail.holdings ? portfolioId : undefined, undefined, detail);
        reply({ question: text, answer: data.answer, intent: data.questionType, sources: data.sources,
          followUp: data.followUp, news: detail, context: detail.ticker
            ? { days: 1, focus: detail.ticker, purpose: "stock" } : context });
        return;
      }
      if (plan) {
        const result = await overview(portfolioId, plan, text);
        setScope("");
        reply({ question: text, scope: "", intent: "PORTFOLIO_OVERVIEW", ...result });
        return;
      }
      if (reviewRequest) {
        const target = /전체포트폴리오|내포트폴리오|내계좌/.test(text.replace(/\s/g, "")) ? "" : scope;
        const result = await loadReview(reviewRequest, text, portfolioId, target);
        setScope(target);
        setTopic(reviewRequest);
        reply({ question: text, scope: target, intent: reviewRequest, ...result });
        return;
      }
      if (isQuestion) {
        const classify = !holdingsNews && !briefing && !carriedFollowUp &&
          (!!rule || route === "ambiguous" || portfolioQuery || (!mentionsAlphabet(text) && /요새|요즘|근래/.test(text)));
        const question = rule === "MARKET_BRIEFING" ? (/어제/.test(text) ? "어제 미장 요약" : "오늘 미장 요약")
          : !classify && scope && !namedNews && !holdingsNews && !carriedFollowUp && !text.includes(scope) && !briefing && !mentionsAlphabet(text)
            ? scope + " " + text : text;
        const res = await askMarketQuestion(question, carriedFollowUp, holdingsNews ? portfolioId : undefined,
          classify ? { portfolioId: portfolioId || undefined, stockCd: portfolioQuery ? undefined : scope || undefined } : undefined);
        const { answer, sources, followUp: nextFollowUp, questionType } = res.data.data;
        if (questionType === "PORTFOLIO_OVERVIEW" && portfolioId) {
          setScope("");
          reply({ question: text, scope: "", intent: questionType,
            ...await overview(portfolioId, { days: period(text), purpose: "overview" }) });
          return;
        }
        setFollowUp(nextFollowUp ?? null);
        const multi = holdingsNews || questionType === "HOLDINGS_NEWS";
        const news = multi || questionType === "STOCK_NEWS" || questionType === "DAY_NEWS"
          ? { query: question, holdings: multi, detailed: asksForDetail(text) } : undefined;
        reply({ question: text, answer, sources, followUp: nextFollowUp, intent: questionType, news,
          context: holdingsNews || questionType === "HOLDINGS_NEWS" ? { days: 1, purpose: "overview" } : undefined });
        return;
      }

      setLastNews(undefined);
      setContext(undefined);
      const res = await captureTradeText(portfolioId, text);
      const draft = res.data.data;

      if (draft.items.length === 0) {
        // 질문 트리거엔 안 걸렸지만 질문처럼 보이는 문장이면 "매매 내역을 찾지 못했다"
        // 대신 물어볼 수 있는 질문 예시를 보여 준다.
        push({
          id: nextId(),
          role: "assistant",
          kind: "text",
          text: draft.notice,
          guide: looksLikeQuestion(text) ? { question: text, scope } : undefined,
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
      if (isQuestion) {
        reply({ question: text, answer: "지금은 내용을 읽지 못했어요. 잠시 후 다시 시도해 주세요.", failed: true, intent: "FAILED", context });
        return;
      }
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

  const analyzePositions = async (image: File) => {
    if (!portfolioId || pending) return;
    setPending(true);
    setPurchase(undefined);
    setFollowUp(null);
    setLastNews(undefined);
    setContext(undefined);
    const portfolio = portfolios.find(p => p.portfolioId === portfolioId)?.portfolioNm;
    push({ id: nextId(), role: "user", text: (portfolio ?? "") + " 잔고 캡처 비교" });
    try {
      const { data: { data: draft } } = await capturePositions(portfolioId, image);
      if (draft.items.length) {
        push({ id: nextId(), role: "assistant", kind: "draft", text: draft.notice, draft });
      } else {
        push({ id: nextId(), role: "assistant", kind: "text", text: draft.notice });
      }
    } catch {
      push({ id: nextId(), role: "assistant", kind: "text", tone: "error",
        text: "잔고를 분석하지 못했어요. 보유 종목 표만 잘라 다시 시도해 주세요." });
    } finally {
      setPending(false);
    }
  };

  const handleSaved = (result: TradeConfirmResponse, bought: string[], turn?: Turn) => {
    if (result.savedCount > 0) {
      if (turn) record(turn);
      setBoughtCodes(bought);
      setSavedCodes(result.results.filter(r => r.saved).map(r => r.stockCd));
      setStockStatus("loading");
      refresh((n) => n + 1);
      openPanel("보유 종목", result.failedCount === 0);
    }
    push({
      id: nextId(),
      role: "assistant",
      kind: "text",
      text: (turn?.answer ?? (result.savedCount + "건을 기록했어요.")) +
        (result.failedCount ? "\n" + result.failedCount + "건은 저장하지 못했어요. 남은 항목을 고쳐서 다시 저장해 주세요." : ""),
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter 전송 / Shift+Enter 줄바꿈. 한글 조합 중 Enter는 무시한다.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const quickLabels = topic ? examples : ["보유 비중", "손익 분석", "매수 미리보기"];
  const picker = portfolios.length > 0 && (
    <div className="desk-tabs ai-picker justify-center">
      <select
        aria-label="기록할 포트폴리오"
        className="border rounded p-2 text-sm"
        disabled={pending}
        value={portfolioId}
        onChange={(e) => {
          setPurchase(undefined);
          setInput("");
          setStockStatus("loading");
          setPortfolioId(Number(e.target.value));
          setScope("");
          setStocks([]);
          setPanels([]);
          setActive("");
          setShowResults(false);
          setFollowUp(null);
          setLastNews(undefined);
          setContext(undefined);
          setTopic(undefined);
          setMessages([]);
          setConversation("");
          setHistoryError(false);
          setBoughtCodes([]);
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
          setLastNews(undefined);
          setContext(undefined);
          setTopic(undefined);
          if (purchase) changePurchase();
          setScope(e.target.value);
          setFollowUp(null);
        }}
      >
        <option value="">전체 포트폴리오</option>
        {stocks.map((s) => (
          <option key={s.stockCd} value={s.stockCd}>
            {s.stockNmKo || tickerLabel(s)}
          </option>
        ))}
      </select>
    </div>
  );
  const isEmpty = messages.length === 0;

  const guided = isEmpty && (first || !!purchase);
  const step = purchase?.qty ? 2 : purchase ? 1 : 0;
  const [popular, setPopular] = useState<string[]>([]);
  const [questionPage, setQuestionPage] = useState(0);
  const showCards = isEmpty && !guided && !scope && stockStatus === "ready";
  useEffect(() => {
    if (!showCards) return;
    let active = true;
    api.get(conversationPath + "/popular").then(({ data }) => {
      if (active && Array.isArray(data?.data)) setPopular(data.data);
    }).catch(() => {});
    return () => { active = false; };
  }, [showCards]);
  const suggestions: Suggestion[] = !isEmpty || guided ? [] : scope
    ? examples.map(question => ({ question }))
    : stockStatus === "ready" ? holdingExamples(holdings, trades, stockPrices, popular, questionPage) : [];
  const priceExample = purchase?.currency === "원" ? "70,000원" : purchase?.currency === "달러" ? "230달러" : "70,000원 또는 230달러";
  const hint = purchase?.qty ? "예) " + priceExample
    : purchase ? "예) 10주" : first ? "종목명이나 티커 입력 (예: 애플, AAPL)" : "매매를 기록하거나 질문해 보세요";
  const selectedStock = stocks.find(s => s.stockCd === purchase?.name);
  const steps = [selectedStock ? tickerLabel(selectedStock) : purchase?.name || "종목", purchase?.qty ? purchase.qty + "주" : "수량", "주당 가격"];
  const composer = (
    <div className="space-y-2">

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
          ref={inputRef}
          aria-label="메시지 입력"
          aria-describedby={guided ? "purchase-question" : undefined}
          inputMode={purchase && (!purchase.qty || purchase.currency) ? "decimal" : "text"}
          value={input}
          onChange={(e) => { setInput(e.target.value); setInvalid(false); }}
          onKeyDown={handleKeyDown}
          rows={2}
          maxLength={2000}
          disabled={pending}
          placeholder={
            (followUp && FOLLOW_UP_HINTS[followUp.awaiting]?.placeholder) ||
            (isEmpty ? hint : "매매 내역이나 질문을 입력하세요.")
          }
          className="w-full bg-transparent px-4 pt-3 pb-1 text-sm text-foreground placeholder-faint-foreground resize-none focus:outline-none disabled:opacity-60"
        />
        <div className="flex items-center justify-end gap-1 px-3 pb-2">
          <BalanceUpload disabled={pending || !portfolioId} onSubmit={analyzePositions}
            portfolio={portfolios.find(p => p.portfolioId === portfolioId)?.portfolioNm} />
          <button
            type="button"
            onMouseDown={event => event.preventDefault()}
            onClick={() => send()}
            disabled={pending || !input.trim()}
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary hover:bg-primary-strong disabled:opacity-40 disabled:hover:bg-primary-strong text-primary-foreground transition-colors"
            aria-label="보내기"
          >
            {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
          </button>
        </div>
      </div>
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
      <div className="desk-panel flex flex-col min-w-0 min-h-0">
        {historyError && <p role="alert" className="mb-2 text-xs text-destructive">일부 대화 기록을 저장하지 못했습니다. 매매 저장 결과는 포트폴리오에서 확인해 주세요.</p>}
        {picker && <div className="ai-toolbar">{picker}</div>}
        {portfolioLoaded && portfolios.length === 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-warning flex-shrink-0">
            <TriangleAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
            포트폴리오를 불러오지 못했어요. 새로고침하면 기본 포트폴리오가 만들어집니다.
          </div>
        )}

        {isEmpty ? (
          /* 빈 화면 — 입력창을 가운데 두고 예시를 보여준다 */
          <div className="ai-welcome flex-1 flex flex-col min-h-0 overflow-y-auto">
            {guided && <ol className="purchase-steps" aria-label="매수 기록 단계">
              {steps.map((label, index) => (
                <li key={index} aria-current={index === step ? "step" : undefined}>
                  <span aria-hidden>{index < step ? "✓" : index + 1}</span>
                  {index < step && purchase && (first || index > 0) ? (
                    <button type="button" aria-label={(index ? "수량" : "종목") + " 수정"} onClick={() => {
                      changePurchase(index ? { ...purchase, qty: undefined } : undefined);
                      setInput(index ? purchase.qty || "" : purchase.name);
                      requestAnimationFrame(() => inputRef.current?.select());
                    }}>{label}</button>
                  ) : label}
                </li>
              ))}
            </ol>}
            <h2 id="purchase-question" aria-live="polite" className="text-center text-3xl font-bold mb-5">
              {guided ? ["어떤 종목을 기록할까요?", "몇 주를 샀나요?", "한 주에 얼마를 냈나요?"][step]
                : "오늘은 무엇이 궁금하세요?"}
            </h2>
            {composer}
            {guided ? <>
              {invalid && <p role="alert" className="text-center text-sm text-destructive mt-2">
                {purchase?.qty ? "주당 가격을 입력해 주세요. 예) " + priceExample : "수량을 입력해 주세요. 예) 10주"}
              </p>}
              {step < 2 ? <div className="purchase-choices" role="group" aria-label={step ? "수량 예시" : "종목 예시"}>
                {(step ? ["1주", "5주", "10주"] : firstExamples).map(value =>
                  <button key={value} type="button" onClick={() => void send(value)}>{value}</button>)}
              </div> : <p className="mt-3 text-center text-sm text-muted-foreground">다음 화면에서 확인 후 저장해 주세요.</p>}
              {purchase ? <button type="button" className="mx-auto mt-4 text-sm text-muted-foreground" onClick={() => changePurchase()}>처음으로</button>
                : <button type="button" className="mx-auto mt-5 text-sm text-muted-foreground" onClick={() => void send(simulation)}>{simulation} ↗</button>}
            </> : <div className="ai-suggestions">
              {showCards && <div className="ai-picks">
                <Sparkles size={15} aria-hidden /> 맞춤 질문
                <button type="button" onClick={() => setQuestionPage(p => p + 1)}>
                  <RefreshCw size={13} aria-hidden /> 다른 질문
                </button>
              </div>}
              <div className={showCards ? "ai-questions ai-cards" : "ai-questions"} role="group" aria-label="추천 질문">
                {suggestions.map(({ question, label, popular: hot }) => (
                  <button key={question} type="button" disabled={pending}
                    onClick={() => void send(question)}>
                    {label && <span className="ai-category" aria-hidden>
                      {label}{hot && <b title="최근 30일간 많이 물어본 주제">인기</b>}
                    </span>}
                    {question}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>}
          </div>
        ) : (
          <div ref={chatRef} className="ai-chat flex flex-col flex-1 overflow-y-auto min-h-0">
            {/* 대화 */}
            <div className="flex-auto shrink-0 space-y-4 py-4">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground space-y-2">
                      <p className="whitespace-pre-wrap break-words">{displayStockText(m.text, stocks)}</p>
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="space-y-2">
                    {m.kind === "text" && m.guide ? (
                      <QuestionGuide {...m.guide} holdings={holdings}
                        onPick={m === latest && !pending ? text => {
                          setInput(text);
                          inputRef.current?.focus();
                        } : undefined} />
                    ) : m.kind === "text" && !m.tone ? <AnswerText news={m.isNews} text={displayStockText(m.text, stocks)} /> : <p
                      className={`text-sm leading-relaxed whitespace-pre-wrap break-words [word-break:keep-all] ${
                        m.kind === "text" && m.tone === "error" ? "text-destructive" : "text-muted-foreground"
                      }`}
                    >
                      {displayStockText(m.text, stocks)}
                    </p>}
                    {m.kind === "text" && m.analysis && (
                      <button className="text-primary text-sm" onClick={() => openPanel(m.analysis!)}>
                        {displayStockText(m.analysis, stocks)} 다시 보기 →
                      </button>
                    )}
                    {m.kind === "text" && m.sources && m.sources.length > 0 && (
                      <SourceList sources={m.sources} />
                    )}
                    {m.kind === "text" && m === messages[messages.length - 1] && lastNews && !lastNews.detailed && (
                      <NewsDetailButton news={lastNews} holdings={holdings} disabled={pending}
                        onAsk={(label, request) => send(label, request)} />
                    )}
                    {m.kind === "text" && m.clarify && m === messages[messages.length - 1] && (
                      <div className="flex flex-wrap gap-2">
                        {["내 포트폴리오 요약", "보유 종목 하루 뉴스", "오늘 미장 요약"].map(label =>
                          <button key={label} disabled={pending} className="rounded-full border px-3 py-1.5 text-xs hover:bg-accent"
                            onClick={() => send(label)}>{label}</button>)}
                      </div>
                    )}
                    {m.kind === "text" && m.replyId && conversation && (
                      <AnswerFeedback conversation={conversation} replyId={m.replyId} initial={m.vote} disabled={writing > 0} />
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
            <div className="sticky bottom-0 shrink-0 bg-white pt-2 pb-4">
              {showExamples && <div className="desk-tabs ai-examples">
                {examples.map((x, i) => (
                  <button key={x} disabled={pending} onClick={() => send(x)}>
                    <span className="lg:hidden">{quickLabels[i]}</span>
                    <span className="hidden lg:inline">{x}</span>
                  </button>
                ))}
              </div>}
              <div className={showExamples ? "pt-3" : undefined}>{composer}</div>
            </div>
          </div>
        )}
      </div>
      {active && (
        <section ref={resultRef} className="desk-panel overflow-auto min-h-0">
          <div className="desk-tabs ai-results mb-5 border-b pb-2">
            {panels.map((name) => (
              <div className="flex items-center" key={name}>
                <button aria-pressed={active === name} onClick={() => setActive(name)}>
                  {displayStockText(name, stocks)}
                </button>
                <button
                  aria-label={displayStockText(name, stocks) + " 닫기"}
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
            <MiniPortfolio key={portfolioId + ":" + revision} portfolioId={portfolioId} holdings={holdings} savedCodes={savedCodes} boughtCodes={boughtCodes} prices={stockPrices} />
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
