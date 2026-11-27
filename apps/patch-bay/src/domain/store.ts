import type { DataStore } from '@x10/shared/data';

import {
  limits,
  type OrderAttribution,
  type Partner,
  type PartnerKind,
  type Schema,
  type Touch,
} from '../model';
import { PermissionError, RuleError } from './errors';
import {
  attributeOrder,
  calculateMarginalCommission,
  computeReturnWindowEnd,
  isPayableNow,
  reverseCommissionProRata,
  tierForRevenue,
} from './rules';

export interface Actor {
  sub: string;
  displayName: string;
  isAdmin: boolean;
}

export interface PatchBaySnapshot {
  partners: Partner[];
  touches: Touch[];
  orders: OrderAttribution[];
}

export async function loadPatchBay(store: DataStore<Schema>): Promise<PatchBaySnapshot> {
  const [partners, touches, orders] = await Promise.all([
    store.repo('Partner').list(),
    store.repo('Touch').list(),
    store.repo('OrderAttribution').list(),
  ]);
  return { partners, touches, orders };
}

export async function createPartner(
  store: DataStore<Schema>,
  actor: Actor,
  input: {
    name: string;
    kind: PartnerKind;
    commissionPct: number;
    couponCode?: string | null;
    emailHash: string;
  },
): Promise<Partner> {
  const name = input.name.trim();
  if (name.length < limits.partnerName.min || name.length > limits.partnerName.max) {
    throw new RuleError('INVALID_NAME', 'Partner name must be 3–60 characters.');
  }
  if (input.commissionPct <= 0 || input.commissionPct > 0.35) {
    throw new RuleError('INVALID_PCT', 'Base commission rate must be between 1% and 35%.');
  }
  const code = input.couponCode?.trim().toUpperCase() || null;
  if (code) {
    const existing = await store.repo('Partner').list();
    if (existing.some((p) => p.couponCode?.toUpperCase() === code)) {
      throw new RuleError('DUPLICATE_CODE', `Coupon code ${code} is already assigned to another partner.`);
    }
  }
  return store.repo('Partner').create({
    name,
    kind: input.kind,
    commissionPct: input.commissionPct,
    tier: 'standard',
    couponCode: code,
    emailHash: input.emailHash.trim().toLowerCase(),
    ownerSub: actor.sub,
    ownerName: actor.displayName,
  });
}

export async function rotateCouponCode(
  store: DataStore<Schema>,
  partnerId: string,
  actor: Actor,
  newCode: string,
): Promise<Partner> {
  const repo = store.repo('Partner');
  const partner = await repo.get(partnerId);
  if (!partner) throw new RuleError('NOT_FOUND', 'Partner not found.');
  if (partner.ownerSub !== actor.sub && !actor.isAdmin) {
    throw new PermissionError('Only the partner owner or Finance approver can rotate this code.');
  }
  const code = newCode.trim().toUpperCase();
  if (code.length < 3 || code.length > limits.couponCode.max) {
    throw new RuleError('INVALID_CODE', 'Coupon code must be 3–30 characters.');
  }
  return repo.update(partner.id, { couponCode: code });
}

export async function ingestAttributedOrder(
  store: DataStore<Schema>,
  input: {
    orderRef: string;
    cartAt: string;
    placedAt: string;
    revenue: number;
    margin: number;
    buyerEmailHash: string;
    touches: Array<{ partnerId: string; kind: Touch['kind']; at: string }>;
    mtdRevenueBefore?: number;
  },
): Promise<{ order: OrderAttribution; touches: Touch[] }> {
  const orderRef = input.orderRef.trim().toUpperCase();
  if (orderRef.length < limits.orderRef.min || orderRef.length > limits.orderRef.max) {
    throw new RuleError('INVALID_REF', 'Order ref must be 3–20 characters.');
  }
  const [partners, existingOrders] = await Promise.all([
    store.repo('Partner').list(),
    store.repo('OrderAttribution').list(),
  ]);
  if (existingOrders.some((o) => o.orderRef.toUpperCase() === orderRef)) {
    throw new RuleError('DUPLICATE_ORDER', `Order ${orderRef} already exists.`);
  }

  const createdTouches: Touch[] = [];
  for (const t of input.touches) {
    createdTouches.push(
      await store.repo('Touch').create({
        orderRef,
        partnerId: t.partnerId,
        kind: t.kind,
        at: t.at,
      }),
    );
  }

  const outcome = attributeOrder(
    { cartAt: input.cartAt, placedAt: input.placedAt, buyerEmailHash: input.buyerEmailHash },
    createdTouches,
    partners,
  );
  const winner = outcome.winnerPartnerId
    ? partners.find((p) => p.id === outcome.winnerPartnerId) ?? null
    : null;

  let commission = 0;
  if (winner && !outcome.selfReferral) {
    const priorRev =
      input.mtdRevenueBefore ??
      existingOrders
        .filter((o) => o.winnerPartnerId === winner.id && o.status !== 'reversed')
        .reduce((s, o) => s + o.revenue, 0);
    commission = calculateMarginalCommission(
      priorRev,
      input.revenue,
      input.margin,
      winner.commissionPct,
    ).finalCommission;
  }

  const order = await store.repo('OrderAttribution').create({
    orderRef,
    cartAt: input.cartAt,
    placedAt: input.placedAt,
    revenue: input.revenue,
    margin: input.margin,
    buyerEmailHash: input.buyerEmailHash.trim().toLowerCase(),
    winnerPartnerId: outcome.winnerPartnerId,
    rule: outcome.rule,
    commission,
    status: 'pending',
    returnWindowEnds: computeReturnWindowEnd(input.placedAt),
    disputed: outcome.contested,
    note: outcome.selfReferral ? 'Blocked: buyer email hash matches partner.' : null,
  });

  if (winner) {
    const newMtd =
      existingOrders
        .filter((o) => o.winnerPartnerId === winner.id && o.status !== 'reversed')
        .reduce((s, o) => s + o.revenue, 0) + input.revenue;
    const nextTier = tierForRevenue(newMtd);
    if (nextTier !== winner.tier) {
      await store.repo('Partner').update(winner.id, { tier: nextTier });
    }
  }

  return { order, touches: createdTouches };
}

export async function resolveDispute(
  store: DataStore<Schema>,
  orderId: string,
  actor: Actor,
  resolution: { winnerPartnerId: string | null; note: string },
): Promise<OrderAttribution> {
  if (!actor.isAdmin) {
    throw new PermissionError('Only a Finance approver can resolve attribution disputes.');
  }
  const order = await store.repo('OrderAttribution').get(orderId);
  if (!order) throw new RuleError('NOT_FOUND', 'Order attribution not found.');
  return store.repo('OrderAttribution').update(order.id, {
    winnerPartnerId: resolution.winnerPartnerId,
    disputed: false,
    note: resolution.note.trim().slice(0, limits.note.max) || 'Resolved by Finance.',
  });
}

export async function approvePayRun(
  store: DataStore<Schema>,
  orderIds: readonly string[],
  actor: Actor,
  now: Date = new Date(),
): Promise<number> {
  if (!actor.isAdmin) {
    throw new PermissionError('Only a Finance approver can approve pay runs.');
  }
  let approved = 0;
  for (const id of orderIds) {
    const order = await store.repo('OrderAttribution').get(id);
    if (!order || !isPayableNow(order, now)) continue;
    await store.repo('OrderAttribution').update(order.id, { status: 'approved' });
    approved++;
  }
  return approved;
}

export async function applyOrderReturn(
  store: DataStore<Schema>,
  orderId: string,
  actor: Actor,
  refundShare: number,
): Promise<OrderAttribution> {
  if (!actor.isAdmin) {
    throw new PermissionError('Only a Finance approver can record return reversals.');
  }
  const order = await store.repo('OrderAttribution').get(orderId);
  if (!order) throw new RuleError('NOT_FOUND', 'Order not found.');
  const rev = reverseCommissionProRata(order.commission, refundShare);
  return store.repo('OrderAttribution').update(order.id, {
    commission: rev.remainingCommission,
    status: rev.nextStatus,
    note: `Return reversal (${Math.round(refundShare * 100)}%): −$${rev.reversedAmount.toFixed(2)} commission.`,
  });
}
