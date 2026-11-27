import { useCallback, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  Field,
  InlineError,
  Input,
  PageHeader,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { PARTNER_KIND_LABELS } from '../domain/config';
import { evaluateCodeLeakage, findSelfReferralPartnerIds } from '../domain/rules';
import { createPartner, loadPatchBay } from '../domain/store';
import type { PartnerKind, Schema } from '../model';

export function JackFieldPage() {
  const { store, me, isAdmin } = useApp<Schema>();
  const actor = useMemo(
    () => ({ sub: me.sub, displayName: me.displayName, isAdmin }),
    [me.sub, me.displayName, isAdmin],
  );
  const load = useCallback(() => loadPatchBay(store), [store]);
  const state = useAsync(load, [load]);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PartnerKind>('affiliate');
  const [pct, setPct] = useState('8');
  const [code, setCode] = useState('');
  const [emailHash, setEmailHash] = useState('h_partner_new');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'ok' | 'bad' } | null>(null);

  const partners = state.data?.partners ?? [];
  const orders = state.data?.orders ?? [];
  const touches = state.data?.touches ?? [];

  const selfRefIds = useMemo(() => findSelfReferralPartnerIds(orders), [orders]);

  const handleAdd = async () => {
    setSaving(true);
    setErr(null);
    try {
      await createPartner(store, actor, {
        name,
        kind,
        commissionPct: Number(pct) / 100,
        couponCode: code || null,
        emailHash,
      });
      await state.reload();
      setShowAdd(false);
      setName('');
      setCode('');
      setToast({ message: `Added partner jack ${name}.`, tone: 'ok' });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to create partner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 py-6">
      <PageHeader
        title="Jack field"
        subtitle="Partner register, base commission tiers, coupon assignments, and self-referral flags."
        actions={
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setShowAdd(true)}>
            Add partner
          </Button>
        }
      />

      <DataState state={state} isEmpty={(d) => d.partners.length === 0}>
        {() => (
          <>
            <StatStrip>
              <Stat label="Partners" value={String(partners.length)} />
              <Stat
                label="Self-referral flags"
                value={String(selfRefIds.size)}
                tone={selfRefIds.size > 0 ? 'bad' : 'ok'}
              />
              <Stat
                label="Coupon codes"
                value={String(partners.filter((p) => Boolean(p.couponCode)).length)}
              />
              <Stat
                label="Attributed orders"
                value={String(orders.filter((o) => Boolean(o.winnerPartnerId)).length)}
              />
            </StatStrip>

            <TableWrap label="Partner jack register">
              <Table>
                <thead>
                  <tr>
                    <Th>Partner</Th>
                    <Th>Kind</Th>
                    <Th>Tier</Th>
                    <Th numeric>Base rate</Th>
                    <Th>Coupon code</Th>
                    <Th>Flags</Th>
                    <Th>Owner</Th>
                  </tr>
                </thead>
                <tbody>
                  {partners.map((p) => {
                    const leak = evaluateCodeLeakage(p, touches);
                    const selfRef = selfRefIds.has(p.id);
                    return (
                      <Tr key={p.id} data-testid={`partner-row-${p.name}`}>
                        <Td className="font-medium">{p.name}</Td>
                        <Td>{PARTNER_KIND_LABELS[p.kind]}</Td>
                        <Td>
                          <Badge tone={p.tier === 'gold' ? 'brand' : p.tier === 'silver' ? 'info' : 'neutral'}>
                            {p.tier}
                          </Badge>
                        </Td>
                        <Td numeric>{(p.commissionPct * 100).toFixed(1)}%</Td>
                        <Td className="font-mono text-xs">{p.couponCode ?? '—'}</Td>
                        <Td>
                          <div className="flex flex-wrap gap-1.5">
                            {selfRef && <Badge tone="bad">Self-referral flagged</Badge>}
                            {leak?.flaggedLeaked && (
                              <Badge tone="bad">Leaked ({Math.round(leak.leakRatio * 100)}%)</Badge>
                            )}
                            {!selfRef && !leak?.flaggedLeaked && <Badge tone="ok">Clean</Badge>}
                          </div>
                        </Td>
                        <Td muted>{p.ownerName}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          </>
        )}
      </DataState>

      <Dialog
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add partner jack"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button variant="primary" busy={saving} onClick={() => void handleAdd()}>
              Save partner
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {err && <InlineError error={err} />}
          <Field label="Partner name" htmlFor="p-name" required>
            <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kind" htmlFor="p-kind">
              <Select id="p-kind" value={kind} onChange={(e) => setKind(e.target.value as PartnerKind)}>
                <option value="affiliate">Affiliate</option>
                <option value="influencer">Influencer</option>
                <option value="email_partner">Email partner</option>
                <option value="cashback">Cashback</option>
                <option value="coupon_site">Coupon site</option>
              </Select>
            </Field>
            <Field label="Base commission (%)" htmlFor="p-pct">
              <Input id="p-pct" type="number" value={pct} onChange={(e) => setPct(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Coupon code (optional)" htmlFor="p-code">
              <Input id="p-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Partner email hash" htmlFor="p-hash" required>
              <Input id="p-hash" value={emailHash} onChange={(e) => setEmailHash(e.target.value)} />
            </Field>
          </div>
        </div>
      </Dialog>

      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
