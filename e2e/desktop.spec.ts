import { test, expect } from '@playwright/test';
async function mockDashboard(page: import('@playwright/test').Page, account: { layout?: unknown; historyDays?: number } = {}) {
  const payload = btoa(JSON.stringify({ sub: 'demo', exp: 4102444800 }));
  await page
    .context()
    .addCookies([
      { name: 'accessToken', value: 'test.' + payload + '.test', url: 'http://127.0.0.1:4173' },
    ]);
  const portfolios = [{ portfolioId: 1, portfolioNm: '내 포트폴리오' }];
  const positions = ['AAPL', 'NVDA', 'MSFT', 'XOM', 'JNJ', 'GOOGL', 'AMD'].map((stockCd, i) => ({
    stockCd,
    holdQty: 10,
    buyPrice: 80,
    buyAmount: 800,
    currency: 'USD',
    closePrice: 100 + i,
    sectorKo: ['기술주', '통신', '헬스케어'][i % 3],
  }));
  const transactions = positions.map((p, i) => ({
    ...p,
    transId: i,
    transDt: '2025-01-01',
    transType: 'BUY',
    qty: 10,
    price: 80,
    amount: 800,
  }));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (!['xhr', 'fetch', 'eventsource'].includes(req.resourceType())) return route.continue();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/exchange-rates/latest'))
      return route.fulfill({ json: { rate: 1400, observedAt: new Date().toISOString() } });
    let data: unknown = null;
    if (path.endsWith('/portfolios/1/briefing-news')) data = [
      { ticker: 'AMD', title: 'AMD 관련 기사', date: '2026-12-24' },
      { ticker: 'JNJ', title: 'JNJ 관련 기사', date: '2026-12-24' },
    ];
    if (path.endsWith('/portfolios/1/layout')) {
      if (req.method() === 'PUT') account.layout = req.postDataJSON();
      data = account.layout ?? null;
    }
    if (path.endsWith('/trades/capture/text'))
      data = { draftId: 1, items: [{ ...transactions[0], qty: 2, lineNo: 1, rawName: '애플' }] };
    if (path.endsWith('/trades/capture/confirm')) {
      positions[0].holdQty += 2;
      positions[0].buyAmount += 160;
      data = { savedCount: 1, failedCount: 0, results: [{ lineNo: 1, saved: true, stockCd: "AAPL" }] };
    }
    if (path.endsWith('/stocks/price/with-company')) data = positions;
    if (path.endsWith('/users/me')) data = { nickname: '테스트' };
    if (path.endsWith('/portfolios')) data = portfolios;
    if (path.endsWith('/dashboard') || path.endsWith('/detail'))
      data = { portfolios, positions, transactions, activePortfolioId: 1 };
    if (path.endsWith('/history/batch'))
      data = positions.flatMap((p) =>
        Array.from({ length: account.historyDays ?? 20 }, (_, i) => ({
          stockCd: p.stockCd,
          date: new Date(Date.now() - ((account.historyDays ?? 20) - i) * 86400000).toISOString().slice(0, 10),
          close: 100 + i + Math.sin(i) * 4,
        })),
      );
    if (path.includes('/dividends/')) data = { AAPL: [{ dividend: 1, exDate: '2026-02-01' }] };
    if (path.endsWith('/weather'))
      data = {
        scores: [{ name: '나', player: 1, hits: 3, total: 4, streak: 3, average: 2 }],
        forecasts: [1, 2, 3, 4].map((i) => ({
          id: i,
          name: '나',
          player: 1,
          mine: true,
          ticker: 'AAPL',
          direction: 'UP',
          benchmark: '^IXIC',
          hit: i !== 1,
          finishedAt: '2026-11-0' + i,
          excess: i === 1 ? -10 : 2,
          stockReturn: 2,
          indexReturn: 0,
        })),
        best: null,
        worst: null,
      };
    await route.fulfill({ json: { success: true, data } });
  });
  return errors;
}
test('초안에서는 예상 평단가만 표시하고 저장하면 보유 종목을 연다', async ({ page }) => {
  const errors = await mockDashboard(page);
  await page.route('**/portfolios/1/briefing-catalysts', r => r.fulfill({ json: { data: [
    { ticker: 'AAPL', type: 'POSITIVE', title: '서비스 매출 증가', detail: '구독 매출이 늘었습니다.', impact: 3, baseDt: '2026-12-24' },
    { ticker: 'AAPL', type: 'NEGATIVE', title: '부품 원가 부담', impact: 2, baseDt: '2026-12-24' },
    { ticker: 'NVDA', type: 'POSITIVE', title: '다른 종목 분석', impact: 3 },
  ] } }));
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('분석 대상').locator('option[value="AAPL"]')).toHaveCount(1);
  const input = page.getByLabel('메시지 입력');
  await expect(page.locator('.ai-composer input[type="file"]')).toHaveCount(0);
  await expect(page.getByText('화면 캡처')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '보내기' })).toBeDisabled();
  await input.fill('애플 2주 매수 단가 80달러');
  await input.press('Enter');
  const apple = page.getByLabel('현재 보유 종목').locator('li').filter({ hasText: 'AAPL' });
  await expect(page.locator('.mini-preview')).toContainText('12주');
  const price = page.getByRole('spinbutton').last();
  await price.fill('110');
  await expect(page.locator('.mini-preview')).toContainText('$85.00');
  await expect(page.locator('.mini-book')).toHaveCount(0);
  await price.fill('80');
  await page.setViewportSize({ width: 375, height: 740 });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.mini-total')).toBeInViewport();
  const toggle = apple.getByRole('button');
  await expect(toggle).toBeInViewport();
  await expect(toggle).toContainText('호재 1건');
  await expect(toggle).toContainText('악재 1건');
  const empty = page.getByLabel('현재 보유 종목').getByRole('button', { name: /MSFT/ });
  await expect(empty).toContainText('호재·악재 없음');
  await expect(empty).toBeDisabled();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('서비스 매출 증가', { exact: false })).toBeInViewport();
  await toggle.click();
  await expect(page.locator('.purchase-news')).toHaveCount(0);
  await toggle.click();
  const detail = page.getByText('구독 매출이 늘었습니다.');
  await expect(detail).toBeHidden();
  await page.locator('.purchase-news summary').first().click();
  await expect(detail).toBeInViewport();
  await page.locator('.purchase-news summary').first().click();
  await expect(detail).toBeHidden();
  await expect(page.getByText('부품 원가 부담', { exact: false })).toBeVisible();
  await expect(page.getByText('다른 종목 분석', { exact: false })).toHaveCount(0);
  const nvidia = page.getByLabel('현재 보유 종목').getByRole('button', { name: /NVDA/ });
  await expect(nvidia).toContainText('호재 1건');
  await expect(nvidia).not.toContainText('악재');
  await nvidia.click();
  await expect(page.getByText('다른 종목 분석')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await nvidia.click();
  await expect(page.locator('.purchase-news')).toHaveCount(0);
  await expect(page.locator('.mini-book')).toBeVisible();
  await expect(page.locator('.mini-ring')).toContainText('7종목');
  await expect(page.getByLabel('현재 보유 종목').locator('li').first()).toContainText('AAPL');
  await expect(apple).toContainText('12주');
  await expect(apple).toContainText(/평단가 (?:US)?\$80\.00/);
  expect(await page.locator('.mini-book').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('.mini-preview')).toHaveCount(0);
  await expect(page.locator('.mini-total')).toHaveText('$7,410.00');
  await expect(apple).toContainText('+25.00%');
  expect(errors).toEqual([]);
});
test('휴대폰에서 대화와 분석 결과를 전환하고 작성 중인 내용을 유지한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('분석 대상')).toBeVisible();
  await page.getByLabel('메시지 입력').fill('연간 예상 배당금은 얼마야?');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.getByRole('heading', { name: '연간 예상 배당금' })).toBeVisible();
  await expect(page.locator('textarea')).toBeHidden();
  await page.getByRole('button', { name: '대화', exact: true }).click();
  const input = page.getByLabel('메시지 입력');
  await expect(input).toBeInViewport();
  await input.fill('작성 중');
  await page.getByRole('button', { name: /분석 결과/ }).click();
  await page.getByLabel('배당 분석 닫기').click();
  await expect(input).toHaveValue('작성 중');
  await page.setViewportSize({ width: 320, height: 480 });
  await expect(input).toBeInViewport();
  await input.fill('리밸런싱 제안해줘');
  await page.getByLabel('보내기').click();
  await expect(page.getByText('목표 비중 시뮬레이션')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(errors).toEqual([]);
});
test('포트폴리오, 요청 기반 분석 탭과 예측 배지', async ({ page }) => {
  const errors = await mockDashboard(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?tab=portfolio');
  await expect(page.locator('.holdings tbody').first().locator('tr')).toHaveCount(7);
  await page.locator('.holdings tbody tr').first().click();
  const detail = page.getByLabel('상세 종목', { exact: true });
  const history = page.locator('.tx tbody tr');
  const filter = page.getByLabel('매매 내역 종목', { exact: true });
  await expect(detail).toHaveValue('AMD');
  await expect(history).toHaveCount(7);
  await filter.selectOption('AMD');
  await page.locator('[data-card="stocks"] tbody tr').filter({ hasText: 'NVDA' }).click();
  await expect(detail).toHaveValue('NVDA');
  await expect(history).toHaveCount(1);
  await expect(history).toContainText('AMD');
  await filter.selectOption('');
  await expect(history).toHaveCount(7);
  await page.locator('nav').getByText('AI 어시스턴트').click();
  await expect(page.locator('.ai-solo')).toBeVisible();
  for (const text of ['배당 분석해줘', '리밸런싱 제안해줘', '배당 분석해줘']) {
    await page.locator('textarea').fill(text);
    await page.locator('textarea').press('Enter');
  }
  await expect(page.getByRole('heading', { name: '연간 예상 배당금' })).toBeVisible();
  await page.getByLabel('배당 분석 닫기').click();
  await page.getByLabel('리밸런싱 제안 닫기').click();
  await expect(page.locator('.ai-solo')).toBeVisible();
  await page.getByLabel('분석 대상').selectOption('NVDA');
  await page.getByRole('button', { name: '손익 분석', exact: true }).click();
  await expect(page.getByLabel('NVDA · 손익 분석 닫기')).toBeVisible();
  await expect(page.getByText(/평가 손익.*수익률/)).toBeVisible();
  await expect(page.locator('nav').getByText('주식 일기예보')).toHaveCount(0);
  await page.goto('/?tab=weather');
  await expect(page.locator('.wx-miss')).toContainText('-10.00%p');
  await page.locator('.wx-person').first().click();
  await expect(page.locator('dialog[open]')).toContainText('3연승 · 달성');
  expect(errors).toEqual([]);
});

test('종목을 선택해도 미장 질문은 원문으로 보내고 근거를 두 건까지만 표시한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const question = '어제 미장어땠어?';
  await page.route('**/api/v1/qa/ask', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ text: question });
    await route.fulfill({
      json: {
        success: true,
        data: {
          questionType: 'MARKET_BRIEFING',
          answer: '미국 증시 요약입니다.',
          sources: [1, 2, 3].map((n) => ({ kind: 'NEWS', title: '시황 기사 ' + n })),
        },
      },
    });
  });
  await page.goto('/?tab=assistant');
  await page.getByLabel('분석 대상').selectOption('NVDA');
  await page.locator('textarea').fill(question);
  await page.locator('textarea').press('Enter');
  await expect(page.getByText('미국 증시 요약입니다.')).toBeVisible();
  await expect(page.getByText(/^시황 기사 /)).toHaveText(['시황 기사 1', '시황 기사 2']);
  expect(errors).toEqual([]);
});

test('다른 종목을 선택해도 어제 규글 어땠어 질문은 종목을 덧붙이지 않는다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const question = '어제 규글 어땠어?';
  await page.route('**/api/v1/qa/ask', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ text: question });
    await route.fulfill({ json: { success: true, data: { questionType: 'DAY_NEWS', answer: '알파벳 C (GOOG) 뉴스' } } });
  });
  await page.goto('/?tab=assistant');
  await page.getByLabel('분석 대상').selectOption('NVDA');
  await page.locator('textarea').fill(question);
  await page.locator('textarea').press('Enter');
  await expect(page.getByText('알파벳 C (GOOG) 뉴스')).toBeVisible();
  expect(errors).toEqual([]);
});

test('보유 종목 하루 뉴스의 여러 표현을 선택한 포트폴리오로 조회한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const requests: unknown[] = [];
  await page.route('**/api/v1/qa/ask', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: { success: true, data: { answer: '보유 종목 뉴스 ' + requests.length } } });
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('기록할 포트폴리오')).toBeVisible();
  await page.getByLabel('메시지 입력').fill('보유 종목의 오늘 뉴스 요약해줘');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.getByText('보유 종목 뉴스 1')).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.ai-chat .ai-examples')).toHaveCount(0);
    await expect(page.getByLabel('메시지 입력')).toBeInViewport();
  }
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.getByLabel('분석 대상').selectOption('NVDA');
  await expect(page.locator('.ai-chat .ai-examples button')).toHaveCount(3);
  const text = '내가 가진 종목들 하루사이에 있었던 일 알려줘';
  await page.locator('textarea').fill(text);
  await page.locator('textarea').press('Enter');
  await expect(page.getByText('보유 종목 뉴스 2')).toBeVisible();
  await page.locator('textarea').fill('보유종하루뉴스');
  await page.locator('textarea').press('Enter');
  await expect(page.getByText('보유 종목 뉴스 3')).toBeVisible();
  expect(requests).toEqual([
    { text: '보유 종목의 오늘 뉴스 요약해줘', holdingsNewsPortfolioId: 1 },
    { text, holdingsNewsPortfolioId: 1 },
    { text: '보유종하루뉴스', holdingsNewsPortfolioId: 1 },
  ]);
  expect(errors).toEqual([]);
});

test('모호한 입력은 매매 초안 대신 명령 검색을 요청하고 예시를 표시한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const text = '오늘 저녁 메뉴 추천해줘';
  await page.route('**/api/v1/qa/ask', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ text, commandContext: { portfolioId: 1, stockCd: 'NVDA' } });
    await route.fulfill({ json: { success: true, data: {
      questionType: 'UNKNOWN', answer: '이렇게 물어봐 주세요. 애플 어제 무슨 일 있었어?',
    } } });
  });
  await page.goto('/?tab=assistant');
  await page.getByLabel('분석 대상').selectOption('NVDA');
  await page.locator('textarea').fill(text);
  await page.locator('textarea').press('Enter');
  await expect(page.getByText('이 질문에는 아직 답하기 어려워요.')).toBeVisible();
  const guide = page.getByRole('group', { name: '이어서 물어볼 질문' });
  await expect(guide.getByRole('button')).toHaveCount(3);
  await expect(page.getByText(/이렇게 물어봐 주세요/)).toHaveCount(0);
  await guide.getByText('NVDA 올해 최고가는?').click();
  await expect(page.getByLabel('메시지 입력')).toHaveValue('NVDA 올해 최고가는?');
  await expect(page.getByLabel('메시지 입력')).toBeFocused();
  expect(errors).toEqual([]);
});

test('모바일에서 예측 질문에 관련 질문을 제안하고 선택한 문장만 입력한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDashboard(page);
  let requests = 0;
  await page.route('**/api/v1/qa/ask', route => {
    requests++;
    return route.fulfill({ json: { success: true, data: {
      questionType: 'UNKNOWN', answer: '주식과 투자 관련 질문에 답할 수 있어요. 이렇게 물어봐 주세요.',
    } } });
  });
  await page.goto('/?tab=assistant');
  const input = page.getByLabel('메시지 입력');
  await input.fill('엔비디아 내일 오를까?');
  await page.getByRole('button', { name: '보내기' }).click();
  await expect(page.getByText('내일 주가는 예측하기 어려워요.')).toBeVisible();
  const guide = page.getByRole('group', { name: '이어서 물어볼 질문' });
  await expect(guide.getByRole('button')).toHaveCount(3);
  expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await guide.getByText('엔비디아 최근 뉴스 알려줘').click();
  await expect(input).toHaveValue('엔비디아 최근 뉴스 알려줘');
  expect(requests).toBe(1);
});

test('계정에 저장한 카드 크기와 위치를 다른 기기에서 불러온다', async ({ page, browser }) => {
  const account = {};
  const errors = await mockDashboard(page, account);
  await page.setViewportSize({ width: 1650, height: 1100 });
  await page.goto('/?tab=portfolio');
  const card = page.locator('[data-card="trend"]');
  const edit = page.getByRole('button', { name: '배치 편집' });
  await edit.click();
  const original = (await card.boundingBox())!;
  const drag = async (selector: string, dx: number, dy: number) => {
    const handle = card.locator(selector);
    await handle.hover();
    const b = (await handle.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 14 });
    await page.mouse.up();
  };
  await drag('.react-resizable-handle', -240, 64);
  await expect.poll(async () => (await card.boundingBox())!.width).toBeLessThan(original.width - 100);
  await expect.poll(async () => (await card.boundingBox())!.height).toBeGreaterThan(original.height + 30);
  await drag('.card-grip', 220, 0);
  await expect.poll(async () => (await card.boundingBox())!.x).toBeGreaterThan(original.x + 100);
  await page.getByText('배치 저장', { exact: true }).click();
  await expect(edit).toBeEnabled();
  const other = await browser.newPage({ viewport: { width: 1650, height: 1100 } });
  await mockDashboard(other, account);
  await other.goto('/?tab=portfolio');
  const synced = other.locator('[data-card="trend"]');
  await expect(other.getByRole('button', { name: '배치 편집' })).toBeEnabled();
  await expect.poll(async () => (await synced.boundingBox())!.width).toBeLessThan(original.width - 100);
  await expect.poll(async () => (await synced.boundingBox())!.x).toBeGreaterThan(original.x + 100);
  await other.close();
  await page.reload();
  await expect(edit).toBeEnabled();
  await expect.poll(async () => (await card.boundingBox())!.width).toBeLessThan(original.width - 100);
  await expect.poll(async () => (await card.boundingBox())!.x).toBeGreaterThan(original.x + 100);
  await edit.click();
  await page.getByText('기본 배치', { exact: true }).click();
  await page.getByText('배치 저장', { exact: true }).click();
  await expect.poll(async () => (await card.boundingBox())!.width).toBe(original.width);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await card.boundingBox())?.width ?? Infinity).toBeLessThan(390);
  await edit.click();
  await expect(page.locator('.card-grip')).toHaveCount(8);
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.locator('.card-grip')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('기존 브라우저 배치는 계정 설정이 없을 때 한 번만 가져온다', async ({ page }) => {
  const account = {};
  await mockDashboard(page, account);
  await page.setViewportSize({ width: 1650, height: 1100 });
  await page.addInitScript(() => {
    const cards = ['summary', 'trend', 'allocation', 'stocks', 'history'].map((i, n) =>
      ({ i, x: 0, y: n * 10, w: 12, h: 10 }));
    localStorage.setItem('portfolio-layout:v1:1:12', JSON.stringify(cards));
  });
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() === 'PUT' && request.url().includes('/layout')) writes.push(request.url());
  });
  await page.goto('/?tab=portfolio');
  const edit = page.getByRole('button', { name: '배치 편집' });
  await expect(edit).toBeEnabled();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain('initial=true');
  await page.reload();
  await expect(edit).toBeEnabled();
  expect(writes).toHaveLength(1);
});

test('숨긴 카드를 계정에 저장하고 다시 추가하거나 편집을 취소한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  await page.goto('/?tab=portfolio');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const edit = page.getByRole('button', { name: '배치 편집' });
  const trend = page.locator('[data-card="trend"]');
  await edit.click();
  await click('자산 추이 숨기기');
  await expect(trend).toHaveCount(0);
  await click('배치 저장');
  await expect(edit).toBeEnabled();
  await page.reload();
  await expect(edit).toBeEnabled();
  await expect(trend).toHaveCount(0);
  await edit.click();
  await click('자산 추이 추가');
  await expect(trend).toBeVisible();
  await click('취소');
  await expect(trend).toHaveCount(0);
  await edit.click();
  for (const label of ['자산 요약', '섹터별 비중', '종목별 비중', '통화별 비중', '보유 종목', '종목 상세', '매매 내역']) {
    await click(label + ' 숨기기');
  }
  await click('배치 저장');
  await expect(page.locator('[data-card]')).toHaveCount(0);
  await edit.click();
  await click('자산 추이 추가');
  await click('배치 저장');
  await expect(edit).toBeEnabled();
  await page.reload();
  await expect(edit).toBeEnabled();
  await expect(page.locator('[data-card]')).toHaveCount(1);
  await expect(trend).toBeVisible();
  await edit.click();
  await click('기본 배치');
  await expect(page.locator('[data-card]')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('기존 배치에 배당 카드 두 개를 추가하고 월별 지급 내역을 확인한다', async ({ page }) => {
  const cards = ['summary', 'trend', 'allocation', 'stocks', 'history'].map((i, n) =>
    ({ i, x: 0, y: n * 10, w: 12, h: 10, hidden: false }));
  const errors = await mockDashboard(page, { layout: { cols: 12, cards } });
  const now = new Date(Date.now() + 9 * 3600000);
  const month = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 7);
  let requests = 0;
  await page.route('**/dividends/portfolio/1?limit=100', route => {
    requests++;
    return route.fulfill({ json: { success: true, data: { AAPL: [
      { dividend: 1, exDate: month(-2) + '-25', paymentDt: month(-1) + '-02' },
      { dividend: 2, exDate: month(-3) + '-10' },
      { dividend: 100, exDate: month(-12) + '-01' },
    ] } } });
  });
  await page.goto('/?tab=portfolio');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await click('배치 편집');
  await expect(page.locator('[data-card]')).toHaveCount(8);
  await click('배당금 추가');
  await click('월별 배당 내역 추가');
  const summary = page.locator('[data-card="dividends"]');
  const monthly = page.locator('[data-card="monthlyDividends"]');
  await expect(summary).toContainText('$30.00');
  await expect(summary).toContainText('월평균 $2.50');
  await expect(monthly).toContainText('$10.00');
  await expect(monthly).toContainText('지급');
  await click(month(-3) + ' 예상 배당금 $20.00');
  await expect(monthly).toContainText('배당락');
  await expect(monthly).toContainText('$20.00');
  expect(requests).toBe(1);
  await click('배치 저장');
  await expect(page.getByRole('button', { name: '배치 편집' })).toBeEnabled();
  await page.reload();
  await expect(summary).toContainText('$30.00');
  await expect(monthly).toContainText('$10.00');
  expect(errors).toEqual([]);
});

test('새 대화와 검색, 새로고침 후 이어 쓰기, 대화 삭제', async ({ page }) => {
  const errors = await mockDashboard(page);
  const turns: { id: string; question: string; answer: string }[] = [];
  await page.route('**/api/v1/qa/ask', route =>
    route.fulfill({ json: { success: true, data: { answer: '미국 증시 요약입니다.' } } }));
  await page.route('**/api/v1/qa/conversations**', async route => {
    const request = route.request();
    const id = request.url().split('/').pop()!;
    if (request.method() === 'POST') turns.push({ id, ...request.postDataJSON() });
    if (request.method() === 'DELETE') turns.splice(0);
    const data = id === 'conversations'
      ? [...turns].reverse().map(row => ({ ...row, timestamp: Date.now() }))
      : turns.filter(row => row.id === id);
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/?tab=assistant');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const ask = async (question: string) => {
    await page.getByLabel('메시지 입력').fill(question);
    await page.getByLabel('메시지 입력').press('Enter');
  };
  await ask('어제 미장어땠어?');
  await expect(page.getByText('미국 증시 요약입니다.')).toBeVisible();
  await ask('배당 분석해줘');
  await expect.poll(() => turns.length).toBe(2);
  await click('새 대화');
  await expect(page.getByText('미국 증시 요약입니다.')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.desk-menu').getByRole('heading', { name: '대화 기록' })).toBeVisible();
  await click('질문 검색');
  await page.getByRole('searchbox').fill('배당');
  await page.getByRole('button', { name: /어제 미장어땠어.*배당 분석해줘/ }).click();
  await expect(page.getByText('미국 증시 요약입니다.')).toBeVisible();
  await expect(page.getByText('배당 분석 다시 보기 →')).toBeVisible();
  await ask('어제 미장어땠어?');
  await expect.poll(() => turns.length).toBe(3);
  expect(new Set(turns.map(row => row.id)).size).toBe(1);
  await expect(page.locator('.desk-menu').getByRole('heading', { name: '대화 기록' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await click('어제 미장어땠어? 대화 삭제');
  await expect(page.getByText('저장된 대화가 없습니다.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('포트폴리오 비교 후 QQQ와 매수일별 후속 질문을 이어간다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/history/batch?**', route => {
    const params = new URL(route.request().url()).searchParams;
    const code = params.get('codes');
    if (code !== 'SPY' && code !== 'QQQ') return route.fallback();
    expect(params.get('years')).toBe('20');
    return route.fulfill({ json: { data: [
      { stockCd: code, date: '2025-01-02', close: 100 },
      { stockCd: code, date: '2025-02-03', close: code === 'SPY' ? 110 : 120 },
    ] } });
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('기록할 포트폴리오')).toBeVisible();
  await page.getByRole('button', { name: 'S&P500에 투자했다면?' }).click();
  await expect(page.getByText('SPY 평가액 $6,160.00')).toBeVisible();
  await expect(page.locator('.review-card').first()).toContainText('SPY 평가액 $6,160.00');
  await page.getByRole('button', { name: '그럼 QQQ는?' }).click();
  await expect(page.getByText('QQQ 평가액 $6,720.00')).toBeVisible();
  await page.getByRole('button', { name: '매수일별로 보여줘' }).click();
  await expect(page.getByText('AAPL → QQQ $800.00 → $960.00')).toBeVisible();
});

test('휴대폰 혼합 통화 계좌에서 전체 손익과 환차익을 구분한다', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await mockDashboard(page);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const positions = [{ stockCd: 'AAPL', currency: ' usd ', price: 100 }, { stockCd: '005930.KS', currency: 'KRW', price: 50000 }];
  const transactions = positions.map((p, i) => ({ ...p, transId: i, qty: 1, transType: 'BUY', transDt: '2025-01-02' }));
  await page.route('**/portfolios/1/detail', r => r.fulfill({ json: { data: { positions, transactions } } }));
  await page.route('**/markets/dividends/*', r => r.fulfill({ json: { data: [] } }));
  await page.route('**/history/batch?**', r => r.fulfill({ json: { data: [
    { stockCd: 'AAPL', date: today, close: 110 }, { stockCd: '005930.KS', date: today, close: 51000 },
  ] } }));
  await page.route('https://api.frankfurter.dev/**', r => r.fulfill({ json: { rates: { '2025-01-02': { KRW: 1300 }, [today]: { KRW: 1400 } } } }));
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('기록할 포트폴리오')).toBeVisible();
  await page.getByLabel('메시지 입력').fill('배당과 환차익을 포함한 총손익은?');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.getByText('전체 누적 손익 추정 ₩25,000')).toBeVisible();
  await expect(page.locator('.review-card').first()).toContainText('전체 누적 손익 추정 ₩25,000');
  await expect.poll(() => page.getByText('전체 누적 손익 추정 ₩25,000').evaluate(el => Math.round(el.getBoundingClientRect().top - el.parentElement!.parentElement!.getBoundingClientRect().top))).toBeGreaterThanOrEqual(0);
  await page.getByRole('button', { name: '환차익만 보여줘' }).click();
  await expect(page.getByText('AAPL  ₩10,000')).toBeVisible();
  await expect(page.locator('.ai-answer').filter({ hasText: '매매·평가손익' })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('맞춤 질문을 보거나 분석을 열어도 화면 아래로 빈 페이지가 생기지 않는다', async ({ page }) => {
  await mockDashboard(page);
  await page.goto('/?tab=assistant');
  const questions = page.getByRole('group', { name: '추천 질문', exact: true });
  await expect(questions.getByRole('button')).toHaveCount(4);
  async function checkPage() {
    await expect.poll(() => page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return [window.scrollY, document.documentElement.scrollHeight - innerHeight,
        document.documentElement.scrollWidth - innerWidth];
    })).toEqual([0, 0, 0]);
  }
  for (const [width, height] of [[1366, 768], [375, 667], [320, 480]]) {
    await page.setViewportSize({ width, height });
    await expect(questions.getByRole('button').last()).toBeInViewport({ ratio: 1 });
    await checkPage();
  }
  await expect(questions.getByRole('button', { name: /더 샀어/ })).toHaveCount(0);
  await page.getByLabel('메시지 입력').fill('AMD 1주 더 샀어');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.getByRole('heading', { name: /한 주에 얼마/ })).toBeVisible();
  await page.getByRole('button', { name: '처음으로' }).click();
  await page.getByLabel('메시지 입력').fill('연간 예상 배당금은 얼마야?');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.getByText('연간 예상 배당금', { exact: true })).toBeVisible();
  await checkPage();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.locator('.ai-split textarea')).toBeInViewport();
  await checkPage();
});
for (const active of [true, false]) {
  test((active ? '현재' : '다른') + ' 포트폴리오 삭제 후 남은 계좌만 표시하고 마지막 계좌는 보호한다', async ({ page }) => {
    const errors = await mockDashboard(page);
    const accounts = [{ portfolioId: 1, portfolioNm: '첫 계좌' }, { portfolioId: 2, portfolioNm: '둘째 계좌' }];
    const target = active ? 1 : 2;
    let finishLayout!: () => void;
    const deleted = new Promise<void>(resolve => { finishLayout = resolve; });
    const requests: string[] = [];
    const data = (id: number) => ({
      portfolioId: id, transactions: [],
      positions: [{ stockCd: id === 1 ? 'AAPL' : 'NVDA', holdQty: 5, buyPrice: 80, buyAmount: 400, closePrice: 100, currency: 'USD' }],
    });
    await page.route('**/api/v1/portfolios**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname.split('/portfolios')[1];
      requests.push(request.method() + ' ' + path);
      if (request.method() === 'DELETE') {
        await route.fulfill({ status: 204 });
        finishLayout();
        return;
      }
      if (active && path === '/1/layout') {
        await deleted;
        return route.fulfill({ status: 404, json: { message: '삭제된 포트폴리오' } });
      }
      if (path === '/dashboard') return route.fulfill({ json: { data: { ...data(1), portfolios: accounts, activePortfolioId: 1 } } });
      if (path === '/0/layout') return route.fulfill({ status: 404, json: { message: '포트폴리오를 찾을 수 없습니다.' } });
      if (!path) {
        await new Promise(resolve => setTimeout(resolve, 300));
        return route.fulfill({ json: { data: accounts.filter(a => a.portfolioId !== target) } });
      }
      if (path === '/2/detail') return route.fulfill({ json: { data: data(2) } });
      return route.fallback();
    });
    await page.goto('/?tab=portfolio');
    await expect(page.locator('.holdings tbody')).toContainText('AAPL');
    await expect.poll(() => requests.includes('GET /1/layout')).toBe(true);
    await page.getByRole('button', { name: '관리', exact: true }).click();
    await page.getByRole('button', { name: accounts[target - 1].portfolioNm + ' 삭제' }).click();
    await page.getByRole('button', { name: '삭제', exact: true }).click();
    await expect.poll(() => requests.includes('DELETE /' + target)).toBe(true);
    await expect(page.getByRole('dialog').getByText(accounts[target - 1].portfolioNm)).toHaveCount(0);
    await expect(page.getByRole('dialog').getByText('현재')).toBeVisible();
    await expect(page.getByRole('button', { name: /계좌 삭제$/ })).toHaveCount(0);
    await expect(page.locator('.holdings tbody')).toContainText(active ? 'NVDA' : 'AAPL');
    await expect(page).toHaveURL(/tab=portfolio/);
    expect(requests).not.toContain('GET /0/layout');
    expect(requests.filter(r => r.endsWith('/detail'))).toEqual(active ? ['GET /2/detail'] : []);
    expect(errors).toEqual([]);
  });
}

for (const width of [1280, 390]) {
  test(`대화 기록 목록만 스크롤하고 검색을 접는다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await mockDashboard(page);
    const data = Array.from({ length: 80 }, (_, i) => ({
      id: String(i), question: `저장된 질문 ${i}`, timestamp: Date.now(),
    }));
    await page.route('**/api/v1/qa/conversations', route => route.fulfill({ json: { data } }));
    await page.goto('/?tab=assistant');
    if (width < 1024) await page.getByRole('button', { name: '메뉴 열기' }).click();
    const history = page.getByRole('region', { name: '대화 기록' });
    const last = history.getByText('저장된 질문 79', { exact: true });
    await expect(last).toBeAttached();
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(history.getByRole('heading')).toBeInViewport();
    await expect(page.getByRole('button', { name: '로그아웃' })).toBeInViewport();
    await expect(history.getByText(/질문 [0-9]+개/)).toHaveCount(0);
    await expect(history.getByRole('searchbox')).toHaveCount(0);
    await history.getByRole('button', { name: '질문 검색' }).click();
    const input = history.getByRole('searchbox');
    await expect(input).toBeFocused();
    await input.fill('질문 79');
    await expect(last).toBeInViewport();
    await input.press('Escape');
    await expect(input).toHaveCount(0);
    await expect(history.getByText('저장된 질문 0', { exact: true })).toBeAttached();
  });
}

test('보유 종목 질문에서 순위와 관련 기사로 이어지고 피드백을 저장한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const requests: string[] = [];
  await page.route('**/qa/ask', route => {
    requests.push(route.request().postDataJSON().text);
    return route.fulfill({ json: { data: { answer: '뉴스 요약', questionType: 'STOCK_NEWS' } } });
  });
  await page.route('**/history/batch?**', route => route.fulfill({ json: { data:
    ['AAPL','NVDA'].flatMap((stockCd, i) => [9, 1].map(offset => ({
      stockCd, date: new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10),
      close: offset === 9 ? 100 : i ? 80 : 110,
    }))),
  } }));
  let vote = '';
  await page.route('**/feedback/**', route => {
    vote = new URL(route.request().url()).searchParams.get('vote') || '';
    return route.fulfill({ json: { data: vote } });
  });
  await page.goto('/?tab=assistant');
  const ask = async (text: string) => {
    await page.getByLabel('메시지 입력').fill(text);
    await page.getByLabel('메시지 입력').press('Enter');
  };
  await ask('내 포트폴리오 종목들 요새 어때?');
  await expect(page.getByText(/상승 1 · 하락 1/)).toBeVisible();
  await expect(page.locator('.ai-answer strong')).toHaveCount(2);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator('.ai-answer').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await ask('그중에 제일 안 좋은 건?');
  await expect(page.locator('.ai-answer').filter({ hasText: /등락률이 가장 낮은 종목/ })).toContainText('NVDA');
  await ask('왜 올랐어?');
  await expect(page.getByText(/상승하지 않았어요/)).toContainText('20.00% 하락');
  expect(requests).toEqual(['보유 종목 하루 뉴스']);
  await ask('왜 떨어졌어?');
  await expect(page.getByText(/NVDA · 최근 7일 관련 소식/)).toBeVisible();
  expect(requests).toEqual(['보유 종목 하루 뉴스', 'NVDA 최근 7일 뉴스와 주요 이슈 알려줘']);
  await page.getByRole('button', { name: '질문과 맞지 않아요' }).last().click();
  await expect.poll(() => vote).toBe('DOWN');
  await page.getByRole('button', { name: '도움이 됐어요' }).last().click();
  await expect.poll(() => vote).toBe('UP');
  expect(errors).toEqual([]);
});

test('관리자가 실패 질문과 다음 질문을 보고 분류를 승인한다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/logs/admin/access', route => route.fulfill({ json: { success: true, data: { isAdmin: true } } }));
  let decision = '';
  await page.route('**/conversations/reviews**', route => {
    if (route.request().method() === 'POST') decision = new URL(route.request().url()).searchParams.get('decision') || '';
    return route.fulfill({ json: { data: [{ id: 12, failed: true, question: '내 바구니는?', answer: '알 수 없습니다.',
      nextQuestion: '보유 종목 근황', timestamp: Date.now() }] } });
  });
  await page.goto('/?tab=assistant');
  await page.getByRole('button', { name: '답변 검토' }).click();
  await expect(page.getByText('보유 종목 근황')).toBeVisible();
  await page.getByLabel('올바른 분류').selectOption('PORTFOLIO_OVERVIEW');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect.poll(() => decision).toBe('PORTFOLIO_OVERVIEW');
});

test('검토한 표현은 사용자별 규칙을 적용하고 새 대화에서 이전 순위를 지운다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/conversations/rules', route => route.fulfill({ json: { data: [
    { question: '바구니 요즘 알려주세요', intent: 'PORTFOLIO_OVERVIEW' },
  ] } }));
  await page.route('**/qa/ask', route => route.fulfill({ json: { data: {
    questionType: 'UNKNOWN', answer: route.request().postDataJSON().text === '왜 떨어졌어?' ? '어떤 종목인가요?' : '뉴스 요약',
  } } }));
  await page.goto('/?tab=assistant');
  const ask = async (text: string) => {
    await page.getByLabel('메시지 입력').fill(text);
    await page.getByLabel('메시지 입력').press('Enter');
  };
  await ask('바구니 요새 알려줘');
  await expect(page.getByText(/최근 7일 · 보유 종목/)).toBeVisible();
  await ask('그중 제일 안 좋은 건?');
  await expect(page.locator('.ai-answer').filter({ hasText: /등락률이 가장 낮은 종목/ })).toBeVisible();
  await page.getByRole('button', { name: '새 대화' }).click();
  await ask('왜 떨어졌어?');
  await expect(page.getByText('어떤 종목인가요?')).toBeVisible();
  await expect(page.getByRole('button', { name: '내 포트폴리오 요약', exact: true })).toBeVisible();
});

test('둘 다 상승하면 최저 등락률 종목의 하락 전제를 정정하고 뉴스 요청을 생략한다', async ({ page }) => {
  await mockDashboard(page);
  let calls = 0;
  let missing = false;
  await page.route('**/portfolios/1/detail', route => route.fulfill({ json: { data: {
    positions: ['GOOGL', 'QQQ'].map(stockCd => ({ stockCd, holdQty: 1, currency: 'USD' })), transactions: [],
  } } }));
  await page.route('**/qa/ask', route => {
    calls++;
    return route.fulfill({ json: { data: { answer: '기사' } } });
  });
  await page.route('**/history/batch?**', route => route.fulfill({ json: { data:
    ['GOOGL', 'QQQ'].flatMap((stockCd, i) => (missing && i ? [1] : [8, 1]).map(offset => ({
      stockCd, date: new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10),
      close: offset === 8 ? (i ? 677.9 : 282.49) : (i ? 680.84 : 292.91),
    }))),
  } }));
  await page.goto('/?tab=assistant');
  const ask = async (text: string) => {
    await page.getByLabel('메시지 입력').fill(text);
    await page.getByLabel('메시지 입력').press('Enter');
  };
  await ask('보유 종목 요새 어때?');
  await expect(page.getByText(/상승 2 · 하락 0/)).toBeVisible();
  await ask('그중에 제일 안 좋은 건?');
  await expect(page.locator('.ai-answer').filter({ hasText: /등락률이 가장 낮은 종목/ })).toContainText('QQQ');
  await ask('왜 떨어졌어?');
  const correction = page.locator('.ai-answer').filter({ hasText: /하락하지 않았어요/ });
  await expect(correction).toContainText('0.43% 상승');
  await expect(correction).toContainText('GOOGL의 등락률은 +3.69%');
  await ask('그중 가장 많이 떨어진 종목은?');
  await expect(page.getByText(/하락한 종목은 없어요/)).toBeVisible();
  await ask('오른 종목만');
  const gains = page.locator('.ai-answer').filter({ hasText: /상승 종목 2개/ });
  await expect(gains).toContainText('GOOGL');
  await expect(gains).toContainText('QQQ');
  await ask('QQQ는?');
  await expect(page.locator('.ai-answer').filter({ hasText: /QQQ 등락률/ })).toContainText('+0.43%');
  await ask('구글은 왜 떨어졌어?');
  await expect(page.getByText(/이 기간에는 3.69% 상승/)).toBeVisible();
  await ask('QQQ는?');
  await expect(page.locator('.ai-answer').filter({ hasText: /QQQ 등락률/ })).toHaveCount(2);
  missing = true;
  await ask('하락 이유는?');
  await expect(page.getByText(/QQQ의 비교 종가가 부족/)).toBeVisible();
  expect(calls).toBe(1);
});

test('보유 종목 요약에서 한 종목을 골라 상세 조회하고 개별 뉴스도 이어 묻는다', async ({ page }) => {
  await mockDashboard(page);
  const requests: unknown[] = [];
  await page.route('**/qa/ask', route => {
    const data = route.request().postDataJSON();
    requests.push(data);
    return route.fulfill({ json: { data: {
      questionType: data.holdingsNewsPortfolioId ? 'HOLDINGS_NEWS' : 'DAY_NEWS',
      answer: '기사 응답 ' + requests.length,
    } } });
  });
  await page.goto('/?tab=assistant');
  const ask = async (text: string) => {
    await page.getByLabel('메시지 입력').fill(text);
    await page.getByLabel('메시지 입력').press('Enter');
  };
  await ask('보유 종목 하루 뉴스');
  await page.getByLabel('자세히 볼 뉴스 종목').selectOption('GOOGL');
  await page.getByRole('button', { name: '자세하게 질문하기' }).click();
  await expect(page.getByText('기사 응답 2')).toBeVisible();
  expect(requests[1]).toEqual({ text: '보유 종목 하루 뉴스', holdingsNewsPortfolioId: 1,
    detailedNews: true, holdingTicker: 'GOOGL' });
  await ask('어제 애플 뉴스');
  await expect(page.getByText('기사 응답 3')).toBeVisible();
  await ask('더 자세히 설명해줘');
  await expect(page.getByText('기사 응답 4')).toBeVisible();
  expect(requests[3]).toEqual({ text: '어제 애플 뉴스', detailedNews: true });
  await page.getByRole('button', { name: '새 대화' }).click();
  await expect(page.getByRole('button', { name: '자세하게 질문하기' })).toHaveCount(0);
});

for (const width of [320, 390, 1440]) {
  test(`포트폴리오 도구 한 줄 정렬과 매매 입력 (${width}px)`, async ({ page }) => {
    await mockDashboard(page);
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/?tab=portfolio');
    const bar = page.getByRole('group', { name: '포트폴리오 도구' });
    const button = (name: string) => bar.getByRole('button', { name });
    await expect(button('배치 편집')).toBeEnabled();
    const [box, currency, trade, edit] = await Promise.all(
      [bar, button('통화 전환'), button('매수/매도'), button('배치 편집')].map(async item => (await item.boundingBox())!));
    expect(Math.abs(currency.x - box.x)).toBeLessThan(2);
    expect(currency.x + currency.width).toBeLessThan(trade.x);
    expect(trade.x + trade.width).toBeLessThan(edit.x);
    expect(Math.abs(edit.x + edit.width - box.x - box.width)).toBeLessThan(2);
    expect(edit.x + edit.width).toBeLessThanOrEqual(width);
    for (const b of [currency, trade, edit])
      expect(Math.abs(b.y + b.height / 2 - box.y - box.height / 2)).toBeLessThan(2);
    await button('통화 전환').click();
    await button('매수/매도').click();
    await page.getByRole('dialog', { name: 'AI 어시스턴트' }).getByRole('button', { name: '직접 입력하기' }).click();
    await expect(page.getByRole('dialog', { name: '거래하기' })).toBeVisible();
  });
}

test('매수 후 팝업에서 분석 유무를 확인하고 보유 내역을 갱신한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  await page.goto('/?tab=portfolio');
  const summary = page.locator('[data-card="summary"]');
  await expect(summary).toContainText('$7,210.00');
  const original = await summary.elementHandle();
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/portfolios/1/detail', async route => {
    await waiting;
    await route.fallback();
  });
  await page.getByRole('button', { name: '매수/매도' }).click();
  const dialog = page.getByRole('dialog', { name: 'AI 어시스턴트' });
  await dialog.getByRole('textbox').fill('애플 2주 매수 단가 80달러');
  await dialog.getByRole('button', { name: '매매 내역 분석' }).click();
  let saves = 0;
  page.on('request', request => {
    if (request.url().endsWith('/trades/capture/confirm')) saves++;
  });
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog.getByText('저장된 호재·악재가 없어요.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(summary).toContainText('$7,210.00');
  release();
  await expect(page.getByText('$7,410.00', { exact: true }).first()).toBeVisible();
  expect(await original!.evaluate(el => el.isConnected)).toBe(true);
  expect(saves).toBe(1);
  expect(errors).toEqual([]);
});

test('포트폴리오 전환 중 기존 카드를 유지하고 늦은 응답을 무시한다', async ({ page }) => {
  const errors = await mockDashboard(page);
  const portfolios = [1, 2, 3].map(portfolioId => ({ portfolioId, portfolioNm: '계좌' + portfolioId }));
  const data = (id: number) => ({
    portfolios, activePortfolioId: id, transactions: [],
    positions: [{ stockCd: 'AAPL', holdQty: id, buyPrice: 80, buyAmount: 80 * id, currency: 'USD', closePrice: 100 }],
  });
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: data(1) } }));
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/portfolios/2/detail', async r => {
    await waiting;
    await r.fulfill({ json: { data: data(2) } });
  });
  await page.route('**/portfolios/3/detail', r => r.fulfill({ json: { data: data(3) } }));
  await page.goto('/?tab=portfolio');
  const account = page.getByLabel('포트폴리오 선택', { exact: true });
  const summary = page.locator('[data-card="summary"]');
  await expect(summary).toContainText('$100.00');
  await account.selectOption('2');
  await expect(account).toHaveAttribute('aria-busy', 'true');
  await expect(account).toHaveValue('2');
  await expect(summary).toContainText('$100.00');
  await account.selectOption('3');
  await expect(summary).toContainText('$300.00');
  const late = page.waitForResponse(r => r.url().endsWith('/portfolios/2/detail'));
  release();
  await (await late).finished();
  await expect(account).toHaveValue('3');
  await expect(summary).toContainText('$300.00');
  expect(errors).toEqual([]);
});

test('자산 추이 기간은 현재 보유 종목의 재매수 이후만 표시한다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
  const errors = await mockDashboard(page);
  const buy = { stockCd: 'AAPL', currency: 'USD', qty: 1, price: 80, amount: 80, transType: 'BUY' };
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: {
    portfolios: [{ portfolioId: 1, portfolioNm: '계좌' }], activePortfolioId: 1,
    positions: [{ ...buy, holdQty: 1, buyAmount: 80, buyPrice: 80, closePrice: 120 }],
    transactions: [
      { ...buy, transId: 1, transDt: '2023-01-03' },
      { ...buy, transId: 2, transDt: '2023-05-01', transType: 'SELL' },
      { ...buy, transId: 3, transDt: '2024-12-20' },
    ],
  } } }));
  await page.route('**/history/batch?**', r => {
    const years = new URL(r.request().url()).searchParams.get('years');
    const dates = ['2026-01-05','2026-10-02','2026-12-01','2026-12-22','2026-12-24'];
    if (years) dates.unshift('2023-01-03','2024-12-20');
    return r.fulfill({ json: { data: dates.map((date, i) => ({ stockCd: 'AAPL', date, close: 100 + i })) } });
  });
  await page.goto('/?tab=portfolio');
  const period = page.getByLabel('자산 추이 기간');
  await expect(period).toHaveValue('3개월');
  for (const [label, start] of [['일주일','2026-12-22'],['한 달','2026-12-01'],['3개월','2026-10-02'],['1년','2026-01-05'],['전체','2024-12-20']]) {
    await period.selectOption(label);
    await expect(page.locator('.trend-card')).toContainText(start + ' ~ 2026-12-24');
  }
  expect(errors).toEqual([]);
});

test('종가 응답이 늦어도 자산 추이 차트를 유지하고 계좌와 함께 교체한다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
  const errors = await mockDashboard(page);
  const portfolios = [1, 2].map(portfolioId => ({ portfolioId, portfolioNm: '계좌' + portfolioId }));
  const data = (stockCd: string, qty: number) => ({
    portfolios, activePortfolioId: 1,
    positions: [{ stockCd, holdQty: qty, buyPrice: 80, buyAmount: 80 * qty, currency: 'USD', closePrice: 100 }],
    transactions: [{ stockCd, transId: 1, currency: 'USD', transDt: '2025-01-01', transType: 'BUY', qty, price: 80, amount: 80 * qty }],
  });
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: data('AAPL', 1) } }));
  await page.route('**/portfolios/2/detail', r => r.fulfill({ json: { data: data('MSFT', 2) } }));
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/history/batch?**', async r => {
    const stockCd = new URL(r.request().url()).searchParams.get('codes');
    if (stockCd === 'MSFT') await waiting;
    const points = [0, 1, 2].map(i => ({
      stockCd, date: ['2026-12-22', '2026-12-23', '2026-12-24'][i],
      close: stockCd === 'MSFT' ? 100 - i : 100 + i,
    }));
    await r.fulfill({ json: { data: points } });
  });
  await page.goto('/?tab=portfolio');
  const chart = page.locator('[data-card="trend"] .recharts-surface');
  const line = chart.locator('.recharts-area-curve');
  await expect(line).toBeVisible();
  await expect(page.locator('.trend-card')).toContainText('투자원금 $80.00');
  await expect(page.locator('.trend-card')).toContainText('기간 수익률 +2.00%');
  // Horizontal SVG lines have zero bounding-box height.
  const baseline = chart.locator('.recharts-reference-line-line');
  await expect(baseline).toHaveAttribute('y', '80');
  await expect.poll(() => baseline.evaluate(el => {
    const line = el as SVGLineElement;
    return line.getTotalLength() > 0 && getComputedStyle(line).stroke !== 'none'
      && line.y1.baseVal.value === line.y2.baseVal.value;
  })).toBe(true);
  const initial = await line.getAttribute('d');
  const svg = await chart.elementHandle();
  const requested = page.waitForRequest(r => r.url().includes('history/batch?codes=MSFT'));
  await page.getByLabel('포트폴리오 선택', { exact: true }).selectOption('2');
  await requested;
  await expect(line).toHaveAttribute('d', initial!);
  await expect(page.locator('[data-card="summary"]')).toContainText('$100.00');
  release();
  await expect(page.locator('[data-card="summary"]')).toContainText('$200.00');
  await expect(line).toBeVisible();
  await expect(line).not.toHaveAttribute('d', initial!);
  expect(await svg!.evaluate(el => el.isConnected)).toBe(true);
  expect(errors).toEqual([]);
});

for (const width of [320, 390, 1440]) {
  test('자산 구성 도넛의 섹터·종목·통화 독립 표시 ' + width, async ({ page }) => {
    const errors = await mockDashboard(page, { historyDays: width === 320 ? 20 : 45 });
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/?tab=portfolio');
    const sector = page.getByRole('region', {name: '섹터별 비중'});
    const stock = page.getByRole('region', {name: '종목별 비중'});
    const currency = page.getByRole('region', {name: '통화별 비중'});
    await expect(page.locator('.holdings .desk-tabs, .holdings [role=tablist]')).toHaveCount(0);
    await expect(sector.locator('circle')).toHaveCount(3);
    await expect(stock.locator('circle')).toHaveCount(7);
    await stock.locator('.allocation-legend button').filter({ hasText: 'AAPL' }).click();
    await expect(stock.locator('.allocation-center')).toContainText('13.9%');
    await expect(sector.locator('.allocation-center')).toContainText('기술주');
    await expect(currency.locator('circle')).toHaveCount(1);
    await expect(currency.locator('.allocation-center')).toContainText('100.0%');
    await expect(currency.locator('.allocation-legend')).toContainText('$7,210.00');
    for (const card of [sector, stock, currency]) {
      const period = card.getByRole('combobox', { name: /비중 기간/ });
      await period.selectOption('하루');
      await expect(card.getByRole('list', { name: /전체 변화 막대그래프/ })).toBeVisible();
      await card.getByRole('button', { name: '매매', exact: true }).click();
      await expect(card.locator('.weight-caption').first()).toContainText('0.00%p');
      await card.getByRole('button', { name: '주가', exact: true }).click();
      await expect(card.getByRole('list', { name: /주가 막대그래프/ })).toBeVisible();
      if (card !== currency) {
        const bars = await card.locator('.weight-track i').evaluateAll(els => els.map(el => ({ left: (el as HTMLElement).style.left, width: (el as HTMLElement).style.width })));
        expect(bars.some(b => parseFloat(b.left) < 50)).toBe(true);
        expect(bars.some(b => parseFloat(b.left) === 50 && parseFloat(b.width) > 0)).toBe(true);
      }
      await expect(card).toContainText('종가 → 현재');
      expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await period.selectOption('일주일');
      await expect(card.getByRole('list', { name: /주가 막대그래프/ })).toBeVisible();
      await period.selectOption('한 달');
      if (width === 320) await expect(card).toContainText('한 달 변화에 필요한 시세가 부족합니다');
      else await expect(card.getByRole('list', { name: /주가 막대그래프/ })).toBeVisible();
      await period.selectOption('');
    }
    for (const card of [sector, stock, currency]) expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('통화별 도넛은 보유 통화를 구분하고 긴 종목명을 카드 안에 표시한다', async ({ page }) => {
  await mockDashboard(page);
  await page.setViewportSize({ width: 320, height: 740 });
  const positions = ['USD', 'KRW'].map((currency, i) => ({
    currency, stockCd: i ? '005930.KS' : 'AAPL', holdQty: 1, closePrice: i ? 150000 : 100,
    stockNmKo: '아주 긴 이름의 대형주 상장지수펀드 ' + i, buyPrice: i ? 120000 : 90, buyAmount: i ? 120000 : 90,
  }));
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: {
    activePortfolioId: 1, portfolios: [{ portfolioId: 1, portfolioNm: '계좌' }], positions, transactions: [],
  } } }));
  await page.goto('/?tab=portfolio');
  let card = page.getByRole('region', { name: '통화별 비중' });
  await expect(card.locator('circle')).toHaveCount(2);
  await expect(card.locator('.allocation-legend')).toContainText('USD');
  await expect(card.locator('.allocation-legend')).toContainText('KRW');
  card = page.getByRole('region', { name: '종목별 비중' });
  await expect(card.locator('.allocation-legend button')).toHaveCount(2);
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
});
for (const width of [1366, 390]) {
  test('카드별 브리핑 이동과 종료 ' + width, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
    const errors = await mockDashboard(page);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    await page.route('**/history/batch?*', route => {
      const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
      const data = codes.flatMap(stockCd => [10, 1].map(n => ({
        stockCd, date: n === 1 ? '2026-12-24' : '2026-12-15',
        close: stockCd === 'AMD' && n === 1 ? 130 : 100,
      })));
      return route.fulfill({ json: { data } });
    });
    await page.goto('/?tab=portfolio');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('브리핑').click();
    await button('기간 설정').click();
    await button('30일').click();
    await expect(page.locator('.brief-panel nav button')).toHaveCount(3);
    for (const id of ['summary','stockAllocation','stocks']) {
      const spot = page.locator('.brief-spot');
      await expect(spot).toHaveAttribute('data-target', id);
      await page.waitForTimeout(300);
      const split = id === 'stocks' && width >= 1024;
      const panel = (await page.locator('.brief-panel').boundingBox())!;
      expect(panel.y + panel.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      if (split) {
        await expect(spot).toBeHidden();
        const list = page.locator('.holding-picker');
        await expect(list.getByRole('button')).toHaveCount(7);
        const left = (await list.boundingBox())!;
        const right = (await page.locator('.brief-content').boundingBox())!;
        expect(left.x + left.width).toBeLessThan(right.x);
        await list.getByRole('button', { name: /JNJ/ }).click();
        await expect(spot).toHaveAttribute('data-stock', 'JNJ');
        await list.getByRole('button', { name: /AMD/ }).click();
        await expect(button('자동 재생 · 8초')).toHaveCount(0);
      } else {
        await expect(page.locator('.holding-picker')).toHaveCount(0);
        const focus = id === 'stocks' ? '[data-card="stocks"] [data-stock="AMD"]' : '[data-card="' + id + '"]';
        const card = (await page.locator(focus).boundingBox())!;
        const ring = (await spot.boundingBox())!;
        if (width >= 1024) expect(panel.width).toBeGreaterThanOrEqual(470);
        expect(Math.abs(card.y - ring.y)).toBeLessThan(5);
        expect(ring.y).toBeGreaterThan(0);
        // 보유 종목은 한 종목 행만 강조해 화면을 적게 차지한다.
        if (id === 'stocks') expect(ring.height).toBeLessThan(80);
        expect(panel.x >= ring.x + ring.width || panel.x + panel.width <= ring.x || panel.y >= ring.y + ring.height).toBe(true);
      }
      const insight = page.locator('.brief-insight');
      const expected = { summary: '기간 변동', stockAllocation: 'AMD 비중 증가', stocks: '+30.00%' };
      await expect(insight).toContainText(expected[id as keyof typeof expected]);
      const news = page.locator('.brief-panel details');
      if (id === 'stocks') {
        await expect(spot).toHaveAttribute('data-stock', 'AMD');
        await expect(insight).toContainText('AMD');
        await expect(insight).not.toContainText(/1\/7|10주|현재가/);
        await expect(insight).toContainText('기간 평가손익');
        if (split) {
          await expect(insight).toContainText('+$300.00');
          await expect(page.locator('.holding-scroll button[aria-current]')).toContainText('+32.50%');
          await expect(insight).not.toContainText(/비중|직전 거래일|현재 수량 기준/);
          await expect(insight.locator('svg')).toHaveCount(0);
        }
        await expect(news).toHaveCount(0);
        await expect(page.getByText('저장된 호재·악재가 없습니다.')).toBeVisible();
      } else {
        await expect(news).toHaveCount(0);
      }
      if (id === 'stockAllocation') {
        await expect(page.locator('.trend-card')).toContainText('최근 30일');
        await expect(page.locator('.brief-spot')).toBeVisible();
        await button('이전 카드').click();
        await expect(spot).toHaveAttribute('data-target','summary');
        await page.keyboard.press('ArrowRight');
        await expect(spot).toHaveAttribute('data-target','stockAllocation');
      }
      if (id !== 'summary') {
        await button('기간 설정').click();
        await button('7일').click();
        await expect(spot).toHaveAttribute('data-target', id);
        if (split) {
          await expect(insight.locator('dd')).toHaveText(['+$300.00', '+30.00%']);
          await expect(page.locator('.holding-scroll button[aria-current] .holding-amount small')).toHaveText('+32.50%');
        } else if (id === 'stocks') {
          await expect(insight.locator('dd')).toHaveText(['+$300.00', '+30.00%']);
        } else {
          await expect(insight).toContainText('+3.52%p');
        }
        await button('기간 설정').click();
        await button('30일').click();
        await expect(spot).toHaveAttribute('data-target', id);
        await expect(insight).toContainText(expected[id as keyof typeof expected]);
      }
      if (id === 'stocks') {
        const order = ['AMD', 'GOOGL', 'JNJ', 'XOM', 'MSFT', 'NVDA', 'AAPL'];
        for (const code of order.slice(1)) {
          await button('다음').click();
          await expect(spot).toHaveAttribute('data-stock', code);
          if (width >= 1024) {
            const active = page.locator('.holding-scroll button[aria-current]');
            await expect(active).toContainText(code);
            await expect(active).toBeInViewport();
          } else {
            const row = (await page.locator('[data-card="stocks"] [data-stock="' + code + '"]').boundingBox())!;
            await page.waitForTimeout(100);
            expect(Math.abs(row.y - (await spot.boundingBox())!.y)).toBeLessThan(5);
          }
          await expect(news).toHaveCount(0);
        }
        await button('이전 카드').click();
        await expect(spot).toHaveAttribute('data-stock', 'NVDA');
        await page.keyboard.press('ArrowRight');
        await expect(spot).toHaveAttribute('data-stock', 'AAPL');
      }
      await button(id === 'stocks' ? '완료' : '다음').click();
    }
    await expect(page.locator('.brief-tour')).toHaveCount(0);
    await expect(page.locator('.trend-card')).not.toContainText('최근 30일');
    expect(errors).toEqual([]);
  });
}

test('브리핑은 숨긴 카드와 비중 변화가 없는 카드를 건너뛴다', async ({ page }) => {
  const cards = ['allocation', 'summary', 'stocks', 'trend', 'history', 'stockAllocation', 'currencyAllocation', 'stockDetail'].map((i, index) => ({
    i, x: 0, y: index * 10, w: 12, h: 10, hidden: index >= 2,
  }));
  await mockDashboard(page, { layout: { cols: 12, cards } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?tab=portfolio');
  await page.getByRole('button', { name: '브리핑', exact: true }).click();
  const spot = page.locator('.brief-spot');
  await expect(spot).toHaveAttribute('data-target', 'summary');
  await expect(page.locator('.brief-panel nav button')).toHaveCount(1);
  await expect(page.getByRole('button', {name: '완료', exact: true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(spot).toHaveCount(0);
  await expect(page.getByRole('button', { name: '브리핑', exact: true })).toBeInViewport();
});

test('어제 기본값과 직접 선택한 기간이 뉴스와 저장 내역에 적용된다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T15:30:00Z'));
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDashboard(page);
  await page.route('**/history/batch?*', route => {
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    const data = codes.flatMap(stockCd => ['2026-12-29','2026-12-30','2027-01-01'].map((date, i) =>
      ({ stockCd, date, close: 100 + i })));
    return route.fulfill({ json: { data } });
  });
  const saved: string[] = [];
  const news: string[] = [];
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname.endsWith('/briefings') && req.method() === 'POST') {
      const {start, end} = req.postDataJSON();
      saved.push(start + '/' + end);
    }
    if (url.pathname.endsWith('/briefing-news') && req.method() === 'GET')
      news.push(url.searchParams.get('start') + '/' + url.searchParams.get('end'));
  });
  await page.goto('/?tab=portfolio');
  const button = (name: string) => page.getByRole('button', {name, exact: true});
  await button('브리핑').click();
  await expect(button('기간 설정')).toContainText('12-30');
  await expect.poll(() => saved[saved.length - 1]).toBe('2026-12-30/2026-12-30');
  await button('기간 설정').click();
  await page.getByLabel('종료일', { exact: true }).fill('2026-12-25');
  await expect(button('적용')).toBeDisabled();
  await page.getByLabel('시작일', { exact: true }).fill('2026-12-20');
  await expect(page.getByText('시작일과 종료일 포함 6일')).toBeVisible();
  await button('적용').click();
  await expect.poll(() => saved[saved.length - 1]).toBe('2026-12-20/2026-12-25');
  await expect(button('기간 설정')).toContainText('12-20 ~ 12-25');
  await button('기간 설정').click();
  await page.keyboard.press('Escape');
  await expect(button('기간 설정')).toContainText('12-20 ~ 12-25');
  await expect(page.locator('.trend-card')).toContainText('12-20 ~ 12-25');
  expect([...new Set(news)]).toEqual(['2026-12-30/2026-12-30','2026-12-20/2026-12-25']);
  await button('기간 설정').click();
  await button('어제').click();
  await expect(page.locator('.brief-insight')).toContainText('+$70.00 (+1.00%)');
  await expect.poll(() => saved[saved.length - 1]).toBe('2026-12-30/2026-12-30');
  await button('브리핑 닫기').click();
  await button('브리핑').click();
  await expect(button('기간 설정')).toContainText('12-30');
});

for (const width of [320, 390, 1366]) {
  test('선택 기간에 따른 자산 요약 변동 ' + width, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-01-06T03:00:00Z'));
    await mockDashboard(page);
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/history/batch?*', route => {
      const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
      const data = codes.flatMap((stockCd, i) => [
        { stockCd, date: '2026-01-05', close: width === 320 && !i ? null : 99 },
        { stockCd, date: '2026-01-02', close: 100 },
        { stockCd, date: '2025-12-16', close: 90 },
        { stockCd, date: '2025-11-20', close: 110 },
        { stockCd, date: '2026-01-07', close: 200 },
      ]);
      return route.fulfill({ json: { data } });
    });
    await page.goto('/?tab=portfolio');
    const card = page.locator('.totals');
    await expect(card).toContainText('+$1,610.00');
    await expect(card).toContainText('+28.75%');
    await expect(card).not.toContainText('오늘의 변동');

    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    await page.getByRole('button', { name: '브리핑', exact: true }).click();
    const insight = page.locator('.brief-insight');
    const expected = width === 320 ? '-$60.00 (-1.00%)' : '-$70.00 (-1.00%)';
    await expect(insight).toContainText(expected);
    if (width === 320) {
      await expect(insight).toContainText('전체 7종목 중 6종목 기준');
      await expect(insight).toContainText('종가 누락으로 제외 · AAPL');
      await expect(insight.locator('.balance-path b')).toHaveText('$5,940.00');
    } else {
      await expect(insight).toHaveAttribute('data-move', 'down');
      await expect(insight.locator('.balance-path b')).toHaveText('$6,930.00');
    }
    await page.getByRole('button', { name: '기간 설정', exact: true }).click();
    await page.getByRole('button', { name: '30일', exact: true }).click();
    await expect(insight).toContainText(width === 320 ? '+$640.00 (+10.16%)' : '+$630.00 (+10.00%)');
    if (width !== 320) {
      await expect(insight.locator('.balance-path span')).toHaveText('$6,300.00');
      await expect(insight).toHaveAttribute('data-move', 'up');
      await page.getByRole('button', { name: '기간 설정', exact: true }).click();
      await page.getByRole('button', { name: '90일', exact: true }).click();
      await expect(insight).toContainText('-$770.00 (-10.00%)');
      await page.getByRole('button', { name: '기간 설정', exact: true }).click();
      await page.getByLabel('종료일', { exact: true }).fill('2026-01-02');
      await page.getByLabel('시작일', { exact: true }).fill('2025-12-16');
      await page.getByRole('button', { name: '적용', exact: true }).click();
      await expect(insight).toContainText('+$700.00 (+11.11%)');
      await expect(insight.locator('.balance-path b')).toHaveText('$7,000.00');
    }
  });
}

test('자산 요약 브리핑은 기간 내 매도만 집계하고 이전 매입 원가와 비용을 반영한다', async ({ page }) => {
  await mockDashboard(page);
  await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
  const date = (days: number) => new Date(Date.UTC(2026, 11, 25 - days)).toISOString().slice(0, 10);
  await page.route('**/history/batch?*', r => r.fulfill({ json: { data: [1,2].map(n => ({
    stockCd: 'AAPL', date: date(n), close: 115,
  })) } }));
  const buy = { stockCd: 'AAPL', currency: 'USD', transDt: date(60), transType: 'BUY', qty: 10, price: 100, transId: 1, fee: 2 };
  const transactions = [
    { ...buy, transId: 4, transDt: date(10), stockCd: 'AMD', transType: 'SELL', price: 90, fee: 0 },
    { ...buy, transId: 3, stockCd: 'AMD', fee: 0 },
    { ...buy, transId: 2, transDt: date(1), transType: 'SELL', qty: 5, price: 130, fee: 1, tax: 2 },
    buy,
  ];
  const positions = [{ ...buy, holdQty: 5, buyAmount: 500, buyPrice: 100, closePrice: 115 }];
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: {
    activePortfolioId: 1, portfolios: [{ portfolioId: 1, portfolioNm: '계좌' }], positions, transactions: transactions.map(t => ({ ...t, amount: t.qty * t.price })),
  } } }));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/?tab=portfolio');
  const summary = page.getByRole('region', { name: '자산 요약' });
  await expect(summary).not.toContainText('실현손익');
  await expect(summary.locator('.asset-profit')).toContainText('총 평가손익+$75.00');
  await expect(summary).toContainText('매입금액$500.00');
  await expect(summary).toContainText('평가금액$575.00');
  await expect(summary).not.toContainText('보유 종목');
  expect(await summary.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const insight = page.locator('.brief-insight');
  await button('브리핑').click();
  await expect(insight).toContainText('기간 실현손익');
  await expect(insight).toContainText('+$146.00');
  await button('기간 설정').click();
  await button('30일').click();
  await expect(insight).toContainText('+$46.00');
  await expect(page.locator('.brief-panel nav').getByRole('button', { name: /자산 추이|매매 내역/ })).toHaveCount(0);
  await button('브리핑 닫기').click();
  positions.length = 0;
  transactions.unshift({ ...buy, transId: 5, transDt: date(1), transType: 'SELL', qty: 5, price: 80, fee: 0 });
  await page.reload();
  await button('브리핑').click();
  await expect(page.locator('#brief-title')).toContainText('자산 요약');
  await expect(insight).toContainText('+$45.00');
  await button('기간 설정').click();
  await button('30일').click();
  await expect(insight).toContainText('-$55.00');
});

for (const reduced of [false, true]) {
  test('상승 브리핑 금액과 동작 줄이기 ' + reduced, async ({ page }) => {
    await mockDashboard(page);
    await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
    await page.route('**/history/batch?*', route => {
      const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
      const data = codes.flatMap(stockCd => [23,24,25,26].map(day => ({
        stockCd, date: '2026-12-' + day, close: day === 23 ? 100 : day === 24 ? 110 : 999,
      })));
      return route.fulfill({ json: { data } });
    });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?tab=portfolio');
    await page.getByRole('button', { name: '브리핑', exact: true }).click();
    const path = page.locator('.balance-path');
    await expect(page.locator('.brief-insight')).toHaveAttribute('data-move', 'up');
    const counter = path.locator('b');
    await expect(page.locator('.brief-insight')).toContainText('12/24 변동');
    await expect(page.locator('.brief-insight')).toContainText('+$700.00 (+10.00%)');
    const end = '$7,700.00';
    if (reduced) {
      expect(await counter.textContent()).toBe(end);
      expect(await counter.evaluate(el => el.getAnimations().length)).toBe(0);
    } else {
      expect(await counter.evaluate(el => el.getAnimations().length)).toBeGreaterThan(0);
    }
    await expect(counter).toHaveText(end);
  });
}

test('잔잔한 날에는 요약만 저장하고 종가 조회 실패를 구분한다', async ({ page }) => {
  await mockDashboard(page);
  await page.clock.setFixedTime(new Date('2026-12-27T03:00:00Z'));
  const saved: string[][] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/briefings'))
      saved.push(req.postDataJSON().sections.map((section: {label: string}) => section.label));
  });
  let fail = false;
  await page.route('**/history/batch?*', route => {
    if (fail) return route.fulfill({ status: 500, json: {} });
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    const data = codes.flatMap(stockCd => [2, 1].map(n => ({
      stockCd, date: n === 1 ? '2026-12-24' : '2026-12-23', close: 100,
    })));
    return route.fulfill({ json: { data } });
  });
  const open = page.getByRole('button', { name: '브리핑', exact: true });
  await page.goto('/?tab=portfolio');
  await open.click();
  await expect(page.locator('.brief-panel nav button')).toHaveCount(1);
  await expect(page.locator('.balance-motion')).toHaveAttribute('data-direction', 'flat');
  await expect.poll(() => saved).toEqual([['자산 요약']]);
  await page.getByRole('button', {name: '완료', exact: true}).click();
  fail = true;
  await page.reload();
  await open.click();
  await expect(page.locator('.brief-panel footer')).toContainText('일부 자료 조회 실패');
  await expect(page.locator('.brief-insight')).toContainText('비교 보류');
  expect(saved).toHaveLength(1);
});

test('보유 종목 호재·악재가 있으면 등락이 없어도 브리핑하고 저장한다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T03:00:00Z'));
  const cards = ['summary', 'stocks', 'trend', 'history', 'allocation', 'stockAllocation', 'currencyAllocation', 'stockDetail'].map((i, index) => ({
    i, x: 0, y: index * 10, w: 12, h: 10, hidden: index >= 2,
  }));
  await mockDashboard(page, { layout: { cols: 12, cards } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/history/batch?*', route => {
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    const data = codes.flatMap(stockCd => ['2026-12-23', '2026-12-24'].map(date => ({ stockCd, date, close: 100 })));
    return route.fulfill({ json: { data } });
  });
  let fail = false;
  const requested: string[] = [];
  await page.route('**/briefing-catalysts?*', route => {
    const url = new URL(route.request().url());
    requested.push(url.searchParams.get('start') + '/' + url.searchParams.get('end'));
    if (fail) return route.fulfill({ status: 500, json: {} });
    return route.fulfill({ json: { data: [
      { ticker: 'AMD', name: 'AMD', type: 'POSITIVE', title: '데이터센터 매출 급증', detail: '분기 매출이 예상치를 넘었다.', impact: 3 },
      { ticker: 'AMD', name: 'AMD', type: 'NEGATIVE', title: '비용 증가', detail: '생산 비용이 늘었다.', impact: 2 },
      { ticker: 'NVDA', name: '엔비디아', type: 'NEGATIVE', title: '수출 규제 강화', detail: null, impact: 2 },
      { ticker: 'TSLA', name: '테슬라', type: 'NEGATIVE', title: '보유하지 않은 종목', detail: null, impact: 3 },
    ] } });
  });
  const notes: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/briefings'))
      notes.push(req.postDataJSON().sections.map((s: { note?: string }) => s.note ?? '').join('|'));
  });
  await page.goto('/?tab=portfolio');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('브리핑').click();
  await expect(page.locator('.brief-panel nav button')).toHaveCount(2);
  const spot = page.locator('.brief-spot');
  const panel = page.locator('.brief-panel');
  const seen: string[] = [];
  for (let i = 0; i < 8 && seen.length < 7; i++) {
    await button('다음').click();
    await expect(spot).toHaveAttribute('data-target', 'stocks');
    const code = (await spot.getAttribute('data-stock'))!;
    seen.push(code);
    const group = panel.getByLabel('호재·악재');
    if (code === 'AMD') {
      await expect(group).toContainText('호재 1건');
      await expect(group).toContainText('데이터센터 매출 급증');
      await expect(group).toContainText('영향 높음');
      await expect(group).toContainText('분기 매출이 예상치를 넘었다.');
      const boxes = group.locator('.issue-box');
      await expect(boxes).toHaveCount(2);
      await expect(boxes.last()).toContainText('악재 1건');
      expect((await boxes.first().boundingBox())!.x).toBeLessThan((await boxes.last().boundingBox())!.x);
    } else if (code === 'NVDA') {
      await expect(group).toContainText('악재 1건');
      await expect(group).toContainText('수출 규제 강화');
      await expect(group.locator('.issue-box')).toHaveCount(1);
    } else {
      await expect(panel).toContainText('저장된 호재·악재가 없습니다.');
    }
    await expect(panel).not.toContainText('보유하지 않은 종목');
  }
  expect([...seen].sort()).toEqual(['AAPL', 'AMD', 'GOOGL', 'JNJ', 'MSFT', 'NVDA', 'XOM']);
  await expect(button('완료')).toBeVisible();
  await expect.poll(() => notes[notes.length - 1]).toContain('호재 AMD: 데이터센터 매출 급증');
  expect(requested[0]).toBe('2026-12-24/2026-12-24');

  await button('브리핑 닫기').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?tab=portfolio');
  await button('브리핑').click();
  await expect(page.locator('.brief-panel nav button')).toHaveCount(2);
  await button('다음').click();
  const issues = panel.getByLabel('호재·악재').locator('details');
  await expect(issues).toHaveCount(2);
  await expect(issues.first().locator('p')).toBeVisible();
  await expect(issues.last().locator('p')).toBeHidden();
  await issues.last().locator('summary').click();
  await expect(issues.last().locator('p')).toBeVisible();

  fail = true;
  await button('브리핑 닫기').click();
  await button('브리핑').click();
  await expect(page.locator('.brief-panel nav button')).toHaveCount(1);
  await expect(page.locator('.brief-panel footer')).toContainText('내역에 저장됨');
});

test('빈 계좌에서 종목과 수량, 단가를 모은 후에만 초안을 요청한다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/portfolios/1/detail', r => r.fulfill({ json: { data: { positions: [], transactions: [] } } }));
  const requests: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/trades/capture/')) requests.push(req.postDataJSON().text);
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByText('어떤 종목을 기록할까요?')).toBeVisible();
  const input = page.getByLabel('메시지 입력');
  for (const text of ['삼성전자', '10주', '0']) {
    await input.fill(text);
    await input.press('Enter');
  }
  await expect(page.getByRole('alert')).toContainText('주당 가격');
  expect(requests).toEqual([]);
  await input.fill('7만원');
  await input.press('Enter');
  await expect.poll(() => requests).toEqual(['삼성전자 10주 70000원에 매수']);
});

test('매도 후 남은 보유 종목의 호재·악재를 한 번에 조회하고 자동으로 펼치지 않는다', async ({ page }) => {
  await mockDashboard(page);
  let loads = 0;
  await page.route('**/portfolios/1/briefing-catalysts', route => {
    loads++;
    return route.fulfill({ json: { data: [{ ticker: 'AAPL', type: 'POSITIVE', title: '서비스 매출 증가', impact: 3 }] } });
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('분석 대상').locator('option[value="AAPL"]')).toHaveCount(1);
  const input = page.getByLabel('메시지 입력');
  await input.fill('애플 2주 매수 단가 80달러');
  await input.press('Enter');
  await page.locator('select:has(option[value="SELL"])').selectOption('SELL');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.mini-book')).toBeVisible();
  await expect.poll(() => loads).toBe(1);
  await expect(page.locator('.mini-position').filter({ hasText: 'AAPL' })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.purchase-news')).toHaveCount(0);
});

test('저장 전에는 종목명 입력과 매수 초안에서 호재·악재를 조회하지 않는다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/portfolios/1/detail', r => r.fulfill({ json: { data: { positions: [], transactions: [] } } }));
  const requests: string[] = [];
  page.on('request', r => { if (r.url().includes('-catalysts')) requests.push(r.url()); });
  await page.goto('/?tab=assistant');
  await expect(page.getByText('어떤 종목을 기록할까요?')).toBeVisible();
  const input = page.getByLabel('메시지 입력');
  await page.setViewportSize({ width: 375, height: 740 });
  await page.getByRole('button', { name: '애플', exact: true }).click();
  await expect(page.getByRole('heading', { name: '몇 주를 샀나요?' })).toBeVisible();
  await page.getByRole('button', { name: '5주', exact: true }).click();
  await expect(page.getByRole('heading', { name: '한 주에 얼마를 냈나요?' })).toBeVisible();
  await expect(input).toHaveAttribute('placeholder', '예) 230달러');
  await page.getByRole('button', { name: '수량 수정' }).click();
  await expect(input).toHaveValue('5');
  for (const text of ['2주', '80달러']) {
    await input.fill(text);
    await input.press('Enter');
  }
  await expect(page.getByRole('button', { name: '저장', exact: true })).toBeVisible();
  await expect(page.getByText(/호재·악재/)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('국내 종목은 이름만 표시하고 저장할 때는 원래 종목코드를 사용한다', async ({ page }) => {
  await mockDashboard(page);
  const stock = { stockCd: '005930.KS', stockNm: '삼성전자', currency: 'KRW', holdQty: 2, buyAmount: 140000, buyPrice: 70000, closePrice: 71000 };
  await page.route('**/portfolios/1/detail', r => r.fulfill({ json: { data: { positions: [stock], transactions: [] } } }));
  await page.route('**/trades/capture/text', r => r.fulfill({ json: { data: { draftId: 'test', items: [{
    ...stock, rawName: '삼성전자', lineNo: 1, transDt: '2026-01-02', transType: 'BUY', qty: 1, price: 70000,
  }] } } }));
  let code = '';
  await page.route('**/trades/capture/confirm', r => {
    code = r.request().postDataJSON().items[0].stockCd;
    return r.fulfill({ json: { data: { savedCount: 1, failedCount: 0, results: [{ saved: true, lineNo: 1, stockCd: stock.stockCd }] } } });
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByRole('button', { name: /더 샀어/ })).toHaveCount(0);
  await page.getByLabel('메시지 입력').fill('삼성전자 1주 더 샀어');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.locator('.purchase-steps')).toContainText('삼성전자');
  await page.getByLabel('메시지 입력').fill('70000');
  await page.getByLabel('메시지 입력').press('Enter');
  await expect(page.locator('.mini-preview')).toContainText('삼성전자');
  await expect(page.locator('.ai-chat')).not.toContainText('005930');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.mini-book')).toContainText('삼성전자');
  await expect(page.locator('.mini-book')).not.toContainText('005930');
  expect(code).toBe(stock.stockCd);
});

test('확정한 매수와 매도를 같은 대화에 남기고 다시 열어도 거래를 재실행하지 않는다', async ({ page }) => {
  await mockDashboard(page);
  const turns: { id: string; question: string; answer: string; intent: string }[] = [];
  let confirms = 0;
  page.on('request', r => { if (r.url().endsWith('/trades/capture/confirm')) confirms++; });
  await page.route('**/api/v1/qa/conversations**', async route => {
    const req = route.request();
    const id = req.url().split('/').pop()!;
    if (req.method() === 'POST') turns.push({ id, ...req.postDataJSON() });
    const data = id === 'conversations' ? [...turns].reverse().map(t => ({ ...t, timestamp: Date.now() }))
      : turns.filter(t => t.id === id);
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('분석 대상').locator('option[value="AAPL"]')).toHaveCount(1);
  for (const [index, side] of ['BUY', 'SELL'].entries()) {
    const input = page.getByLabel('메시지 입력');
    await input.fill('애플 2주 매수 단가 80달러');
    await input.press('Enter');
    await page.locator('select:has(option[value="SELL"])').selectOption(side);
    await page.getByRole('spinbutton').last().fill(String(110 + index));
    expect(turns).toHaveLength(index);
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect.poll(() => turns.length).toBe(index + 1);
  }
  expect(turns[0].id).toBe(turns[1].id);
  expect(turns.map(t => t.intent)).toEqual(['TRADE_SAVED', 'TRADE_SAVED']);
  await page.reload();
  await page.getByRole('region', { name: '대화 기록' }).getByRole('button', { name: /2주 매수/ }).first().click();
  await expect(page.locator('.ai-chat')).toContainText('2주 매수 · 주당 110달러');
  await expect(page.locator('.ai-chat')).toContainText('2주 매도 · 주당 111달러');
  await expect(page.getByRole('button', { name: '저장', exact: true })).toHaveCount(0);
  expect(confirms).toBe(2);
});

test('인기 질문은 집계된 주제를 먼저 보여주고 다른 질문으로 교체한다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/qa/conversations/popular', route =>
    route.fulfill({ json: { data: ['habits', 'daily'] } }));
  await page.goto('/?tab=assistant');
  const cards = page.getByRole('group', { name: '추천 질문' });
  await expect(cards.getByRole('button').first()).toContainText('내 매매 습관은 어때?');
  await expect(cards.getByText('인기', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '다른 질문' }).click();
  await expect(cards.getByRole('button').first()).not.toContainText('매매 습관');
});

test('맞춤 질문의 종목 뉴스는 뉴스 카드로 표시한다', async ({ page }) => {
  await mockDashboard(page);
  await page.route('**/api/v1/qa/ask', route => route.fulfill({
    json: { data: { questionType: 'STOCK_NEWS', answer: '주요 소식\n분기 실적 발표' } },
  }));
  await page.goto('/?tab=assistant');
  await page.getByRole('button', { name: /최근 뉴스 알려줘/ }).click();
  await expect(page.locator('.answer-news')).toContainText('분기 실적 발표');
});

test('맞춤 질문의 일간 등락은 종목별 막대와 계산 기준을 표시한다', async ({ page }) => {
  await mockDashboard(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.route('**/api/v1/qa/ask', route => route.fulfill({
    json: { data: { questionType: 'HOLDINGS_NEWS', answer: '주요 소식' } },
  }));
  await page.goto('/?tab=assistant');
  await page.getByRole('button', { name: /오늘 내 종목은/ }).click();
  await expect(page.locator('.review-stock [aria-hidden] > div').first()).toBeVisible();
  await expect(page.locator('.review-note').first()).toContainText('현재 보유량');
  await expect(page.locator('.answer-news')).toContainText('주요 소식');
});

test('잔고 캡처에서 선택한 종목만 공통 거래일로 저장한다', async ({ page }) => {
  await mockDashboard(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let uploaded = false;
  let confirmed: {stockCd: string; transDt: string}[] = [];
  await page.route('**/trades/capture/positions*', r => {
    uploaded = r.request().headers()['content-type'].includes('multipart/form-data; boundary=')
      && r.request().url().endsWith('portfolioId=1');
    const items = ['AAPL', 'GOOGL', 'NVDA'].map((stockCd, i) => ({
      lineNo: i + 1, rawName: stockCd, stockCd, qty: 2, transType: i === 2 ? 'SELL' : 'BUY',
      price: i === 2 ? null : 80, currency: 'USD', transDt: null,
    }));
    return r.fulfill({json: {data: {draftId: 'sync', items, notice: '동기화 후보 3건', positionSync: true,
      positionDetails: {1:'AAPL 10주 → 12주', 2:'GOOGL 10주 → 12주', 3:'NVDA 10주 → 8주'}}}});
  });
  await page.route('**/trades/capture/confirm', r => {
    confirmed = r.request().postDataJSON().items;
    return r.fulfill({ json: { data: { savedCount: 2, failedCount: 0,
      results: confirmed.map((item,i) => ({...item,lineNo:i+1,saved:true})) } } });
  });
  await page.goto('/?tab=assistant');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', {name:'잔고 캡처 첨부'}).click();
  await (await picker).setFiles({name:'demo.png',mimeType:'image/png',buffer:await page.screenshot({clip:{x:0,y:0,width:32,height:32}})});
  expect(uploaded).toBe(false);
  await page.getByRole('button', {name:'잔고 분석'}).click();
  await expect(page.getByText('GOOGL 10주 → 12주')).toBeVisible();
  expect(uploaded).toBe(true);
  await page.getByLabel('공통 거래일').fill('2026-12-31');
  const save = page.getByRole('button', {name:'저장',exact:true});
  await expect(save).toBeDisabled();
  await page.getByRole('checkbox', {name:/NVDA/}).uncheck();
  expect(confirmed).toHaveLength(0);
  await save.click();
  await expect.poll(() => confirmed.map(x => x.stockCd)).toEqual(['AAPL','GOOGL']);
  expect(confirmed.every(x => x.transDt === '2026-12-31')).toBeTruthy();
});

test('올해 배당금 예상에서 월과 종목을 선택해 세부 금액을 확인한다', async ({ page }) => {
  await mockDashboard(page);
  const date = (offset: number) => {
    const now = new Date(Date.now() + 9 * 3600000);
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 12)).toISOString().slice(0, 10);
  };
  await page.route('**/dividends/portfolio/1?limit=100', route => route.fulfill({ json: { data: {
    AAPL: [{ dividend: 1, exDate: date(3), paymentDt: date(2) }, { dividend: 1, exDate: date(5) }],
    NVDA: [{ dividend: 3, exDate: date(2) }],
    MSFT: [{ dividend: 1, exDate: date(6) }],
  } } }));
  await page.goto('/?tab=assistant');
  await expect(page.getByLabel('기록할 포트폴리오')).toBeVisible();
  await page.getByLabel('메시지 입력').fill('올해 배당금 예상');
  await page.getByLabel('메시지 입력').press('Enter');
  const panel = page.locator('.div-forecast');
  await expect(panel.locator('.df-stock')).toHaveCount(3);
  for (const width of [1366, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    if (width === 375) await page.getByRole('button', { name: /분석 결과/ }).click();
    await expect(panel).toBeVisible();
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  const month = Number(date(2).slice(5, 7));
  await panel.getByRole('button', { name: new RegExp('^' + month + '월 예상') }).click();
  await expect(panel.locator('.df-stock')).toHaveCount(2);
  await expect(panel.locator('.df-stock').first()).toContainText('75.0%');
  await panel.locator('summary').filter({ hasText: 'AAPL' }).click();
  await expect(panel.locator('.df-breakdown').filter({ hasText: '2 USD' })).toBeVisible();
  await panel.getByText('연간 보기').click();
  await expect(panel.locator('.df-stock')).toHaveCount(3);
});

for (const width of [1366, 390]) {
  test('미국만 개장한 날에도 국내 종목은 국내 직전 거래일로 브리핑한다 ' + width, async ({ page }, info) => {
    await page.clock.setFixedTime(new Date('2027-01-02T03:00:00Z'));
    const errors = await mockDashboard(page);
    await page.setViewportSize({ width, height: 844 });
    const positions = [
      { stockCd: '005930.KS', stockNmKo: '삼성전자', sectorKo: '기술주', currency: 'KRW', holdQty: 2, buyPrice: 90000, buyAmount: 180000,
        priceDt: '2026-12-30', closePrice: 110000, priorDate: '2026-12-29', priorClose: 100000 },
      { stockCd: 'AAPL', sectorKo: '통신', currency: 'USD', holdQty: 1, buyPrice: 90, buyAmount: 90, closePrice: 105 },
    ];
    const transactions = positions.map((p, i) => ({ ...p, transId: i, transDt: '2026-01-02', transType: 'BUY',
      qty: p.holdQty, price: p.buyPrice, amount: p.buyAmount }));
    await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: {
      activePortfolioId: 1, portfolios: [{ portfolioId: 1, portfolioNm: '계좌' }], positions, transactions,
    } } }));
    await page.route('**/history/batch?*', r => r.fulfill({ json: { data: [
      { stockCd: 'AAPL', date: '2026-12-30', close: 100 }, { stockCd: 'AAPL', date: '2026-12-31', close: 105 },
    ] } }));
    await page.goto('/?tab=portfolio');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('브리핑').click();
    await expect(button('기간 설정')).toContainText('12-31');
    const insight = page.locator('.brief-insight');
    await expect(insight).toContainText('12/31 변동');
    await expect(insight).toContainText('+$19.29 (+7.94%)');
    await expect(insight).toContainText('국내 12/29 → 12/30 종가 기준');
    await expect(insight).not.toContainText('제외');
    await page.screenshot({ path: info.outputPath('summary.png') });
    await page.locator('.brief-panel nav').getByRole('button', { name: /비중/ }).click();
    await expect(insight).toContainText('1.12%p');
    await expect(insight).toContainText('국내 12/29 → 12/30 종가 기준');
    await page.locator('.brief-panel nav').getByRole('button', { name: '보유 종목', exact: true }).click();
    const spot = page.locator('.brief-spot');
    for (let i = 0; i < 2; i++) {
      const code = await spot.getAttribute('data-stock');
      if (code === 'AAPL') {
        await expect(insight).toContainText('+5.00%');
        await expect(insight).toContainText('12/30 → 12/31 종가 기준');
      } else {
        await expect(insight).toContainText('삼성전자');
        await expect(insight).toContainText('+10.00%');
        await expect(insight).toContainText('12/29 → 12/30 종가 기준');
        await page.screenshot({ path: info.outputPath('domestic.png') });
      }
      if (!i) {
        await button('다음').click();
        await expect(spot).not.toHaveAttribute('data-stock', code!);
      }
    }
    expect(errors).toEqual([]);
  });
}

test('국내 종목만 있으면 종가 이력이 없어도 국내 직전 거래일로 요약한다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-02T03:00:00Z'));
  await mockDashboard(page);
  const positions = [{ stockCd: '005930.KS', stockNmKo: '삼성전자', currency: 'KRW', holdQty: 2, buyPrice: 90000, buyAmount: 180000,
    priceDt: '2026-12-30', closePrice: 110000, priorDate: '2026-12-29', priorClose: 100000 }];
  await page.route('**/portfolios/dashboard', r => r.fulfill({ json: { data: {
    activePortfolioId: 1, portfolios: [{ portfolioId: 1, portfolioNm: '계좌' }], positions, transactions: [],
  } } }));
  await page.route('**/history/batch?*', r => r.fulfill({ json: { data: [] } }));
  await page.goto('/?tab=portfolio');
  await page.getByRole('button', { name: '브리핑', exact: true }).click();
  await expect(page.locator('.brief-insight')).toContainText('12/30 변동');
  await expect(page.locator('.brief-insight')).toContainText('(+10.00%)');
});
