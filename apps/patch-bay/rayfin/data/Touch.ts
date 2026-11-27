import { date, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

/** Click or coupon touch recorded on an order. Append-only import (read + create). */
@entity()
@role('authenticated', ['read', 'create'])
export class Touch {
  @uuid() id!: string;
  @text({ min: 3, max: 20 }) orderRef!: string;
  @uuid() partnerId!: string;
  @set('click', 'coupon') kind!: 'click' | 'coupon';
  @date() at!: Date;
}
