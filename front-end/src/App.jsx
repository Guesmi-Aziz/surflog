import { lazy, Suspense } from 'react';
import { BrowserRouter, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { BarChart3, ListChecks, Waves, Wind } from 'lucide-react';
import SessionPage from './pages/SessionPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import ConditionsPage from './pages/ConditionsPage.jsx';
import StatsPage from './pages/StatsPage.jsx';
import { SurfriderLayout } from './components/surfrider/Parts.jsx';
import { useOutbox } from './lib/outbox.js';
import { useStored } from './lib/storage.js';

// The Surfrider space is for analysts on a computer: surfers never download it.
// If the page can't be loaded (offline, or a new version was deployed), say so
// instead of letting the failed import blank the whole app.
const page = (load) => lazy(() => load().catch(() => ({
  default: () => (
    <p className="note note--bad" role="alert">
      Pas de connexion : l’espace Surfrider n’a pas pu être chargé. Rechargez la page une fois en ligne.
    </p>
  ),
})));
const DashboardPage = page(() => import('./pages/surfrider/DashboardPage.jsx'));
const VerificationPage = page(() => import('./pages/surfrider/VerificationPage.jsx'));
const AnomalyPage = page(() => import('./pages/surfrider/AnomalyPage.jsx'));

const Lazy = ({ children }) => <Suspense fallback={<p className="note">Chargement…</p>}>{children}</Suspense>;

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
          <Route index element={<Lazy><DashboardPage /></Lazy>} />
          <Route path="verification" element={<Lazy><VerificationPage /></Lazy>} />
          <Route path="anomalies/:anomalyId" element={<Lazy><AnomalyPage /></Lazy>} />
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
