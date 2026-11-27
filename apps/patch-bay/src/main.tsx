import {
  Activity,
  BookOpen,
  Cable,
  CreditCard,
  Radio,
  ShieldAlert,
  Split,
} from 'lucide-react';

import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const ICONS = [
  <Cable key="bay" size={16} />,
  <Radio key="jacks" size={16} />,
  <Activity key="trace" size={16} />,
  <Split key="disputes" size={16} />,
  <CreditCard key="pay" size={16} />,
  <ShieldAlert key="codes" size={16} />,
  <BookOpen key="about" size={16} />,
];

const nav = config.nav.map((item, idx) => ({ ...item, icon: ICONS[idx] }));

mountApp({ ...config, nav }, <App />);
