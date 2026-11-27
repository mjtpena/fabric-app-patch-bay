import { useCallback, useMemo, useState } from 'react';
import { CheckCheck, RotateCcw } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Callout,
  DataState,
  PageHeader,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { isPayableNow } from '../domain/rules';
import { applyOrderReturn, approvePayRun, loadPatchBay } from '../domain/store';
import type { Schema } from '../model';

export function PayRunPage() {
  const { store, me, isAdmin } = useApp<Schema>();
  const actor = useMemo(
    () => ({ sub: me.sub, displayName: me.displayName, isAdmin }),
    [me.sub, me.displayName, isAdmin],
  );
  const load = useCallback(() => loadPatchBay(store), [store]);
  const state = useAsync(load, [load]);

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'ok' | 'bad' } | null>(null);

  const now = useMemo(() => new Date(), [state.data]);
  const partners = state.data?.partners ?? [];
  const orders = state.data?.orders ?? [];
  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);

  const payable = useMemo(() => orders.filter((o) => isPayableNow(o, now)), [orders, now]);
  const held = useMemo(
    () => orders.filter((o) => o.status === 'pending' && !isPayableNow(o, now)),
    [orders, now],
  );
  const approved = useMemo(() => orders.filter((o) => o.status === 'approved' || o.status === 'paid'), [orders]);
  const reversed = useMemo(() => orders.filter((o) => o.status === 'reversed'), [orders]);

  const handleApproveAll = async () => {
    setBusy(true);
    try {
      const count = await approvePayRun(
        store,
        payable.map((o) => o.id),
        actor,
        now,
      );
      await state.reload();
      setToast({ message: `Approved ${count} commission payouts past return hold.`, tone: 'ok' });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : 'Unable to approve pay run.', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (orderId: string, orderRef: string) => {
    setBusy(true);
    try {
      await applyOrderReturn(store, orderId, actor, 1.0);
      await state.reload();
      setToast({ message: `Reversed commission on returned order ${orderRef}.`, tone: 'ok' });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : 'Unable to reverse order.', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 py-6">
      <PageHeader
        title="Pay run"
        subtitle="Approve commissions whose 30-day return window has cleared, and reverse returned orders."
        actions={
          <Button
            variant="primary"
            icon={<CheckCheck size={15} />}
            disabled={!isAdmin || payable.length === 0}
            busy={busy}
            onClick={() => void handleApproveAll()}
          >
            Approve payable ({payable.length})
          </Button>
        }
      />

      <DataState state={state} isEmpty={(d) => d.orders.length === 0}>
        {() => (
          <>
            {!isAdmin && (
              <Callout tone="info" title="Finance approval required">
                Only Finance approvers can release pay runs or record return reversals.
              </Callout>
            )}

            <StatStrip>
              <Stat
                label="Payable now"
                value={`$${payable.reduce((s, o) => s + o.commission, 0).toFixed(2)}`}
                hint={`${payable.length} orders past hold`}
                tone="ok"
              />
              <Stat
                label="On 30d hold"
                value={`$${held.reduce((s, o) => s + o.commission, 0).toFixed(2)}`}
                hint={`${held.length} pending`}
              />
              <Stat
                label="Approved"
                value={`$${approved.reduce((s, o) => s + o.commission, 0).toFixed(2)}`}
                hint={`${approved.length} cleared`}
                tone="brand"
              />
              <Stat label="Reversed (returns)" value={String(reversed.length)} tone="bad" />
            </StatStrip>

            <TableWrap label="Payable and recent commissions">
              <Table>
                <thead>
                  <tr>
                    <Th>Order</Th>
                    <Th>Partner</Th>
                    <Th numeric>Commission</Th>
                    <Th>Hold ends</Th>
                    <Th>Status</Th>
                    <Th>Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {[...payable, ...approved.slice(0, 6), ...reversed.slice(0, 6)].map((o) => {
                    const ready = isPayableNow(o, now);
                    return (
                      <Tr key={o.id}>
                        <Td className="font-mono font-medium">{o.orderRef}</Td>
                        <Td>{o.winnerPartnerId ? partnerMap.get(o.winnerPartnerId)?.name ?? '—' : 'Direct'}</Td>
                        <Td numeric>${o.commission.toFixed(2)}</Td>
                        <Td muted>{new Date(o.returnWindowEnds).toLocaleDateString()}</Td>
                        <Td>
                          <Badge
                            tone={
                              ready
                                ? 'info'
                                : o.status === 'approved' || o.status === 'paid'
                                  ? 'ok'
                                  : o.status === 'reversed'
                                    ? 'bad'
                                    : 'neutral'
                            }
                          >
                            {ready ? 'Payable' : o.status}
                          </Badge>
                        </Td>
                        <Td>
                          {o.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<RotateCcw size={13} />}
                              disabled={!isAdmin || busy}
                              onClick={() => void handleReverse(o.id, o.orderRef)}
                            >
                              Record return
                            </Button>
                          )}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          </>
        )}
      </DataState>

      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
