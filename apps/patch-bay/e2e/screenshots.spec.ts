/**
 * Redesign screenshots (not a test). Run: SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts
 */
import { test, type Page } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

const FINANCE = 'demo-finance-claire';

type Shot = {
  name: string;
  path: string;
  persona: string;
  full?: boolean;
  act?: (page: Page, phone: boolean) => Promise<void>;
};

const SHOTS: Shot[] = [
  { name: 'patch-bay', path: '/', persona: FINANCE },
  {
    name: 'patch-bay-contested',
    path: '/',
    persona: FINANCE,
    act: async (page) => {
      await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Contested/ }).click();
    },
  },
  {
    name: 'patch-bay-today-focus',
    path: '/',
    persona: FINANCE,
    act: async (page, phone) => {
      if (phone) await page.getByRole('button', { name: /^Today/ }).click();
      await page.getByRole('button', { name: /Contested orders to review/ }).click();
    },
  },
  { name: 'jack-field', path: '/jacks', persona: FINANCE, full: true },
  { name: 'cable-trace', path: '/trace', persona: FINANCE, full: true },
  { name: 'code-check', path: '/codes', persona: FINANCE, full: true },
  { name: 'pay-run', path: '/pay-run', persona: FINANCE, full: true },
];

const only = process.env.SHOTS?.split(',').filter(Boolean);
const themes =
  (process.env.THEMES?.split(',').filter(Boolean) as ('light' | 'dark')[] | undefined) ?? ['light', 'dark'];

for (const scheme of themes) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    for (const s of SHOTS) {
      test(`${s.name} ${scheme}`, async ({ page }, info) => {
        test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to capture screenshots.');
        test.skip(!!only && !only.includes(s.name), 'not selected');
        const phone = info.project.name === 'phone';
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openApp(page, s.path, s.persona);
        await page.getByTestId('demo-banner').getByRole('button').first().click().catch(() => undefined);
        if (s.act) await s.act(page, phone);
        await page.waitForTimeout(700);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: `docs/redesign/${s.name}-${scheme}-${phone ? 'phone' : 'desktop'}.png`,
          fullPage: !!s.full && !phone,
        });
      });
    }
  });
}
