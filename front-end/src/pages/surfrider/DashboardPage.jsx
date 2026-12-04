import { Link } from 'react-router-dom';
import { Download, SearchCheck } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAsync } from '../../lib/useAsync.js';
import { day, hours, RESULT_ID } from '../../lib/detective.js';
import { CountBars, DailyChart, ErrorNote, Panel, StatusBadge } from '../../components/surfrider/Parts.jsx';

/**
 * What Surfrider gets from SurfLog: the exposure time at a spot outside the
 * official monitoring season, what surfers saw in the water, and an export.
 * The headline figure is the one Data Detective verifies.
 */
export default function DashboardPage() {
  const overview = useAsync(() => api.result(RESULT_ID), []);
  const insights = useAsync(() => api.insights(RESULT_ID), []);
  const r = overview.data?.result;
  const stats = overview.data?.statistics;
  const i = insights.data;
  const corrected = r && r.appliedCorrections.length > 0 && r.currentValue !== r.originalValue;

  return (
    <div className="sr-page">
      <header className="sr-intro">
        <h1 className="sr-intro__title">Ce que deviennent les sessions des surfeur·euse·s</h1>
        <p className="sr-intro__text">
          La qualité de l’eau n’est contrôlée que l’été. Le reste de l’année, des surfeurs sont dans l’eau sans que
          personne ne l’analyse. Cet espace, conçu pour Surfrider, rassemble leurs sessions pour le montrer.
        </p>
        <ol className="sr-intro__steps">
          <li><strong>Le chiffre clé</strong> : le temps passé dans l’eau hors saison, sur un spot et un mois.</li>
          <li><strong>Peut-on lui faire confiance ?</strong> Chaque chiffre se vérifie jusqu’aux sessions d’origine.</li>
          <li><strong>Ce qui a été vu dans l’eau</strong> : pollution, santé, produits, fréquentation, et l’export.</li>
        </ol>
        <p className="sr-intro__demo">
          Démonstration : les sessions et décisions ajoutées en ligne sont réinitialisées régulièrement.
          Les données de démo, elles, restent identiques.
        </p>
      </header>
      <ErrorNote error={overview.error} onRetry={overview.reload} />

      {r && (
        <section className="headline" aria-labelledby="headline-title">
          <div className="headline__text">
            <p className="headline__where">{r.spotLabel}, {r.commune}. Du {day(r.periodStart)} au {day(r.periodEnd)}.</p>
            <h2 id="headline-title" className="headline__value">
              {hours(r.currentValue)} <span>dans l’eau</span>
            </h2>
            <p className="headline__label">
              {r.name} des surfeur·euse·s, en {i?.sessions ?? stats.totalRecords} sessions retenues. Aucune analyse officielle de l’eau sur cette
              période : la surveillance ne couvre que l’été.
            </p>
            {corrected && (
              <p className="headline__note">
                Après {r.appliedCorrections.length} correction{r.appliedCorrections.length > 1 ? 's' : ''} acceptée{r.appliedCorrections.length > 1 ? 's' : ''}.
                Résultat initial : {hours(r.originalValue)}.
              </p>
            )}
          </div>
          <div className={`trust trust--${stats.pending ? 'warn' : 'good'}`}>
            <p className="trust__title">{stats.pending ? 'Résultat à vérifier' : 'Résultat vérifié'}</p>
            <p className="trust__text">
              {stats.pending
                ? `${stats.pending} anomalie${stats.pending > 1 ? 's' : ''} dans les données sources ${stats.pending > 1 ? 'peuvent' : 'peut'} fausser ce chiffre.`
                : stats.anomalies === 0
                  ? 'Aucune anomalie détectée dans les données sources.'
                  : stats.anomalies === 1
                    ? 'L’anomalie détectée a été traitée.'
                    : `Les ${stats.anomalies} anomalies détectées ont été traitées.`}
            </p>
            <Link className="btn btn--primary" to="/surfrider/verification">
              <SearchCheck size={18} aria-hidden="true" /> Vérifier ce résultat
            </Link>
          </div>
        </section>
      )}

      {r && (
        <Panel id="daily-title" title="Temps dans l’eau, jour par jour" hint="Même règle de calcul, appliquée à chaque journée, sur les données reçues : la somme des jours donne le résultat initial.">
          <DailyChart days={r.daily} />
        </Panel>
      )}

      <ErrorNote error={insights.error} onRetry={insights.reload} />
      {i && (
        <div className="sr-grid">
          <Panel id="pollution-title" title="Pollution vue dans l’eau" hint={`${i.pollution.sessionsWithSigns} sessions sur ${i.sessions} signalent au moins un signe de pollution.`}>
            <CountBars items={i.pollution.signs} total={i.sessions} />
          </Panel>
          <Panel id="health-title" title="Santé après la session" hint={`${i.health.answered} réponses, avec consentement. ${i.health.withSymptoms} session${i.health.withSymptoms > 1 ? 's' : ''} suivie${i.health.withSymptoms > 1 ? 's' : ''} d’un symptôme.`}>
            <CountBars items={i.health.symptoms} total={i.health.answered} empty="Aucun symptôme signalé." />
          </Panel>
          <Panel id="products-title" title="Produits utilisés le jour même" hint="Ce qui part dans l’eau avec les pratiquant·e·s.">
            <CountBars items={i.products} total={i.sessions} empty="Aucun produit signalé." />
          </Panel>
          <Panel className="panel--wide" id="attendance-title" title="Fréquentation moyenne du spot" hint="Estimée par les surfeur·euse·s, quand elles et ils ont compté.">
            <dl className="facts">
              {i.attendance.map((a) => (
                <div key={a.code}>
                  <dt>{a.label}</dt>
                  <dd>{a.average == null ? '—' : a.average.toLocaleString('fr-FR')} <span>{a.reports} relevés</span></dd>
                </div>
              ))}
              {i.waterTemperature && (
                <div>
                  <dt>Température de l’eau</dt>
                  <dd>{Math.round(i.waterTemperature.min)} à {Math.round(i.waterTemperature.max)} °C <span>Open-Meteo</span></dd>
                </div>
              )}
            </dl>
          </Panel>
        </div>
      )}

      <Panel
        id="export-title"
        title="Exporter les données"
        hint="Une ligne par session, avec sa fiabilité (fiable, corrigée, exclue, à vérifier). Les pseudonymes sont remplacés par un code ; les symptômes ne sont fournis qu’en totaux."
        actions={
          <div className="export">
            <a className="btn btn--primary" href={api.exportUrl(RESULT_ID, 'csv')} download><Download size={18} aria-hidden="true" /> CSV</a>
            <a className="btn btn--ghost" href={api.exportUrl(RESULT_ID, 'json')} download><Download size={18} aria-hidden="true" /> JSON</a>
          </div>
        }
      >
        <p className="source">
          Sessions de démonstration générées à partir des conditions réelles de novembre 2026 (Open-Meteo, CC BY 4.0) ;
          sites et classement officiel : data.gouv.fr (Licence Ouverte 2.0). Les sessions envoyées depuis l’application
          s’ajoutent en direct.
        </p>
      </Panel>
    </div>
  );
}
