import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Callout,
  Card,
  DataState,
  Dialog,
  EmptyState,
  Field,
  FilterSelect,
  InlineError,
  Input,
  List,
  PageHeader,
  Select,
  Stat,
  StatStrip,
  Timeline,
  Toast,
} from '@x10/shared/ui';

import { MAX_COMMISSION_OF_MARGIN, RULE_LABELS } from '../domain/config';
import { attributeOrder } from '../domain/rules';
import { ingestAttributedOrder, loadPatchBay } from '../domain/store';
import type { Schema } from '../model';

export function CableTracePage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { store } = useApp<Schema>();
  const load = useCallback(() => loadPatchBay(store), [store]);
  const state = useAsync(load, [load]);

  const [ruleFilter, setRuleFilter] = useState<'all' | 'late_touch_loss' | 'self_referral' | 'coupon_override'>('all');
  const [showSim, setShowSim] = useState(false);
  const [simRef, setSimRef] = useState('PB-9001');
  const [simRev, setSimRev] = useState('500');
  const [simMargin, setSimMargin] = useState('80');
  const [simBuyerHash, setSimBuyerHash] = useState('h_buyer_demo');
  const [simFirstPartner, setSimFirstPartner] = useState('');
  const [simSecondPartner, setSimSecondPartner] = useState('');
  const [simErr, setSimErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'ok' | 'bad' } | null>(null);

  const partners = state.data?.partners ?? [];
  const orders = state.data?.orders ?? [];
  const touches = state.data?.touches ?? [];
  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);

  const filteredOrders = useMemo(() => {
    const sorted = [...orders].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
    if (ruleFilter === 'all') return sorted;
    return sorted.filter((o) => o.rule === ruleFilter);
  }, [orders, ruleFilter]);

  const activeOrder = useMemo(() => {
    if (orderId) return orders.find((o) => o.id === orderId) ?? filteredOrders[0] ?? null;
    return filteredOrders[0] ?? null;
  }, [orderId, orders, filteredOrders]);

  const orderTouches = useMemo(() => {
    if (!activeOrder) return [];
    return touches
      .filter((t) => t.orderRef === activeOrder.orderRef)
      .sort((a, b) => a.at.localeCompare(b.at));
  }, [activeOrder, touches]);

  const outcome = useMemo(() => {
    if (!activeOrder) return null;
    return attributeOrder(activeOrder, orderTouches, partners);
  }, [activeOrder, orderTouches, partners]);

  const handleSimulateOrder = async () => {
    setCreating(true);
    setSimErr(null);
    try {
      const now = Date.now();
      const firstId = simFirstPartner || partners.find((p) => p.kind === 'affiliate')?.id || partners[0]?.id;
      const secondId = simSecondPartner || partners.find((p) => p.kind === 'coupon_site')?.id || '';
      const touchList: Array<{ partnerId: string; kind: 'click' | 'coupon'; at: string }> = [];
      if (firstId) {
        touchList.push({
          partnerId: firstId,
          kind: 'click',
          at: new Date(now - 35 * 60_000).toISOString(),
        });
      }
      if (secondId && secondId !== 'none') {
        touchList.push({
          partnerId: secondId,
          kind: 'click',
          at: new Date(now - 4 * 60_000).toISOString(),
        });
      }
      const { order } = await ingestAttributedOrder(store, {
        orderRef: simRef,
        cartAt: new Date(now - 15 * 60_000).toISOString(),
        placedAt: new Date(now).toISOString(),
        revenue: Number(simRev),
        margin: Number(simMargin),
        buyerEmailHash: simBuyerHash,
        touches: touchList,
      });
      await state.reload();
      setShowSim(false);
      setRuleFilter('all');
      navigate(`/trace/${order.id}`);
      setToast({
        message: `Attributed ${order.orderRef} via ${RULE_LABELS[order.rule]} ($${order.commission.toFixed(2)}).`,
        tone: 'ok',
      });
    } catch (e) {
      setSimErr(e instanceof Error ? e.message : 'Unable to attribute order.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 py-6">
      <PageHeader
        title="Cable trace"
        subtitle="Inspect every click, cart timestamp, and coupon touch to see which partner won and who lost."
        actions={
          <div className="flex items-center gap-2">
            <FilterSelect
              label="Rule"
              value={ruleFilter}
              onChange={(v) => setRuleFilter(v as typeof ruleFilter)}
              options={[
                { value: 'all', label: 'All rules' },
                { value: 'late_touch_loss', label: 'Late-touch loss' },
                { value: 'self_referral', label: 'Self-referral' },
                { value: 'coupon_override', label: 'Coupon override' },
              ]}
            />
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => setShowSim(true)}>
              Trace new order
            </Button>
          </div>
        }
      />

      <DataState state={state} isEmpty={(d) => d.orders.length === 0}>
        {() => (
          <div className="grid gap-5 lg:grid-cols-[310px_1fr]">
            <List label="Attributed orders" className="max-h-[680px] overflow-y-auto">
              {filteredOrders.map((o) => {
                const active = activeOrder?.id === o.id;
                return (
                  <li
                    key={o.id}
                    className={`cursor-pointer px-3.5 py-2.5 ${active ? 'bg-accent-3/60' : 'hover:bg-surface-2'}`}
                    onClick={() => navigate(`/trace/${o.id}`)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-ui font-semibold text-fg">{o.orderRef}</span>
                      <Badge
                        tone={
                          o.rule === 'self_referral'
                            ? 'bad'
                            : o.rule === 'late_touch_loss'
                              ? 'warn'
                              : 'neutral'
                        }
                      >
                        {o.rule}
                      </Badge>
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-xs text-muted">
                      <span>${o.revenue.toFixed(0)} rev</span>
                      <span>${o.commission.toFixed(2)} comm</span>
                    </div>
                  </li>
                );
              })}
            </List>

            {activeOrder && outcome ? (
              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-mono text-xl font-semibold text-fg" data-testid="trace-order-ref">
                      {activeOrder.orderRef}
                    </h2>
                    <p className="text-xs text-muted">
                      Winner:{' '}
                      <strong className="text-fg" data-testid="trace-winner">
                        {activeOrder.winnerPartnerId
                          ? partnerMap.get(activeOrder.winnerPartnerId)?.name ?? 'Unknown'
                          : 'Direct / None'}
                      </strong>
                    </p>
                  </div>
                  <span data-testid="trace-rule-badge">
                    <Badge
                      tone={
                        activeOrder.rule === 'self_referral'
                          ? 'bad'
                          : activeOrder.rule === 'late_touch_loss'
                            ? 'warn'
                            : 'info'
                      }
                    >
                      {activeOrder.rule}
                    </Badge>
                  </span>
                </div>

                <StatStrip>
                  <Stat label="Revenue" value={`$${activeOrder.revenue.toFixed(2)}`} />
                  <Stat
                    label="Margin (40% cap)"
                    value={`$${activeOrder.margin.toFixed(2)}`}
                    hint={`Cap $${(activeOrder.margin * MAX_COMMISSION_OF_MARGIN).toFixed(2)}`}
                  />
                  <Stat
                    label="Commission"
                    value={<span data-testid="trace-commission">${activeOrder.commission.toFixed(2)}</span>}
                    tone={activeOrder.commission === 0 ? 'bad' : 'brand'}
                  />
                  <Stat label="Status" value={activeOrder.status} />
                </StatStrip>

                {activeOrder.rule === 'self_referral' && (
                  <div data-testid="self-referral-callout">
                    <Callout tone="bad" title="Self-referral blocked (Rule 3)">
                      Buyer email hash ({activeOrder.buyerEmailHash}) matched the winning partner. Commission is
                      zeroed and the partner jack is flagged.
                    </Callout>
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    Touch & cart timeline
                  </h3>
                  <Timeline
                    items={[
                      ...orderTouches.map((t) => {
                        const p = partnerMap.get(t.partnerId);
                        const isWinner = t.partnerId === activeOrder.winnerPartnerId;
                        const loser = outcome.losers.find((l) => l.partnerId === t.partnerId);
                        return {
                          title: `${p?.name ?? 'Partner'} (${t.kind})`,
                          time: new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          description: isWinner
                            ? `Won via ${RULE_LABELS[activeOrder.rule]}`
                            : loser?.reason ?? 'Non-winning touch',
                          tone: isWinner ? ('ok' as const) : ('warn' as const),
                        };
                      }),
                      {
                        title: 'Cart created (cartAt)',
                        time: new Date(activeOrder.cartAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                        description: 'Anti-poaching cutoff: coupon-site/cashback touches after this lose to earlier clicks.',
                        tone: 'info' as const,
                      },
                      {
                        title: 'Order placed',
                        time: new Date(activeOrder.placedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                        description: `Return hold ends ${new Date(activeOrder.returnWindowEnds).toLocaleDateString()}.`,
                        tone: 'neutral' as const,
                      },
                    ]}
                  />
                </div>
              </Card>
            ) : (
              <EmptyState title="Select an order" bordered>
                Choose an order to inspect its touch timeline.
              </EmptyState>
            )}
          </div>
        )}
      </DataState>

      <Dialog
        open={showSim}
        onClose={() => setShowSim(false)}
        title="Trace & attribute new order"
        description="Creates an order with a pre-cart click and optional post-cart click to verify attribution & margin cap."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowSim(false)}>
              Cancel
            </Button>
            <Button variant="primary" busy={creating} onClick={() => void handleSimulateOrder()}>
              Attribute order
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {simErr && <InlineError error={simErr} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Order ref" htmlFor="sim-ref" required>
              <Input id="sim-ref" value={simRef} onChange={(e) => setSimRef(e.target.value)} />
            </Field>
            <Field label="Buyer email hash" htmlFor="sim-hash" required>
              <Input id="sim-hash" value={simBuyerHash} onChange={(e) => setSimBuyerHash(e.target.value)} />
            </Field>
            <Field label="Revenue ($)" htmlFor="sim-rev" required>
              <Input id="sim-rev" type="number" value={simRev} onChange={(e) => setSimRev(e.target.value)} />
            </Field>
            <Field label="Margin ($)" htmlFor="sim-margin" required>
              <Input id="sim-margin" type="number" value={simMargin} onChange={(e) => setSimMargin(e.target.value)} />
            </Field>
          </div>
          <Field label="Pre-cart click partner (before cartAt)" htmlFor="sim-p1">
            <Select
              id="sim-p1"
              value={simFirstPartner || partners.find((p) => p.kind === 'affiliate')?.id || ''}
              onChange={(e) => setSimFirstPartner(e.target.value)}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.kind})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Post-cart touch partner (after cartAt)" htmlFor="sim-p2">
            <Select
              id="sim-p2"
              value={simSecondPartner || partners.find((p) => p.kind === 'coupon_site')?.id || 'none'}
              onChange={(e) => setSimSecondPartner(e.target.value)}
            >
              <option value="none">None</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.kind})
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Dialog>

      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
