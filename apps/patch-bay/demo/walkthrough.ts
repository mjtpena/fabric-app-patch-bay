import type { DemoScript } from '@x10/shared/demo';

const FINANCE = 'demo-finance-claire';

export const script: DemoScript = {
  title: 'Patch Bay: affiliate attribution, margin-capped marginal tiers, and coupon leakage watch',
  persona: FINANCE,
  scenes: [
    {
      id: 'hook',
      say: [
        'On Cyber Monday, a single order can be claimed by a creator, a cashback extension, and a coupon aggregator all at once.',
        'Patch Bay renders every partner as a brass studio jack patched down into hourly order sockets, showing which line won and which line got unplugged.',
      ],
      async run(h) {
        await h.goto('/', FINANCE);
        await h.pause(3500);
      },
    },
    {
      id: 'contested-lens',
      say: [
        'Switch to the Contested lens and late-touch coupon poachers hang unplugged with a warning tag while the winning content partner stays patched in.',
        'Notice the looped cord on Sora Studio flagging a self-referral and the red tag marking its leaked coupon code.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Contested/ }));
        await h.pause(3000);
      },
    },
    {
      id: 'today',
      say: [
        'The Today panel ranks what needs attention: contested orders, leaked codes above fifty percent, commissions clearing their thirty-day return hold, and blocked self-referrals.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /Contested orders to review/ }));
        await h.pause(3000);
      },
    },
    {
      id: 'view-as',
      say: ['Switching View as to Partner manager brings contested and leaked jacks forward while Finance sees the full ledger.'],
      async run(h) {
        await h.click(h.page.getByRole('radiogroup', { name: 'View as' }).getByRole('radio', { name: /Manager/ }));
        await h.pause(2500);
      },
    },
    {
      id: 'trace-rule',
      say: [
        'In Cable trace, we can attribute an order where a coupon site clicked after cart creation.',
        'Anti-poaching awards the order to the earlier affiliate under late_touch_loss, and caps commission strictly at forty percent of order margin.',
      ],
      async run(h) {
        await h.goto('/trace', FINANCE);
        await h.click(h.page.getByRole('button', { name: 'Trace new order' }));
        await h.fill(h.page.getByLabel('Order ref'), 'PB-DEMO-1');
        await h.fill(h.page.getByLabel('Revenue ($)'), '500');
        await h.fill(h.page.getByLabel('Margin ($)'), '50');
        await h.click(h.page.getByRole('button', { name: 'Attribute order' }));
        await h.spotlight(h.page.getByTestId('trace-commission'), 3000);
      },
    },
    {
      id: 'code-check',
      say: [
        'Code check flags SORA15 at sixty-eight percent leakage across thirty-one uses for immediate rotation, while keeping JULES10 in watch mode below the twenty-five-use minimum.',
      ],
      async run(h) {
        await h.goto('/codes', FINANCE);
        await h.spotlight(h.page.getByTestId('code-row-SORA15'), 3000);
      },
    },
    {
      id: 'close',
      say: ['Patch Bay: documented attribution, margin-capped tiers, and zero commission leaked to poachers or returns.'],
      async run(h) {
        await h.goto('/', FINANCE);
        await h.pause(3500);
      },
    },
  ],
};
