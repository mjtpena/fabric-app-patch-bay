import { boolean, date, decimal, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

/** Attributed order commission record. Finance approval, disputes, and pay runs are enforced in domain. */
@entity()
@role('authenticated', ['read', 'create', 'update'])
export class OrderAttribution {
  @uuid() id!: string;
  @text({ min: 3, max: 20 }) orderRef!: string;
  @date() cartAt!: Date;
  @date() placedAt!: Date;
  @decimal() revenue!: number;
  @decimal() margin!: number;
  @text({ min: 4, max: 64 }) buyerEmailHash!: string;
  @uuid({ optional: true }) winnerPartnerId?: string;
  @set('last_click', 'coupon_override', 'late_touch_loss', 'self_referral', 'none') rule!:
    | 'last_click'
    | 'coupon_override'
    | 'late_touch_loss'
    | 'self_referral'
    | 'none';
  @decimal() commission!: number;
  @set('pending', 'approved', 'reversed', 'paid') status!:
    | 'pending'
    | 'approved'
    | 'reversed'
    | 'paid';
  @date() returnWindowEnds!: Date;
  @boolean() disputed!: boolean;
  @text({ max: 300, optional: true }) note?: string;
}
