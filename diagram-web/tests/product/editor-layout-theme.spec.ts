import { expect, test } from '@playwright/test';
import { setDarkMode } from './editor';

test('resizes the editor and aligns the collapsed sidebar and preview toolbar', async ({
  page
}, testInfo) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  const registration = await page.request.post('/api/auth/register', {
    data: {
      displayName: 'Layout owner',
      email: `layout-${Date.now()}@example.test`,
      password: 'playwright-password-123'
    }
  });
  expect(registration.ok()).toBe(true);
  const session = await registration.json();
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const workspaces = await (await page.request.get('/api/workspaces', { headers })).json();
  const workspaceId = workspaces[0].id;
  const root = await (
    await page.request.post(`/api/workspaces/${workspaceId}/folders`, {
      headers,
      data: { name: 'Schema' }
    })
  ).json();
  const child = await (
    await page.request.post(`/api/workspaces/${workspaceId}/folders`, {
      headers,
      data: { name: 'Catalog', parentId: root.id }
    })
  ).json();
  const source =
    '---\nconfig:\n  layout: elk\n  theme: default\n---\nerDiagram\n"catalog.PRODUCTS" {\n UUID id PK\n TEXT name\n}\n"catalog.PRODUCTS" ||--o{ VARIANT : contains';
  const response = await page.request.post(`/api/workspaces/${workspaceId}/diagrams`, {
    headers,
    data: {
      title: 'Editor layout regression',
      folderId: child.id,
      currentContent: source,
      currentConfig: '{}'
    }
  });
  expect(response.ok()).toBe(true);
  const diagram = await response.json();
  await page.goto(`/workspace/${workspaceId}/diagram/${diagram.id}`);
  await expect(page.getByText('Live and synchronized', { exact: true })).toBeVisible({
    timeout: 30000
  });
  await setDarkMode(page, false);
  const svg = page.locator('#container svg.erDiagram');
  await expect(svg).toBeVisible();
  const viewport = svg.locator('.svg-pan-zoom_viewport');
  const fitted = await viewport.getAttribute('transform');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  // The new position is drawn one frame after the click.
  await expect(viewport).not.toHaveAttribute('transform', fitted ?? '');
  const id = await svg.getAttribute('id');
  const transform = await viewport.getAttribute('transform');
  const editor = page.getByTestId('product-editor');
  const width = () => editor.evaluate((element) => element.getBoundingClientRect().width);
  const initial = await width();
  const resizer = page.getByRole('separator').filter({ has: page.locator('svg') });
  const handle = await resizer.boundingBox();
  if (!handle) throw new Error('Missing resize handle');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 110, handle.y + handle.height / 2, {
    steps: 12
  });
  await page.mouse.up();
  await expect.poll(width).toBeGreaterThan(initial + 70);
  const resized = await width();
  await expect(svg).toHaveAttribute('id', id ?? '');
  await expect(svg.locator('.svg-pan-zoom_viewport')).toHaveAttribute('transform', transform ?? '');
  await page.getByRole('button', { name: 'Hide code', exact: true }).click();
  await page.getByRole('button', { name: 'Show code', exact: true }).click();
  await expect.poll(width).toBeCloseTo(resized, 0);
  await expect(svg).toHaveAttribute('id', id ?? '');

  const row = svg.locator('[id*="entity-catalog.PRODUCTS-"] .row-rect-odd').first();
  const brightness = () =>
    row.evaluate((element) => {
      const shape = element.matches('rect, path, polygon')
        ? element
        : element.querySelector('rect, path, polygon');
      if (!shape) throw new Error('Missing row background');
      const rgb =
        getComputedStyle(shape)
          .fill.match(/[\d.]+/g)
          ?.slice(0, 3)
          .map(Number) ?? [];
      return rgb.reduce((total, value) => total + value, 0) / 3;
    });
  await expect.poll(brightness).toBeGreaterThan(180);
  const zoomBeforeTheme = await page.getByRole('button', { name: 'Zoom options' }).textContent();
  await setDarkMode(page, true);
  await expect.poll(brightness).toBeLessThan(120);
  await expect(page.getByRole('button', { name: 'Zoom options' })).toHaveText(
    zoomBeforeTheme ?? ''
  );
  await expect(svg).toContainText('catalog.PRODUCTS');
  const saved = await (await page.request.get(`/api/diagrams/${diagram.id}`, { headers })).json();
  expect(saved.currentContent).toBe(source);
  expect(saved.currentConfig).toBe('{}');
  // The editor has the whole window; other diagrams are reached through its menu.
  await expect(page.getByRole('complementary')).toHaveCount(0);
  const toolbar = page.getByTestId('preview-toolbar');
  const boxOf = async (name: string) => {
    const box = await page.getByRole('button', { exact: true, name }).boundingBox();
    if (!box) throw new Error(`Missing ${name}`);
    return box;
  };
  await expect(toolbar.getByRole('button', { name: 'Choose layout' })).toBeVisible();
  const layoutBox = await boxOf('Choose layout');
  const directionBox = await boxOf('Choose direction');
  const zoomInBox = await boxOf('Zoom in');
  const fullBox = await boxOf('Full screen');
  const findBox = await boxOf('Find in diagram');
  const zoomBox = await boxOf('Zoom options');
  const previewBounds = await page.getByRole('region', { name: 'Diagram preview' }).boundingBox();
  const canvasBounds = await page.locator('#container').boundingBox();
  if (!previewBounds || !canvasBounds) throw new Error('Missing preview canvas');
  expect(Math.abs(canvasBounds.y - previewBounds.y)).toBeLessThan(1);
  expect(Math.abs(canvasBounds.height - previewBounds.height)).toBeLessThan(1);
  const middle = (box: { height: number; y: number }) => box.y + box.height / 2;
  // Settings on top, the view controls stacked at the right edge, tools at the bottom left.
  expect(Math.abs(middle(directionBox) - middle(layoutBox))).toBeLessThan(1);
  expect(Math.abs(zoomInBox.x - fullBox.x)).toBeLessThan(1);
  expect(zoomInBox.y).toBeGreaterThan(layoutBox.y + layoutBox.height);
  expect(fullBox.x).toBeGreaterThan(previewBounds.x + previewBounds.width - 80);
  expect(Math.abs(middle(findBox) - middle(zoomBox))).toBeLessThan(1);
  expect(findBox.y).toBeGreaterThan(previewBounds.y + previewBounds.height - 80);
  expect(findBox.x).toBeLessThan(previewBounds.x + 160);
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('aligned-dark-workspace.png')
  });
  await setDarkMode(page, false);
  await expect.poll(brightness).toBeGreaterThan(180);
  await expect(page.getByRole('button', { name: 'Zoom options' })).toHaveText(
    zoomBeforeTheme ?? ''
  );
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('aligned-light-workspace.png')
  });
});
