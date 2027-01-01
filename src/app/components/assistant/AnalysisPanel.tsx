import { tickerLabel } from "./stockLabel";
import { useState, useEffect } from 'react';
import { getPortfolioDetail } from '@/app/services/portfolioService';
import { getDividendsByPortfolio } from '@/app/services/dividendService';
import { useCurrency } from '@/app/contexts/CurrencyContext';
import type { PortfolioItemResponse, DividendHistoryRecord } from '@/app/types';
import { CurrencyToggleButton } from '../ui/CurrencyToggleButton';
import { InsightsDashboard } from '../market/InsightsDashboard';

export function AnalysisPanel({ title, id }: { title: string; id: number }) {
  const { convert, currency } = useCurrency();
  const [rows, setRows] = useState<PortfolioItemResponse[]>();
  const [div, setDiv] = useState<Record<string, DividendHistoryRecord[]>>({});
  const [error, setError] = useState(false);
  const [target, setTarget] = useState(25);
  const [symbol, setSymbol] = useState('');
  const fmt = (v: number) =>
    v.toLocaleString(currency === 'USD' ? 'en-US' : 'ko-KR', { style: 'currency', currency });
  const dividend = title === '배당 분석';
  useEffect(() => {
    if (!id || title === '투자 성향 점검') return;
    let current = true;
    Promise.all([getPortfolioDetail(id), dividend ? getDividendsByPortfolio(id) : null])
      .then(([p, d]) => {
        if (current) {
          setRows(p.data.data.positions ?? []);
          setDiv(d?.data.data ?? {});
        }
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [id, dividend, title]);
  if (title === '투자 성향 점검') return <InsightsDashboard profileOnly />;
  if (!id || error) return <p>포트폴리오를 불러올 수 없습니다.</p>;
  if (!rows) return <p>분석 자료를 불러오는 중…</p>;
  if (!rows.length) return <p>선택한 포트폴리오에 보유 종목이 없습니다.</p>;
  const monthly = Array<number>(12).fill(0);
  const values = rows
    .map((p) => {
      for (const r of div[p.stockCd] ?? []) {
        const month = Number((r.paymentDt || r.exDate).slice(5, 7)) - 1;
        if (month >= 0 && month < 12)
          monthly[month] += convert(Number(r.dividend) * p.holdQty, p.currency);
      }
      return {
        code: p.stockCd,
        name: p.stockNmKo || tickerLabel(p),
        value: convert(p.closePrice == null ? p.buyAmount : p.holdQty * p.closePrice, p.currency),
      };
    })
    .sort((a, b) => b.value - a.value);
  const total = values.reduce((a, v) => a + v.value, 0);
  const item = values.find((v) => v.code === symbol) || values[0];
  if (title.includes(' · ')) {
    const [ticker, kind] = title.split(' · ');
    const row = rows.find((r) => r.stockCd === ticker);
    const pos = values.find((v) => v.code === ticker);
    if (!row || !pos) return <p>현재 보유하지 않은 종목입니다.</p>;
    const profit = pos.value - convert(row.buyAmount, row.currency);
    return (
      <div className="space-y-5">
        <h3>
          {row.stockNmKo || tickerLabel(row)} · {kind}
        </h3>
        <CurrencyToggleButton />
        <p>
          보유 수량 {row.holdQty}주 · 비중 {total ? ((pos.value * 100) / total).toFixed(1) : 0}%
        </p>
        <strong className="text-2xl">{fmt(pos.value)}</strong>
        <p>평균단가 {fmt(convert(row.buyPrice, row.currency))}</p>
        {row.closePrice == null ? (
          <p>종가가 없어 매수 금액으로 표시합니다.</p>
        ) : (
          <>
            <p>
              최근 종가 {fmt(convert(row.closePrice, row.currency))} · {row.priceDt}
            </p>
            {kind === '손익 분석' && (
              <p>
                평가 손익 {fmt(profit)} · 수익률{' '}
                {row.buyAmount
                  ? ((profit / convert(row.buyAmount, row.currency)) * 100).toFixed(2) + '%'
                  : '—'}
              </p>
            )}
            {kind === '매수 미리보기' && (
              <p>
                1주 추가 시 {row.holdQty + 1}주 · 예상 평균단가{' '}
                {fmt(convert((row.buyAmount + row.closePrice) / (row.holdQty + 1), row.currency))}. 실제
                거래는 저장하지 않습니다.
              </p>
            )}
          </>
        )}
      </div>
    );
  }
  const annual = monthly.reduce((a, v) => a + v, 0);
  return (
    <div className="space-y-6 mt-6">
      <div className="flex items-center justify-between">
        <h3>{dividend ? '연간 예상 배당금' : '목표 비중 시뮬레이션'}</h3>
        <CurrencyToggleButton />
      </div>
      {dividend ? (
        <>
          <strong className="text-3xl text-primary">{fmt(annual)}</strong>
          {annual > 0 ? (
            <div className="flex gap-1 sm:gap-2 items-end h-60">
              {monthly.map((v, i) => (
                <div
                  key={i}
                  className="text-center flex-1 min-w-0 text-xs whitespace-nowrap"
                  title={fmt(v)}
                >
                  <div
                    className="bg-primary rounded-t-sm mx-auto w-3/4 mb-2"
                    style={{ height: Math.max(2, (180 * v) / Math.max(...monthly)) }}
                  />
                  {i + 1}
                  <span className="hidden sm:inline">월</span>
                </div>
              ))}
            </div>
          ) : (
            <p>최근 배당 기록이 없습니다.</p>
          )}
          <small>
            최근 1년의 주당 배당금과 현재 보유량 기준입니다. 지급일이 없으면 배당락일을 사용합니다.
          </small>
          {Array.from({ length: 4 }, (_, i) => (
            <div className="flex justify-between border-b py-2" key={i}>
              {i + 1}분기 <b>{fmt(monthly.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b, 0))}</b>
            </div>
          ))}
        </>
      ) : (
        <>
          <select
            aria-label="대상 종목"
            className="border p-2"
            value={item.code}
            onChange={(e) => setSymbol(e.target.value)}
          >
            {values.map((v) => (
              <option key={v.code} value={v.code}>
                {v.name}
              </option>
            ))}
          </select>
          <p>
            현재 비중 {total ? ((item.value / total) * 100).toFixed(1) : 0}% → 목표 비중 {target}%
          </p>
          <input
            className="w-full"
            aria-label="목표 비중"
            type="range"
            min={0}
            max={100}
            value={target}
            onChange={(e) => setTarget(+e.target.value)}
          />
          <p>현재 평가금액 {fmt(item.value)}</p>
          <p>목표 평가금액 {fmt((total * target) / 100)}</p>
          <h3>조정 금액 {fmt((total * target) / 100 - item.value)}</h3>
          <small>
            총자산을 고정한 가정입니다. 종가가 없으면 매수 금액으로 계산합니다. 수수료와 세금은 제외하며
            주문은 실행되지 않습니다.
          </small>
        </>
      )}
    </div>
  );
}
