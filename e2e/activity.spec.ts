import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, isAdmin: boolean) {
  const payload = btoa(JSON.stringify({ sub: 'demo', exp: 4102444800 }));
  await page.context().addCookies([
    { name: 'accessToken', value: 'test.' + payload + '.test', url: 'http://127.0.0.1:4173' },
  ]);
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/users/me')) data = { userId: 'demo', nickname: '테스트', isAdmin };
    if (path.endsWith('/logs/admin/access')) data = { isAdmin };
    if (path.endsWith('/logs/me')) data = { content: [], totalElements: 0, totalPages: 0 };
    if (path.endsWith('/logs')) {
      data = {
        content: [{ logId: 1, userId: 'user123', actionType: 'LOGIN', regDt: '2026-01-01T10:00:00' }],
        totalElements: 1,
        totalPages: 1,
      };
    }
    await route.fulfill({ json: { success: true, data } });
  });
}

test('관리자는 활동 내역 메뉴에서 다른 사용자의 활동을 조회할 수 있다', async ({ page }) => {
  await signIn(page, true);
  await page.goto('/');
  const menu = page.getByRole('button', { name: '활동 내역' });
  await menu.click();
  await expect(menu).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('활동 기록이 없습니다.')).toBeVisible();
  await page.getByRole('button', { name: '전체 (관리자)' }).click();
  await expect(page.getByText('user123')).toBeVisible();
});

test('일반 사용자는 활동 내역 메뉴가 숨겨지고 직접 접근 시 기본 탭으로 이동한다', async ({ page }) => {
  await signIn(page, false);
  await page.goto('/?tab=activity');
  await expect(page).toHaveURL(/tab=assistant/);
  await expect(page.getByRole('button', { name: '활동 내역' })).toHaveCount(0);
});
