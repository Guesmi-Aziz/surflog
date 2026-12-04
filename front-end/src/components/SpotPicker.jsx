import { useEffect, useState } from 'react';
import { Loader2, LocateFixed, MapPin, Search } from 'lucide-react';
import { api } from '../lib/api.js';

/** Quality badge: the official rating is a summer measure, said plainly. */
export function Quality({ spot }) {
  if (!spot?.officialQuality) return null;
  const tone = { Excellent: 'good', Bon: 'good', Suffisant: 'warn', Insuffisant: 'bad' }[spot.officialQuality] ?? 'muted';
  return <span className={`quality quality--${tone}`}>Eau {spot.officialQualityLabel?.toLowerCase()} l’été</span>;
}

/**
 * Finds the spot: nearest ones by GPS first (one tap), or a text search.
 * The position never leaves the phone except as the query to our own API.
 */
export function SpotPicker({ onPick, onCancel }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState(null);

  const locate = () => {
    if (!navigator.geolocation) {
      setMessage('La localisation n’est pas disponible sur cet appareil. Cherchez le spot par son nom.');
      return;
    }
    setStatus('locating');
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          setResults((await api.nearSpots(coords.latitude.toFixed(4), coords.longitude.toFixed(4))).spots);
          setStatus('idle');
        } catch (e) {
          setMessage(e.message);
          setStatus('idle');
        }
      },
      () => {
        setMessage('Position refusée ou introuvable. Cherchez le spot par son nom.');
        setStatus('idle');
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return undefined;
    let current = true; // an older, slower answer must not replace a newer one
    const timer = setTimeout(async () => {
      setStatus('searching');
      try {
        const { spots } = await api.searchSpots(q);
        if (current) { setResults(spots); setMessage(null); }
      } catch (e) {
        if (current) setMessage(e.message);
      } finally {
        if (current) setStatus('idle');
      }
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);

  return (
    <div className="picker">
      <button type="button" className="btn btn--ink btn--block" onClick={locate} disabled={status === 'locating'}>
        {status === 'locating' ? <Loader2 className="spin" size={20} aria-hidden="true" /> : <LocateFixed size={20} aria-hidden="true" />}
        Spots autour de moi
      </button>
      <label className="search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Chercher un spot</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Plage ou commune, ex. Hossegor"
          autoComplete="off"
        />
        {status === 'searching' && <Loader2 className="spin" size={18} aria-hidden="true" />}
      </label>
      {message && <p className="note note--warn" role="status">{message}</p>}
      {results && (
        results.length === 0 ? (
          <p className="note">Aucun spot ne correspond. Essayez le nom de la commune.</p>
        ) : (
          <ul className="spot-list">
            {results.map((s) => (
              <li key={s.id}>
                <button type="button" className="spot-option" onClick={() => onPick(s)}>
                  <MapPin size={18} aria-hidden="true" />
                  <span className="spot-option__text">
                    <strong>{s.label}</strong>
                    <span>{s.commune}{s.distanceKm != null && `, à ${s.distanceKm.toLocaleString('fr-FR')} km`}</span>
                  </span>
                  <Quality spot={s} />
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {onCancel && <button type="button" className="btn btn--ghost btn--block" onClick={onCancel}>Garder le spot actuel</button>}
    </div>
  );
}
