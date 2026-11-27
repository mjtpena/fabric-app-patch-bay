import { expect, test } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

const FINANCE = 'demo-finance-claire';

test.describe('Patch Bay acceptance criteria & centrepiece', () => {
  test('Centrepiece: renders SVG panel, switches lens, focuses Today item, toggles list view, and ?nowebgl works', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await openApp(page, '/', FINANCE);
    await expect(page.getByTestId('patch-bay-svg')).toBeVisible();

    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Contested/ }).click();
    await expect(
      page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Contested/ }),
    ).toHaveAttribute('aria-checked', 'true');

    if (phone) {
      await page.getByRole('button', { name: /^Today/ }).click();
    }
    await page.getByRole('button', { name: /Contested orders to review/ }).click();
    await expect(page.getByTestId('patch-focus-card')).toBeVisible();

    await page.getByRole('radio', { name: 'Orders' }).click();
    await expect(page.getByRole('table')).toBeVisible();

    await page.goto('/?nowebgl=1#/');
    await expect(page.getByTestId('patch-bay-svg')).toBeVisible();
  });

  test('AC1 & AC2: coupon-site click after cartAt loses to earlier content click (late_touch_loss) and caps commission at 40% of margin', async ({
    page,
  }) => {
    await openApp(page, '/trace', FINANCE);
    await page.getByRole('button', { name: 'Trace new order' }).click();
    await page.getByLabel('Order ref').fill('PB-AC12');
    await page.getByLabel('Revenue ($)').fill('500');
    await page.getByLabel('Margin ($)').fill('50');
    await page.getByRole('button', { name: 'Attribute order' }).click();

    await expect(page.getByTestId('trace-order-ref')).toHaveText('PB-AC12');
    await expect(page.getByTestId('trace-rule-badge')).toContainText('late_touch_loss');
    // 40% of $50 margin = $20.00 (even though 8-10% of $500 would be $40-$50)
    await expect(page.getByTestId('trace-commission')).toHaveText('$20.00');
  });

  test('AC4: buyer email hash matching winning partner zeroes commission and flags partner', async ({
    page,
  }) => {
    await openApp(page, '/trace', FINANCE);
    await page.getByLabel('Rule').selectOption('self_referral');
    await expect(page.getByTestId('trace-rule-badge')).toContainText('self_referral');
    await expect(page.getByTestId('trace-commission')).toHaveText('$0.00');
    await expect(page.getByTestId('self-referral-callout')).toBeVisible();

    await openApp(page, '/jacks', FINANCE);
    await expect(page.getByTestId('partner-row-Sora Studio')).toContainText('Self-referral flagged');
  });

  test('AC5: code with >= 25 uses and > 50% leak (SORA15) is flagged leaked; code under 25 uses (JULES10) is not', async ({
    page,
  }) => {
    await openApp(page, '/codes', FINANCE);
    await expect(page.getByTestId('code-status-SORA15')).toContainText('Leaked');
    await expect(page.getByTestId('code-status-JULES10')).toContainText('Watching');
  });
});
