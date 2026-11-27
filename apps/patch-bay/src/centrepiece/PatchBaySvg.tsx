import { useMemo } from 'react';

import { useThemeColors } from '@x10/shared/ui';

import type { OrderAttribution, Partner, PartnerKind, Touch } from '../model';
import { PARTNER_KIND_LABELS, PARTNER_KIND_ORDER } from '../domain/config';
import {
  attributeOrder,
  evaluateCodeLeakage,
  findSelfReferralPartnerIds,
} from '../domain/rules';

export type PatchLens = 'revenue' | 'commission' | 'contested' | 'leak_ratio' | 'kind';
export type PatchRole = 'finance' | 'partner_manager';

interface PatchBaySvgProps {
  partners: Partner[];
  orders: OrderAttribution[];
  touches: Touch[];
  lens: PatchLens;
  viewRole: PatchRole;
  selectedPartnerId: string | null;
  onSelectPartner: (id: string | null) => void;
  selectedOrderId: string | null;
  onSelectOrder: (id: string | null) => void;
  highlightPartnerIds?: ReadonlySet<string>;
}

const VB_W = 940;
const VB_H = 540;
const PANEL_X = 28;
const PANEL_Y = 44;
const PANEL_W = VB_W - 56;
const PANEL_H = 446;
const JACK_Y = 128;
const SOCKET_Y = 426;
const BUCKETS = 12;

export function PatchBaySvg({
  partners,
  orders,
  touches,
  lens,
  viewRole,
  selectedPartnerId,
  onSelectPartner,
  selectedOrderId,
  onSelectOrder,
  highlightPartnerIds,
}: PatchBaySvgProps) {
  const colors = useThemeColors();
  const dark = colors.dark;
  const brass = dark ? '#d4a853' : '#9c6f20';
  const brassBright = dark ? '#f3cf7a' : '#c6932c';

  const layout = useMemo(() => {
    // Sort partners by kind group
    const sorted = [...partners].sort((a, b) => {
      const ka = PARTNER_KIND_ORDER.indexOf(a.kind);
      const kb = PARTNER_KIND_ORDER.indexOf(b.kind);
      return ka !== kb ? ka - kb : a.name.localeCompare(b.name);
    });

    const usableW = PANEL_W - 72;
    const startX = PANEL_X + 36;
    const stepX = sorted.length > 1 ? usableW / (sorted.length - 1) : 0;

    const leakMap = new Map(
      sorted
        .map((p) => [p.id, evaluateCodeLeakage(p, touches)] as const)
        .filter(([, r]) => r !== null),
    );
    const selfRefIds = findSelfReferralPartnerIds(orders);

    const jacks = sorted.map((p, idx) => ({
      partner: p,
      x: startX + idx * stepX,
      y: JACK_Y,
      leak: leakMap.get(p.id) ?? null,
      hasSelfRef: selfRefIds.has(p.id),
    }));
    const jackById = new Map(jacks.map((j) => [j.partner.id, j]));

    // Group brackets along top
    const groups: Array<{ kind: PartnerKind; x1: number; x2: number }> = [];
    for (const kind of PARTNER_KIND_ORDER) {
      const members = jacks.filter((j) => j.partner.kind === kind);
      if (members.length === 0) continue;
      groups.push({
        kind,
        x1: members[0].x - 18,
        x2: members[members.length - 1].x + 18,
      });
    }

    // Bucket orders into 12 hourly sockets from oldest to newest
    const times = orders.map((o) => new Date(o.placedAt).getTime());
    const minT = times.length ? Math.min(...times) : Date.now() - 12 * 3600_000;
    const maxT = times.length ? Math.max(...times) : Date.now();
    const span = Math.max(3600_000, maxT - minT);

    const bucketStep = usableW / (BUCKETS - 1);
    const sockets = Array.from({ length: BUCKETS }, (_, idx) => ({
      idx,
      x: startX + idx * bucketStep,
      y: SOCKET_Y,
      label: `${String(idx * 2).padStart(2, '0')}h`,
      orders: [] as OrderAttribution[],
      revenue: 0,
      commission: 0,
    }));

    const touchesByOrder = new Map<string, Touch[]>();
    for (const t of touches) {
      const list = touchesByOrder.get(t.orderRef) ?? [];
      list.push(t);
      touchesByOrder.set(t.orderRef, list);
    }

    // Aggregate cables: (partnerId, bucketIdx) -> totals + sample order
    const cableMap = new Map<
      string,
      {
        partnerId: string;
        bucketIdx: number;
        revenue: number;
        commission: number;
        count: number;
        contestedCount: number;
        sampleOrder: OrderAttribution;
      }
    >();

    // Track contested dangling loser cables (top 6 most recent contested orders)
    const danglingLosers: Array<{
      order: OrderAttribution;
      loserId: string;
      winnerId: string;
      bucketIdx: number;
      rule: OrderAttribution['rule'];
    }> = [];

    for (const o of orders) {
      const t = new Date(o.placedAt).getTime();
      const b = Math.min(BUCKETS - 1, Math.max(0, Math.floor(((t - minT) / span) * BUCKETS)));
      sockets[b].orders.push(o);
      sockets[b].revenue += o.revenue;
      sockets[b].commission += o.commission;

      if (!o.winnerPartnerId) continue;
      const key = `${o.winnerPartnerId}:${b}`;
      const existing = cableMap.get(key);
      const isContested = o.rule === 'late_touch_loss' || o.rule === 'coupon_override' || o.disputed;
      if (existing) {
        existing.revenue += o.revenue;
        existing.commission += o.commission;
        existing.count++;
        if (isContested) existing.contestedCount++;
      } else {
        cableMap.set(key, {
          partnerId: o.winnerPartnerId,
          bucketIdx: b,
          revenue: o.revenue,
          commission: o.commission,
          count: 1,
          contestedCount: isContested ? 1 : 0,
          sampleOrder: o,
        });
      }

      if (isContested && danglingLosers.length < 7) {
        const out = attributeOrder(o, touchesByOrder.get(o.orderRef) ?? [], partners);
        if (out.losers[0]) {
          danglingLosers.push({
            order: o,
            loserId: out.losers[0].partnerId,
            winnerId: o.winnerPartnerId,
            bucketIdx: b,
            rule: o.rule,
          });
        }
      }
    }

    const cables = [...cableMap.values()];
    const maxRev = Math.max(1, ...cables.map((c) => c.revenue));
    const maxComm = Math.max(1, ...cables.map((c) => c.commission));

    return { jacks, jackById, groups, sockets, cables, danglingLosers, maxRev, maxComm };
  }, [partners, orders, touches]);

  const kindColor = (kind: PartnerKind) => {
    switch (kind) {
      case 'influencer':
        return colors.accent[9];
      case 'affiliate':
        return colors.info;
      case 'email_partner':
        return colors.ok;
      case 'cashback':
        return colors.warn;
      case 'coupon_site':
        return colors.gray[9];
    }
  };

  const cableColor = (c: (typeof layout.cables)[number]) => {
    const jack = layout.jackById.get(c.partnerId);
    if (!jack) return colors.accent[9];
    switch (lens) {
      case 'revenue':
        return colors.accent[9];
      case 'commission':
        return c.commission > 45 ? colors.accent[9] : colors.info;
      case 'contested':
        return c.contestedCount > 0 ? colors.warn : colors.gray[7];
      case 'leak_ratio':
        if (jack.leak?.flaggedLeaked) return colors.bad;
        if (jack.leak && jack.leak.leakRatio > 0.35) return colors.warn;
        return colors.gray[7];
      case 'kind':
        return kindColor(jack.partner.kind);
    }
  };

  const cableWidth = (c: (typeof layout.cables)[number]) => {
    const ratio =
      lens === 'commission' ? c.commission / layout.maxComm : c.revenue / layout.maxRev;
    return 1.4 + ratio * 4.4;
  };

  return (
    <div
      data-testid="patch-bay-svg-wrap"
      className="flex h-full w-[calc(100%-var(--side-w,0px))] items-center justify-center p-2"
    >
      <svg
        data-testid="patch-bay-svg"
        role="img"
        aria-label="Studio patch bay attribution panel"
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="max-h-full w-full max-w-[980px] select-none"
      >
        {/* Warm studio felt & brass bezel panel */}
        <rect
          x={PANEL_X}
          y={PANEL_Y}
          width={PANEL_W}
          height={PANEL_H}
          rx={18}
          fill={dark ? '#1c1820' : '#f4efe9'}
          stroke={dark ? 'rgba(212,168,83,0.34)' : 'rgba(156,111,32,0.30)'}
          strokeWidth={2}
        />
        {/* Inner felt recess */}
        <rect
          x={PANEL_X + 12}
          y={PANEL_Y + 12}
          width={PANEL_W - 24}
          height={PANEL_H - 24}
          rx={12}
          fill={dark ? '#231e28' : '#ece4da'}
          stroke={dark ? 'rgba(255,245,235,0.06)' : 'rgba(60,40,20,0.08)'}
        />

        {/* Corner brass screws */}
        {[
          [PANEL_X + 24, PANEL_Y + 24],
          [PANEL_X + PANEL_W - 24, PANEL_Y + 24],
          [PANEL_X + 24, PANEL_Y + PANEL_H - 24],
          [PANEL_X + PANEL_W - 24, PANEL_Y + PANEL_H - 24],
        ].map(([sx, sy], i) => (
          <g key={i}>
            <circle cx={sx} cy={sy} r={4.5} fill={brass} opacity={0.7} />
            <line x1={sx - 2.5} y1={sy} x2={sx + 2.5} y2={sy} stroke={dark ? '#1c1820' : '#f4efe9'} strokeWidth={1} />
          </g>
        ))}

        {/* Partner kind group plates */}
        {layout.groups.map((g) => (
          <g key={g.kind}>
            <line
              x1={g.x1}
              y1={PANEL_Y + 42}
              x2={g.x2}
              y2={PANEL_Y + 42}
              stroke={brass}
              strokeWidth={1.2}
              opacity={0.55}
            />
            <text
              x={(g.x1 + g.x2) / 2}
              y={PANEL_Y + 36}
              textAnchor="middle"
              fontSize={9.5}
              fontWeight={600}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={colors.muted}
            >
              {PARTNER_KIND_LABELS[g.kind].toUpperCase()}
            </text>
          </g>
        ))}

        {/* Patch cables (cloth-sheen bezier curves from winning partner jack to hourly socket) */}
        {layout.cables.map((c) => {
          const jack = layout.jackById.get(c.partnerId);
          const sock = layout.sockets[c.bucketIdx];
          if (!jack || !sock) return null;

          const activeByPartner = !selectedPartnerId || selectedPartnerId === c.partnerId;
          const activeByHighlight =
            !highlightPartnerIds || highlightPartnerIds.size === 0 || highlightPartnerIds.has(c.partnerId);
          const activeByRole =
            viewRole === 'finance' || c.contestedCount > 0 || jack.leak?.flaggedLeaked || selectedPartnerId === c.partnerId;
          const dimmed = !activeByPartner || !activeByHighlight || (!activeByRole && lens === 'contested');

          const sag = 85 + Math.abs(jack.x - sock.x) * 0.16;
          const d = `M ${jack.x} ${jack.y + 10} C ${jack.x} ${jack.y + sag}, ${sock.x} ${sock.y - sag}, ${sock.x} ${sock.y - 10}`;
          const stroke = cableColor(c);
          const sw = cableWidth(c);
          const isSelected = selectedOrderId === c.sampleOrder.id || selectedPartnerId === c.partnerId;

          return (
            <g
              key={`${c.partnerId}-${c.bucketIdx}`}
              className="cursor-pointer"
              onClick={() => {
                onSelectPartner(c.partnerId);
                onSelectOrder(c.sampleOrder.id);
              }}
            >
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={sw}
                strokeLinecap="round"
                opacity={dimmed ? 0.12 : isSelected ? 0.96 : 0.62}
              />
              {/* Subtle cloth-sheen highlight thread */}
              {!dimmed && (
                <path
                  d={d}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={Math.max(0.6, sw * 0.28)}
                  strokeDasharray="3 5"
                  opacity={0.7}
                />
              )}
            </g>
          );
        })}

        {/* Contested orders: dangling unplugged loser cables with rule tags */}
        {layout.danglingLosers.map((dl, idx) => {
          const loserJack = layout.jackById.get(dl.loserId);
          if (!loserJack) return null;
          const show =
            lens === 'contested' ||
            selectedPartnerId === dl.loserId ||
            selectedPartnerId === dl.winnerId ||
            idx < 2;
          if (!show) return null;
          const endX = loserJack.x + (idx % 2 === 0 ? 18 : -18);
          const endY = JACK_Y + 115 + (idx % 3) * 26;
          const d = `M ${loserJack.x} ${loserJack.y + 10} Q ${loserJack.x} ${endY - 25}, ${endX} ${endY}`;
          return (
            <g
              key={`dangle-${dl.order.id}`}
              className="cursor-pointer"
              onClick={() => onSelectOrder(dl.order.id)}
            >
              <path
                d={d}
                fill="none"
                stroke={colors.warn}
                strokeWidth={2}
                strokeDasharray="4 3"
                opacity={0.9}
              />
              {/* Unplugged brass plug tip */}
              <rect x={endX - 3} y={endY} width={6} height={11} rx={2} fill={brassBright} />
              {/* Rule tag */}
              <rect
                x={endX - 42}
                y={endY + 13}
                width={84}
                height={16}
                rx={4}
                fill={dark ? '#2d2318' : '#fef6e4'}
                stroke={colors.warn}
                strokeWidth={1}
              />
              <text
                x={endX}
                y={endY + 24}
                textAnchor="middle"
                fontSize={8.5}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={colors.warn}
              >
                {dl.rule === 'late_touch_loss' ? 'LATE TOUCH' : 'OVERRIDDEN'}
              </text>
            </g>
          );
        })}

        {/* Top rail: 14 partner brass jacks + self-referral loops + leaked-code red tags */}
        {layout.jacks.map((j) => {
          const isSelected = selectedPartnerId === j.partner.id;
          const shortName =
            j.partner.name.length > 11 ? `${j.partner.name.slice(0, 10)}…` : j.partner.name;
          return (
            <g
              key={j.partner.id}
              data-testid={`jack-${j.partner.name}`}
              className="cursor-pointer"
              onClick={() => onSelectPartner(isSelected ? null : j.partner.id)}
            >
              {/* Self-referral loop back into its own jack */}
              {j.hasSelfRef && (
                <path
                  d={`M ${j.x - 5} ${j.y + 8} C ${j.x - 24} ${j.y + 42}, ${j.x + 24} ${j.y + 42}, ${j.x + 5} ${j.y + 8}`}
                  fill="none"
                  stroke={colors.bad}
                  strokeWidth={2.2}
                />
              )}

              {/* Leaked coupon code red tag */}
              {j.leak?.flaggedLeaked && (
                <g>
                  <rect
                    x={j.x - 28}
                    y={j.y - 42}
                    width={56}
                    height={15}
                    rx={4}
                    fill={colors.bad}
                  />
                  <text
                    x={j.x}
                    y={j.y - 31.5}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight={700}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill="#fff"
                  >
                    LEAK {Math.round(j.leak.leakRatio * 100)}%
                  </text>
                </g>
              )}

              {/* Brass jack socket */}
              <circle
                cx={j.x}
                cy={j.y}
                r={isSelected ? 12 : 9.5}
                fill={dark ? '#2b2319' : '#e6d6bc'}
                stroke={isSelected ? colors.accent[9] : brassBright}
                strokeWidth={isSelected ? 2.5 : 1.8}
              />
              <circle cx={j.x} cy={j.y} r={4.2} fill={dark ? '#100d13' : '#3a2d20'} />

              {/* Partner label */}
              <text
                x={j.x}
                y={j.y - 14}
                textAnchor="middle"
                fontSize={9}
                fontWeight={isSelected ? 700 : 500}
                fill={isSelected ? colors.accent[11] : colors.text}
              >
                {shortName}
              </text>
            </g>
          );
        })}

        {/* Bottom rail: 12 hourly order sockets */}
        {layout.sockets.map((s) => (
          <g
            key={s.idx}
            className="cursor-pointer"
            onClick={() => {
              if (s.orders[0]) onSelectOrder(s.orders[0].id);
            }}
          >
            <circle
              cx={s.x}
              cy={s.y}
              r={8.5}
              fill={dark ? '#2b2319' : '#e6d6bc'}
              stroke={brass}
              strokeWidth={1.6}
            />
            <circle cx={s.x} cy={s.y} r={3.8} fill={dark ? '#100d13' : '#3a2d20'} />
            <text
              x={s.x}
              y={s.y + 20}
              textAnchor="middle"
              fontSize={9.5}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={colors.muted}
            >
              {s.label}
            </text>
            <text
              x={s.x}
              y={s.y + 32}
              textAnchor="middle"
              fontSize={8.5}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={colors.text}
            >
              {s.orders.length} ord
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
