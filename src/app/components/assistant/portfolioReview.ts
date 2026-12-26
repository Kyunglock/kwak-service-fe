import type { TransactionResponse } from "@/app/types";

export type Trade = Pick<
  TransactionResponse,
  | "stockCd"
  | "transType"
  | "qty"
  | "price"
  | "transDt"
  | "currency"
  | "tax"
  | "fee"
>;
export type Point = { stockCd: string; date: string; close: number };
export const starters = [
  "매도한 주식을 계속 보유했다면?",
  "S&P500에 투자했다면?",
  "배당과 환차익을 포함한 총손익은?",
  "내 매매 습관은 어때?",
  "오늘 내 종목은 얼마나 움직였어?",
];
export const prompts = {
  hold: ["가장 아쉬운 매도", "내 매매 습관은 어때?", "S&P500과 비교"],
  SPY: ["그럼 QQQ는?", "매수일별로 보여줘", "안 팔았다면?"],
  QQQ: ["그럼 SPY는?", "매수일별로 보여줘", "안 팔았다면?"],
  profit: ["종목별로는?", "환차익만 보여줘", "받은 배당금"],
  habits: ["물타기 내역", "어떻게 개선해?", "가장 아쉬운 매도"],
  daily: ["하락 종목만", "상승 종목만", "보유 종목 하루 뉴스"],
  dividend: ["배당 포함 총손익", "예상 배당 분석", "S&P500과 비교"],
};
export type Topic = keyof typeof prompts;
export function reviewTopic(text: string, prev?: Topic): Topic | undefined {
  const q = text.toUpperCase().replace(/[\s?？!.,]/g, "");
  if (
    /매도안했|안팔았|팔지않았|매도하지않|안팔고|안매도|계속보유했|아쉬운매도|안팔면/.test(
      q,
    )
  )
    return "hold";
  if (
    /S&P500|SNP500|에스앤피|SPY|QQQ|나스닥/.test(q) &&
    (/비교|투자했다면|샀다면|투자했으면|넣었다면|대신샀|수익률이좋/.test(q) ||
      ((prev === "SPY" || prev === "QQQ") &&
        /^(그럼|그러면)?(QQQ|SPY|나스닥|S&P500)(는|은|로는)?$/.test(q)))
  )
    return /QQQ|나스닥/.test(q) ? "QQQ" : "SPY";
  if (
    /환차익|환차손|환손익|환율손익|총손익|총수익금|지금까지얼마벌|총얼마벌|실제로얼마벌|배당.*(얼마벌|손익|수익금|매매수익)/.test(
      q,
    )
  )
    return "profit";
  if (
    /투자습관|매매습관|매매패턴|매매내역.*습관|물타기내역|물타기를?자주|매매기록.*습관/.test(
      q,
    )
  )
    return "habits";
  if (
    /(계좌|포트폴리오|내종목|내수익률|보유종목).*(떨어|하락|올랐|상승|왜내렸|얼마나움직|등락|손실원인)/.test(
      q,
    )
  )
    return "daily";
  if (
    prev &&
    /^(그럼)?(종목별로|종목별|자세히|상세내역|각종목별로)(는|은|보여줘|알려줘)?$/.test(
      q,
    )
  )
    return prev;
  if (prev === "daily" && /^(하락|상승)종목만/.test(q)) return prev;
  if (prev === "habits" && /^(그럼)?(어떻게|뭘|어디를)?(개선|고쳐)/.test(q))
    return prev;
  if ((prev === "SPY" || prev === "QQQ") && /매수일별/.test(q)) return prev;
}

export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const won = (n: number) =>
  n.toLocaleString("ko-KR", { style: "currency", currency: "KRW" });
export const date = (t: Trade) => t.transDt.slice(0, 10);
export const signed = (t: Trade) =>
  (t.transType === "BUY" ? 1 : -1) * Number(t.qty);
export const sum = <T>(xs: T[], value: (x: T) => number) =>
  xs.reduce((n, x) => n + value(x), 0);

export function review(
  topic: Topic,
  text: string,
  trades: Trade[],
  prices: Point[],
) {
  const money = trades[0]?.currency === "KRW" ? won : usd;
  const q = text.replace(/\s/g, "");
  const codes = [...new Set(trades.map((t) => t.stockCd))];
  const series = (code: string) =>
    prices
      .filter((p) => p.stockCd === code && p.close > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  const latest = (code: string) => series(code).slice(-1)[0];
  const buys = trades.filter((t) => t.transType === "BUY");
  const sells = trades.filter((t) => t.transType === "SELL");
  if (topic === "habits") {
    const adds: string[] = [];
    let repeats = 0;
    const weights = codes
      .map((code) => {
        let qty = 0,
          cost = 0;
        for (const t of trades.filter((t) => t.stockCd === code)) {
          if (t.transType === "BUY") {
            if (qty > 0) {
              repeats++;
              if (t.price < cost / qty)
                adds.push(
                  date(t) +
                    " " +
                    code +
                    " · 평단 " +
                    money(cost / qty) +
                    " → 매수 " +
                    money(t.price),
                );
            }
            cost += t.qty * t.price;
          } else cost = qty > t.qty ? cost * (1 - t.qty / qty) : 0;
          qty += signed(t);
        }
        return {
          code,
          amount: sum(
            buys.filter((t) => t.stockCd === code),
            (t) => t.qty * t.price,
          ),
        };
      })
      .sort((a, b) => b.amount - a.amount);
    const top = weights[0],
      share = top.amount / sum(weights, (w) => w.amount);
    if (!buys.length || !Number.isFinite(share))
      return "매수 기록이 부족합니다.";
    if (/종목별/.test(q))
      return [
        "종목별 누적 매수금",
        ...weights
          .filter((w) => w.amount > 0)
          .map(
            (w) =>
              w.code +
              "  " +
              money(w.amount) +
              " · " +
              ((100 * w.amount) / sum(weights, (x) => x.amount)).toFixed(1) +
              "%",
          ),
      ].join("\n");
    if (/물타기내역/.test(q))
      return adds.length
        ? "당시 평단보다 낮게 추가 매수한 기록\n" + adds.join("\n")
        : "평단 아래에서 추가 매수한 기록이 없어요.";
    const tip =
      share >= 0.5
        ? top.code +
          " 매수금이 누적 매수금의 절반 이상이에요. 다음 매수 전 종목별 한도와 현재 비중을 확인해 보세요."
        : adds.length
          ? "평단 아래에서 추가 매수한 날의 투자 근거와 손실 한도를 다시 확인해 보세요."
          : "매수 이유와 매도 조건을 기록해 두면 계획대로 거래했는지 비교할 수 있어요.";
    if (/개선|고쳐/.test(q))
      return (
        tip +
        "\n다음 거래 전 투자 근거, 최대 투자금, 재검토 조건을 적고 다음 달에 실제 매매 기록과 대조해 보세요."
      );
    return [
      "누적 매수금의 " +
        (share * 100).toFixed(1) +
        "%가 " +
        top.code +
        "에 집중됐어요.",
      "매수 " +
        buys.length +
        "건 · 매도 " +
        sells.length +
        "건 · 추가 매수 " +
        repeats +
        "건 중 평단 아래 매수 " +
        adds.length +
        "건",
      "점검할 습관 · " + tip,
      "거래 금액 기준이며 반복 매수 자체가 손실 원인이라는 뜻은 아니에요.",
    ].join("\n");
  }
  if (topic === "hold") {
    if (!sells.length) return "매도 기록이 없어요.";
    const rows = codes
      .flatMap((code) => {
        const sold = sells.filter((t) => t.stockCd === code);
        if (!sold.length) return [];
        const p = latest(code);
        if (!p || sold.some((t) => date(t) > p.date)) return [];
        const value = sum(sold, (t) => t.qty * p.close);
        return [
          {
            code,
            value,
            diff: value - sum(sold, (t) => t.qty * t.price),
            day: p.date,
          },
        ];
      })
      .sort((a, b) => b.diff - a.diff);
    const missing = [...new Set(sells.map((t) => t.stockCd))].filter(
      (c) => !rows.some((r) => r.code === c),
    );
    if (!rows.length) return "매도 이후 종가가 없어 계산하지 못했어요.";
    const best = /아쉬운/.test(q);
    return [
      best
        ? rows[0].diff > 0
          ? "계속 보유했다면 차익이 가장 컸을 종목 · " + rows[0].code
          : "현재 평가액이 매도 대금을 넘는 종목은 없어요."
        : "매도 수량을 보유했다면 " +
          money(sum(rows, (r) => r.value)) +
          " · 매도 대금 대비 " +
          money(sum(rows, (r) => r.diff)),
      ...(best ? rows.filter((r) => r.diff > 0).slice(0, 1) : rows).map(
        (r) =>
          r.code +
          " (" +
          r.day +
          ") " +
          money(r.value) +
          " · 차이 " +
          money(r.diff),
      ),
      missing.length ? "종가 부족으로 제외 · " + missing.join(", ") : "",
      "매도분만 최신 종가로 평가했어요. 배당·비용·매도금 재투자는 제외했어요.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (topic === "SPY" || topic === "QQQ") {
    const points = series(topic),
      end = points.slice(-1)[0];
    if (!end || !buys.length) return "비교할 매수 기록 또는 ETF 종가가 없어요.";
    const rows = buys.flatMap((t) => {
      const p = points.find((x) => x.date >= date(t));
      if (!p || Date.parse(p.date) - Date.parse(date(t)) > 7 * 86400000)
        return [];
      const cost = t.qty * t.price;
      return [
        {
          code: t.stockCd,
          day: p.date,
          cost,
          value: (cost / p.close) * end.close,
        },
      ];
    });
    if (!rows.length) return "매수일에 대응하는 " + topic + " 종가가 없어요.";
    const cost = sum(rows, (r) => r.cost),
      value = sum(rows, (r) => r.value);
    const lines = [
      topic +
        " 평가액 " +
        money(value) +
        " (" +
        end.date +
        ") · 손익 " +
        money(value - cost),
      "누적 매수금 " +
        money(cost) +
        " · 단순 수익률 " +
        ((value / cost - 1) * 100).toFixed(2) +
        "%",
    ];
    const original = buys.map((t) =>
      series(t.stockCd).find((p) => p.date === end.date),
    );
    if (rows.length === buys.length && original.every(Boolean)) {
      const held = sum(
        buys.map((t, i) => t.qty * original[i]!.close),
        (n) => n,
      );
      lines.push(
        "원래 종목도 계속 보유했다면 " +
          money(held) +
          " · " +
          topic +
          "과의 차이(ETF − 원래 종목) " +
          money(value - held),
      );
    }
    if (rows.length < buys.length)
      lines.push(
        "종가 부족으로 매수 " + (buys.length - rows.length) + "건 제외",
      );
    if (/매수일별|종목별|자세히/.test(q))
      lines.push(
        ...rows.map(
          (r) =>
            r.day +
            " " +
            r.code +
            " → " +
            topic +
            " " +
            money(r.cost) +
            " → " +
            money(r.value),
        ),
      );
    return [
      ...lines,
      "각 매수금으로 당일 또는 다음 거래일 종가에 소수점 매수한 가정입니다. 매도·비용·배당은 제외했어요.",
    ].join("\n");
  }
  const rows = codes
    .flatMap((code) => {
      const pts = series(code),
        p = pts.slice(-1)[0],
        prev = pts[pts.length - 2];
      const qty = sum(
        trades.filter((t) => t.stockCd === code),
        signed,
      );
      if (qty <= 0 || !p || !prev) return [];
      return [{ code, day: p.date, change: qty * (p.close - prev.close) }];
    })
    .sort((a, b) => a.change - b.change);
  const day = rows
    .map((r) => r.day)
    .sort()
    .slice(-1)[0];
  const current = rows.filter((r) => r.day === day);
  if (!current.length)
    return "최근 두 거래일의 종가가 있는 보유 종목이 없어요.";
  const selected = current.filter((r) =>
    /하락종목만/.test(q)
      ? r.change < 0
      : /상승종목만/.test(q)
        ? r.change > 0
        : true,
  );
  const missing = codes.filter(
    (c) =>
      sum(
        trades.filter((t) => t.stockCd === c),
        signed,
      ) > 0 && !current.some((r) => r.code === c),
  );
  return [
    day +
      (/하락종목만/.test(q)
        ? " 하락 종목 합계 "
        : /상승종목만/.test(q)
          ? " 상승 종목 합계 "
          : " 보유 종목 등락 추정 ") +
      money(sum(selected, (r) => r.change)),
    ...selected.map((r) => r.code + "  " + money(r.change)),
    !selected.length ? "해당 종목 없음" : "",
    missing.length ? "종가 부족으로 제외 · " + missing.join(", ") : "",
    "현재 보유량 × 전 거래일 대비 종가 차이입니다. 장중 매매와 환율은 반영하지 않았어요.",
  ]
    .filter(Boolean)
    .join("\n");
}
