import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, CloudOff, CloudRain, Loader2, MapPin, RefreshCw, Waves } from 'lucide-react';
import { api } from '../lib/api.js';
import { load, save, useStored } from '../lib/storage.js';
import { celsius, compass, hourOf, kmh, meters, seconds, weatherLabel } from '../lib/conditions.js';
import { Section } from '../components/Controls.jsx';
import { Quality, SpotPicker } from '../components/SpotPicker.jsx';
import { ForecastChart } from '../components/ForecastChart.jsx';

const TIME_FMT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const fetchedLabel = (iso) => TIME_FMT.format(new Date(iso)).replace(':', 'h');

/**
 * Conditions of one spot, from the API, with a copy kept on the phone: on the
 * beach without network the last forecast is still shown, with its date.
 */
function useConditions(spotId) {
  const [state, setState] = useState({ data: null, error: null, loading: false, offline: false });
  const latest = useRef(spotId);
  const reload = useCallback(async () => {
    if (!spotId) return;
    const key = `conditions:${spotId}`;
    // After a quick change of spot, the answer for the previous one is saved but not shown.
    const show = (next) => { if (latest.current === spotId) setState(next); };
    show({ data: load(key), error: null, loading: true, offline: false });
    try {
      const data = await api.conditions(spotId);
      save(key, data);
      show({ data, error: null, loading: false, offline: false });
    } catch (error) {
      const copy = load(key);
      show({ data: copy, error: copy ? null : error.message, loading: false, offline: Boolean(copy) });
    }
  }, [spotId]);
  useEffect(() => { latest.current = spotId; reload(); }, [spotId, reload]);
  return { ...state, reload };
}

/** Arrow pointing where the swell or wind goes (it comes from `deg`). */
function Direction({ deg, label }) {
  if (deg == null) return null;
  return (
    <span className="dir" title={`${label} venant du ${compass(deg)}`}>
      <ArrowDown size={16} style={{ transform: `rotate(${deg}deg)` }} aria-hidden="true" />
      {compass(deg)}
    </span>
  );
}

function Now({ c }) {
  return (
    <dl className="now">
      <div className="now__item now__item--lead">
        <dt>Vagues</dt>
        <dd>
          <span className="now__value">{meters(c.waveHeight)}</span>
          <span className="now__detail">{seconds(c.wavePeriod)} <Direction deg={c.waveDirection} label="Houle" /></span>
        </dd>
      </div>
      <div className="now__item">
        <dt>Vent</dt>
        <dd>
          <span className="now__value">{kmh(c.windSpeed)}</span>
          <span className="now__detail">rafales {kmh(c.windGusts)} <Direction deg={c.windDirection} label="Vent" /></span>
        </dd>
      </div>
      <div className="now__item">
        <dt>Eau</dt>
        <dd><span className="now__value">{celsius(c.waterTemperature)}</span></dd>
      </div>
      <div className="now__item">
        <dt>Air</dt>
        <dd>
          <span className="now__value">{celsius(c.airTemperature)}</span>
          {weatherLabel(c.weatherCode) && <span className="now__detail">{weatherLabel(c.weatherCode)}</span>}
        </dd>
      </div>
    </dl>
  );
}

function HourlyTable({ hours }) {
  return (
    <details className="hourly">
      <summary>Voir le tableau heure par heure</summary>
      <div className="hourly__scroll">
        <table>
          <caption className="sr-only">Prévisions des 24 prochaines heures</caption>
          <thead>
            <tr><th scope="col">Heure</th><th scope="col">Vagues</th><th scope="col">Période</th><th scope="col">Vent</th><th scope="col">Hauteur d’eau</th></tr>
          </thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h.time}>
                <th scope="row">{hourOf(h.time)}</th>
                <td>{meters(h.waveHeight)} {compass(h.waveDirection)}</td>
                <td>{seconds(h.wavePeriod)}</td>
                <td>{kmh(h.windSpeed)} {compass(h.windDirection)}</td>
                <td>{h.seaLevel == null ? '—' : meters(h.seaLevel)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function ConditionsPage() {
  const navigate = useNavigate();
  const [spot, setSpot] = useStored('spot');
  const [picking, setPicking] = useState(false);
  const { data, error, loading, offline, reload } = useConditions(spot?.id);

  if (!spot || picking) {
    return (
      <div className="page">
        <header className="greeting">
          <h1 className="display">Où allez-vous ?</h1>
          <p className="lede">Vagues, vent, marée et qualité de l’eau pour n’importe quelle plage de France.</p>
        </header>
        <SpotPicker onPick={(s) => { setSpot(s); setPicking(false); }} onCancel={spot ? () => setPicking(false) : null} />
      </div>
    );
  }

  const hours = data ? data.hourly.filter((h) => h.time >= data.localTime).slice(0, 24) : [];
  const nextTide = data?.tides.upcoming[0];

  return (
    <div className="page">
      <header className="spot-head">
        <h1 className="display">{spot.label}</h1>
        <p className="spot-head__where">
          <MapPin size={16} aria-hidden="true" /> {spot.commune}
          <button type="button" className="link link--button" onClick={() => setPicking(true)}>Changer de spot</button>
        </p>
      </header>

      {error && (
        <p className="note note--warn" role="alert">
          {error}{' '}
          <button type="button" className="link link--button" onClick={reload}>Réessayer</button>
        </p>
      )}
      {!data && loading && <p className="note"><Loader2 className="spin" size={16} aria-hidden="true" />Chargement des prévisions…</p>}

      {data && (
        <>
          {(offline || data.stale) && (
            <p className="note note--warn" role="status">
              <CloudOff size={16} aria-hidden="true" />
              Prévisions du {fetchedLabel(data.fetchedAt)} : pas de mise à jour possible pour le moment.
            </p>
          )}
          {data.current && <Now c={data.current} />}
          {nextTide && (
            <p className="tide-next">
              {nextTide.type === 'haute' ? 'Pleine mer' : 'Basse mer'} vers <strong>{hourOf(nextTide.time)}</strong>
              {data.tides.upcoming[1] && <>, puis {data.tides.upcoming[1].type === 'haute' ? 'pleine mer' : 'basse mer'} vers {hourOf(data.tides.upcoming[1].time)}</>}.
            </p>
          )}
          {data.rainLast24h >= 5 && (
            <p className="note note--warn">
              <CloudRain size={16} aria-hidden="true" />
              Il est tombé {data.rainLast24h.toLocaleString('fr-FR')} mm de pluie en 24 h. Après de fortes pluies, les
              rejets d’eaux usées et le ruissellement peuvent polluer l’eau pendant un à deux jours.
            </p>
          )}

          <Section title="Les prochaines 24 heures">
            <ForecastChart hours={hours} tides={data.tides.upcoming} />
            <HourlyTable hours={hours} />
          </Section>
        </>
      )}

      <Section title="Qualité de l’eau">
        <div className="water-quality">
          <Quality spot={spot} />
          <p>
            Ce classement officiel repose sur les prélèvements de la saison de baignade, l’été. Le reste de
            l’année, personne ne contrôle l’eau, alors que vous y êtes.
          </p>
          <p>
            <strong>Vos sessions comblent ce vide :</strong> chaque déchet, mousse ou otite signalé aide Surfrider à
            demander une surveillance toute l’année.
          </p>
        </div>
      </Section>

      <div className="form-actions">
        <button type="button" className="btn btn--primary btn--block" onClick={() => navigate('/')}>
          <Waves size={20} aria-hidden="true" /> Préparer ma session ici
        </button>
        {data && (
          <p className="source">
            Prévisions <a className="link" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0),
            mises à jour à {fetchedLabel(data.fetchedAt).split(' à ')[1] ?? fetchedLabel(data.fetchedAt)}.
            Marée calculée au large, indicative à l’heure près.{' '}
            <button type="button" className="link link--button" onClick={reload} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" /> Actualiser
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
