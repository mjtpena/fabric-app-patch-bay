/**
 * App configuration (JSX-free for tools/seed-fabric.mjs).
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  {
    sub: 'demo-finance-claire',
    name: 'Claire Bennett',
    email: 'claire@meridian-goods.example',
    isAdmin: true,
    role: 'Finance approver',
  },
  {
    sub: 'demo-pm-marcus',
    name: 'Marcus Chen',
    email: 'marcus@meridian-goods.example',
    isAdmin: false,
    role: 'Partner manager',
  },
  {
    sub: 'demo-pm-elena',
    name: 'Elena Morales',
    email: 'elena@meridian-goods.example',
    isAdmin: false,
    role: 'Partner manager',
  },
  {
    sub: 'demo-viewer-toby',
    name: 'Toby Wright',
    email: 'toby@meridian-goods.example',
    isAdmin: false,
    role: 'Viewer',
  },
];

export const config: AppConfig<Schema> = {
  appId: 'patch-bay',
  title: 'Patch Bay',
  tagline: 'Affiliate attribution, margin-capped commissions, and coupon leakage watch',
  accent: 'magenta',
  // Custom 24x24 studio patch bay glyph: top/bottom jacks with hanging bezier patch cord
  logoPaths: [
    'M6 6a2 2 0 1 0 0.001 0',
    'M18 6a2 2 0 1 0 0.001 0',
    'M6 18a2 2 0 1 0 0.001 0',
    'M18 18a2 2 0 1 0 0.001 0',
    'M6 8c0 5 12 5 12 8',
    'M18 8c0 3-4 4-6 4',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'Patch bay', end: true },
    { to: '/jacks', label: 'Jack field' },
    { to: '/trace', label: 'Cable trace' },
    { to: '/disputes', label: 'Crossed lines' },
    { to: '/pay-run', label: 'Pay run' },
    { to: '/codes', label: 'Code check' },
    { to: '/about', label: 'About' },
  ],
};
