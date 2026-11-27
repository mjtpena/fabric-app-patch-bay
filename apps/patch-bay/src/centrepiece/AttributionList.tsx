import { Link } from 'react-router-dom';

import { Badge, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import type { OrderAttribution, Partner } from '../model';
import { RULE_LABELS } from '../domain/config';

interface AttributionListProps {
  orders: OrderAttribution[];
  partners: Partner[];
}

export function AttributionList({ orders, partners }: AttributionListProps) {
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const sorted = [...orders].sort((a, b) => b.placedAt.localeCompare(a.placedAt));

  return (
    <TableWrap label="Order attributions list">
      <Table stickyHeader>
        <thead>
          <tr>
            <Th>Order</Th>
            <Th>Winning partner</Th>
            <Th>Attribution rule</Th>
            <Th numeric>Revenue</Th>
            <Th numeric>Margin</Th>
            <Th numeric>Commission</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((o) => {
            const winner = o.winnerPartnerId ? partnerMap.get(o.winnerPartnerId) : null;
            return (
              <Tr key={o.id}>
                <Td>
                  <Link
                    to={`/trace/${o.id}`}
                    className="font-mono text-ui font-medium text-accent-11 hover:underline"
                  >
                    {o.orderRef}
                  </Link>
                </Td>
                <Td>{winner?.name ?? 'Direct'}</Td>
                <Td>
                  <Badge
                    tone={
                      o.rule === 'self_referral'
                        ? 'bad'
                        : o.rule === 'late_touch_loss'
                          ? 'warn'
                          : o.rule === 'coupon_override'
                            ? 'info'
                            : 'neutral'
                    }
                  >
                    {RULE_LABELS[o.rule]}
                  </Badge>
                </Td>
                <Td numeric>${o.revenue.toFixed(2)}</Td>
                <Td numeric>${o.margin.toFixed(2)}</Td>
                <Td numeric>${o.commission.toFixed(2)}</Td>
                <Td>
                  <Badge
                    tone={
                      o.status === 'approved' || o.status === 'paid'
                        ? 'ok'
                        : o.status === 'reversed'
                          ? 'bad'
                          : 'neutral'
                    }
                  >
                    {o.status}
                  </Badge>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
    </TableWrap>
  );
}
