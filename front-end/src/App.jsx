import { BrowserRouter, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { BarChart3, ListChecks, Waves, Wind } from 'lucide-react';
import SessionPage from './pages/SessionPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import ConditionsPage from './pages/ConditionsPage.jsx';
import StatsPage from './pages/StatsPage.jsx';
import { SurfriderLayout } from './components/surfrider/Parts.jsx';
import DashboardPage from './pages/surfrider/DashboardPage.jsx';
import VerificationPage from './pages/surfrider/VerificationPage.jsx';
import AnomalyPage from './pages/surfrider/AnomalyPage.jsx';
import { useOutbox } from './lib/outbox.js';
import { useStored } from './lib/storage.js';

function Layout() {
  const pending = useOutbox().length;
  const [live] = useStored('live');
  return (
    <div className="shell">
      <a className="skip" href="#main">Aller au contenu</a>
      <main id="main" className="shell__main">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/conditions" className="tabbar__item">
          <Wind size={22} aria-hidden="true" />
          <span>Conditions</span>
        </NavLink>
        <NavLink to="/" end className="tabbar__item">
          <Waves size={22} aria-hidden="true" />
          <span>{live ? 'À l’eau' : 'Session'}</span>
          {live && <span className="tabbar__dot" aria-label="(chrono en cours)" />}
        </NavLink>
        <NavLink to="/sessions" className="tabbar__item">
          <ListChecks size={22} aria-hidden="true" />
          <span>Mes sessions</span>
          {pending > 0 && <span className="tabbar__badge" aria-label={`${pending} en attente`}>{pending}</span>}
        </NavLink>
        <NavLink to="/stats" className="tabbar__item">
          <BarChart3 size={22} aria-hidden="true" />
          <span>Mes stats</span>
        </NavLink>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="surfrider" element={<SurfriderLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="verification" element={<VerificationPage />} />
          <Route path="anomalies/:anomalyId" element={<AnomalyPage />} />
        </Route>
        <Route element={<Layout />}>
          <Route index element={<SessionPage />} />
          <Route path="conditions" element={<ConditionsPage />} />
          <Route path="sessions" element={<HistoryPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="*" element={<SessionPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
