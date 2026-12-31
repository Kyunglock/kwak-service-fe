import { test, expect, type Page } from '@playwright/test';

const HOUR = 3600;

function accessToken(expOffsetSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => btoa(JSON.stringify(value));
  return [encode({ alg: 'none' }), encode({ sub: 'guest', iat: now, exp: now + expOffsetSeconds }), 'x'].join('.');
}

// 백엔드 응답을 흉내 낸다. 손님 로그인은 항상 200 이고 쿠키만 달라진다.
async function mockApi(page: Page, token: string | null) {
  await page.route('**/api/v1/**', (route) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'access-control-allow-origin': 'http://127.0.0.1:4173',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type',
    };
    return route.fulfill({ status: 200, headers, body: '{"success":true,"data":null}' });
  });
  if (token) {
    // API 주소가 다른 호스트일 수 있어 쿠키는 응답 대신 요청 시점에 페이지 쪽에 심는다.
    page.on('request', (request) => {
      if (request.url().includes('/auth/guest/login') && request.method() === 'POST') {
        void page.context().addCookies([{ name: 'accessToken', value: token, url: 'http://127.0.0.1:4173' }]);
      }
    });
  }
}

const guestButton = (page: Page) => page.getByRole('button', { name: /손님으로/ }).first();
const notice = (page: Page) => page.getByText(/로그인 정보를 확인할 수 없습니다/);

test.describe('손님 로그인', () => {
  test('응답은 성공인데 쿠키를 읽을 수 없으면 로딩을 풀고 안내한다', async ({ page }) => {
    await mockApi(page, null);
    await page.goto('/login');
    await guestButton(page).click();

    await expect(notice(page)).toBeVisible();
    await expect(guestButton(page)).toBeEnabled();
  });

  test('기기 시계가 빨라 토큰이 만료로 보이면 로딩을 풀고 안내한다', async ({ page }) => {
    await mockApi(page, accessToken(-HOUR));
    await page.goto('/login');
    await guestButton(page).click();

    await expect(notice(page)).toBeVisible();
    await expect(guestButton(page)).toBeEnabled();
  });

  test('쿠키가 정상이면 첫 화면으로 이동한다', async ({ page }) => {
    await mockApi(page, accessToken(HOUR));
    await page.goto('/login');
    await guestButton(page).click();

    await expect(page).toHaveURL('http://127.0.0.1:4173/');
  });
});
