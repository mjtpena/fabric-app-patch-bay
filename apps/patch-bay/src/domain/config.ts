import type { AttributionRule, PartnerKind } from '../model';

/** Spec thresholds & constants for Patch Bay. */
export const CLICK_WINDOW_DAYS = 7;
export const MAX_COMMISSION_OF_MARGIN = 0.4;
export const RETURN_HOLD_DAYS = 30;
export const LEAK_RATIO = 0.5;
export const LEAK_MIN_USES = 25;
export const LATE_TOUCH_KINDS: readonly PartnerKind[] = ['coupon_site', 'cashback'];

export const SILVER_THRESHOLD = 20_000;
export const GOLD_THRESHOLD = 50_000;
export const SILVER_BONUS_PCT = 0.02; // +2% above $20k
export const GOLD_BONUS_PCT = 0.04; // +4% above $50k
export const NEAR_TIER_PCT = 0.05; // within 5% of next tier

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  affiliate: 'Affiliate',
  influencer: 'Influencer',
  email_partner: 'Email partner',
  coupon_site: 'Coupon site',
  cashback: 'Cashback',
};

export const PARTNER_KIND_ORDER: readonly PartnerKind[] = [
  'influencer',
  'affiliate',
  'email_partner',
  'cashback',
  'coupon_site',
];

export const RULE_LABELS: Record<AttributionRule, string> = {
  last_click: 'Last click',
  coupon_override: 'Coupon override',
  late_touch_loss: 'Late-touch anti-poaching',
  self_referral: 'Self-referral blocked',
  none: 'Direct / no touch',
};
