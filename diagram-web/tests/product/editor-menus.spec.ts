import { expect, test } from '@playwright/test';

test('manages a diagram from the menus and holds the drawing back without Auto-Update', async ({
  page
}) => {
  const registration = await page.request.post('/api/auth/register', {
    data: {
      displayName: 'Menu Owner',
      email: `menus-${Date.now()}@example.test`,
      password: 'playwright-password-123'
    }
  });
  expect(registration.ok()).toBe(true);
  const { accessToken } = await registration.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  const [{ id: workspaceId }] = await (
    await page.request.get('/api/workspaces', { headers })
  ).json();
  // Large enough for a drawing to count as slow. The next one then waits while someone is typing.
  const steps = Array.from({ length: 60 }, (_, step) => `  A --> S${step}[Step ${step}]`);
  const currentContent = ['flowchart TD', '  A[Start]', ...steps].join('\n');
  const created = await page.request.post(`/api/workspaces/${workspaceId}/diagrams`, {
    headers,
    data: { currentConfig: '{}', currentContent, title: 'Plan' }
  });
  const { id } = await created.json();
  await page.goto(`/workspace/${workspaceId}/diagram/${id}`);
  await expect(page.getByText('Live and synchronized', { exact: true })).toBeVisible();
  const svg = page.locator('#container svg');
  await expect(svg).toContainText('Start');
  const choose = async (menu: string, item: string): Promise<void> => {
    await page.getByRole('button', { exact: true, name: menu }).click();
    await page.getByRole('menuitem', { exact: true, name: item }).click();
  };

  await page.route('**/api/auth/access-tokens', (route) => route.fulfill({ json: [] }));
  await choose('Main menu', 'Connect AI tools');
  const tools = page.getByRole('dialog', { name: 'Connect AI tools' });
  await expect(tools.getByText('No tokens yet.')).toBeVisible();
  await tools.getByRole('button', { name: 'Close' }).click();

  // Without Auto-Update the drawing waits for the button.
  await page.getByRole('switch', { name: 'Auto-Update' }).click();
  await page.getByRole('button', { exact: true, name: 'Snippets' }).click();
  await page.getByRole('button', { exact: true, name: 'Circle' }).click();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('Circle');
  const update = page.getByTestId('product-editor').getByRole('button', { name: 'Update' });
  await expect(update).toBeEnabled();
  await expect(svg).not.toContainText('Circle');
  await update.click();
  await expect(svg).toContainText('Circle');
  await page.getByRole('switch', { name: 'Auto-Update' }).click();

  await choose('Diagram menu', 'Rename');
  await page.getByLabel('Diagram name').fill('Plan B');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plan B');
  await choose('Diagram menu', 'Favorite');
  await expect(page.getByRole('button', { name: 'Remove from favorites' })).toBeVisible();

  // The copy has what is on screen, also when it was not saved yet.
  await choose('Main menu', 'Duplicate');
  await expect(page).not.toHaveURL(new RegExp(id));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Plan B/);
  await expect(svg).toContainText('Circle');
  await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();

  await page.getByRole('button', { exact: true, name: 'Diagram menu' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('menuitem', { exact: true, name: 'Delete' }).click();
  await expect(page).toHaveURL(new RegExp(`/workspace/${workspaceId}$`));
  await expect(page.getByRole('navigation', { name: 'Workspace diagrams' })).toBeVisible();
});
