import type {
  AttributionRule,
  OrderAttribution,
  Partner,
  PartnerTier,
  Touch,
} from '../model';
import {
  CLICK_WINDOW_DAYS,
  GOLD_BONUS_PCT,
  GOLD_THRESHOLD,
  LATE_TOUCH_KINDS,
  LEAK_MIN_USES,
  LEAK_RATIO,
  MAX_COMMISSION_OF_MARGIN,
  NEAR_TIER_PCT,
  RETURN_HOLD_DAYS,
  SILVER_BONUS_PCT,
  SILVER_THRESHOLD,
} from './config';

export interface LosingTouch {
  partnerId: string;
  partnerName: string;
  touchKind: Touch['kind'];
  at: string;
  reason: string;
}

export interface AttributionOutcome {
  winnerPartnerId: string | null;
  rule: AttributionRule;
  losers: LosingTouch[];
  contested: boolean;
  selfReferral: boolean;
}

export interface CommissionBreakdown {
  grossCommission: number;
  marginCap: number;
  finalCommission: number;
  cappedByMargin: boolean;
  slices: Array<{ tier: PartnerTier; revenue: number; rate: number; amount: number }>;
}

export interface CodeLeakReport {
  partnerId: string;
  partnerName: string;
  couponCode: string;
  totalUses: number;
  leakedUses: number;
  leakRatio: number;
  flaggedLeaked: boolean;
}

/**
 * Rule 1 & Rule 3:
 * Attribute an order among touches within CLICK_WINDOW_DAYS before placedAt.
 * - Latest click wins by default.
 * - A partner-owned coupon overrides the winning click UNLESS another partner had a real click before cartAt
 *   (anti-poaching: coupon_site or cashback click/coupon after cartAt loses to an earlier pre-cart click -> late_touch_loss).
 * - Rule 3: If buyerEmailHash equals the winning partner's emailHash -> rule = 'self_referral', commission = 0.
 */
export function attributeOrder(
  order: { cartAt: string; placedAt: string; buyerEmailHash: string },
  touches: readonly Touch[],
  partners: readonly Partner[],
): AttributionOutcome {
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const placedMs = new Date(order.placedAt).getTime();
  const cartMs = new Date(order.cartAt).getTime();
  const windowStartMs = placedMs - CLICK_WINDOW_DAYS * 86_400_000;

  const valid = touches
    .filter((t) => {
      const ms = new Date(t.at).getTime();
      return ms >= windowStartMs && ms <= placedMs && partnerMap.has(t.partnerId);
    })
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (valid.length === 0) {
    return {
      winnerPartnerId: null,
      rule: 'none',
      losers: [],
      contested: false,
      selfReferral: false,
    };
  }

  const clicks = valid.filter((t) => t.kind === 'click');
  const coupons = valid.filter((t) => t.kind === 'coupon');

  const preCartRealClicks = clicks.filter((t) => {
    const p = partnerMap.get(t.partnerId)!;
    return new Date(t.at).getTime() < cartMs && !LATE_TOUCH_KINDS.includes(p.kind);
  });

  let winnerTouch: Touch | null = null;
  let rule: AttributionRule = 'last_click';

  const latestCoupon = coupons[coupons.length - 1] ?? null;
  const latestClick = clicks[clicks.length - 1] ?? null;

  if (latestCoupon) {
    const couponPartner = partnerMap.get(latestCoupon.partnerId)!;
    const earlierOtherPreCart = preCartRealClicks.filter(
      (c) => c.partnerId !== latestCoupon.partnerId,
    );
    const couponAfterCart = new Date(latestCoupon.at).getTime() >= cartMs;
    if (couponAfterCart && earlierOtherPreCart.length > 0 && LATE_TOUCH_KINDS.includes(couponPartner.kind)) {
      winnerTouch = earlierOtherPreCart[earlierOtherPreCart.length - 1];
      rule = 'late_touch_loss';
    } else if (earlierOtherPreCart.length > 0 && couponAfterCart && !couponPartner.couponCode) {
      winnerTouch = earlierOtherPreCart[earlierOtherPreCart.length - 1];
      rule = 'late_touch_loss';
    } else {
      winnerTouch = latestCoupon;
      rule = 'coupon_override';
    }
  } else if (latestClick) {
    const latestPartner = partnerMap.get(latestClick.partnerId)!;
    const isLatePoach =
      LATE_TOUCH_KINDS.includes(latestPartner.kind) &&
      new Date(latestClick.at).getTime() >= cartMs &&
      preCartRealClicks.length > 0;
    if (isLatePoach) {
      winnerTouch = preCartRealClicks[preCartRealClicks.length - 1];
      rule = 'late_touch_loss';
    } else {
      winnerTouch = latestClick;
      rule = 'last_click';
    }
  }

  if (!winnerTouch) {
    return { winnerPartnerId: null, rule: 'none', losers: [], contested: false, selfReferral: false };
  }

  const winner = partnerMap.get(winnerTouch.partnerId)!;
  const selfReferral = order.buyerEmailHash.trim().toLowerCase() === winner.emailHash.trim().toLowerCase();
  if (selfReferral) {
    rule = 'self_referral';
  }

  // Record distinct losing partners with explicit reason
  const seenLosers = new Set<string>();
  const losers: LosingTouch[] = [];
  for (const t of valid) {
    if (t.partnerId === winner.id || seenLosers.has(t.partnerId)) continue;
    seenLosers.add(t.partnerId);
    const p = partnerMap.get(t.partnerId)!;
    const isLate = LATE_TOUCH_KINDS.includes(p.kind) && new Date(t.at).getTime() >= cartMs;
    const reason =
      rule === 'late_touch_loss' && isLate
        ? 'Late touch after cart creation (anti-poaching)'
        : rule === 'coupon_override'
          ? 'Overridden by partner coupon'
          : 'Superseded by later valid touch';
    losers.push({
      partnerId: p.id,
      partnerName: p.name,
      touchKind: t.kind,
      at: t.at,
      reason,
    });
  }

  return {
    winnerPartnerId: winner.id,
    rule,
    losers,
    contested: losers.length > 0,
    selfReferral,
  };
}

/**
 * Rule 2: Marginal tiered commission on revenue, capped at MAX_COMMISSION_OF_MARGIN (40%) of order margin.
 * Only revenue above SILVER_THRESHOLD ($20k) earns baseRate + 2%; only revenue above GOLD_THRESHOLD ($50k) earns baseRate + 4%.
 */
export function calculateMarginalCommission(
  mtdRevenueBefore: number,
  orderRevenue: number,
  orderMargin: number,
  baseRate: number,
): CommissionBreakdown {
  const start = Math.max(0, mtdRevenueBefore);
  const rev = Math.max(0, orderRevenue);
  const end = start + rev;

  const bands: Array<{ tier: PartnerTier; lo: number; hi: number; rate: number }> = [
    { tier: 'standard', lo: 0, hi: SILVER_THRESHOLD, rate: baseRate },
    { tier: 'silver', lo: SILVER_THRESHOLD, hi: GOLD_THRESHOLD, rate: baseRate + SILVER_BONUS_PCT },
    { tier: 'gold', lo: GOLD_THRESHOLD, hi: Infinity, rate: baseRate + GOLD_BONUS_PCT },
  ];

  const slices: CommissionBreakdown['slices'] = [];
  let grossCommission = 0;

  for (const b of bands) {
    const overlap = Math.max(0, Math.min(end, b.hi) - Math.max(start, b.lo));
    if (overlap > 0) {
      const amount = overlap * b.rate;
      slices.push({ tier: b.tier, revenue: overlap, rate: b.rate, amount });
      grossCommission += amount;
    }
  }

  const marginCap = Math.max(0, orderMargin) * MAX_COMMISSION_OF_MARGIN;
  const cappedByMargin = grossCommission > marginCap;
  const finalCommission = Math.round(Math.min(grossCommission, marginCap) * 100) / 100;

  return {
    grossCommission: Math.round(grossCommission * 100) / 100,
    marginCap: Math.round(marginCap * 100) / 100,
    finalCommission,
    cappedByMargin,
    slices,
  };
}

/** Determine partner tier from month-to-date attributed revenue. */
export function tierForRevenue(mtdRevenue: number): PartnerTier {
  if (mtdRevenue >= GOLD_THRESHOLD) return 'gold';
  if (mtdRevenue >= SILVER_THRESHOLD) return 'silver';
  return 'standard';
}

/** True when a partner is within 5% of crossing into Silver ($20k) or Gold ($50k). */
export function nearNextTier(mtdRevenue: number): { nextTier: 'silver' | 'gold'; remaining: number } | null {
  if (mtdRevenue < SILVER_THRESHOLD && mtdRevenue >= SILVER_THRESHOLD * (1 - NEAR_TIER_PCT)) {
    return { nextTier: 'silver', remaining: SILVER_THRESHOLD - mtdRevenue };
  }
  if (mtdRevenue < GOLD_THRESHOLD && mtdRevenue >= GOLD_THRESHOLD * (1 - NEAR_TIER_PCT)) {
    return { nextTier: 'gold', remaining: GOLD_THRESHOLD - mtdRevenue };
  }
  return null;
}

/** Rule 4: Return-window hold end date (placedAt + 30 days, or holiday window end when later). */
export function computeReturnWindowEnd(placedAt: string, holidayWindowEndIso?: string): string {
  const placedMs = new Date(placedAt).getTime();
  const standardEnd = placedMs + RETURN_HOLD_DAYS * 86_400_000;
  const holidayEnd = holidayWindowEndIso ? new Date(holidayWindowEndIso).getTime() : 0;
  return new Date(Math.max(standardEnd, holidayEnd)).toISOString();
}

/** Rule 4: Payable check (pending and past returnWindowEnds). */
export function isPayableNow(order: Pick<OrderAttribution, 'status' | 'returnWindowEnds' | 'disputed'>, now: Date): boolean {
  return order.status === 'pending' && !order.disputed && new Date(order.returnWindowEnds).getTime() <= now.getTime();
}

/** Rule 4: Pro-rata commission reversal on full or partial refund (refundShare in (0, 1]). */
export function reverseCommissionProRata(commission: number, refundShare: number): {
  remainingCommission: number;
  reversedAmount: number;
  nextStatus: 'reversed' | 'pending';
} {
  const share = Math.max(0, Math.min(1, refundShare));
  const reversedAmount = Math.round(commission * share * 100) / 100;
  const remainingCommission = Math.round(Math.max(0, commission - reversedAmount) * 100) / 100;
  return {
    remainingCommission,
    reversedAmount,
    nextStatus: share >= 0.999 ? 'reversed' : 'pending',
  };
}

/**
 * Rule 5: Coupon leakage check.
 * For each partner with a couponCode, leakRatio = share of its coupon orders whose earliest touch
 * belonged to a different partner. Flagged leaked only when totalUses >= 25 AND leakRatio > 0.50.
 */
export function evaluateCodeLeakage(
  partner: Pick<Partner, 'id' | 'name' | 'couponCode'>,
  touches: readonly Touch[],
): CodeLeakReport | null {
  if (!partner.couponCode) return null;

  // Group touches by orderRef
  const byOrder = new Map<string, Touch[]>();
  for (const t of touches) {
    const arr = byOrder.get(t.orderRef) ?? [];
    arr.push(t);
    byOrder.set(t.orderRef, arr);
  }

  let totalUses = 0;
  let leakedUses = 0;

  for (const orderTouches of byOrder.values()) {
    const usedCode = orderTouches.some(
      (t) => t.kind === 'coupon' && t.partnerId === partner.id,
    );
    if (!usedCode) continue;
    totalUses++;
    const earliest = [...orderTouches].sort(
      (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
    )[0];
    if (earliest && earliest.partnerId !== partner.id) {
      leakedUses++;
    }
  }

  const leakRatio = totalUses > 0 ? leakedUses / totalUses : 0;
  const flaggedLeaked = totalUses >= LEAK_MIN_USES && leakRatio > LEAK_RATIO;

  return {
    partnerId: partner.id,
    partnerName: partner.name,
    couponCode: partner.couponCode,
    totalUses,
    leakedUses,
    leakRatio,
    flaggedLeaked,
  };
}

/** Compute self-referral partner IDs across all orders. */
export function findSelfReferralPartnerIds(orders: readonly OrderAttribution[]): Set<string> {
  const flagged = new Set<string>();
  for (const o of orders) {
    if (o.rule === 'self_referral' && o.winnerPartnerId) {
      flagged.add(o.winnerPartnerId);
    }
  }
  return flagged;
}
