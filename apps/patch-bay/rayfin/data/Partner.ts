import { decimal, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

/** Affiliate/influencer/coupon/cashback partner jack. Owner controls create/update/delete via RLS. */
@entity()
@role('authenticated', 'read')
@role('authenticated', ['create', 'update', 'delete'], {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
})
export class Partner {
  @uuid() id!: string;
  @text({ min: 3, max: 60 }) name!: string;
  @set('affiliate', 'influencer', 'coupon_site', 'cashback', 'email_partner') kind!:
    | 'affiliate'
    | 'influencer'
    | 'coupon_site'
    | 'cashback'
    | 'email_partner';
  @decimal() commissionPct!: number;
  @set('standard', 'silver', 'gold') tier!: 'standard' | 'silver' | 'gold';
  @text({ max: 30, optional: true }) couponCode?: string;
  @text({ min: 4, max: 64 }) emailHash!: string;
  @text({ min: 1, max: 100 }) ownerSub!: string;
  @text({ min: 1, max: 100 }) ownerName!: string;
}
