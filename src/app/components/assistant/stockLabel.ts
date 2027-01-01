type Security = { stockCd: string; stockNmKo?: string | null; stockNm?: string | null };

export function domesticCode(code: string) {
  return /^(?:\d{6}|[A-Z0-9]{6}\.K[SQX])$/i.test(code);
}

export function stockLabel(stock: Security) {
  const name = [stock.stockNmKo, stock.stockNm].find(s => s?.trim() && !domesticCode(s.trim()));
  return name?.trim() || stock.stockCd;
}

export function tickerLabel(stock: Security) {
  return domesticCode(stock.stockCd) ? stockLabel(stock) : stock.stockCd;
}

// Only replace known tickers. A bare six-digit amount must remain a number.
export function displayStockText(text: string, stocks: Security[]) {
  return (text ?? "").replace(/(?<![A-Za-z0-9.])(?:[A-Z0-9]{6}\.K[SQX]|\d{6}(?= · |\s+\d+(?:\.\d+)?주|\s{2,}[+-]))(?![A-Za-z0-9])/gi, code => {
    const stock = stocks.find(s => s.stockCd === code);
    return stock ? stockLabel(stock) : code;
  });
}
