import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudOff, HeartPulse, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStored } from '../lib/storage.js';
import { useReference, labelOf } from '../lib/reference.js';
import { discardQueued, flushOutbox, useOutbox } from '../lib/outbox.js';
import { duration, hour, longDate, minutesBetween } from '../lib/format.js';
import { Chips } from '../components/Controls.jsx';

/** Symptoms after a session: health data, so explicit consent first. */
function HealthForm({ session, waterman, reference, onSaved, onCancel }) {
  const [symptoms, setSymptoms] = useState([]);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const save = async (list) => {
    setSaving(true);
    setError(null);
    try {
      const { session: updated } = await api.reportHealth(session.id, { waterman, symptoms: list, healthConsent: true });
      onSaved(updated);
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <div className="health">
      <p className="health__q">Avez-vous eu un de ces symptômes après cette session ?</p>
      <Chips legend="Symptômes" tone="alert" options={reference?.symptoms} value={symptoms} onChange={setSymptoms} />
      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          J’accepte que ces informations de santé soient transmises à Surfrider sous mon pseudo. Elles ne
          sont jamais affichées publiquement, seulement comptées dans des statistiques.
        </span>
      </label>
      {error && <p className="note note--bad" role="alert">{error}</p>}
      <div className="health__actions">
        <button type="button" className="btn btn--primary btn--small" disabled={!consent || saving || !symptoms.length} onClick={() => save(symptoms)}>
          {saving && <Loader2 className="spin" size={16} aria-hidden="true" />} Envoyer
        </button>
        <button type="button" className="btn btn--ghost btn--small" disabled={!consent || saving} onClick={() => save([])}>
          Aucun symptôme
        </button>
        <button type="button" className="btn btn--ghost btn--small" onClick={onCancel}>Plus tard</button>
      </div>
    </div>
  );
}

function SessionRow({ s, reference, children }) {
  const signals = (s.pollution?.length ?? 0) + (s.wasteLevel === 'beaucoup' ? 1 : 0);
  return (
    <li className="log">
      <div className="log__when">
        <span className="log__date">{longDate(s.date)}</span>
        <span className="log__hours">{hour(s.startTime)}–{hour(s.endTime)}</span>
      </div>
      <div className="log__main">
        <strong>{s.spot.label}</strong>
        <span className="log__meta">
          {s.spot.commune}, {labelOf(reference?.activities, s.activity).toLowerCase()}
          {s.conditions?.waveHeight != null && `, vagues ${s.conditions.waveHeight.toLocaleString('fr-FR')} m`}
          {s.conditions?.waterTemperature != null && `, eau ${Math.round(s.conditions.waterTemperature)} °C`}
        </span>
        {signals > 0 && <span className="log__alert">{signals > 1 ? `${signals} signes de pollution` : '1 signe de pollution'}</span>}
      </div>
      <span className="log__duration">{duration(s.durationMinutes ?? minutesBetween(s.startTime, s.endTime))}</span>
      {children}
    </li>
  );
}

export default function HistoryPage() {
  const reference = useReference();
  const [profile] = useStored('profile');
  const outbox = useOutbox();
  const [state, setState] = useState({ sessions: null, error: null, loading: true });
  const [openHealth, setOpenHealth] = useState(null);

  const waterman = profile?.waterman;
  const load = useCallback(async () => {
    if (!waterman) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const { sessions } = await api.mySessions(waterman);
      setState({ sessions, error: null, loading: false });
    } catch (e) {
      setState((s) => ({ ...s, error: e.message, loading: false }));
    }
  }, [waterman]);

  useEffect(() => { load(); }, [load, outbox.length]);

  if (!waterman) return <div className="page"><p className="lede">Commencez par l’onglet Session.</p><Link className="link" to="/surfrider">Ce que Surfrider fait de vos données</Link></div>;

  const total = state.sessions?.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0) ?? 0;

  return (
    <div className="page">
      <header className="greeting">
        <h1 className="display">Mes sessions</h1>
        {state.sessions && (
          <p className="lede">
            {state.sessions.length ? `${duration(total)} dans l’eau en ${state.sessions.length} session${state.sessions.length > 1 ? 's' : ''}.` : 'Aucune session envoyée pour le moment.'}
          </p>
        )}
        <Link className="link" to="/surfrider">Ce que Surfrider fait de vos données</Link>
        <p className="note">Démonstration : les sessions envoyées sur ce site sont réinitialisées régulièrement.</p>
      </header>

      {outbox.length > 0 && (
        <section className="section">
          <h2 className="section__title"><CloudOff size={18} aria-hidden="true" /> En attente de réseau</h2>
          <ul className="logs">
            {outbox.map(({ body, spot, error }) => (
              <SessionRow key={body.clientId} reference={reference} s={{ ...body, spot }}>
                <div className="log__extra">
                  {error ? <p className="note note--bad">Refusée par le serveur : {error}</p> : <p className="note">Partira automatiquement.</p>}
                  <div className="health__actions">
                    <button type="button" className="btn btn--small btn--ghost" onClick={flushOutbox}><RefreshCw size={16} aria-hidden="true" /> Réessayer</button>
                    {error && <button type="button" className="btn btn--small btn--ghost" onClick={() => discardQueued(body.clientId)}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
                  </div>
                </div>
              </SessionRow>
            ))}
          </ul>
        </section>
      )}

      {state.error && !state.sessions && (
        <div className="note note--warn" role="alert">
          {state.error}{' '}
          <button type="button" className="link link--button" onClick={load}>Réessayer</button>
        </div>
      )}
      {state.loading && !state.sessions && <p className="note"><Loader2 className="spin" size={16} aria-hidden="true" /> Chargement…</p>}

      {state.sessions?.length > 0 && (
        <ul className="logs">
          {state.sessions.map((s) => (
            <SessionRow key={s.id} s={s} reference={reference}>
              {s.healthReported ? (
                <p className="log__extra log__ok">Suivi santé transmis</p>
              ) : (
                <div className="log__extra">
                  {openHealth === s.id ? (
                    <HealthForm
                      session={s}
                      waterman={waterman}
                      reference={reference}
                      onCancel={() => setOpenHealth(null)}
                      onSaved={() => { setOpenHealth(null); load(); }}
                    />
                  ) : (
                    <button type="button" className="btn btn--small btn--ghost" onClick={() => setOpenHealth(s.id)}>
                      <HeartPulse size={16} aria-hidden="true" /> Signaler un symptôme
                    </button>
                  )}
                </div>
              )}
            </SessionRow>
          ))}
        </ul>
      )}
    </div>
  );
}
