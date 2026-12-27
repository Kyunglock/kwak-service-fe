import { BriefingHistory } from './BriefingHistory';
import { TradeAssistantDialog } from "./TradeAssistantDialog";
import { useState, useEffect, useCallback, useRef } from "react";
import { Briefcase, FolderOpen, Settings } from "lucide-react";
import type { PortfolioResponse, StockPrice, PortfolioItemResponse, TransactionResponse } from "@/app/types";
import {
  getPortfolioDashboard,
  getPortfolioDetail,
  getPortfoliosByUser,
} from "@/app/services/portfolioService";
import { removeTransaction } from "@/app/services/transactionService";
import { getStocksWithPrice, type StockWithPrice } from "@/app/services/stockService";
import { TradeDialog } from "@/app/components/portfolio/TradeDialog";
import { EditTradeDialog } from "@/app/components/portfolio/EditTradeDialog";
import { ManagePortfolioDialog } from "@/app/components/portfolio/ManagePortfolioDialog";
import { PositionList } from "@/app/components/portfolio/PositionList";
import { TradeHistoryList } from "@/app/components/portfolio/TradeHistoryList";
import { HoldingsDesk } from "./HoldingsDesk";
import { loadPriceHistory, type PriceHistory } from "./portfolioPriceHistory";
import { PortfolioActions } from "./PortfolioActions";
import { MarketBriefingModal } from "@/app/components/market/MarketBriefingModal";

interface PortfolioProps {
  stockPrices?: Record<string, StockPrice>;
}

export function Portfolio({ stockPrices }: PortfolioProps) {
  const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([]);
  const [currentPortfolioId, setCurrentPortfolioId] = useState<number>(0);
  const [positions, setPositions] = useState<PortfolioItemResponse[]>([]);
  const [transactions, setTransactions] = useState<TransactionResponse[]>([]);
  const [tradeDialogStocks, setTradeDialogStocks] = useState<StockWithPrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isManagePortfolioOpen, setIsManagePortfolioOpen] = useState(false);
  const [openTradeAfterPortfolio, setOpenTradeAfterPortfolio] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionResponse | null>(null);

  // positions에 stock 정보가 embed되어 있으므로 별도 stocks API 불필요
  const stocks: StockWithPrice[] = positions.map((pos) => ({
    stockCd: pos.stockCd,
    stockNm: pos.stockNm ?? pos.stockCd,
    stockNmKo: pos.stockNmKo,
    sector: pos.sector ?? "",
    sectorKo: pos.sectorKo ?? "",
    priceDt: pos.priceDt ?? "",
    openPrice: 0,
    highPrice: 0,
    lowPrice: 0,
    closePrice: pos.closePrice ?? 0,
    volume: 0,
  }));

  const latestRequest = useRef<symbol | null>(null);
  const [history, setHistory] = useState<PriceHistory>();
  const historyRequest = useRef<AbortController | null>(null);

  // 탭 최초 진입 — 1 call로 포트폴리오 목록 + positions + transactions 수신
  useEffect(() => {
    const request = Symbol();
    latestRequest.current = request;
    (async () => {
      setLoading(true);
      try {
        const res = await getPortfolioDashboard();
        if (request !== latestRequest.current) return;
        const data = res.data.data;
        const list = data.portfolios ?? [];
        setPortfolios(list);
        const defaultId = data.activePortfolioId ?? list[0]?.portfolioId ?? 0;
        setCurrentPortfolioId(defaultId);
        setPositions(data.positions ?? []);
        setTransactions(data.transactions ?? []);
        const controller = new AbortController();
        historyRequest.current = controller;
        void loadPriceHistory(data.positions ?? [], data.transactions ?? [], controller.signal)
          .then(result => {
            if (!controller.signal.aborted) setHistory(current => current ?? result);
          });
      } catch {
        // apiClient 인터셉터에서 에러 처리됨
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    })();
    return () => {
      latestRequest.current = null;
      historyRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (openTradeAfterPortfolio && currentPortfolioId) {
      setOpenTradeAfterPortfolio(false);
      setAssistantOpen(true);
    }
  }, [openTradeAfterPortfolio, currentPortfolioId]);

  // 조회 중에는 기존 카드를 유지하고 최신 응답의 ID와 내역을 함께 반영한다.
  const fetchPortfolioDetail = useCallback(async (portfolioId: number) => {
    if (!portfolioId) return;
    const request = Symbol();
    latestRequest.current = request;
    setPendingId(portfolioId);
    try {
      const res = await getPortfolioDetail(portfolioId);
      if (request !== latestRequest.current) return;
      const data = res.data.data;
      // 차트와 보유 내역은 같은 계좌의 데이터로 한 번에 교체한다.
      const controller = historyRequest.current ??= new AbortController();
      const nextHistory = await loadPriceHistory(
        data.positions ?? [], data.transactions ?? [], controller.signal, history,
      );
      if (request !== latestRequest.current) return;
      setHistory(nextHistory);
      setCurrentPortfolioId(portfolioId);
      setPositions(data.positions ?? []);
      setTransactions(data.transactions ?? []);
    } catch {
      // apiClient 인터셉터에서 에러 처리됨
    } finally {
      if (request === latestRequest.current) {
        setPendingId(null);
        setLoading(false);
      }
    }
  }, [history]);

  const handleTradeComplete = useCallback(async () => {
    await fetchPortfolioDetail(currentPortfolioId);
  }, [fetchPortfolioDetail, currentPortfolioId]);

  const fetchPortfolios = useCallback(async () => {
    try {
      const response = await getPortfoliosByUser();
      const list = response.data.data ?? [];
      setPortfolios(list);
      if (list.length > 0) {
        setCurrentPortfolioId((prev) => prev || list[0].portfolioId);
      }
    } catch {
      // apiClient 인터셉터에서 에러 처리됨
    }
  }, []);

  const handleDeleteTransaction = async (tx: TransactionResponse) => {
    if (!confirm(`${tx.stockCd} ${tx.transType === "BUY" ? "매수" : "매도"} 내역을 삭제할까요?`)) return;
    try {
      await removeTransaction(tx.transId);
      await fetchPortfolioDetail(currentPortfolioId);
    } catch {
      // apiClient 인터셉터에서 에러 처리됨
    }
  };

  // TradeDialog는 전체 종목 검색이 필요 — 다이얼로그 첫 오픈 시에만 로드
  const openManualTrade = () => {
    setAssistantOpen(false);
    if (tradeDialogStocks.length === 0) {
      getStocksWithPrice()
        .then((res) => setTradeDialogStocks(res.data.data ?? []))
        .catch(() => {});
    }
    setIsAddDialogOpen(true);
  };

  const handleAddClick = useCallback(() => {
    if (!currentPortfolioId) {
      setOpenTradeAfterPortfolio(true);
      setIsManagePortfolioOpen(true);
    } else {
      setAssistantOpen(true);
    }
  }, [currentPortfolioId]);

  const handlePortfolioChange = useCallback(async () => {
    await fetchPortfolios();
  }, [fetchPortfolios]);

  const handlePortfolioDeleted = useCallback(
    (deletedId: number) => {
      const remaining = portfolios.filter(p => p.portfolioId !== deletedId);
      setPortfolios(remaining);
      if (currentPortfolioId === deletedId) {
        setCurrentPortfolioId(0);
        setPositions([]);
        setTransactions([]);
        if (remaining.length) void fetchPortfolioDetail(remaining[0].portfolioId);
      }
    },
    [portfolios, currentPortfolioId, fetchPortfolioDetail],
  );

  const renderHistory = (history: TransactionResponse[]) => (
    <TradeHistoryList
      transactions={history}
      stocks={stocks}
      onEdit={setEditingTransaction}
      onDelete={handleDeleteTransaction}
      onAddClick={handleAddClick}
    />
  );
  return (
    <div className="space-y-5">
      {/* 시황 브리핑 모달 — 탭 진입 시 자동, summaryDt당 1회. 데이터 없음/실패 시 안 뜸 */}
      <MarketBriefingModal />

      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Briefcase className="w-5 h-5 text-primary" />
        내 포트폴리오
      </h2>

      {/* 포트폴리오 탭 */}
      <div className="flex items-center gap-2 flex-wrap">
        {portfolios.map((p) => (
          <button
            key={p.portfolioId}
            aria-pressed={currentPortfolioId === p.portfolioId}
            aria-busy={pendingId === p.portfolioId}
            onClick={() => {
              if (p.portfolioId !== (pendingId ?? currentPortfolioId)) void fetchPortfolioDetail(p.portfolioId);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-all border ${
              currentPortfolioId === p.portfolioId
                ? "bg-accent border-primary/40 text-primary"
                : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
            }`}
          >
            <FolderOpen className="w-3 h-3" />
            <span>{p.portfolioNm}</span>
          </button>
        ))}
        {!!currentPortfolioId && <BriefingHistory key={currentPortfolioId} portfolioId={currentPortfolioId} />}
        <button
          disabled={pendingId !== null}
          onClick={() => setIsManagePortfolioOpen(true)}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-faint-foreground hover:text-foreground hover:bg-accent transition-colors border border-dashed border-border"
        >
          <Settings className="w-3 h-3" />
          {portfolios.length === 0 ? "포트폴리오 만들기" : "관리"}
        </button>
      </div>

      {/* 다이얼로그들 */}
      <ManagePortfolioDialog
        open={isManagePortfolioOpen}
        onOpenChange={setIsManagePortfolioOpen}
        portfolios={portfolios}
        currentPortfolioId={currentPortfolioId}
        onPortfolioChange={handlePortfolioChange}
        onPortfolioDeleted={handlePortfolioDeleted}
      />
      {assistantOpen && (
        <TradeAssistantDialog
          key={`trade-assistant-${currentPortfolioId}`}
          portfolioId={currentPortfolioId}
          portfolioName={portfolios.find(p => p.portfolioId === currentPortfolioId)?.portfolioNm}
          holdings={positions}
          onClose={() => setAssistantOpen(false)}
          onManual={openManualTrade}
          onSaved={handleTradeComplete}
        />
      )}
      <TradeDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        currentPortfolioId={currentPortfolioId}
        positions={positions}
        onTradeComplete={handleTradeComplete}
        stocks={tradeDialogStocks}
      />
      <EditTradeDialog
        open={editingTransaction !== null}
        onOpenChange={(open) => {
          if (!open) setEditingTransaction(null);
        }}
        transaction={editingTransaction}
        onEditComplete={handleTradeComplete}
      />

      <div className="space-y-5" aria-busy={pendingId !== null}
        ref={node => { if (node) node.inert = pendingId !== null && pendingId !== currentPortfolioId; }}>
        {(loading || !currentPortfolioId || !positions.length) && <PortfolioActions onAddClick={handleAddClick} />}
        {loading || !positions.length ? (
          <PositionList
            positions={positions}
            loading={loading}
            stockPrices={stockPrices}
            stocks={stocks}
            onAddClick={handleAddClick}
          />
        ) : null}
        {!loading &&
          (currentPortfolioId && positions.length ? (
            <HoldingsDesk
              history={history}
              onAddClick={handleAddClick}
              portfolioId={currentPortfolioId}
              positions={positions}
              transactions={transactions}
              stockPrices={stockPrices}
            >
              {renderHistory}
            </HoldingsDesk>
          ) : (
            renderHistory(transactions)
          ))}
      </div>
    </div>
  );
}
