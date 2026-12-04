import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAsync } from '../../lib/useAsync.js';
import { DECISIONS, hours, SYSTEM_DECISIONS, received, RESULT_ID, SEVERITY, STATUS, TYPE } from '../../lib/detective.js';
import { ErrorNote, highlightsFrom, Panel, SessionsTable, StatusBadge } from '../../components/surfrider/Parts.jsx';

/** Readout of the verified figure: initial value always visible next to the current one. */
export function ResultReadout({ result }) {
  const corrected = result.currentValue !== result.originalValue;
  return (
    <dl className="readout">
      <div>
        <dt>Résultat initial</dt>
        <dd>{hours(result.originalValue)}</dd>
        <span>calculé sur les données reçues, jamais modifié</span>
      </div>
      <div className={corrected ? 'is-corrected' : undefined}>
        <dt>Résultat actuel</dt>
        <dd>{hours(result.currentValue)}</dd>
        <span>{corrected ? `après ${result.appliedCorrections.join(', ')}` : 'aucune correction acceptée'}</span>
      </div>
    </dl>
  );
}

export function HistoryTable({ history, anomalyLink = true }) {
  if (!history?.length) return <p className="note">Aucune décision pour le moment.</p>;
  return (
    <div className="table-scroll">
      <table className="data">
        <caption className="sr-only">Historique des décisions</caption>
        <thead>
          <tr><th scope="col">Date</th><th scope="col">Anomalie</th><th scope="col">Décision</th><th scope="col">Statut</th><th scope="col">Motif</th><th scope="col">Par</th></tr>
        </thead>
        <tbody>
          {history.map((h) => (
            <tr key={h.id}>
              <td>{received(h.createdAt)}</td>
              <td>{anomalyLink ? <Link className="link" to={`/surfrider/anomalies/${h.anomalyId}`}>{h.anomalyId}</Link> : h.anomalyId}</td>
              <td>{DECISIONS[h.decision]?.done ?? SYSTEM_DECISIONS[h.decision] ?? h.decision}</td>
              <td className="nowrap">{STATUS[h.previousStatus]?.label} → <strong>{STATUS[h.newStatus]?.label}</strong></td>
              <td className="reason">{h.reason}</td>
              <td>{h.user}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function VerificationPage() {
  const overview = useAsync(() => api.result(RESULT_ID), []);
  const anomalies = useAsync(() => api.anomalies(RESULT_ID).then((r) => r.anomalies), []);
  const sources = useAsync(() => api.sources(RESULT_ID), []);
  const history = useAsync(() => api.history(RESULT_ID).then((r) => r.history), []);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const r = overview.data?.result;
  const highlights = useMemo(() => highlightsFrom(anomalies.data), [anomalies.data]);
  const records = sources.data?.records?.filter((s) => !onlyFlagged || highlights[s.id]);

  return (
    <div className="sr-page">
      <header className="sr-head">
        <h1 className="display">Peut-on faire confiance à ce chiffre ?</h1>
        {r && <p className="lede">{r.name} à {r.spotLabel}, du {r.periodStart.split('-').reverse().join('/')} au {r.periodEnd.split('-').reverse().join('/')}.</p>}
      </header>
      <ErrorNote error={overview.error} onRetry={overview.reload} />

      {r && (
        <Panel id="rule-title" title="D’où vient ce chiffre" hint="La règle de calcul et les valeurs qui l’alimentent.">
          <ResultReadout result={r} />
          <p className="rule">{r.calculationRule}</p>
          <dl className="facts facts--inline">
            {r.inputs.map((x) => (
              <div key={x.label}><dt>{x.label}</dt><dd>{x.unit === 'minutes' ? hours(x.value) : x.value}</dd></div>
            ))}
          </dl>
        </Panel>
      )}

      <Panel id="anomalies-title" title="Anomalies détectées" hint="Chaque session est valide prise seule ; ces contrôles comparent les sessions entre elles.">
        <ErrorNote error={anomalies.error} onRetry={anomalies.reload} />
        {anomalies.data?.length === 0 && <p className="note">Aucune anomalie : le résultat repose sur des données cohérentes.</p>}
        <ul className="anomalies">
          {anomalies.data?.map((a) => (
            <li key={a.id} className={`anomaly anomaly--${STATUS[a.status]?.tone}`}>
              <div className="anomaly__main">
                <p className="anomaly__meta">{a.id}, {TYPE[a.type] ?? a.type}, {SEVERITY[a.severity]?.toLowerCase()}</p>
                <p className="anomaly__title">{a.description}</p>
                <p className="anomaly__records">Sessions {a.affectedRecords.join(', ')}</p>
              </div>
              <StatusBadge status={a.status} />
              <Link className="btn btn--small btn--ink" to={`/surfrider/anomalies/${a.id}`}>Inspecter</Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        id="sources-title"
        title="Données sources"
        hint="Les sessions telles que reçues, sans aucune modification. Les sessions concernées par une anomalie sont surlignées."
        actions={
          <label className="toggle">
            <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
            Seulement les sessions concernées
          </label>
        }
      >
        <ErrorNote error={sources.error} onRetry={sources.reload} />
        {sources.data && <SessionsTable records={records} fields={sources.data.fields} highlights={highlights} caption="Sessions sources du résultat" />}
      </Panel>

      <Panel id="history-title" title="Historique des décisions" hint="Journal en ajout seul : chaque décision garde son motif, son auteur et sa date.">
        <ErrorNote error={history.error} onRetry={history.reload} />
        <HistoryTable history={history.data} />
      </Panel>
    </div>
  );
}
