import { describe, expect, it } from 'vitest';

import type { Partner, Touch } from '../model';
import { GOLD_THRESHOLD, MAX_COMMISSION_OF_MARGIN, SILVER_THRESHOLD } from './config';
import {
  attributeOrder,
  calculateMarginalCommission,
  evaluateCodeLeakage,
  reverseCommissionProRata,
} from './rules';

const CONTENT_PARTNER: Partner = {
  id: 'p-content',
  name: 'Northstar Gear Review',
  kind: 'affiliate',
  commissionPct: 0.08,
  tier: 'standard',
  couponCode: null,
  emailHash: 'hash_northstar',
  ownerSub: 'pm-1',
  ownerName: 'Marcus Chen',
};

const INFLUENCER_PARTNER: Partner = {
  id: 'p-inf',
  name: 'Sora Studio',
  kind: 'influencer',
  commissionPct: 0.1,
  tier: 'silver',
  couponCode: 'SORA15',
  emailHash: 'hash_sora',
  ownerSub: 'pm-1',
  ownerName: 'Marcus Chen',
};

const COUPON_SITE: Partner = {
  id: 'p-coupon',
  name: 'DealClipper',
  kind: 'coupon_site',
  commissionPct: 0.05,
  tier: 'standard',
  couponCode: 'CLIP10',
  emailHash: 'hash_clipper',
  ownerSub: 'pm-2',
  ownerName: 'Elena Morales',
};

const PARTNERS = [CONTENT_PARTNER, INFLUENCER_PARTNER, COUPON_SITE];

describe('Patch Bay pure domain rules', () => {
  it('AC1 / Rule 1: coupon-site click after cartAt loses to earlier content-partner click (late_touch_loss)', () => {
    const touches: Touch[] = [
      { id: 't1', orderRef: 'PB-1', partnerId: CONTENT_PARTNER.id, kind: 'click', at: '2026-11-30T10:00:00.000Z' },
      { id: 't2', orderRef: 'PB-1', partnerId: COUPON_SITE.id, kind: 'click', at: '2026-11-30T10:25:00.000Z' },
    ];
    const res = attributeOrder(
      {
        cartAt: '2026-11-30T10:20:00.000Z',
        placedAt: '2026-11-30T10:28:00.000Z',
        buyerEmailHash: 'hash_buyer_1',
      },
      touches,
      PARTNERS,
    );
    expect(res.winnerPartnerId).toBe(CONTENT_PARTNER.id);
    expect(res.rule).toBe('late_touch_loss');
    expect(res.contested).toBe(true);
    expect(res.losers[0]?.partnerId).toBe(COUPON_SITE.id);
  });

  it('AC2 / Rule 2: commission is capped at 40% of order margin even when rate × revenue is larger', () => {
    // 10% of $500 = $50, but 40% of $80 margin = $32 -> capped at $32
    const calc = calculateMarginalCommission(0, 500, 80, 0.1);
    expect(calc.grossCommission).toBe(50);
    expect(calc.marginCap).toBeCloseTo(80 * MAX_COMMISSION_OF_MARGIN, 2);
    expect(calc.cappedByMargin).toBe(true);
    expect(calc.finalCommission).toBe(32);
  });

  it('AC3 / Rule 2: revenue crossing gold threshold ($50,000) earns higher rate only on the part above it', () => {
    // Base rate 6%: standard 6%, silver (20k..50k) 8%, gold (>50k) 10%
    // Start at $48,000, order revenue $5,000 -> $2,000 at 8% ($160) + $3,000 at 10% ($300) = $460 (no cliff!)
    const calc = calculateMarginalCommission(GOLD_THRESHOLD - 2000, 5000, 2000, 0.06);
    expect(calc.grossCommission).toBe(460);
    expect(calc.finalCommission).toBe(460);
    expect(calc.slices).toHaveLength(2);
    expect(calc.slices[0]).toMatchObject({ tier: 'silver', revenue: 2000, rate: 0.08, amount: 160 });
    expect(calc.slices[1]).toMatchObject({ tier: 'gold', revenue: 3000, rate: 0.1, amount: 300 });

    // Also test crossing silver threshold ($20,000)
    const silverCross = calculateMarginalCommission(SILVER_THRESHOLD - 1000, 3000, 1200, 0.06);
    expect(silverCross.grossCommission).toBe(1000 * 0.06 + 2000 * 0.08);
  });

  it('AC4 / Rule 3: buyer email hash matching winning partner gives commission 0 and self_referral rule', () => {
    const touches: Touch[] = [
      { id: 't1', orderRef: 'PB-SELF', partnerId: INFLUENCER_PARTNER.id, kind: 'coupon', at: '2026-11-30T11:00:00.000Z' },
    ];
    const res = attributeOrder(
      {
        cartAt: '2026-11-30T10:55:00.000Z',
        placedAt: '2026-11-30T11:05:00.000Z',
        buyerEmailHash: INFLUENCER_PARTNER.emailHash,
      },
      touches,
      PARTNERS,
    );
    expect(res.rule).toBe('self_referral');
    expect(res.selfReferral).toBe(true);
    expect(res.winnerPartnerId).toBe(INFLUENCER_PARTNER.id);
  });

  it('AC5 / Rule 5: code with 30 uses and 68% leak ratio is flagged leaked, while 20 uses is not', () => {
    const makeTouches = (partnerId: string, total: number, leaked: number): Touch[] => {
      const list: Touch[] = [];
      for (let i = 0; i < total; i++) {
        const ref = `L-${partnerId}-${i}`;
        if (i < leaked) {
          list.push({ id: `${ref}-a`, orderRef: ref, partnerId: CONTENT_PARTNER.id, kind: 'click', at: '2026-11-30T09:00:00.000Z' });
          list.push({ id: `${ref}-b`, orderRef: ref, partnerId, kind: 'coupon', at: '2026-11-30T09:10:00.000Z' });
        } else {
          list.push({ id: `${ref}-a`, orderRef: ref, partnerId, kind: 'coupon', at: '2026-11-30T09:00:00.000Z' });
        }
      }
      return list;
    };

    // 30 uses, 21 leaked (70% > 50% and >= 25 uses) -> flagged
    const leaked30 = evaluateCodeLeakage(INFLUENCER_PARTNER, makeTouches(INFLUENCER_PARTNER.id, 30, 21));
    expect(leaked30?.flaggedLeaked).toBe(true);
    expect(leaked30?.totalUses).toBe(30);

    // 20 uses, 14 leaked (70% > 50% but < 25 uses) -> NOT flagged
    const underMin20 = evaluateCodeLeakage(COUPON_SITE, makeTouches(COUPON_SITE.id, 20, 14));
    expect(underMin20?.flaggedLeaked).toBe(false);
    expect(underMin20?.totalUses).toBe(20);
  });

  it('Rule 4: pro-rata commission reversal reduces or reverses commission accurately', () => {
    const partial = reverseCommissionProRata(40, 0.5);
    expect(partial.reversedAmount).toBe(20);
    expect(partial.remainingCommission).toBe(20);
    expect(partial.nextStatus).toBe('pending');

    const full = reverseCommissionProRata(40, 1);
    expect(full.reversedAmount).toBe(40);
    expect(full.remainingCommission).toBe(0);
    expect(full.nextStatus).toBe('reversed');
  });
});
