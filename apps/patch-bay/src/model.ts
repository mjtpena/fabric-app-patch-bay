import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export const limits = {
  partnerName: { min: 3, max: 60 },
  couponCode: { max: 30 },
  emailHash: { min: 4, max: 64 },
  orderRef: { min: 3, max: 20 },
  note: { max: 300 },
} as const;

export type PartnerKind = 'affiliate' | 'influencer' | 'coupon_site' | 'cashback' | 'email_partner';
export type PartnerTier = 'standard' | 'silver' | 'gold';
export type TouchKind = 'click' | 'coupon';
export type AttributionRule =
  | 'last_click'
  | 'coupon_override'
  | 'late_touch_loss'
  | 'self_referral'
  | 'none';
export type AttributionStatus = 'pending' | 'approved' | 'reversed' | 'paid';

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  commissionPct: number;
  tier: PartnerTier;
  couponCode: string | null;
  emailHash: string;
  ownerSub: string;
  ownerName: string;
}

export interface Touch {
  id: string;
  orderRef: string;
  partnerId: string;
  kind: TouchKind;
  at: string;
}

export interface OrderAttribution {
  id: string;
  orderRef: string;
  cartAt: string;
  placedAt: string;
  revenue: number;
  margin: number;
  buyerEmailHash: string;
  winnerPartnerId: string | null;
  rule: AttributionRule;
  commission: number;
  status: AttributionStatus;
  returnWindowEnds: string;
  disputed: boolean;
  note: string | null;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  Partner: Partner;
  Touch: Touch;
  OrderAttribution: OrderAttribution;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  Partner: {
    name: 'Partner',
    fields: {
      id: 'uuid',
      name: 'text',
      kind: 'text',
      commissionPct: 'decimal',
      tier: 'text',
      couponCode: 'text',
      emailHash: 'text',
      ownerSub: 'text',
      ownerName: 'text',
    },
  },
  Touch: {
    name: 'Touch',
    fields: {
      id: 'uuid',
      orderRef: 'text',
      partnerId: 'uuid',
      kind: 'text',
      at: 'date',
    },
  },
  OrderAttribution: {
    name: 'OrderAttribution',
    fields: {
      id: 'uuid',
      orderRef: 'text',
      cartAt: 'date',
      placedAt: 'date',
      revenue: 'decimal',
      margin: 'decimal',
      buyerEmailHash: 'text',
      winnerPartnerId: 'uuid',
      rule: 'text',
      commission: 'decimal',
      status: 'text',
      returnWindowEnds: 'date',
      disputed: 'bool',
      note: 'text',
    },
  },
};
