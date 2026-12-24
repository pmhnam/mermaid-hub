import { defaultState } from '$/constants';
import { deserializeState, serializeState } from '$/util/serde';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const link = (code: string): string => serializeState({ ...defaultState, code });

const iconFonts = /fa-(brands|regular|solid)/;
const requestsOf = (page: Page): string[] => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
};

/** Every drawing that was put on the canvas, however briefly. */
const watchDrawings = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const drawings: string[] = [];
    Object.assign(window, { drawings });
    let shown: Element | null = null;
    new MutationObserver(() => {
      const svg = document.querySelector('#container svg');
      if (!svg || svg === shown) return;
      shown = svg;
      drawings.push(svg.textContent);
    }).observe(document, { childList: true, subtree: true });
  });
};
const drawingsOf = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { drawings: string[] }).drawings);

test.describe('Opening a diagram', () => {
  for (const route of ['view', 'edit']) {
    test(`/${route} draws the diagram of the link, not the one from last time`, async ({
      page
    }) => {
      await page.addInitScript(
        (stored) => {
          if (!localStorage.getItem('codeStore')) localStorage.setItem('codeStore', stored);
        },
        JSON.stringify({ ...defaultState, code: 'flowchart TD\n  A[From last time]' })
      );
      await watchDrawings(page);
      await page.goto(`/${route}#${link('flowchart TD\n  A[From the link]')}`);
      await expect(page.locator('#container')).toContainText('From the link');
      expect(await drawingsOf(page)).toEqual([expect.stringContaining('From the link')]);
    });
  }

  test('draws what was edited last when there is no link', async ({ page }) => {
    await page.addInitScript(
      (stored) => localStorage.setItem('codeStore', stored),
      JSON.stringify({ ...defaultState, code: 'flowchart TD\n  A[From last time]' })
    );
    await page.goto('/edit');
    await expect(page.locator('#container')).toContainText('From last time');
  });

  test('keeps the camera when the page is loaded again right after a move', async ({ page }) => {
    const zoom = (): Promise<number> =>
      page
        .locator('#container .svg-pan-zoom_viewport')
        .evaluate((view) => (view as SVGGElement).transform.baseVal.consolidate()?.matrix.a ?? 0);
    await page.goto(`/edit#${link('flowchart TD\n  A[Zoomed in]')}`);
    await expect(page.locator('#container')).toContainText('Zoomed in');
    const zoomIn = async (): Promise<number> => {
      const before = await zoom();
      await page.getByRole('button', { exact: true, name: 'Zoom in' }).click();
      await expect.poll(zoom).toBeGreaterThan(before);
      return await zoom();
    };
    await zoomIn();
    await expect
      .poll(() => deserializeState(new URL(page.url()).hash.slice(1)).zoom)
      .toBeGreaterThan(0);
    // The address follows a moment later, so it still has the first move here.
    const left = await zoomIn();
    await page.reload();
    await expect.poll(zoom).toBeCloseTo(left, 2);
  });

  test('shows what is wrong with a broken diagram', async ({ page }) => {
    await page.goto(`/edit#${link('flowchart TD\n  A[Never closed')}`);
    await expect(page.locator('#view')).toContainText('Fix the error to render this diagram.');
    await expect(page.locator('.monaco-editor')).toContainText('Never closed');
  });
});

test.describe('The code editor', () => {
  test('comes after the drawing', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      new MutationObserver(() => {
        for (const [name, selector] of [
          ['drawing', '#container svg'],
          ['editor', '.monaco-editor']
        ])
          if (!seen.includes(name) && document.querySelector(selector)) seen.push(name);
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`/edit#${link('flowchart TD\n  A[Drawn first]')}`);
    await expect(page.locator('.monaco-editor')).toContainText('Drawn first');
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([
      'drawing',
      'editor'
    ]);
  });

  test('is not loaded while the code is hidden', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('editorPanelOpen', 'false'));
    await page.goto(`/edit#${link('flowchart TD\n  A[Only the canvas]')}`);
    await expect(page.locator('#container')).toContainText('Only the canvas');
    const loaded = (): Promise<boolean> =>
      page.evaluate(() => 'MonacoEnvironment' in window || 'monaco' in window);
    // Longer than an editor in view ever waits for the drawing.
    await page.waitForTimeout(4000);
    expect(await loaded()).toBe(false);

    await page.getByRole('button', { exact: true, name: 'Show code' }).click();
    await expect(page.locator('.monaco-editor')).toContainText('Only the canvas');
    expect(await loaded()).toBe(true);
  });

  test('is the small one on a phone', async ({ page }) => {
    await page.setViewportSize({ height: 800, width: 390 });
    await page.goto(`/edit#${link('flowchart TD\n  A[On a phone]')}`);
    await expect(page.locator('.cm-editor')).toContainText('On a phone');
    expect(await page.evaluate(() => 'MonacoEnvironment' in window)).toBe(false);
  });
});

test.describe('Icon fonts', () => {
  test('are left out of diagrams without icons', async ({ page }) => {
    const urls = requestsOf(page);
    await page.goto(`/view#${link('flowchart TD\n  A[No icons here]')}`);
    await expect(page.locator('#container')).toContainText('No icons here');
    await page.waitForTimeout(500);
    expect(urls.filter((url) => iconFonts.test(url))).toEqual([]);
  });

  for (const [name, code, selector] of [
    ['a flowchart', 'flowchart TD\n  A[fa:fa-car Car]', 'i.fa-car'],
    [
      'HTML in a label',
      'flowchart TD\n  A["<i class=\'fa-solid fa-truck\'></i> Truck"]',
      'i.fa-truck'
    ]
  ])
    test(`are there when ${name} is drawn`, async ({ page }) => {
      const urls = requestsOf(page);
      await page.goto(`/view#${link(code)}`);
      const icon = page.locator(`#container ${selector}`);
      await expect(icon).toBeVisible();
      const font = await icon.evaluate((element) => {
        const { content, fontFamily } = getComputedStyle(element, '::before');
        return { content, fontFamily, loaded: document.fonts.check(`900 16px ${fontFamily}`) };
      });
      expect(font.fontFamily).toContain('Font Awesome');
      expect(font.content).not.toBe('none');
      expect(font.loaded).toBe(true);
      expect(urls.some((url) => iconFonts.test(url))).toBe(true);
    });
});
