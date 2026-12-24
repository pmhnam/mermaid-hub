import { defaultState } from '$/constants';
import { serializeState } from '$/util/serde';
import type { Page } from '@playwright/test';
import { expect, test } from './test';

// Large enough for a drawing to count as slow.
const names = Array.from({ length: 20 }, (_, index) => `TABLE_${index}`);
const code = [
  'erDiagram',
  ...names.map(
    (name) =>
      `${name} {\n${Array.from({ length: 12 }, (_, field) => `  text column_${field}`).join('\n')}\n}`
  ),
  ...names.slice(1).map((name, index) => `${names[Math.floor(index / 3)]} ||--o{ ${name} : has`)
].join('\n');

const tables = (page: Page) => page.locator('#container [data-visual-node]');

test.beforeEach(async ({ page }) => {
  await page.goto(`/edit#${serializeState({ ...defaultState, code })}`);
  await expect(tables(page)).toHaveCount(names.length);
});

test('takes a deleted table and its lines away before the new drawing', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+f');
  await page.evaluate(() => {
    const drawing = document.querySelector('#container svg');
    const seen: { left: number; sameDrawing: boolean }[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const left = document.querySelectorAll('#container .canvas-leaving').length;
      if (left) seen.push({ left, sameDrawing: Boolean(drawing?.isConnected) });
    }).observe(document.querySelector('#container') as Element, {
      attributeFilter: ['class'],
      attributes: true,
      subtree: true
    });
  });
  await page.keyboard.press('Escape');

  const last = tables(page).filter({ hasText: 'TABLE_19' });
  await last.click({ position: { x: 8, y: 4 } });
  await expect(page.getByRole('toolbar', { name: /Table/ })).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(tables(page)).toHaveCount(names.length - 1);
  await expect(page.locator('#container .canvas-leaving')).toHaveCount(0);
  const [first] = await page.evaluate(
    () => (window as unknown as { seen: { left: number; sameDrawing: boolean }[] }).seen
  );
  expect(first.sameDrawing).toBe(true);
  // The table and at least the line that led to it.
  expect(first.left).toBeGreaterThan(1);

  await page.getByRole('button', { exact: true, name: 'Undo layout' }).click();
  await expect(tables(page)).toHaveCount(names.length);
  await expect(last).toBeVisible();
});

test('adds a table for every press, however quick', async ({ page }) => {
  const add = page.getByRole('button', { exact: true, name: 'Add table' });
  await add.click();
  await add.click();
  await add.click();
  await expect(tables(page)).toHaveCount(names.length + 3);
});

test('keeps the place in the code while the canvas changes it', async ({ page }) => {
  const editor = page.locator('.monaco-editor').first();
  await expect(editor).toContainText('TABLE_0');
  await editor.hover();
  await page.mouse.wheel(0, 1500);
  await expect(editor).not.toContainText('erDiagram');
  await page.getByRole('button', { exact: true, name: 'Add table' }).click();
  await expect(tables(page)).toHaveCount(names.length + 1);
  await expect(editor).not.toContainText('erDiagram');
});

test('does not measure the tables for the minimap when only the camera moves', async ({ page }) => {
  await page.getByRole('button', { name: /Minimap/ }).click();
  const minimap = page.getByTestId('canvas-minimap').locator('svg[role="img"]');
  await expect(minimap.locator('rect[rx]')).toHaveCount(names.length);
  await page.evaluate(() => {
    const measured = { count: 0 };
    Object.assign(window, { measured });
    const { getBBox } = SVGGraphicsElement.prototype;
    SVGGraphicsElement.prototype.getBBox = function (...options) {
      if (this.matches('[data-visual-node]')) measured.count++;
      return getBBox.apply(this, options);
    };
  });
  const before = await minimap.getAttribute('viewBox');
  await tables(page).first().hover();
  for (let step = 0; step < 5; step++) await page.mouse.wheel(0, 200);
  await expect.poll(() => minimap.getAttribute('viewBox')).not.toBe(before);
  expect(
    await page.evaluate(() => (window as unknown as { measured: { count: number } }).measured.count)
  ).toBe(0);
});

test('remembers where the canvas was left', async ({ page }) => {
  const zoom = () =>
    page
      .locator('#container .svg-pan-zoom_viewport')
      .evaluate((view) => (view as SVGGElement).transform.baseVal.consolidate()?.matrix.a ?? 0);
  const before = await zoom();
  await page.getByRole('button', { exact: true, name: 'Zoom in' }).click();
  await expect.poll(zoom).toBeGreaterThan(before);
  await page.waitForTimeout(600);
  const left = await zoom();
  await page.reload();
  await expect(tables(page)).toHaveCount(names.length);
  await expect.poll(zoom).toBeCloseTo(left, 2);
});
