import { expect, test } from '@playwright/test';

test('opens one diagram after another without showing the one before', async ({ page }) => {
  const registration = await page.request.post('/api/auth/register', {
    data: {
      displayName: 'Diagram Reader',
      email: `reader-${Date.now()}@example.test`,
      password: 'playwright-password-123'
    }
  });
  expect(registration.ok()).toBe(true);
  const { accessToken } = await registration.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  const [{ id: workspaceId }] = await (
    await page.request.get('/api/workspaces', { headers })
  ).json();
  for (const title of ['First plan', 'Second plan']) {
    const created = await page.request.post(`/api/workspaces/${workspaceId}/diagrams`, {
      data: { currentConfig: '{}', currentContent: `flowchart TD\n  A[${title}]`, title },
      headers
    });
    expect(created.ok()).toBe(true);
  }
  // Every drawing that was put on the canvas, however briefly.
  await page.addInitScript(() => {
    const drawings: string[] = [];
    Object.assign(window, { drawings });
    let shown: Element | null = null;
    new MutationObserver(() => {
      const svg = document.querySelector('#container svg');
      if (!svg || svg === shown) return;
      shown = svg;
      drawings.push(svg.querySelector('.node')?.textContent?.trim() ?? '');
    }).observe(document, { childList: true, subtree: true });
  });
  const drawings = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { drawings: string[] }).drawings);
  const canvas = page.locator('#container svg');

  await page.goto(`/workspace/${workspaceId}`);
  for (const title of ['First plan', 'Second plan']) {
    await page.getByRole('main').getByRole('link', { name: title }).first().click();
    await expect(canvas).toContainText(title);
    await expect(page.getByText('Live and synchronized', { exact: true })).toBeVisible();
    await page.goBack();
    await expect(canvas).toHaveCount(0);
  }
  expect(await drawings()).toEqual(['First plan', 'Second plan']);

  // The same after the page was loaded again, with the other diagram as the last one.
  await page.getByRole('main').getByRole('link', { name: 'First plan' }).first().click();
  await expect(canvas).toContainText('First plan');
  await page.reload();
  await expect(canvas).toContainText('First plan');
  expect(await drawings()).toEqual(['First plan']);
});
