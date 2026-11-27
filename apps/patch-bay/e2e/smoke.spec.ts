import { expect, test } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

const FINANCE = 'demo-finance-claire';

test('smoke: patch bay loads, adds a partner jack, and has no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await openApp(page, '/', FINANCE);
  await expect(page.getByRole('heading', { name: 'The patch bay' })).toBeVisible();
  await expect(page.getByTestId('patch-bay-svg')).toBeVisible();

  await openApp(page, '/jacks', FINANCE);
  await page.getByRole('button', { name: 'Add partner' }).click();
  await page.getByLabel('Partner name').fill('Cedar Peak Audio');
  await page.getByLabel('Partner email hash').fill('h_cedar_peak');
  await page.getByRole('button', { name: 'Save partner' }).click();

  await expect(page.getByRole('cell', { name: 'Cedar Peak Audio' })).toBeVisible();
  expect(errors).toEqual([]);
});
