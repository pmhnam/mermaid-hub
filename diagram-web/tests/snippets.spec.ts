import { defaultState } from '$/constants';
import { serializeState } from '$/util/serde';
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const open = async (page: Page, code: string, shown: string): Promise<void> => {
  await page.goto(`/edit#${serializeState({ ...defaultState, code })}`);
  // Another diagram may be drawn first, until the one of the address is loaded.
  await expect(page.locator('#container svg')).toContainText(shown);
};
/** The code of the diagram; the editor uses the line endings of the system. */
const code = async (page: Page): Promise<string> => {
  const saved = await page.evaluate(() => localStorage.getItem('codeStore') ?? '{}');
  return (JSON.parse(saved) as { code: string }).code.replaceAll('\r\n', '\n');
};

test('offers the snippets of the diagram type and adds them to the code', async ({ page }) => {
  await open(page, 'flowchart TD\n  A[Start] --> B[End]', 'Start');
  await page.getByRole('button', { name: 'Snippets', exact: true }).click();
  await expect(page.getByText('Flowchart shapes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Decision', exact: true }).click();
  await expect(page.locator('#container svg')).toContainText('Decision');
  // The text of the new element is selected, so typing replaces it.
  await page.keyboard.type('Ready?');
  await expect(page.locator('#container svg')).toContainText('Ready?');
  await expect.poll(() => code(page)).toBe('flowchart TD\n  A[Start] --> B[End]\n  n1{"Ready?"}');

  // They stay open, with those of the other type.
  await open(page, 'sequenceDiagram\n  Ann->>Ben: Hi', 'Ann');
  await expect(page.getByText('Messages', { exact: true })).toBeVisible();
  await expect(page.getByText('Flowchart shapes', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect
    .poll(() => code(page))
    .toBe('sequenceDiagram\n  Ann->>Ben: Hi\n  Ann-->>Ben: Message');
  // The editor goes by the browser, which says it runs on Windows here.
  await page.keyboard.press('Control+KeyZ');
  await expect.poll(() => code(page)).toBe('sequenceDiagram\n  Ann->>Ben: Hi');
});

test('adds a picture, changes it and keeps it in an exported file', async ({ page }) => {
  await open(page, 'flowchart TD\n  A[Start] --> B[End]', 'Start');
  const image = page.locator('#container svg image');
  await page.getByRole('button', { name: 'Add image', exact: true }).click();
  await expect(image).toHaveAttribute('href', /sample-picture\.svg$/);
  await page.getByRole('button', { name: 'Edit caption', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Our office');
  await page.keyboard.press('Enter');
  await expect(page.locator('#container svg')).toContainText('Our office');

  await page.getByRole('button', { name: 'Change image', exact: true }).click();
  const field = page.getByLabel('Picture address');
  await expect(field).toHaveValue(/sample-picture\.svg$/);
  await field.fill('/nothing here');
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await expect(page.getByText('No picture could be loaded from this address.')).toBeVisible();
  await expect(image).toHaveAttribute('href', /sample-picture\.svg$/);
  await field.fill(`${new URL(page.url()).origin}/favicon.svg`);
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await expect(image).toHaveAttribute('href', /favicon\.svg$/);
  await expect.poll(() => code(page)).toContain('favicon.svg", label: "Our office"');
});
