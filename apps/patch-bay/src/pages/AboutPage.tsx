import { PageHeader, Section, Stat, StatStrip, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import {
  CLICK_WINDOW_DAYS,
  GOLD_THRESHOLD,
  LEAK_MIN_USES,
  LEAK_RATIO,
  MAX_COMMISSION_OF_MARGIN,
  RETURN_HOLD_DAYS,
  SILVER_THRESHOLD,
} from '../domain/config';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-[960px] space-y-6 py-6">
      <PageHeader
        title="About Patch Bay"
        subtitle="Documented affiliate attribution, margin-capped marginal tiers, and coupon leakage monitoring."
      />

      <Section title="The problem and approach">
        <p className="text-sm leading-relaxed text-fg">
          On Cyber Monday a single order can be claimed by a content creator, a cashback site, and a coupon
          aggregator. Naive last-click hands commission to whoever injected a code at checkout, partners
          self-refer on their own orders, leaked influencer codes appear on coupon sites by lunchtime, and
          commissions are paid before holiday returns land. Patch Bay attributes every order by a documented
          rule, shows losing touches and why they lost, pays marginal tiered commission capped at 40% of order
          margin with a 30-day return hold, and watches every code for leakage.
        </p>
      </Section>

      <Section title="Rules and thresholds (config.ts)">
        <StatStrip>
          <Stat label="Click window" value={`${CLICK_WINDOW_DAYS} days`} />
          <Stat label="Margin cap" value={`${Math.round(MAX_COMMISSION_OF_MARGIN * 100)}%`} hint="Max of order margin" />
          <Stat label="Return hold" value={`${RETURN_HOLD_DAYS} days`} />
          <Stat label="Leak flag" value={`> ${Math.round(LEAK_RATIO * 100)}%`} hint={`Min ${LEAK_MIN_USES} uses`} />
        </StatStrip>

        <div className="mt-4">
          <TableWrap label="Attribution and payout rules">
            <Table density="compact">
              <thead>
                <tr>
                  <Th>Rule</Th>
                  <Th>Policy</Th>
                </tr>
              </thead>
              <tbody>
                <Tr>
                  <Td className="font-medium">1. Anti-poaching attribution</Td>
                  <Td>
                    Touches within {CLICK_WINDOW_DAYS} days of placedAt compete; coupon_site or cashback touches after
                    cartAt lose to an earlier pre-cart click (late_touch_loss).
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium">2. Marginal commission & cap</Td>
                  <Td>
                    Marginal tiers above ${SILVER_THRESHOLD.toLocaleString()} (Silver +2%) and $
                    {GOLD_THRESHOLD.toLocaleString()} (Gold +4%), never a cliff; capped at 40% of order margin.
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium">3. Self-referral</Td>
                  <Td>
                    Matching buyerEmailHash and winning partner emailHash zeroes commission and flags the partner.
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium">4. Return-window hold</Td>
                  <Td>
                    Commissions stay pending for {RETURN_HOLD_DAYS} days; returns reverse commission pro rata.
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium">5. Coupon leakage</Td>
                  <Td>
                    Codes with &gt; 50% of uses preceded by another partner&apos;s touch across at least {LEAK_MIN_USES}{' '}
                    uses are flagged leaked for rotation.
                  </Td>
                </Tr>
              </tbody>
            </Table>
          </TableWrap>
        </div>
      </Section>

      <Section title="Governance note">
        <p className="text-sm leading-relaxed text-muted">
          Patch Bay supports affiliate governance and finance auditability alongside IAB/PMA attribution
          guidelines and FTC endorsement disclosure practices. It supports your internal process and is not
          legal, tax, or financial advice.
        </p>
      </Section>
    </div>
  );
}
