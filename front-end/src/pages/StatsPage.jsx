import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAsync } from '../lib/useAsync.js';
import { useStored } from '../lib/storage.js';
import { duration, longDate } from '../lib/format.js';
import { CountBars } from '../components/surfrider/Parts.jsx';

const SHORT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const short = (iso) => SHORT.format(new Date(`${iso}T12:00:00`));
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** Twelve weeks of time in the water, one bar per week (Monday to Sunday). */
function WeeksChart({ weeks }) {
  const [active, setActive] = useState(weeks.length - 1);
  const max = Math.max(60, ...weeks.map((w) => w.minutes));
  const w = weeks[active];
  return (
    <div className="weeks">
      <p className="weeks__readout" aria-live="polite">
        <strong>{active === weeks.length - 1 ? 'Cette semaine' : `Semaine du ${short(w.start)}`}</strong>{' '}
        {w.sessions ? `${duration(w.minutes)}, ${plural(w.sessions, 'session')}` : 'pas de session'}
      </p>
      <div className="weeks__bars" role="group" aria-label="Temps dans l’eau par semaine, 12 dernières semaines">
        {weeks.map((x, i) => (
          <button
            type="button"
            key={x.start}
            className={`weeks__bar${i === active ? ' is-active' : ''}${i === weeks.length - 1 ? ' is-current' : ''}`}
            aria-pressed={i === active}
            aria-label={`Semaine du ${short(x.start)} : ${x.sessions ? duration(x.minutes) : 'pas de session'}`}
            onClick={() => setActive(i)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
          >
            <span className="weeks__fill" style={{ height: x.minutes ? `${Math.max(6, (x.minutes / max) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="weeks__axis" aria-hidden="true">
        <span>{short(weeks[0].start)}</span>
        <span>cette semaine</span>
      </div>
    </div>
  );
}

function Record({ label, rec, format }) {
  return (
    <div className="record">
      <dt>{label}</dt>
      {rec ? (
        <dd>
          <strong>{format(rec.value)}</strong>
          <span>{longDate(rec.date)}, {rec.spot}</span>
        </dd>
      ) : (
        <dd><span>Pas encore de mesure</span></dd>
      )}
    </div>
  );
}

const CHECK_TEXT = {
  excluded: 'reçue deux fois : comptée une seule fois',
  adjusted: 'durée inhabituelle (chrono pas arrêté ?)',
};

export default function StatsPage() {
  const [profile] = useStored('profile');
  const waterman = profile?.waterman;
  const { data: st, error, loading, reload } = useAsync(
    () => (waterman ? api.myStats(waterman) : Promise.resolve(null)),
    [waterman],
  );

  if (!waterman) return <div className="page"><p className="lede">Commencez par l’onglet Session.</p></div>;
  if (!st) {
    return (
      <div className="page">
        <h1 className="display">Mes stats</h1>
        {loading && <p className="note"><Loader2 className="spin" size={16} aria-hidden="true" /> Chargement…</p>}
        {error && (
          <p className="note note--warn" role="alert">
            {error.message} <button type="button" className="link link--button" onClick={reload}>Réessayer</button>
          </p>
        )}
      </div>
    );
  }

  if (!st.totals.sessions) {
    return (
      <div className="page">
        <h1 className="display">Mes stats</h1>
        <p className="lede">Vos chiffres apparaîtront après votre première session envoyée.</p>
        <Link className="btn btn--primary" to="/">Démarrer une session</Link>
      </div>
    );
  }

  const { streak, thisMonth, lastMonth, totals, records, contribution } = st;
  const monthDelta = thisMonth.minutes - lastMonth.minutes;

  return (
    <div className="page stats">
      <header className="greeting">
        <h1 className="display">Mes stats</h1>
        <p className="lede">Depuis le {longDate(totals.since)}, sous le pseudo {st.waterman}.</p>
      </header>

      <section className="streak" aria-labelledby="streak-title">
        <h2 id="streak-title" className="streak__value">
          {streak.weeks ? plural(streak.weeks, 'semaine') : 'Pas de série'} <span>{streak.weeks ? 'd’affilée à l’eau' : 'en cours'}</span>
        </h2>
        <p className="streak__hint">
          {streak.activeThisWeek
            ? 'Cette semaine est dans la série.'
            : streak.weeks
              ? 'Une session d’ici dimanche pour prolonger la série.'
              : 'Une session cette semaine pour en démarrer une.'}
          {streak.best > streak.weeks && ` Record : ${plural(streak.best, 'semaine')}.`}
        </p>
        <WeeksChart weeks={st.weeks} />
      </section>

      <dl className="totals">
        <div><dt>Dans l’eau</dt><dd>{duration(totals.minutes)}</dd></div>
        <div><dt>Sessions</dt><dd>{totals.sessions}</dd></div>
        <div><dt>Durée moyenne</dt><dd>{duration(totals.averageMinutes)}</dd></div>
      </dl>

      <section className="section" aria-labelledby="month-title">
        <h2 className="section__title" id="month-title">Ce mois-ci</h2>
        <p className="month">
          {thisMonth.sessions
            ? <><strong>{duration(thisMonth.minutes)}</strong> en {thisMonth.label}, {plural(thisMonth.sessions, 'session')}.</>
            : <>Pas encore de session en {thisMonth.label}.</>}{' '}
          {lastMonth.sessions > 0 && (
            <span className="month__vs">
              {lastMonth.label.charAt(0).toUpperCase() + lastMonth.label.slice(1)} : {duration(lastMonth.minutes)}.
              {monthDelta >= 0 ? ' Déjà dépassé.' : thisMonth.minutes > 0 ? ` Encore ${duration(-monthDelta)} pour l’égaler.` : ''}
            </span>
          )}
        </p>
      </section>

      <section className="section" aria-labelledby="records-title">
        <h2 className="section__title" id="records-title">Records</h2>
        <dl className="records">
          <Record label="Plus longue session" rec={records.longest} format={duration} />
          <Record label="Plus grosses vagues" rec={records.biggestWaves} format={(v) => `${v.toLocaleString('fr-FR')} m`} />
          <Record label="Eau la plus froide" rec={records.coldestWater} format={(v) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} °C`} />
        </dl>
      </section>

      <section className="section" aria-labelledby="waves-title">
        <h2 className="section__title" id="waves-title">Hauteur des vagues surfées</h2>
        <p className="section__hint">Relevée automatiquement au début de chaque session (Open-Meteo).</p>
        <CountBars items={st.waves.map((w) => ({ code: w.label, label: w.label, count: w.sessions })).filter((w) => w.count)} empty="Pas de mesure de vagues." />
      </section>

      {st.spots.length > 1 && (
        <section className="section" aria-labelledby="spots-title">
          <h2 className="section__title" id="spots-title">Mes spots</h2>
          <CountBars items={st.spots.map((s) => ({ code: s.id, label: s.label, count: s.sessions }))} />
        </section>
      )}

      <section className="give" aria-labelledby="give-title">
        <h2 className="section__title" id="give-title">Ce que vos sessions apportent à Surfrider</h2>
        <ul className="give__list">
          <li><strong>{plural(contribution.forms, 'fiche')}</strong> remplie{contribution.forms > 1 ? 's' : ''}, sans papier.</li>
          {contribution.offSeason > 0 && (
            <li>
              <strong>{plural(contribution.offSeason, 'session')}</strong> hors saison de baignade, quand aucune analyse officielle n’est
              faite sur votre spot.
            </li>
          )}
          {contribution.pollutionReports > 0 && <li><strong>{plural(contribution.pollutionReports, 'signalement')}</strong> de pollution.</li>}
          {contribution.healthAnswered > 0 && <li><strong>{plural(contribution.healthAnswered, 'suivi')} santé</strong>, comptés anonymement.</li>}
        </ul>
        <Link className="link" to="/surfrider">Voir le tableau de bord Surfrider</Link>
      </section>

      {st.corrections.length > 0 && (
        <section className="section" aria-labelledby="checks-title">
          <h2 className="section__title" id="checks-title">Sessions vérifiées par Surfrider</h2>
          <p className="section__hint">Vos stats suivent les mêmes corrections que les chiffres de Surfrider.</p>
          <ul className="checks">
            {st.corrections.map((c) => (
              <li key={c.sessionId}>
                <strong>{longDate(c.date)}</strong>, {CHECK_TEXT[c.kind]}.{' '}
                {c.status === 'ACCEPTED'
                  ? (c.kind === 'excluded' ? 'Corrigé.' : `Corrigé : ${duration(c.minutes)} retenues.`)
                  : 'En cours de vérification : comptée telle quelle pour l’instant, mais pas dans les records.'}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
