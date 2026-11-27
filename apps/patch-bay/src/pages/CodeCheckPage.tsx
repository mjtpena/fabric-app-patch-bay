import { useCallback, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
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

import { LEAK_MIN_USES, LEAK_RATIO } from '../domain/config';
import { evaluateCodeLeakage } from '../domain/rules';
import { loadPatchBay, rotateCouponCode } from '../domain/store';
import type { Schema } from '../model';

export function CodeCheckPage() {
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
  const touches = state.data?.touches ?? [];

  const reports = useMemo(
    () =>
      partners
        .map((p) => ({ partner: p, report: evaluateCodeLeakage(p, touches) }))
        .filter((x): x is { partner: (typeof partners)[number]; report: NonNullable<typeof x.report> } => x.report !== null)
        .sort((a, b) => b.report.leakRatio - a.report.leakRatio),
    [partners, touches],
  );

  const handleRotate = async (partnerId: string, oldCode: string) => {
    setBusyId(partnerId);
    try {
      const nextCode = `${oldCode.replace(/V\d+$/, '')}V2`;
      await rotateCouponCode(store, partnerId, actor, nextCode);
      await state.reload();
      setToast({ message: `Rotated code ${oldCode} → ${nextCode}.`, tone: 'ok' });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : 'Unable to rotate code.', tone: 'bad' });
    } finally {
      setBusyId(null);
    }
  };

  const leakedCount = reports.filter((r) => r.report.flaggedLeaked).length;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 py-6">
      <PageHeader
        title="Code check"
        subtitle={`Flag coupon codes with > ${Math.round(LEAK_RATIO * 100)}% leaked uses over at least ${LEAK_MIN_USES} redemptions.`}
      />

      <DataState state={state} isEmpty={() => reports.length === 0}>
        {() => (
          <>
            <StatStrip>
              <Stat label="Tracked codes" value={String(reports.length)} />
              <Stat
                label="Flagged leaked"
                value={String(leakedCount)}
                hint={`≥ ${LEAK_MIN_USES} uses & > 50% leak`}
                tone={leakedCount > 0 ? 'bad' : 'ok'}
              />
              <Stat
                label="Under min sample"
                value={String(reports.filter((r) => r.report.totalUses < LEAK_MIN_USES).length)}
                hint={`< ${LEAK_MIN_USES} uses (not flagged)`}
              />
            </StatStrip>

            <TableWrap label="Coupon leakage report">
              <Table>
                <thead>
                  <tr>
                    <Th>Code</Th>
                    <Th>Partner</Th>
                    <Th numeric>Total uses</Th>
                    <Th numeric>Leaked uses</Th>
                    <Th numeric>Leak ratio</Th>
                    <Th>Status</Th>
                    <Th>Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map(({ partner, report }) => (
                    <Tr key={partner.id} data-testid={`code-row-${report.couponCode}`}>
                      <Td className="font-mono font-semibold">{report.couponCode}</Td>
                      <Td>{report.partnerName}</Td>
                      <Td numeric>{report.totalUses}</Td>
                      <Td numeric>{report.leakedUses}</Td>
                      <Td numeric>{(report.leakRatio * 100).toFixed(1)}%</Td>
                      <Td>
                        <span data-testid={`code-status-${report.couponCode}`}>
                          {report.flaggedLeaked ? (
                            <Badge tone="bad">Leaked — rotate</Badge>
                          ) : report.totalUses < LEAK_MIN_USES ? (
                            <Badge tone="neutral">Watching (&lt; {LEAK_MIN_USES} uses)</Badge>
                          ) : (
                            <Badge tone="ok">Healthy</Badge>
                          )}
                        </span>
                      </Td>
                      <Td>
                        {report.flaggedLeaked && (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<RefreshCw size={13} />}
                            disabled={!isAdmin && partner.ownerSub !== me.sub}
                            busy={busyId === partner.id}
                            onClick={() => void handleRotate(partner.id, report.couponCode)}
                          >
                            Rotate code
                          </Button>
                        )}
                      </Td>
                    </Tr>
                  ))}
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
