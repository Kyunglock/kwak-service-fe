// theme.css :root 의 사본. CSS 변수를 쓸 수 없는 곳(recharts 의 SVG 속성 등)에서만 쓴다.
// 값을 바꿀 땐 theme.css 와 함께 바꾼다 — tokens.test.ts 가 둘의 일치를 검사한다.
export const THEME = {
  background: '#F1F4F9',
  card: '#FFFFFF',
  muted: '#F2F5FA',
  accent: '#EAF2FF',
  border: '#DCE4EF',
  borderSoft: '#E9EFF8',
  foreground: '#14243D',
  mutedForeground: '#53657F',
  faintForeground: '#566982',
  primary: '#205BE1',
  primaryStrong: '#1847B8',
  primaryForeground: '#FFFFFF',
  up: '#BB2241',
  down: '#205FD1',
  success: '#066B59',
  warning: '#875507',
  destructive: '#BA2944',
} as const;

// 차트 계열색. 앞 5색은 진한 톤(흰 라벨), CHART_COLORS_10 의 뒤 5색은 같은 계열의 옅은 톤(갈색 라벨).
export const CHART_COLORS = ['#205BE1', '#066B59', '#875507', '#395598', '#7152BE'] as const;

// 10색이 필요한 파이·막대(종목·배당 비중)용: 진한 5색 + 같은 계열의 옅은 5색 (모두 불투명)
export const CHART_COLORS_10 = [...CHART_COLORS, '#E8B79C', '#B7CDB0', '#EBCB8B', '#AFC2DD', '#D9B8C6'] as const;

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** 차트 조각(면) 위에 얹는 라벨 색: 흰색과 본문 갈색 중 대비가 큰 쪽. */
export const chartLabelColor = (fill: string): string => {
  const l = luminance(fill);
  const onWhite = 1.05 / (l + 0.05);
  const onInk = (l + 0.05) / (luminance(THEME.foreground) + 0.05);
  return onWhite >= onInk ? '#FFFFFF' : THEME.foreground;
};
