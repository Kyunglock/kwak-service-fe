import { withExchangeRate } from "@/app/contexts/withExchangeRate";
import { Card } from "@/app/components/ui/layout/card";
import { Button } from "@/app/components/ui/form/button";
import { Briefcase, Plus, Loader2, TrendingUp, TrendingDown } from "lucide-react";
import type { StockPrice, PortfolioItemResponse } from "@/app/types";
import type { StockWithPrice } from "@/app/services/stockService";
import { useCurrency } from "@/app/contexts/CurrencyContext";
import { CHART_COLORS_10 } from "@/app/theme/tokens";

const WEIGHT_COLORS = CHART_COLORS_10;

interface PositionListProps {
  positions: PortfolioItemResponse[];
  loading: boolean;
  stockPrices?: Record<string, StockPrice>;
  stocks?: StockWithPrice[];
  onAddClick: () => void;
}

function PositionListView({ positions, loading, stockPrices, stocks = [], onAddClick }: PositionListProps) {
  const { convert, currency } = useCurrency();

  // 실시간(SSE) 시세가 있으면 우선, 없으면 포지션에 embed된 최근 종가 사용
  const getCurrentPrice = (pos: PortfolioItemResponse): number | null => {
    const live = stockPrices?.[pos.stockCd];
    if (live) return live.currentPrice;
    return pos.closePrice ?? null;
  };

  function getStockName(stockCd: string, posCurrency: string): { main: string; sub?: string } {
    const stock = stocks.find((s) => s.stockCd === stockCd);
    if (posCurrency === "KRW") {
      // 한국 종목은 종목코드 없이 종목명만 표시
      const name = stock?.stockNmKo || stock?.stockNm;
      return { main: name ?? stockCd };
    }
    return { main: stockCd, sub: stock?.stockNmKo };
  }

  const totalCurrentValue = positions.reduce((sum, pos) => {
    const price = getCurrentPrice(pos);
    const val = price ? price * pos.holdQty : pos.buyAmount;
    return sum + convert(val, pos.currency);
  }, 0);

  const totalInvestment = positions.reduce((sum, pos) => {
    return sum + convert(pos.buyAmount, pos.currency);
  }, 0);

  const totalProfit = totalCurrentValue - totalInvestment;
  const totalProfitPct = totalInvestment > 0 ? (totalProfit / totalInvestment) * 100 : 0;

  const stockDetails = positions.map((pos) => {
    const price = getCurrentPrice(pos);
    const currentValNative = price ? price * pos.holdQty : pos.buyAmount;
    const currentValConverted = convert(currentValNative, pos.currency);
    const buyAmountConverted = convert(pos.buyAmount, pos.currency);
    const profit = currentValConverted - buyAmountConverted;
    const profitPercent = buyAmountConverted > 0 ? (profit / buyAmountConverted) * 100 : 0;
    const weight = totalCurrentValue > 0 ? (currentValConverted / totalCurrentValue) * 100 : 0;
    const buyPriceConverted = convert(pos.buyPrice, pos.currency);
    const currentPriceConverted = price !== null ? convert(price, pos.currency) : null;

    return {
      stockCd: pos.stockCd,
      holdQty: pos.holdQty,
      buyPriceConverted,
      currentPriceConverted,
      buyAmountConverted,
      currentValueConverted: currentValConverted,
      profit,
      profitPercent,
      weight,
      nativeCurrency: pos.currency,
    };
  }).sort((a, b) => b.currentValueConverted - a.currentValueConverted);

  function fmtConverted(amount: number): string {
    if (currency === "KRW") {
      return `₩${Math.round(amount).toLocaleString("ko-KR")}`;
    }
    return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-primary" />
          보유 종목
        </h3>
        <Card className="p-10 text-center bg-card border-border">
          <Loader2 className="w-8 h-8 text-primary mx-auto mb-3 animate-spin" />
          <p className="text-sm text-muted-foreground">포트폴리오를 불러오는 중...</p>
        </Card>
      </div>
    );
  }

  if (positions.length === 0) {
    return (
      <div className="space-y-4">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-primary" />
          보유 종목
        </h3>
        <Card className="p-12 text-center bg-card border-border">
          <Briefcase className="w-12 h-12 text-faint-foreground mx-auto mb-3" />
          <p className="text-sm text-muted-foreground mb-4">아직 보유 종목이 없습니다.</p>
          <Button size="sm" onClick={onAddClick} className="bg-primary hover:bg-primary-strong">
            <Plus className="w-4 h-4 mr-1.5" />
            첫 종목 추가하기
          </Button>
        </Card>
      </div>
    );
  }

  const profitColor = totalProfit >= 0 ? "text-up" : "text-down";
  const profitBg = totalProfit >= 0 ? "bg-up/10 border-up/20" : "bg-muted border-border";

  return (
    <div className="space-y-4">
      {/* 섹션 헤더 */}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-primary" />
          보유 종목
          <span className="text-xs text-faint-foreground font-normal">{positions.length}개</span>
        </h3>
      </div>

      {/* 4개 통계 카드 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card rounded-xl p-3.5 border border-border">
          <p className="text-xs text-muted-foreground mb-1">총 평가금액</p>
          <p className="text-base font-bold text-foreground leading-tight">{fmtConverted(totalCurrentValue)}</p>
        </div>
        <div className={`rounded-xl p-3.5 border ${profitBg}`}>
          <p className="text-xs text-muted-foreground mb-1">총 손익</p>
          <div className="flex items-center gap-1">
            {totalProfit >= 0
              ? <TrendingUp className="w-3.5 h-3.5 text-up flex-shrink-0" />
              : <TrendingDown className="w-3.5 h-3.5 text-down flex-shrink-0" />
            }
            <p className={`text-base font-bold leading-tight ${profitColor}`}>
              {totalProfit >= 0 ? "+" : ""}{fmtConverted(totalProfit)}
            </p>
          </div>
        </div>
        <div className={`rounded-xl p-3.5 border ${profitBg}`}>
          <p className="text-xs text-muted-foreground mb-1">수익률</p>
          <p className={`text-base font-bold leading-tight ${profitColor}`}>
            {totalProfitPct >= 0 ? "+" : ""}{totalProfitPct.toFixed(2)}%
          </p>
          <p className="text-xs text-faint-foreground mt-0.5 truncate">
            원금 {fmtConverted(totalInvestment)}
          </p>
        </div>
        <div className="bg-card rounded-xl p-3.5 border border-border">
          <p className="text-xs text-muted-foreground mb-1">종목 수</p>
          <p className="text-base font-bold text-foreground leading-tight">{positions.length}개</p>
          <p className="text-xs text-faint-foreground mt-0.5">
            {stockDetails.filter(s => s.profit >= 0).length}↑ / {stockDetails.filter(s => s.profit < 0).length}↓
          </p>
        </div>
      </div>

      {/* 종목 테이블 */}
      <Card className="bg-card border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-card">
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-medium text-muted-foreground tracking-wide">종목</th>
                {/* 모바일: 현재가·매수가 합친 단일 컬럼 / sm 이상: 별도 컬럼 */}
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide whitespace-nowrap sm:hidden">현재가/매수</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide hidden sm:table-cell">매수가</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide hidden sm:table-cell">현재가</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide">평가금액</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide">손익</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-medium text-muted-foreground tracking-wide hidden lg:table-cell">비중</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {stockDetails.map((stock, i) => {
                const { main: displayName, sub: displaySub } = getStockName(stock.stockCd, stock.nativeCurrency);
                return (
                  <tr key={stock.stockCd} className="hover:bg-accent transition-colors group">
                    <td className="px-3 sm:px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        {/* 종목 색상 인디케이터 */}
                        <div
                          className="w-1.5 h-8 rounded-full flex-shrink-0"
                          style={{ backgroundColor: WEIGHT_COLORS[i % WEIGHT_COLORS.length] }}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-foreground">{displayName}</span>
                          </div>
                          <div className="text-xs text-faint-foreground mt-0.5">
                            {displaySub && <span className="mr-1.5">{displaySub}</span>}
                            {stock.holdQty.toLocaleString("en-US")}주
                          </div>
                        </div>
                      </div>
                    </td>
                    {/* 모바일: 현재가 위 + 매수가 아래로 합쳐 표시 */}
                    <td className="px-3 sm:px-4 py-3.5 text-right whitespace-nowrap sm:hidden">
                      <div className="text-sm">
                        {stock.currentPriceConverted !== null
                          ? <span className="text-foreground">{fmtConverted(stock.currentPriceConverted)}</span>
                          : <span className="text-faint-foreground">-</span>
                        }
                      </div>
                      <div className="text-xs text-faint-foreground mt-0.5">
                        {fmtConverted(stock.buyPriceConverted)}
                      </div>
                    </td>
                    <td className="px-3 sm:px-4 py-3.5 text-right text-sm text-muted-foreground whitespace-nowrap hidden sm:table-cell">
                      {fmtConverted(stock.buyPriceConverted)}
                    </td>
                    <td className="px-3 sm:px-4 py-3.5 text-right text-sm whitespace-nowrap hidden sm:table-cell">
                      {stock.currentPriceConverted !== null
                        ? <span className="text-muted-foreground">{fmtConverted(stock.currentPriceConverted)}</span>
                        : <span className="text-faint-foreground">-</span>
                      }
                    </td>
                    <td className="px-3 sm:px-4 py-3.5 text-right whitespace-nowrap">
                      <span className="text-sm font-semibold text-foreground">
                        {fmtConverted(stock.currentValueConverted)}
                      </span>
                    </td>
                    <td className="px-3 sm:px-4 py-3.5 text-right whitespace-nowrap">
                      <div className={`text-sm font-bold ${stock.profit >= 0 ? "text-up" : "text-down"}`}>
                        {stock.profit >= 0 ? "+" : ""}{stock.profitPercent.toFixed(2)}%
                      </div>
                      <div className={`text-xs mt-0.5 ${stock.profit >= 0 ? "text-up/70" : "text-down/70"}`}>
                        {stock.profit >= 0 ? "+" : "-"}{fmtConverted(Math.abs(stock.profit))}
                      </div>
                    </td>
                    <td className="px-3 sm:px-4 py-3.5 text-right hidden lg:table-cell">
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="text-xs text-muted-foreground">{stock.weight.toFixed(1)}%</span>
                        <div className="w-16 bg-card rounded-full h-1">
                          <div
                            className="h-1 rounded-full transition-all"
                            style={{
                              width: `${Math.min(stock.weight, 100)}%`,
                              backgroundColor: WEIGHT_COLORS[i % WEIGHT_COLORS.length],
                            }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export const PositionList = withExchangeRate(PositionListView);
