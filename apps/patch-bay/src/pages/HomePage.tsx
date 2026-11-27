import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, HelpCircle } from 'lucide-react';

import { useAsync, usePolling } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  FloatingPanel,
  Kbd,
  Legend,
  LensBar,
  StagePage,
  TodayPanel,
  ViewAsSwitch,
  ViewToggle,
  useHotkeys,
  useThemeColors,
} from '@x10/shared/ui';

import { AttributionList } from '../centrepiece/AttributionList';
import { PatchBaySvg, type PatchLens, type PatchRole } from '../centrepiece/PatchBaySvg';
import { RULE_LABELS } from '../domain/config';
import {
  evaluateCodeLeakage,
  findSelfReferralPartnerIds,
  isPayableNow,
  nearNextTier,
} from '../domain/rules';
import { loadPatchBay } from '../domain/store';
import type { Schema } from '../model';

const LENSES: Array<{ value: PatchLens; label: string; description: string }> = [
  { value: 'revenue', label: 'Revenue', description: 'Cable width by attributed revenue' },
  { value: 'commission', label: 'Commission', description: 'Cable width by payable commission' },
  { value: 'contested', label: 'Contested', description: 'Highlight late-touch & override pairs' },
  { value: 'leak_ratio', label: 'Leak', description: 'Highlight leaked influencer codes' },
  { value: 'kind', label: 'Kind', description: 'Colour cables by channel group' },
];

export function HomePage() {
  const { store, isAdmin } = useApp<Schema>();
  const colors = useThemeColors();

  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<PatchLens>('revenue');
  const [viewRole, setViewRole] = useState<PatchRole>(isAdmin ? 'finance' : 'partner_manager');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [activeTodayId, setActiveTodayId] = useState<string | null>(null);
  const [highlightPartnerIds, setHighlightPartnerIds] = useState<ReadonlySet<string>>(new Set());
  const [sideOpen, setSideOpen] = useState<boolean | undefined>(undefined);
  const [showHelp, setShowHelp] = useState(false);

  const load = useCallback(() => loadPatchBay(store), [store]);
  const state = useAsync(load, [load]);
  usePolling(() => void state.reload(), 5000);

  const now = useMemo(() => new Date(), [state.data]);
  const partners = state.data?.partners ?? [];
  const orders = state.data?.orders ?? [];
  const touches = state.data?.touches ?? [];

  const todayItems = useMemo(() => {
    const contested = orders.filter((o) => o.disputed || o.rule === 'late_touch_loss');
    const leakReports = partners
      .map((p) => evaluateCodeLeakage(p, touches))
      .filter((r): r is NonNullable<typeof r> => r !== null && r.flaggedLeaked);
    const payable = orders.filter((o) => isPayableNow(o, now));
    const selfRefs = orders.filter((o) => o.rule === 'self_referral');
    const selfRefIds = [...findSelfReferralPartnerIds(orders)];

    const mtdByPartner = new Map<string, number>();
    for (const o of orders) {
      if (o.winnerPartnerId && o.status !== 'reversed') {
        mtdByPartner.set(o.winnerPartnerId, (mtdByPartner.get(o.winnerPartnerId) ?? 0) + o.revenue);
      }
    }
    const nearTierPartners = partners.filter((p) => nearNextTier(mtdByPartner.get(p.id) ?? 0) !== null);

    return [
      {
        id: 'contested',
        title: 'Contested orders to review',
        severity: contested.length > 0 ? ('warn' as const) : ('ok' as const),
        value: String(contested.length),
        unit: 'orders',
        lens: 'contested' as const,
        meta: contested[0] ? `Latest: ${contested[0].orderRef}` : 'All clear',
        partnerIds: contested.map((o) => o.winnerPartnerId).filter((x): x is string => Boolean(x)),
        orderId: contested[0]?.id ?? null,
      },
      {
        id: 'leaked',
        title: 'Leaked coupon codes (> 50%)',
        severity: leakReports.length > 0 ? ('bad' as const) : ('ok' as const),
        value: String(leakReports.length),
        unit: 'codes',
        lens: 'leak_ratio' as const,
        meta: leakReports[0]
          ? `${leakReports[0].couponCode} (${Math.round(leakReports[0].leakRatio * 100)}% leak)`
          : 'No leaks',
        partnerIds: leakReports.map((r) => r.partnerId),
        orderId: null,
      },
      {
        id: 'payable',
        title: 'Commissions payable this week',
        severity: payable.length > 0 ? ('info' as const) : ('ok' as const),
        value: String(payable.length),
        unit: 'ready',
        lens: 'commission' as const,
        meta: `$${payable.reduce((s, o) => s + o.commission, 0).toFixed(0)} past 30d hold`,
        partnerIds: payable.map((o) => o.winnerPartnerId).filter((x): x is string => Boolean(x)),
        orderId: payable[0]?.id ?? null,
      },
      {
        id: 'self-ref',
        title: 'Self-referrals blocked',
        severity: selfRefs.length > 0 ? ('bad' as const) : ('ok' as const),
        value: String(selfRefs.length),
        unit: 'blocked',
        lens: 'revenue' as const,
        meta: 'Commission zeroed & jack looped',
        partnerIds: selfRefIds,
        orderId: selfRefs[0]?.id ?? null,
      },
      {
        id: 'near-tier',
        title: 'Partners near next tier',
        severity: nearTierPartners.length > 0 ? ('info' as const) : ('ok' as const),
        value: String(nearTierPartners.length),
        unit: 'jacks',
        lens: 'kind' as const,
        meta: nearTierPartners[0] ? nearTierPartners[0].name : 'Within 5% of Silver/Gold',
        partnerIds: nearTierPartners.map((p) => p.id),
        orderId: null,
      },
    ];
  }, [partners, orders, touches, now]);

  const handleSelectToday = (item: { id: string }) => {
    const match = todayItems.find((t) => t.id === item.id);
    if (!match) return;
    if (activeTodayId === match.id) {
      setActiveTodayId(null);
      setHighlightPartnerIds(new Set());
      setSelectedPartnerId(null);
      setSelectedOrderId(null);
      return;
    }
    setActiveTodayId(match.id);
    setLens(match.lens);
    setHighlightPartnerIds(new Set(match.partnerIds));
    setSelectedPartnerId(match.partnerIds[0] ?? null);
    setSelectedOrderId(match.orderId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSideOpen(false);
    }
  };

  const resetFocus = () => {
    setActiveTodayId(null);
    setHighlightPartnerIds(new Set());
    setSelectedPartnerId(null);
    setSelectedOrderId(null);
  };

  useHotkeys({
    'shift+?': () => setShowHelp((v) => !v),
    escape: () => {
      if (showHelp) setShowHelp(false);
      else resetFocus();
    },
  });

  const selectedPartner = selectedPartnerId
    ? partners.find((p) => p.id === selectedPartnerId) ?? null
    : null;
  const selectedOrder = selectedOrderId ? orders.find((o) => o.id === selectedOrderId) ?? null : null;

  const legendItems = useMemo(
    () => [
      { label: 'Winning patch cord', color: colors.accent[9], shape: 'line' as const },
      { label: 'Unplugged loser (rule)', color: colors.warn, shape: 'dash' as const },
      { label: 'Self-referral loop / Leak', color: colors.bad, shape: 'ring' as const },
      { label: 'Brass jack / socket', color: colors.dark ? '#f3cf7a' : '#9c6f20', shape: 'dot' as const },
    ],
    [colors],
  );

  const totalCommission = orders.reduce((s, o) => s + o.commission, 0);

  return (
    <DataState state={state} isEmpty={() => false}>
      {() => (
        <>
          <StagePage
            label="Studio patch bay attribution panel"
            view={view}
            title="The patch bay"
            meta={`${partners.length} jacks · ${orders.length} orders · $${totalCommission.toFixed(0)} commission`}
            breadcrumb={[
              { label: 'Patch bay', onClick: resetFocus },
              ...(selectedPartner
                ? [{ label: selectedPartner.name }]
                : selectedOrder
                  ? [{ label: selectedOrder.orderRef }]
                  : [{ label: 'Cyber Monday' }]),
            ]}
            topRight={
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<HelpCircle size={15} />}
                  onClick={() => setShowHelp(true)}
                  aria-label="Keyboard shortcuts"
                />
                <ViewToggle
                  value={view}
                  onChange={setView}
                  stageLabel="Patch bay"
                  listLabel="Orders"
                  glass={view === 'stage'}
                />
              </div>
            }
            lenses={<LensBar lenses={LENSES} value={lens} onChange={(v) => setLens(v as PatchLens)} />}
            legend={<Legend title="Patch key" items={legendItems} collapsible />}
            bottomRight={
              <ViewAsSwitch
                options={[
                  { value: 'finance', label: 'Finance' },
                  { value: 'partner_manager', label: 'Manager' },
                ]}
                value={viewRole}
                onChange={(v) => setViewRole(v as PatchRole)}
              />
            }
            side={
              <TodayPanel
                bare
                items={todayItems}
                activeId={activeTodayId ?? undefined}
                onSelect={handleSelectToday}
                date="Cyber Monday"
              />
            }
            sideOpen={sideOpen}
            onSideOpenChange={setSideOpen}
            sideCount={todayItems.reduce((s, it) => s + Number(it.value), 0)}
            stage={
              <div className="relative h-full w-full">
                <PatchBaySvg
                  partners={partners}
                  orders={orders}
                  touches={touches}
                  lens={lens}
                  viewRole={viewRole}
                  selectedPartnerId={selectedPartnerId}
                  onSelectPartner={setSelectedPartnerId}
                  selectedOrderId={selectedOrderId}
                  onSelectOrder={setSelectedOrderId}
                  highlightPartnerIds={highlightPartnerIds}
                />

                {(selectedOrder || selectedPartner) && (
                  <div
                    data-testid="patch-focus-card"
                    className="pointer-events-auto absolute bottom-20 left-4 z-20 max-w-xs"
                  >
                    <FloatingPanel
                      padding="sm"
                      title={selectedOrder ? `Order ${selectedOrder.orderRef}` : selectedPartner?.name ?? ''}
                    >
                      {selectedOrder ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-semibold text-fg">
                              ${selectedOrder.revenue.toFixed(0)} rev · ${selectedOrder.commission.toFixed(2)} comm
                            </span>
                            <Badge
                              tone={
                                selectedOrder.rule === 'self_referral'
                                  ? 'bad'
                                  : selectedOrder.rule === 'late_touch_loss'
                                    ? 'warn'
                                    : 'info'
                              }
                            >
                              {RULE_LABELS[selectedOrder.rule]}
                            </Badge>
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              className="text-xs text-muted hover:text-fg"
                              onClick={resetFocus}
                            >
                              Clear
                            </button>
                            <Link
                              to={`/trace/${selectedOrder.id}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-accent-11 hover:underline"
                            >
                              Open Cable trace <ArrowRight size={12} />
                            </Link>
                          </div>
                        </div>
                      ) : selectedPartner ? (
                        <div className="space-y-1.5">
                          <div className="text-xs text-muted">
                            {selectedPartner.tier} tier · {(selectedPartner.commissionPct * 100).toFixed(0)}% base
                            {selectedPartner.couponCode ? ` · Code ${selectedPartner.couponCode}` : ''}
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              className="text-xs text-muted hover:text-fg"
                              onClick={resetFocus}
                            >
                              Clear
                            </button>
                            <Link
                              to="/codes"
                              className="inline-flex items-center gap-1 text-xs font-medium text-accent-11 hover:underline"
                            >
                              Check code leakage <ArrowRight size={12} />
                            </Link>
                          </div>
                        </div>
                      ) : null}
                    </FloatingPanel>
                  </div>
                )}
              </div>
            }
            list={<AttributionList orders={orders} partners={partners} />}
          />

          <Dialog open={showHelp} onClose={() => setShowHelp(false)} title="Keyboard shortcuts">
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span>Switch patch lens</span>
                <span className="flex gap-1">
                  <Kbd>1</Kbd>–<Kbd>5</Kbd>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Cycle View as</span>
                <Kbd>V</Kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Toggle Patch bay / Orders list</span>
                <Kbd>L</Kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Clear focus</span>
                <Kbd>Esc</Kbd>
              </div>
            </div>
          </Dialog>
        </>
      )}
    </DataState>
  );
}
