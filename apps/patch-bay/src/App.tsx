import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@x10/shared/runtime';

import { AboutPage } from './pages/AboutPage';
import { CableTracePage } from './pages/CableTracePage';
import { CodeCheckPage } from './pages/CodeCheckPage';
import { CrossedLinesPage } from './pages/CrossedLinesPage';
import { HomePage } from './pages/HomePage';
import { JackFieldPage } from './pages/JackFieldPage';
import { PayRunPage } from './pages/PayRunPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<AppShell immersive><HomePage /></AppShell>} />
      <Route path="/jacks" element={<AppShell><JackFieldPage /></AppShell>} />
      <Route path="/trace" element={<AppShell><CableTracePage /></AppShell>} />
      <Route path="/trace/:orderId" element={<AppShell><CableTracePage /></AppShell>} />
      <Route path="/disputes" element={<AppShell><CrossedLinesPage /></AppShell>} />
      <Route path="/pay-run" element={<AppShell><PayRunPage /></AppShell>} />
      <Route path="/codes" element={<AppShell><CodeCheckPage /></AppShell>} />
      <Route path="/about" element={<AppShell><AboutPage /></AppShell>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
