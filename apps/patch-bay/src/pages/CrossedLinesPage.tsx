import { useCallback, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Callout,
  DataState,
  EmptyState,
  PageHeader,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { RULE_LABELS } from '../domain/config';
import { loadPatchBay, resolveDispute } from '../domain/store';
import type { OrderAttribution, Schema } from '../model';

export function CrossedLinesPage() {
  const { store, me, isAdmin } = useApp<Schema>();
  const actor = useMemo(
    () => ({ sub: me.sub, displayName: me.displayName, isAdmin }),
    [me.sub, me.displayName, isAdmin],
  );
  const load = useCallback(() => loadPatchBay(store), [store]);
  const state = useAsync(load, [load]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'ok' | 'bad' } | null>(null);

  const partners = state.data?.partners ?? [];
  const orders = state.data?.orders ?? [];
  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);
  const disputed = useMemo(() => orders.filter((o) => o.disputed), [orders]);

  const handleUphold = async (order: OrderAttribution) => {
    setBusyId(order.id);
    try {
      await resolveDispute(store, order.id, actor, {
        winnerPartnerId: order.winnerPartnerId,
        note: 'Finance upheld automated attribution rule.',
      });
      await state.reload();
      setToast({ message: `Resolved dispute on ${order.orderRef}.`, tone: 'ok' });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : 'Unable to resolve dispute.', tone: 'bad' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 py-6">
      <PageHeader
        title="Crossed lines"
        subtitle="Contested multi-partner orders awaiting Finance attribution confirmation."
      />

      <DataState state={state} isEmpty={() => false}>
        {() => (
          <>
            {!isAdmin && (
              <Callout tone="info" title="Finance approver required">
                Partner managers can review disputed lines here; Finance approver finalizes resolutions.
              </Callout>
            )}

            {disputed.length === 0 ? (
              <EmptyState title="No open disputes" bordered>
                All contested orders have been confirmed.
              </EmptyState>
            ) : (
              <TableWrap label="Disputed order attributions">
                <Table>
                  <thead>
                    <tr>
                      <Th>Order</Th>
                      <Th>Winning partner</Th>
                      <Th>Rule applied</Th>
                      <Th numeric>Revenue</Th>
                      <Th numeric>Commission</Th>
                      <Th>Action</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {disputed.map((o) => (
                      <Tr key={o.id}>
                        <Td className="font-mono font-medium">{o.orderRef}</Td>
                        <Td>{o.winnerPartnerId ? partnerMap.get(o.winnerPartnerId)?.name ?? '—' : 'Direct'}</Td>
                        <Td>
                          <Badge tone="warn">{RULE_LABELS[o.rule]}</Badge>
                        </Td>
                        <Td numeric>${o.revenue.toFixed(2)}</Td>
                        <Td numeric>${o.commission.toFixed(2)}</Td>
                        <Td>
                          <Button
                            size="sm"
                            variant="primary"
                            icon={<CheckCircle2 size={14} />}
                            disabled={!isAdmin}
                            busy={busyId === o.id}
                            onClick={() => void handleUphold(o)}
                          >
                            Uphold winner
                          </Button>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            )}
          </>
        )}
      </DataState>

      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
