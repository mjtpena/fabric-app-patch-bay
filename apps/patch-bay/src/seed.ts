import type { DataStore } from '@x10/shared/data';
import type { SeedContext } from '@x10/shared/runtime';

import type { AttributionStatus, Partner, PartnerKind, Schema, Touch } from './model';
import {
  attributeOrder,
  calculateMarginalCommission,
  computeReturnWindowEnd,
} from './domain/rules';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addMinutes(base: Date, mins: number): string {
  return new Date(base.getTime() + mins * 60_000).toISOString();
}

/**
 * Deterministic Cyber Monday seed for Patch Bay:
 * - 14 partners (2 influencers with codes, 2 coupon sites, 4 affiliates, 3 cashback, 3 email partners)
 * - 160 orders over the day with 2–4 touches each:
 *   - 22 contested (late-touch anti-poaching & coupon override)
 *   - 3 self-referrals (commission 0, partner flagged)
 *   - 1 influencer code (`SORA15`) with 31 uses & 21 leaked (~68% leak ratio -> flagged leaked)
 *   - 1 influencer code (`JULES10`) with 19 uses & 12 leaked (~63%, under 25-use threshold -> NOT flagged)
 *   - 2 partners within 5% of Silver ($20k) or Gold ($50k) tier
 *   - 5 returns reversing commission + 6 commissions past return hold ready for Finance pay run
 */
export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const [, marcus, elena] = ctx.people;
  const rand = mulberry32(20261131);

  const partnerDefs: Array<{
    name: string;
    kind: PartnerKind;
    commissionPct: number;
    tier: Partner['tier'];
    couponCode: string | null;
    emailHash: string;
    owner: typeof marcus;
    seedMtd: number;
  }> = [
    // 2 influencers with codes
    { name: 'Sora Studio', kind: 'influencer', commissionPct: 0.1, tier: 'silver', couponCode: 'SORA15', emailHash: 'h_sora_91a', owner: marcus, seedMtd: 48_200 },
    { name: 'Jules Living', kind: 'influencer', commissionPct: 0.09, tier: 'standard', couponCode: 'JULES10', emailHash: 'h_jules_42b', owner: elena, seedMtd: 19_300 },
    // 4 affiliates
    { name: 'Northstar Gear', kind: 'affiliate', commissionPct: 0.08, tier: 'silver', couponCode: null, emailHash: 'h_north_11c', owner: marcus, seedMtd: 31_400 },
    { name: 'Wireline Picks', kind: 'affiliate', commissionPct: 0.08, tier: 'standard', couponCode: null, emailHash: 'h_wire_73d', owner: marcus, seedMtd: 12_800 },
    { name: 'Hearth & Table', kind: 'affiliate', commissionPct: 0.07, tier: 'standard', couponCode: null, emailHash: 'h_hearth_55e', owner: elena, seedMtd: 14_100 },
    { name: 'Alpine Trail Guide', kind: 'affiliate', commissionPct: 0.08, tier: 'standard', couponCode: null, emailHash: 'h_alpine_28f', owner: elena, seedMtd: 9_600 },
    // 3 email partners
    { name: 'Morning Dispatch', kind: 'email_partner', commissionPct: 0.06, tier: 'standard', couponCode: 'DISPATCH5', emailHash: 'h_morn_84g', owner: marcus, seedMtd: 11_200 },
    { name: 'Weekend Edit', kind: 'email_partner', commissionPct: 0.06, tier: 'standard', couponCode: null, emailHash: 'h_wknd_19h', owner: elena, seedMtd: 7_400 },
    { name: 'Giftlist Weekly', kind: 'email_partner', commissionPct: 0.07, tier: 'standard', couponCode: null, emailHash: 'h_gift_62i', owner: marcus, seedMtd: 8_900 },
    // 3 cashback
    { name: 'PennyBack Club', kind: 'cashback', commissionPct: 0.05, tier: 'standard', couponCode: null, emailHash: 'h_penny_30j', owner: elena, seedMtd: 15_200 },
    { name: 'RebateVault', kind: 'cashback', commissionPct: 0.05, tier: 'standard', couponCode: null, emailHash: 'h_rebate_44k', owner: marcus, seedMtd: 10_400 },
    { name: 'SparkRewards', kind: 'cashback', commissionPct: 0.04, tier: 'standard', couponCode: null, emailHash: 'h_spark_77l', owner: elena, seedMtd: 6_300 },
    // 2 coupon sites
    { name: 'DealClipper', kind: 'coupon_site', commissionPct: 0.05, tier: 'standard', couponCode: 'CLIP10', emailHash: 'h_clip_08m', owner: marcus, seedMtd: 13_500 },
    { name: 'VoucherHive', kind: 'coupon_site', commissionPct: 0.04, tier: 'standard', couponCode: 'HIVE5', emailHash: 'h_hive_95n', owner: elena, seedMtd: 8_100 },
  ];

  const partnerRepo = store.repo('Partner');
  const partners: Partner[] = [];
  const mtdRev = new Map<string, number>();

  for (const def of partnerDefs) {
    const p = await partnerRepo.create({
      name: def.name,
      kind: def.kind,
      commissionPct: def.commissionPct,
      tier: def.tier,
      couponCode: def.couponCode,
      emailHash: def.emailHash,
      ownerSub: def.owner.sub,
      ownerName: def.owner.displayName,
    });
    partners.push(p);
    mtdRev.set(p.id, def.seedMtd);
  }

  const sora = partners[0];
  const jules = partners[1];
  const affiliates = partners.slice(2, 6);
  const emails = partners.slice(6, 9);
  const cashbacks = partners.slice(9, 12);
  const couponSites = partners.slice(12, 14);

  const touchRepo = store.repo('Touch');
  const orderRepo = store.repo('OrderAttribution');

  // Helper to create 1 order + its touches with exact domain attribution
  let seq = 4001;
  async function addOrder(opts: {
    minsAgo: number;
    revenue: number;
    margin: number;
    buyerEmailHash: string;
    touchSpecs: Array<{ partner: Partner; kind: Touch['kind']; offsetFromPlacedMin: number }>;
    cartOffsetMin?: number;
    statusOverride?: AttributionStatus;
    payablePastHold?: boolean;
    note?: string | null;
    forceDisputed?: boolean;
  }) {
    const orderRef = `PB-${seq++}`;
    const placedAt = addMinutes(ctx.now, -opts.minsAgo);
    const cartAt = addMinutes(ctx.now, -opts.minsAgo - (opts.cartOffsetMin ?? 14));

    const createdTouches: Touch[] = [];
    for (const ts of opts.touchSpecs) {
      createdTouches.push(
        await touchRepo.create({
          orderRef,
          partnerId: ts.partner.id,
          kind: ts.kind,
          at: addMinutes(ctx.now, -opts.minsAgo - ts.offsetFromPlacedMin),
        }),
      );
    }

    const outcome = attributeOrder(
      { cartAt, placedAt, buyerEmailHash: opts.buyerEmailHash },
      createdTouches,
      partners,
    );
    const winner = outcome.winnerPartnerId
      ? partners.find((p) => p.id === outcome.winnerPartnerId) ?? null
      : null;

    let commission = 0;
    if (winner && !outcome.selfReferral) {
      const prior = mtdRev.get(winner.id) ?? 0;
      commission = calculateMarginalCommission(
        prior,
        opts.revenue,
        opts.margin,
        winner.commissionPct,
      ).finalCommission;
      if (opts.statusOverride !== 'reversed') {
        mtdRev.set(winner.id, prior + opts.revenue);
      }
    }

    const status: AttributionStatus = opts.statusOverride ?? 'pending';
    const returnWindowEnds = opts.payablePastHold
      ? addMinutes(ctx.now, -60 * 24 * 2) // 2 days past hold -> payable in Pay run
      : computeReturnWindowEnd(placedAt);

    await orderRepo.create({
      orderRef,
      cartAt,
      placedAt,
      revenue: opts.revenue,
      margin: opts.margin,
      buyerEmailHash: opts.buyerEmailHash,
      winnerPartnerId: outcome.winnerPartnerId,
      rule: outcome.rule,
      commission: status === 'reversed' ? 0 : commission,
      status,
      returnWindowEnds,
      disputed: opts.forceDisputed ?? false,
      note: opts.note ?? (outcome.selfReferral ? 'Self-referral blocked automatically.' : null),
    });
  }

  // 1. 22 Contested orders (14 late-touch anti-poaching + 8 coupon overrides)
  for (let i = 0; i < 22; i++) {
    const content = affiliates[i % affiliates.length];
    const poacher = i % 2 === 0 ? couponSites[i % 2] : cashbacks[i % 3];
    const rev = 180 + Math.round(rand() * 440);
    const margin = Math.round(rev * (0.28 + rand() * 0.12));
    if (i < 14) {
      // Coupon site / cashback click AFTER cartAt -> loses to earlier content click (late_touch_loss)
      await addOrder({
        minsAgo: 20 + i * 28,
        revenue: rev,
        margin,
        buyerEmailHash: `h_buyer_ct_${i}`,
        cartOffsetMin: 18,
        touchSpecs: [
          { partner: content, kind: 'click', offsetFromPlacedMin: 45 },
          { partner: poacher, kind: 'click', offsetFromPlacedMin: 6 },
        ],
        forceDisputed: i < 8,
      });
    } else {
      // Influencer coupon override
      await addOrder({
        minsAgo: 35 + i * 22,
        revenue: rev,
        margin,
        buyerEmailHash: `h_buyer_ov_${i}`,
        cartOffsetMin: 12,
        touchSpecs: [
          { partner: emails[i % emails.length], kind: 'click', offsetFromPlacedMin: 60 },
          { partner: sora, kind: 'coupon', offsetFromPlacedMin: 4 },
        ],
        forceDisputed: i < 18,
      });
    }
  }

  // 2. 3 Self-referrals (buyerEmailHash matches partner emailHash -> commission 0)
  for (let i = 0; i < 3; i++) {
    const p = i === 0 ? sora : i === 1 ? couponSites[0] : affiliates[0];
    await addOrder({
      minsAgo: 50 + i * 75,
      revenue: 320 + i * 110,
      margin: 110 + i * 30,
      buyerEmailHash: p.emailHash,
      touchSpecs: [{ partner: p, kind: p.couponCode ? 'coupon' : 'click', offsetFromPlacedMin: 20 }],
    });
  }

  // 3. Influencer SORA15 leakage: 23 more uses (combined with 8 above = 31 total; 21 leaked ≈ 68% -> flagged!)
  for (let i = 0; i < 23; i++) {
    const leaked = i < 13; // 13 + 8 from overrides = 21 / 31 = 67.7%
    const rev = 110 + Math.round(rand() * 210);
    const margin = Math.round(rev * 0.34);
    await addOrder({
      minsAgo: 15 + i * 24,
      revenue: rev,
      margin,
      buyerEmailHash: `h_buyer_sora_${i}`,
      touchSpecs: leaked
        ? [
            { partner: affiliates[i % affiliates.length], kind: 'click', offsetFromPlacedMin: 90 },
            { partner: sora, kind: 'coupon', offsetFromPlacedMin: 5 },
          ]
        : [{ partner: sora, kind: 'coupon', offsetFromPlacedMin: 25 }],
    });
  }

  // 4. Influencer JULES10: 19 uses, 12 leaked (63% ratio, but < 25 uses -> NOT flagged!)
  for (let i = 0; i < 19; i++) {
    const leaked = i < 12;
    const rev = 95 + Math.round(rand() * 140);
    const margin = Math.round(rev * 0.32);
    await addOrder({
      minsAgo: 18 + i * 31,
      revenue: rev,
      margin,
      buyerEmailHash: `h_buyer_jules_${i}`,
      touchSpecs: leaked
        ? [
            { partner: emails[i % emails.length], kind: 'click', offsetFromPlacedMin: 70 },
            { partner: jules, kind: 'coupon', offsetFromPlacedMin: 4 },
          ]
        : [{ partner: jules, kind: 'coupon', offsetFromPlacedMin: 30 }],
    });
  }

  // 5. 5 Returns reversing commission
  for (let i = 0; i < 5; i++) {
    const p = affiliates[i % affiliates.length];
    await addOrder({
      minsAgo: 180 + i * 65,
      revenue: 210 + i * 45,
      margin: 72 + i * 14,
      buyerEmailHash: `h_buyer_ret_${i}`,
      touchSpecs: [{ partner: p, kind: 'click', offsetFromPlacedMin: 35 }],
      statusOverride: 'reversed',
      note: 'Full return inside 30-day window: commission reversed.',
    });
  }

  // 6. 6 Payable orders past their return hold (ready for Finance Pay run)
  for (let i = 0; i < 6; i++) {
    const p = partners[(i + 2) % partners.length];
    await addOrder({
      minsAgo: 300 + i * 35,
      revenue: 260 + i * 80,
      margin: 95 + i * 24,
      buyerEmailHash: `h_buyer_pay_${i}`,
      touchSpecs: [{ partner: p, kind: 'click', offsetFromPlacedMin: 25 }],
      payablePastHold: true,
    });
  }

  // 7. Remaining 82 clean Cyber Monday orders spread across the day (total = 22+3+23+19+5+6+82 = 160)
  for (let i = 0; i < 82; i++) {
    const p = partners[2 + (i % (partners.length - 2))];
    const rev = 75 + Math.round(rand() * 290);
    const margin = Math.round(rev * (0.26 + rand() * 0.16));
    const minsAgo = Math.round(10 + (i / 82) * 700);
    const secondP = partners[2 + ((i + 3) % (partners.length - 2))];
    await addOrder({
      minsAgo,
      revenue: rev,
      margin,
      buyerEmailHash: `h_buyer_std_${i}`,
      touchSpecs:
        i % 3 === 0
          ? [
              { partner: secondP, kind: 'click', offsetFromPlacedMin: 120 },
              { partner: p, kind: 'click', offsetFromPlacedMin: 20 },
            ]
          : [{ partner: p, kind: 'click', offsetFromPlacedMin: 18 }],
    });
  }
}
