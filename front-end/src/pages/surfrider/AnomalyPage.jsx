import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FlaskConical, Loader2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAsync } from '../../lib/useAsync.js';
import { useStored } from '../../lib/storage.js';
import { DECISIONS, FINAL, hours, RESULT_ID, SEVERITY, STATUS, TYPE } from '../../lib/detective.js';
import { ErrorNote, highlightsFrom, Panel, SessionsTable, StatusBadge } from '../../components/surfrider/Parts.jsx';
import { HistoryTable, ResultReadout } from './VerificationPage.jsx';

/** Before / after, replayed by the server without changing anything. */
function Simulation({ anomaly, accepted, result }) {
  const [state, setState] = useState({ data: null, error: null, loading: false });
  const run = async () => {
    setState({ data: null, error: null, loading: true });
    try {
      setState({ data: await api.simulate(anomaly.id, RESULT_ID), error: null, loading: false });
    } catch (error) {
      setState({ data: null, error, loading: false });
    }
  };
  const s = state.data;
  return (
    <Panel
      id="sim-title"
      title="Rejouer la correction"
      hint="Le serveur recalcule le résultat avec la seule correction de cette anomalie. Rien n’est modifié."
      actions={
        <button type="button" className="btn btn--ink" onClick={run} disabled={state.loading}>
          {state.loading ? <Loader2 className="spin" size={18} aria-hidden="true" /> : <FlaskConical size={18} aria-hidden="true" />}
          {s ? 'Relancer la simulation' : 'Simuler la correction'}
        </button>
      }
    >
      <ErrorNote error={state.error} onRetry={run} />
      {accepted && !s && (
        <p className="note">Correction acceptée : le résultat actuel ({hours(result.currentValue)}) en tient compte. Le résultat initial reste {hours(result.originalValue)}.</p>
      )}
      {s && (
        <div className="sim" aria-live="polite">
          <div className="sim__cards">
            <div className="sim__card">
              <p>Résultat initial</p>
              <strong>{hours(s.originalValue)}</strong>
            </div>
            <div className={`sim__delta${s.difference < 0 ? ' is-down' : s.difference > 0 ? ' is-up' : ''}`}>{hours(s.difference, { signed: true })}</div>
            <div className="sim__card sim__card--estimate">
              <p>Résultat estimé après correction</p>
              <strong>{hours(s.estimatedValue)}</strong>
              <span className="sim__tag">Simulation, non appliquée</span>
            </div>
          </div>
          <p className="sim__explain">{s.explanation}</p>
          <table className="data data--compact">
            <caption className="sr-only">Détail de la simulation</caption>
            <thead><tr><th scope="col">Indicateur</th><th scope="col">Initial</th><th scope="col">Estimé</th><th scope="col">Écart</th></tr></thead>
            <tbody>
              {s.metrics.map((m) => (
                <tr key={m.label}>
                  <td>{m.label}</td>
                  <td>{m.unit === 'minutes' ? hours(m.original) : m.original}</td>
                  <td><strong>{m.unit === 'minutes' ? hours(m.estimated) : m.estimated}</strong></td>
                  <td>{m.unit === 'minutes' ? hours(m.difference, { signed: true }) : `${m.difference > 0 ? '+' : m.difference < 0 ? '−' : ''}${Math.abs(m.difference)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** The user's call: accept, leave to verify, or not an error. A reason is required and kept. */
function Decision({ anomaly, onDone }) {
  const [author, setAuthor] = useStored('analyst', '');
  const [choice, setChoice] = useState('ACCEPT');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  if (anomaly.status === 'SUPERSEDED') {
    return <p className="note">Plus de décision à prendre ici : de nouvelles sessions ont remplacé cette anomalie par une plus récente, nommée dans l’historique ci-dessous.</p>;
  }
  if (FINAL.has(anomaly.status)) {
    return <p className="note">Décision prise : <strong>{STATUS[anomaly.status].label}</strong>. Elle reste consultable dans l’historique ci-dessous.</p>;
  }
  const submit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError({ message: 'Indiquez un motif : il restera consultable dans l’historique.' });
      return;
    }
    setSending(true);
    setError(null);
    try {
      await api.decide(anomaly.id, { decision: choice, reason, user: author || undefined });
      setReason('');
      await onDone();
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="decision" onSubmit={submit} noValidate>
      {anomaly.status === 'NEEDS_REVIEW' && <p className="note note--warn">Laissée à vérifier lors d’une décision précédente. Vous pouvez trancher maintenant.</p>}
      <fieldset className="decision__choices">
        <legend className="sr-only">Votre décision</legend>
        {Object.entries(DECISIONS).map(([code, d]) => (
          <label key={code} className={`choice${choice === code ? ' is-on' : ''}`}>
            <input type="radio" name="decision" value={code} checked={choice === code} onChange={() => setChoice(code)} />
            <span>
              <strong>{d.label}</strong>
              {code === 'ACCEPT' && <small>La correction est appliquée au résultat actuel. Le résultat initial reste visible.</small>}
              {code === 'REVIEW' && <small>Rien n’est appliqué : l’anomalie reste ouverte, à confirmer plus tard.</small>}
              {code === 'REJECT' && <small>Les données sont justes (ex. vraie session de 5 h en kitesurf). Rien n’est appliqué.</small>}
            </span>
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span className="field__label">Motif (obligatoire)</span>
        <textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. même session saisie au chrono puis à la main" />
      </label>
      <label className="field">
        <span className="field__label">Votre nom</span>
        <input value={author} maxLength={120} onChange={(e) => setAuthor(e.target.value)} placeholder="Analyste Surfrider" />
      </label>
      <ErrorNote error={error} />
      <button type="submit" className="btn btn--primary" disabled={sending}>
        {sending && <Loader2 className="spin" size={18} aria-hidden="true" />} Enregistrer la décision
      </button>
    </form>
  );
}

export default function AnomalyPage() {
  const { anomalyId } = useParams();
  const anomaly = useAsync(() => api.anomaly(anomalyId), [anomalyId]);
  const overview = useAsync(() => api.result(RESULT_ID), []);
  const sources = useAsync(() => api.sources(RESULT_ID), []);
  const history = useAsync(() => api.history(RESULT_ID).then((r) => r.history.filter((h) => h.anomalyId === anomalyId)), [anomalyId]);
  const a = anomaly.data?.id === anomalyId ? anomaly.data : null;
  const r = overview.data?.result;
  const evidence = sources.data?.records.filter((s) => a?.affectedRecords.includes(s.id));
  const refresh = () => Promise.all([anomaly.reload(), overview.reload(), history.reload()]);

  return (
    <div className="sr-page">
      <Link className="sr__crumb" to="/surfrider/verification"><ArrowLeft size={16} aria-hidden="true" /> Toutes les anomalies</Link>
      <ErrorNote error={anomaly.error} onRetry={anomaly.reload} />
      {a && (
        <header className="sr-head">
          <p className="anomaly__meta">{a.id}, {TYPE[a.type] ?? a.type}, {SEVERITY[a.severity]?.toLowerCase()} <StatusBadge status={a.status} /></p>
          <h1 className="display">{a.description}</h1>
        </header>
      )}
      {r && <ResultReadout result={r} />}

      {a && (
        <>
          <Panel id="why-title" title="Pourquoi c’est une anomalie">
            <p className="rule">{a.validationRule}</p>
            <p className="explain">{a.explanation}</p>
          </Panel>

          <Panel id="evidence-title" title="Preuves" hint="Les sessions concernées, telles que reçues. Les valeurs en cause sont surlignées.">
            {sources.data && <SessionsTable records={evidence} fields={sources.data.fields} highlights={highlightsFrom([a])} caption={`Sessions concernées par ${a.id}`} />}
            <p className="correction"><strong>Correction proposée :</strong> {a.proposedCorrection.description}</p>
          </Panel>

          {r && <Simulation key={a.id} anomaly={a} accepted={a.status === 'ACCEPTED'} result={r} />}

          <Panel id="decision-title" title="Votre décision">
            <Decision key={a.id} anomaly={a} onDone={refresh} />
          </Panel>

          <Panel id="anomaly-history-title" title="Historique de cette anomalie">
            <HistoryTable history={history.data} anomalyLink={false} />
          </Panel>
        </>
      )}
    </div>
  );
}
