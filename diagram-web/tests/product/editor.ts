import type { Page } from '@playwright/test';

/** Switches between light and dark with the menu of the editor. */
export const setDarkMode = async (page: Page, dark: boolean): Promise<void> => {
  await page.getByRole('button', { name: 'Main menu', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Dark mode' }).setChecked(dark);
  await page.keyboard.press('Escape');
};
