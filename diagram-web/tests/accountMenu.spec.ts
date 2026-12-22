import { expect, test } from '@playwright/test';

test('guests can find sign in from the editor', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 401, body: JSON.stringify({ message: 'Unauthorized' }) })
  );
  await page.goto('/edit');

  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open main menu' }).click();
  await expect(page.getByRole('link', { name: 'Sign in to workspace' })).toHaveAttribute(
    'href',
    '/login'
  );
});

test('signed-in account is visible on mobile and can sign out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({
      json: {
        accessToken: 'test-token',
        user: { id: 'user-1', displayName: 'Alex Diagram', email: 'alex@example.test' }
      }
    })
  );
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 204 }));
  await page.goto('/edit');

  await page.getByRole('button', { name: 'Account: Alex Diagram' }).click();
  await expect(page.getByText('alex@example.test')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open workspace' })).toHaveAttribute(
    'href',
    '/login'
  );
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
});

test('creates and revokes an access token for AI tools', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({
      json: {
        accessToken: 'test-token',
        user: { id: 'user-1', displayName: 'Alex Diagram', email: 'alex@example.test' }
      }
    })
  );
  const token = {
    id: 'token-1',
    name: 'Laptop',
    createdAt: '2026-12-22T00:00:00Z',
    expiresAt: null,
    lastUsedAt: null
  };
  let created: unknown;
  await page.route('**/api/auth/access-tokens', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] });
    created = route.request().postDataJSON();
    return route.fulfill({ json: { ...token, token: 'mhub_secret' }, status: 201 });
  });
  await page.route('**/api/auth/access-tokens/token-1', (route) => route.fulfill({ status: 204 }));
  await page.goto('/edit');

  await page.getByRole('button', { name: 'Account: Alex Diagram' }).click();
  await page.getByRole('button', { name: 'Connect AI tools' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect AI tools' });
  await expect(dialog.getByText('No tokens yet.')).toBeVisible();
  await dialog.getByLabel('Token name').fill('Laptop');
  await dialog.getByLabel('Expires').selectOption('never');
  await dialog.getByRole('button', { name: 'Create token' }).click();

  const origin = new URL(page.url()).origin;
  await expect(
    dialog.getByText(
      `claude mcp add --transport http mermaid-hub ${origin}/api/mcp --header "Authorization: Bearer mhub_secret"`
    )
  ).toBeVisible();
  expect(created).toEqual({ expiresInDays: null, name: 'Laptop' });
  await expect(dialog.getByText('Never expires · Not used yet')).toBeVisible();

  // The secret is gone once the dialog closes.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Account: Alex Diagram' }).click();
  await page.getByRole('button', { name: 'Connect AI tools' }).click();
  await expect(dialog.getByRole('button', { name: 'Create token' })).toBeVisible();
  await expect(dialog.getByText('mhub_secret')).toHaveCount(0);

  await page.unroute('**/api/auth/access-tokens');
  await page.route('**/api/auth/access-tokens', (route) => route.fulfill({ json: [token] }));
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Account: Alex Diagram' }).click();
  await page.getByRole('button', { name: 'Connect AI tools' }).click();
  page.once('dialog', (prompt) => prompt.accept());
  await dialog.getByRole('button', { name: 'Revoke Laptop' }).click();
  await expect(dialog.getByText('Revoked "Laptop".')).toBeVisible();
  await expect(dialog.getByText('No tokens yet.')).toBeVisible();
});
