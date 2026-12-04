import { BrowserRouter, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { ListChecks, Waves, Wind } from 'lucide-react';
import SessionPage from './pages/SessionPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import ConditionsPage from './pages/ConditionsPage.jsx';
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
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<SessionPage />} />
          <Route path="conditions" element={<ConditionsPage />} />
          <Route path="sessions" element={<HistoryPage />} />
          <Route path="*" element={<SessionPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
