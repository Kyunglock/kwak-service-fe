import { expect, test } from '@playwright/test';

test('주식 일기예보 등록 및 사유가 있는 조기 종료', async ({ page }) => {
  const payload = btoa(JSON.stringify({ sub: 'demo', exp: 4102444800 }));
  await page
    .context()
    .addCookies([
      { name: 'accessToken', value: 'test.' + payload + '.test', url: 'http://127.0.0.1:4173' },
    ]);
  let created = false;
  let reason = '';
  const draft = {
    ticker: 'AAPL',
    direction: 'DOWN',
    targetDay: null,
    guest: '',
    evidence: '실적 발표',
  };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['xhr', 'fetch'].includes(request.resourceType())) return route.continue();
    let data: unknown = [];
    if (url.pathname.endsWith('/users/me'))
      data = { userId: 'demo', nickname: '테스트', isAdmin: false };
    if (url.pathname.endsWith('/weather/1/stop')) reason = request.postDataJSON().reason;
    if (url.pathname.endsWith('/weather')) {
      if (request.method() === 'POST') {
        expect(request.postDataJSON()).toEqual(draft);
        created = true;
      }
      data = {
        best: null,
        worst: null,
        scores: [],
        forecasts: created
          ? [
              {
                ...draft,
                id: 1,
                name: '테스트',
                player: 1,
                canStop: !reason,
                benchmark: '^IXIC',
                startDay: '2026-11-01',
                targetDay: '2026-12-01',
                basePrice: 100,
                baseIndex: 200,
                price: 102,
                indexValue: 204,
                stockReturn: 2,
                indexReturn: 2,
                excess: 0,
                hit: reason ? true : null,
                reason,
              },
            ]
          : [],
      };
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/?tab=weather');
  await page.getByRole('button', { name: '예측 등록' }).click();
  await expect(page.getByText('대리 등록할 플레이어', { exact: false })).toHaveCount(0);
  await page.getByLabel('종목명 또는 티커').fill('AAPL');
  await page.getByLabel('예측 방향').selectOption('DOWN');
  await page.getByLabel('예측 근거').fill(draft.evidence);
  await page.getByRole('button', { name: '예측 저장' }).click();
  await page.locator('summary').filter({ hasText: 'AAPL' }).click();
  await page.getByRole('button', { name: '조기 종료' }).click();
  const submit = page.getByRole('button', { name: '사유 저장 및 종료 확정' });
  await page.getByLabel('종료 사유').fill('   ');
  await expect(submit).toBeDisabled();
  await page.getByLabel('종료 사유').fill('전망 변경');
  await submit.click();
  await expect(page.getByText('종료 사유 · 전망 변경')).toBeVisible();
  await expect(page.locator('summary').filter({ hasText: 'AAPL' })).toContainText('적중');
});
