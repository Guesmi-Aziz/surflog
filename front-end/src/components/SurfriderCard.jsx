import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAsync } from '../lib/useAsync.js';
import { hours, RESULT_ID } from '../lib/detective.js';

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long' });

/**
 * On the home screen: what the sessions are for, with the live figure from the
 * Surfrider dashboard. Offline, the card stays, without the figure.
 */
export function SurfriderCard() {
  const { data } = useAsync(() => api.result(RESULT_ID), []);
  const r = data?.result;
  return (
    <section className="sr-card" aria-labelledby="sr-card-title">
      <BarChart3 className="sr-card__icon" size={22} aria-hidden="true" />
      <h2 id="sr-card-title" className="sr-card__title">À quoi servent vos sessions</h2>
      <p className="sr-card__text">
        {r ? (
          <>
            <strong>{hours(r.currentValue)}</strong> passées dans l’eau à {r.spotLabel} en{' '}
            {MONTH.format(new Date(`${r.periodStart}T12:00:00`))}, alors que personne n’analyse l’eau hors de l’été.
            Avec ces chiffres, Surfrider demande une surveillance toute l’année.
          </>
        ) : (
          <>Le temps passé dans l’eau hors de l’été, quand personne ne l’analyse : avec ces chiffres, Surfrider demande une surveillance toute l’année.</>
        )}
      </p>
      <Link className="btn btn--ink btn--small sr-card__cta" to="/surfrider">
        Voir le tableau de bord Surfrider <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </section>
  );
}
