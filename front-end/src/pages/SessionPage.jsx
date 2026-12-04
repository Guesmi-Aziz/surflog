import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CloudOff, MapPin, PenLine, X } from 'lucide-react';
import { useStored } from '../lib/storage.js';
import { useReference } from '../lib/reference.js';
import { newClientId } from '../lib/outbox.js';
import { chrono, duration, hour, localDate, localTime, longDate } from '../lib/format.js';
import { Buoy } from '../components/Buoy.jsx';
import { Chips, Section } from '../components/Controls.jsx';
import { Quality, SpotPicker } from '../components/SpotPicker.jsx';
import { SessionForm } from './SessionForm.jsx';
import { SurfriderCard } from '../components/SurfriderCard.jsx';

function Onboarding({ onDone }) {
  const [name, setName] = useState('');
  return (
    <form className="onboarding" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone(name.trim()); }}>
      <h1 className="display">Chaque session compte</h1>
      <p className="lede">
        Lancez le chrono en entrant dans l’eau, arrêtez-le en sortant, notez ce que vous avez vu.
        Surfrider utilise ces données pour demander une surveillance de l’eau toute l’année, pas seulement l’été.
      </p>
      <label className="field">
        <span className="field__label">Votre pseudo</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" placeholder="ex. lou.biarritz" required />
        <span className="field__help">Pas de nom réel : vos sessions sont publiées sous ce pseudo.</span>
      </label>
      <button type="submit" className="btn btn--primary btn--block" disabled={!name.trim()}>Commencer</button>
      <Link className="link onboarding__more" to="/surfrider">Voir d’abord ce que Surfrider fait des données</Link>
    </form>
  );
}

function Done({ result, onNext }) {
  const { session, status, draft } = result;
  const minutes = session?.durationMinutes;
  return (
    <div className="done">
      {status === 'sent' ? (
        <>
          <CheckCircle2 size={40} className="done__icon done__icon--ok" aria-hidden="true" />
          <h1 className="display">Session envoyée</h1>
          <p className="lede">
            {duration(minutes)} à {session.spot.label}. Merci : c’est une donnée de plus pour Surfrider.
          </p>
        </>
      ) : (
        <>
          <CloudOff size={40} className="done__icon" aria-hidden="true" />
          <h1 className="display">Gardée sur le téléphone</h1>
          <p className="lede">
            Pas de réseau pour le moment. La session de {hour(draft.startTime)} à {draft.spot.label} partira
            toute seule dès que la connexion reviendra.
          </p>
        </>
      )}
      <p className="note">
        Otite, gastro ou irritation dans les jours qui viennent ? Signalez-le depuis{' '}
        <Link className="link" to="/sessions">Mes sessions</Link>.
      </p>
      <button type="button" className="btn btn--primary btn--block" onClick={onNext}>Nouvelle session</button>
    </div>
  );
}

export default function SessionPage() {
  const reference = useReference();
  const [profile, setProfile] = useStored('profile');
  const [spot, setSpot] = useStored('spot');
  const [activity, setActivity] = useStored('activity', 'surf');
  const [live, setLive] = useStored('live');
  const [draft, setDraft] = useStored('draft');
  const [result, setResult] = useState(null);
  const [picking, setPicking] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // The chrono is computed from startedAt: it only needs redrawing while it can
  // be seen. Screen off or app in the background (phone in the bag during the
  // session): no tick, no re-render; it catches up when the screen comes back.
  useEffect(() => {
    if (!live) return undefined;
    let id = null;
    const tick = () => setNow(Date.now());
    const stop = () => { clearInterval(id); id = null; };
    const start = () => { if (id === null && !document.hidden) { tick(); id = setInterval(tick, 1000); } };
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [live]);

  if (!profile) return <div className="page"><Onboarding onDone={(waterman) => setProfile({ waterman })} /></div>;
  if (result) return <div className="page"><Done result={result} onNext={() => setResult(null)} /></div>;
  if (draft) {
    return (
      <div className="page">
        <SessionForm
          draft={draft}
          waterman={profile.waterman}
          reference={reference}
          onChange={setDraft}
          onDiscard={() => setDraft(null)}
          onSent={(r) => { setDraft(null); setResult(r); }}
        />
      </div>
    );
  }

  const start = () => {
    setNow(Date.now());
    setLive({ startedAt: new Date().toISOString(), spot, activity });
  };
  const stop = () => {
    const started = new Date(live.startedAt);
    const ended = new Date();
    // A session ends the same day. A timer still running the next day was
    // forgotten: its end time would be wrong, so the surfer is asked for it.
    const sameDay = localDate(ended) === localDate(started);
    setDraft({
      clientId: newClientId(),
      spot: live.spot,
      activity: live.activity,
      date: localDate(started),
      startTime: localTime(started),
      endTime: sameDay ? localTime(ended) : '',
      timer: sameDay,
      ...(!sameDay && { forgottenTimer: true }),
    });
    setLive(null);
  };
  const manual = () => setDraft({
    clientId: newClientId(), spot, activity, date: localDate(new Date()), startTime: '', endTime: '', timer: false,
  });

  if (live) {
    const started = new Date(live.startedAt);
    return (
      <div className="page page--water">
        <p className="water__where"><MapPin size={16} aria-hidden="true" /> {live.spot.label}, {live.spot.commune}</p>
        <Buoy running onClick={stop} label="Sortir de l’eau" sub={`À l’eau depuis ${hour(localTime(started))}`}>
          <span className="buoy__time">{chrono(now - started.getTime())}</span>
        </Buoy>
        <p className="water__help">Le chrono continue même si l’écran se verrouille.</p>
        {confirmCancel ? (
          <div className="confirm confirm--water">
            <span>Arrêter le chrono sans enregistrer la session ?</span>
            <button type="button" className="btn btn--small btn--danger" onClick={() => { setConfirmCancel(false); setLive(null); }}>Oui, annuler</button>
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setConfirmCancel(false)}>Non, continuer</button>
          </div>
        ) : (
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmCancel(true)}>
            <X size={18} aria-hidden="true" /> Annuler sans enregistrer
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <header className="greeting">
        <h1 className="display">Prêt·e, {profile.waterman} ?</h1>
        <p className="lede">{longDate(localDate(new Date()))}</p>
        <a className="link greeting__more" href="#sr-card-title">À quoi servent vos sessions ?</a>
      </header>

      <Section title="Spot">
        {spot && !picking ? (
          <div className="current-spot">
            <MapPin size={20} aria-hidden="true" />
            <div className="current-spot__text">
              <strong>{spot.label}</strong>
              <span>{spot.commune}</span>
            </div>
            <Quality spot={spot} />
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setPicking(true)}>Changer</button>
          </div>
        ) : (
          <SpotPicker onPick={(s) => { setSpot(s); setPicking(false); }} onCancel={spot ? () => setPicking(false) : null} />
        )}
      </Section>

      <Section title="Activité">
        <Chips legend="Activité" multiple={false} options={reference?.activities} value={activity} onChange={(a) => a && setActivity(a)} />
      </Section>

      <div className="launch">
        <Buoy onClick={start} disabled={!spot || picking} label="À l’eau" sub={spot ? 'Lance le chrono' : 'Choisissez d’abord un spot'} />
      </div>

      <button type="button" className="btn btn--ghost btn--block" onClick={manual} disabled={!spot}>
        <PenLine size={18} aria-hidden="true" /> Saisir une session déjà faite
      </button>

      <SurfriderCard />
    </div>
  );
}
