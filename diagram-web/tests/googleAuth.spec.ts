import { expect, test } from './test';

test.describe('Google sign-in UI', () => {
  test('fits the Google sign-in control on mobile', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath('google-login-mobile.png')
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390
    );
  });
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/auth/refresh', (route) =>
      route.fulfill({ status: 401, json: { message: 'Unauthorized' } })
    );
  });

  test('offers Google on login and registration only when configured', async ({ page }) => {
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await page.goto('/register');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await page.route('**/api/auth/providers', (route) =>
      route.fulfill({ json: { google: false } })
    );
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
  });

  test('starts the backend flow and preserves the original destination', async ({ page }) => {
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.route('**/api/auth/google', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<p>Google redirect endpoint</p>' })
    );
    await page.goto('/login?redirect=%2Fworkspace%2Fworkspace-1');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(/\/api\/auth\/google$/);
    expect(await page.evaluate(() => sessionStorage.getItem('google-login-redirect'))).toBe(
      '/workspace/workspace-1'
    );
  });

  test('shows a retryable error after cancelled consent', async ({ page }) => {
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.goto('/login?google=cancelled');
    await expect(page.getByRole('alert')).toContainText('cancelled');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  });

  test('restores the application session after the Google callback', async ({ page }) => {
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.route('**/api/auth/refresh', (route) =>
      route.fulfill({
        json: {
          accessToken: 'test-access',
          user: { id: 'user-1', email: 'ada@example.com', displayName: 'Ada' }
        }
      })
    );
    await page.route('**/api/workspaces', (route) =>
      route.fulfill({ json: [{ id: 'workspace-1', name: 'Personal', role: 'owner' }] })
    );
    await page.route('**/api/workspaces/workspace-1/tree', (route) =>
      route.fulfill({ json: { folders: [], diagrams: [] } })
    );
    await page.goto('/login?google=success');
    await expect(page).toHaveURL(/\/workspace\/workspace-1$/);
  });
});

test.describe('Connecting Google to an account', () => {
  const user = { id: 'user-1', email: 'ada@example.com', displayName: 'Ada' };

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/auth/refresh', (route) =>
      route.fulfill({ json: { accessToken: 'test-access', user } })
    );
    await page.route('**/api/auth/providers', (route) => route.fulfill({ json: { google: true } }));
    await page.route('**/api/workspaces', (route) =>
      route.fulfill({ json: [{ id: 'workspace-1', name: 'Personal', role: 'owner' }] })
    );
    await page.route('**/api/workspaces/workspace-1/tree', (route) =>
      route.fulfill({
        json: { diagrams: [], folders: [], workspace: { id: 'workspace-1', name: 'Personal' } }
      })
    );
  });

  test('starts from the workspace with the session and returns there', async ({ page }) => {
    let authorization: string | undefined;
    await page.route('**/api/auth/google/link', (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: { available: true, linked: false } });
      authorization = route.request().headers().authorization;
      return route.fulfill({ json: { url: '/login?google=linked' } });
    });
    await page.goto('/workspace/workspace-1');
    await page.getByRole('button', { name: 'Account settings: Ada' }).click();
    const dialog = page.getByRole('dialog', { name: 'Account settings' });
    await dialog.getByRole('button', { name: 'Connect Google' }).click();

    await expect(page.getByRole('heading', { name: 'Google is connected' })).toBeVisible();
    expect(authorization).toBe('Bearer test-access');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/workspace\/workspace-1$/);
  });

  test('returns to the open diagram in the editor', async ({ page }) => {
    await page.route('**/api/auth/google/link', (route) =>
      route.fulfill({
        json:
          route.request().method() === 'GET'
            ? { available: true, linked: false }
            : { url: '/login?google=link_cancelled' }
      })
    );
    await page.goto('/edit');
    await expect(page).toHaveURL(/\/edit#pako/);
    const address = page.url();
    await page.getByRole('button', { name: 'Account: Ada' }).click();
    await page.getByRole('button', { name: 'Account settings' }).click();
    await page.getByRole('button', { name: 'Connect Google' }).click();

    await expect(page.getByRole('heading', { name: 'Google was not connected' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('has not changed');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(address);
  });

  test('explains a Google account that is already used', async ({ page }) => {
    await page.goto('/login?google=link_taken');
    await expect(page.getByRole('status')).toContainText('belongs to another account');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
  });

  for (const [state, text] of [
    [{ available: true, linked: true }, 'Connected.'],
    [{ available: false, linked: false }, 'Not available on this server.']
  ] as const) {
    test(`offers nothing to connect when it says "${text}"`, async ({ page }) => {
      await page.route('**/api/auth/google/link', (route) => route.fulfill({ json: state }));
      await page.goto('/workspace/workspace-1');
      await page.getByRole('button', { name: 'Account settings: Ada' }).click();
      const dialog = page.getByRole('dialog', { name: 'Account settings' });
      await expect(dialog.getByRole('status')).toContainText(text);
      await expect(dialog.getByRole('button', { name: 'Connect Google' })).toHaveCount(0);
    });
  }
});
