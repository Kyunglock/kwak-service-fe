import type { PortfolioItemResponse } from '@/app/types';
export type Holding = Pick<PortfolioItemResponse, 'stockCd' | 'sectorKo' | 'sector' | 'currency'> & {
  name: string;
  value: number;
};
export const modes = ['종목', '섹터', '통화'] as const;
export type Mode = typeof modes[number];
const colors = ['#255ee5', '#16a394', '#f3a53c', '#8964d7', '#e36678', '#44a5d3', '#667a42', '#bf668d'];

export function allocationKey(p: Holding, mode: Mode) {
  return mode === '종목' ? p.stockCd : mode === '통화'
    ? p.currency?.trim().toUpperCase() || '기타' : p.sectorKo || p.sector || '기타';
}

export function breakdown(holdings: Holding[], mode: Mode) {
  const groups = new Map<string, { label: string; value: number }>();
  for (const p of holdings) {
    if (!Number.isFinite(p.value) || p.value <= 0) continue;
    const key = allocationKey(p, mode);
    const label = mode === '종목' ? p.name : key;
    groups.set(key, { label, value: (groups.get(key)?.value ?? 0) + p.value });
  }
  const parts = [...groups].sort((a, b) => b[1].value - a[1].value);
  const total = parts.reduce((sum, [, p]) => sum + p.value, 0);
  let offset = 0;
  return parts.map(([key, p], i) => {
    const share = p.value / total * 100;
    const color = colors[i] ?? 'hsl(' + (i * 137.508 % 360) + ' 54% 48%)';
    const slice = { ...p, key, share, color, offset, percent: share < 0.1 ? '<0.1%' : share.toFixed(1) + '%' };
    offset += share;
    return slice;
  });
}
