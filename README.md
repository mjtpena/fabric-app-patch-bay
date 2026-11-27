# Patch Bay

Attribute every Cyber Monday order by a documented anti-poaching rule, show which partner lost and why, pay marginal tiered commission capped at 40% of order margin with a 30-day return hold, and monitor every influencer code for leakage.

![Screenshot](apps/patch-bay/docs/screenshot.png)


## This repository

```text
apps/patch-bay/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem & governance

On Cyber Monday, a single order is frequently claimed by a content affiliate, a cashback browser extension, and a coupon aggregator. Naive last-click rewards late checkout poachers, partners self-refer on personal purchases, exclusive influencer codes leak onto public coupon sites by lunchtime, and commissions are paid before holiday returns clear. Patch Bay enforces transparent attribution and payout rules aligned with IAB/PMA affiliate attribution guidelines.

## What it looks like

The home centrepiece is a warm brass-and-felt **studio patch bay** rendered in SVG. Along the top rail, 14 partners sit as brass jacks grouped by kind (Influencer, Affiliate, Email, Cashback, Coupon site); along the bottom rail, 12 hourly sockets collect the day's 160 orders. Cloth-sheen Bezier patch cables connect winning partners to buckets sized by revenue or commission, contested losers hang unplugged with their rule tag, self-referrals loop back into their own jack, and leaked codes carry a red tag.

- **Lenses (1–5):** Revenue, Commission, Contested, Leak ratio, Partner kind.
- **View as (V):** Finance or Partner manager.
- **Tools:** Patch bay (live panel), Jack field (partner register), Cable trace (touch timeline & what-if replay), Crossed lines (disputes), Pay run (30-day hold approval & return reversals), Code check (leakage watch & code rotation), About.
- **Fallbacks:** Accessible Orders list (`L`), native SVG (`?nowebgl` & reduced-motion ready).

## Prerequisites

- Microsoft Fabric Apps workload enabled on a Fabric capacity workspace
- Workspace Edit permission
- Node.js 20+ (24 recommended)

## Run locally

From the repository root:

```bash
npm install
npm run dev -w @x10/patch-bay        # demo mode (port 5236) with deterministic seed & persona switcher
npm run dev:fabric -w @x10/patch-bay # live Fabric Rayfin local dev
```

## Deploy

From `apps/patch-bay`:

```bash
npx rayfin up --workspace-id <workspace-id>
```

## Seed

```bash
npm run seed:fabric -w @x10/patch-bay -- --admin-email you@org.com
```

Grant the Finance approver role by setting `isAdmin = true` on the approver's `Person` record.

## How it works

### Entities

| Entity | Purpose | Row security |
| --- | --- | --- |
| `Partner` | Affiliate/influencer/coupon/cashback jack, tier, coupon code, email hash | Authenticated read; create/update/delete `claims.sub.eq(item.ownerSub)` |
| `Touch` | Click or coupon event on an order | Authenticated read & create (append-only) |
| `OrderAttribution` | Attributed winner, rule, commission, 30d hold, dispute | Authenticated read & create; Finance dispute/pay-run/reversal enforced in domain |

### Rules (`src/domain/config.ts` & `src/domain/rules.ts`)

1. **Anti-poaching attribution:** Touches within `7 days` of `placedAt` compete. Coupon-site or cashback touches after `cartAt` lose to an earlier pre-cart content click (`late_touch_loss`), preserving losing touches and reasons.
2. **Marginal commission & margin cap:** Marginal tiers above `$20,000` (Silver `+2%`) and `$50,000` (Gold `+4%`) apply only to the slice above each threshold — never a cliff — and total commission is capped at `40%` of order margin.
3. **Self-referral:** `buyerEmailHash === winner.emailHash` yields commission `$0.00`, rule `self_referral`, and flags the partner.
4. **Return-window hold:** Commissions stay `pending` until `placedAt + 30 days`. Returns reverse commission pro rata to the refunded share.
5. **Coupon leakage:** Codes with `> 50%` of redemptions preceded by a different partner's touch across at least `25` uses are flagged leaked for rotation.

## Known limits

- Finance approver checks on `OrderAttribution` disputes, pay-run approvals, and return reversals are enforced in `src/domain/store.ts`; in production, move payout mutations behind server-side Rayfin Functions (UDFs).

## Later

- Automated webhook ingestion from e-commerce checkout and returns systems.
- CSV export for Finance ERP payout batches.

## Gallery

**Title:** `12 Days of Fabric Apps: Day 1.4 – Patch Bay`

**Blurb:** Built for AI at Work, Patch Bay turns Cyber Monday affiliate attribution into a warm brass-and-felt studio patch panel. Every partner is a jack patched by cloth-sheen cables into hourly order sockets, contested coupon poachers hang unplugged with their anti-poaching rule tag, self-referrals loop back into their own jack with zeroed commission, and leaked influencer codes carry a red rotation tag. Marginal tiers never cliff, commissions cap at 40% of order margin, and Finance approves pay runs only after the 30-day return window clears.

**Tags:** `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
