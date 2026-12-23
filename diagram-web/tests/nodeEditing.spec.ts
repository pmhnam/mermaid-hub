import { defaultState, MERMAID_LOOKS } from '$/constants';
import { serializeState } from '$/util/serde';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './test';

const open = async (page: Page, look: string, code: string): Promise<void> => {
  const source = `---\nconfig:\n  look: ${look}\n---\n${code}`;
  await page.goto(`/edit#${serializeState({ ...defaultState, code: source })}`);
};

const centre = async (target: Locator): Promise<[x: number, y: number]> => {
  const box = await target.boundingBox();
  if (!box) throw new Error('Not on screen');
  return [box.x + box.width / 2, box.y + box.height / 2];
};

/** The outermost drawing of a node: ids start the same in every look, class names do not. */
const nodes = (page: Page, prefix: string): Locator =>
  page.locator(`#container g[id*="-${prefix}-"][data-canvas-id]`);

const samples = [
  {
    code: 'flowchart LR\n  A[Christmas] --> B[Shopping]\n  C[Laptop]',
    from: 'Christmas',
    kind: 'flowchart',
    prefix: 'flowchart',
    text: 'Node text',
    to: 'Laptop'
  },
  {
    code: 'stateDiagram-v2\n  direction LR\n  Still --> Moving\n  Broken',
    from: 'Still',
    kind: 'state diagram',
    prefix: 'state',
    text: 'State text',
    to: 'Broken'
  }
];

for (const look of MERMAID_LOOKS) {
  for (const { code, from, kind, prefix, text, to } of samples) {
    test(`connects and renames nodes of a ${look} ${kind}`, async ({ page }) => {
      await open(page, look, code);
      const all = nodes(page, prefix);
      const edges = page.locator('#container path[data-edge="true"]');
      await expect(all).toHaveCount(3);
      await expect(edges).toHaveCount(1);

      await page.mouse.click(...(await centre(all.filter({ hasText: from }))));
      const handle = page.getByRole('button', { name: 'Connect from the right side' });
      await expect(handle).toBeVisible();
      await page.mouse.move(...(await centre(handle)));
      await page.mouse.down();
      await page.mouse.move(...(await centre(all.filter({ hasText: to }))), { steps: 10 });
      await page.mouse.up();
      await expect(edges).toHaveCount(2);
      // The new line is selected, and its toolbar can lie over a node next to it.
      await expect(page.getByRole('toolbar', { name: /Link|Transition/ })).toBeVisible();
      await page.keyboard.press('Escape');

      await page.mouse.dblclick(...(await centre(all.filter({ hasText: from }))));
      const input = page.getByRole('textbox', { exact: true, name: text });
      await expect(input).toHaveValue(from);
      await input.fill('Renamed');
      await input.press('Enter');
      await expect(all.filter({ hasText: 'Renamed' })).toBeVisible();
      await expect(all).toHaveCount(3);
    });
  }
}

test('edits the text of a node that shows an icon', async ({ page }) => {
  await open(
    page,
    'classic',
    'flowchart LR\n  A@{ icon: "fa:gift", label: "Present" } --> B[Tree]'
  );
  const all = nodes(page, 'flowchart');
  await expect(all).toHaveCount(2);
  await page.mouse.dblclick(...(await centre(all.filter({ hasText: 'Present' }))));
  const input = page.getByRole('textbox', { exact: true, name: 'Node text' });
  await expect(input).toHaveValue('Present');
  await input.fill('Gift');
  await input.press('Enter');
  await expect(all.filter({ hasText: 'Gift' })).toBeVisible();
  await expect(all).toHaveCount(2);
});
