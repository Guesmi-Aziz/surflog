import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { hours, received, shortDay, SOURCE, STATUS } from '../../lib/detective.js';

/** Surfrider space: wide layout, no surfer tab bar. */
export function SurfriderLayout() {
  return (
    <div className="sr">
      <a className="skip" href="#sr-main">Aller au contenu</a>
      <header className="sr__bar">
        <div className="sr__bar-inner">
          <Link to="/" className="sr__back"><ArrowLeft size={16} aria-hidden="true" /> Retour à l’application</Link>
          <p className="sr__brand">SurfLog <span>pour Surfrider</span></p>
          <nav className="sr__nav" aria-label="Espace Surfrider">
            <NavLink to="/surfrider" end>Tableau de bord</NavLink>
            <NavLink to="/surfrider/verification">Vérification des données</NavLink>
          </nav>
        </div>
      </header>
      <main id="sr-main" className="sr__main"><Outlet /></main>
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = STATUS[status] ?? { label: status, tone: 'muted' };
  return <span className={`badge badge--${s.tone}`}>{s.label}</span>;
}

export function Panel({ title, hint, children, id, actions, className = '' }) {
  return (
    <section className={`panel ${className}`} aria-labelledby={id}>
      <div className="panel__head">
        <div>
          <h2 className="panel__title" id={id}>{title}</h2>
          {hint && <p className="panel__hint">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <p className="note note--bad" role="alert">
      {error.message}{' '}
      {onRetry && <button type="button" className="link link--button" onClick={onRetry}>Réessayer</button>}
    </p>
  );
}

/** Horizontal bars for counts (one series, labels in text ink). */
export function CountBars({ items, total, empty = 'Rien de signalé.' }) {
  if (!items?.length) return <p className="note">{empty}</p>;
  const max = Math.max(...items.map((i) => i.count));
  return (
    <ul className="bars">
      {items.map((i) => (
        <li key={i.code} className="bars__row">
          <span className="bars__label">{i.label}</span>
          <span className="bars__track" aria-hidden="true"><span className="bars__fill" style={{ width: `${(i.count / max) * 100}%` }} /></span>
          <span className="bars__value">{i.count}{total ? <span className="bars__share"> / {total}</span> : null}</span>
        </li>
      ))}
    </ul>
  );
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Exposure per day; days touched by an anomaly carry a marker under the axis. */
export function DailyChart({ days }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  if (!days?.length) return null;
  const H = 150;
  const AXIS = 34;
  const left = 40;
  const plotW = Math.max(240, width) - left - 4;
  const step = plotW / days.length;
  const barW = Math.max(3, step - 2);
  const maxH = Math.max(2, Math.ceil(Math.max(...days.map((d) => d.minutes)) / 60 / 2) * 2);
  const y = (min) => H - (min / 60 / maxH) * (H - 10);
  const ticks = [maxH / 2, maxH];
  const a = active != null ? days[active] : null;
  const pick = (e) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / step);
    setActive(i >= 0 && i < days.length ? i : null);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') setActive((i) => Math.min(days.length - 1, (i ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, (i ?? 1) - 1));
    else return;
    e.preventDefault();
  };

  return (
    <div className="daily" ref={ref}>
      <p className="forecast__readout" aria-live="polite">
        {a ? (
          <>
            <strong>{shortDay(a.date)}</strong> {hours(a.minutes)} dans l’eau, {a.sessions} session{a.sessions > 1 ? 's' : ''}
            {a.anomalies.length > 0 && <> ; anomalie {a.anomalies.map((x) => `${x.id} (${STATUS[x.status]?.label.toLowerCase()})`).join(', ')}</>}
          </>
        ) : 'Survolez ou touchez un jour pour le détail. Les jours marqués d’un losange contiennent une anomalie non résolue.'}
      </p>
      <svg
        width={width} height={H + AXIS} role="img" tabIndex={0} className="forecast__svg"
        aria-label="Temps d’exposition par jour sur la période. Flèches gauche et droite pour parcourir les jours."
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        onKeyDown={onKey} onBlur={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="forecast__grid" x1={left} x2={left + plotW} y1={y(t * 60)} y2={y(t * 60)} />
            <text className="forecast__tick" x={left - 6} y={y(t * 60) + 4} textAnchor="end">{t} h</text>
          </g>
        ))}
        <line className="forecast__base" x1={left} x2={left + plotW} y1={H} y2={H} />
        {days.map((d, i) => {
          const x0 = left + i * step + (step - barW) / 2;
          const top = y(d.minutes);
          const r = Math.min(4, barW / 2, H - top);
          const flagged = d.anomalies.some((x) => x.status === 'PENDING' || x.status === 'NEEDS_REVIEW');
          return (
            <g key={d.date}>
              {d.minutes > 0 && (
                <path
                  className={`forecast__bar${active === i ? ' is-active' : ''}`}
                  d={`M${x0},${H} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${H} Z`}
                />
              )}
              {flagged && <path className="daily__flag" d={`M${x0 + barW / 2},${H + 6} l5,5 l-5,5 l-5,-5 Z`} />}
              {(i === 0 || (i + 1) % 5 === 0) && (
                <text className="forecast__tick" x={x0 + barW / 2} y={H + 30} textAnchor="middle">{Number(d.date.slice(8))}</text>
              )}
            </g>
          );
        })}
        {a && <line className="forecast__cross" x1={left + active * step + step / 2} x2={left + active * step + step / 2} y1={0} y2={H} />}
      </svg>
    </div>
  );
}

function cellValue(field, value) {
  if (value == null || value === '') return <span className="missing">—</span>;
  switch (field.type) {
    case 'minutes': return hours(value);
    case 'time': return value.replace(':', 'h');
    case 'date': return shortDay(value);
    case 'timestamp': return received(value);
    case 'source': return SOURCE[value] ?? value;
    case 'number': return value.toLocaleString('fr-FR');
    default: return value;
  }
}

/** Source sessions as received; affected rows and suspicious fields highlighted. */
export function SessionsTable({ records, fields, highlights = {}, caption, maxRows }) {
  if (!records) return null;
  const rows = maxRows ? records.slice(0, maxRows) : records;
  return (
    <div className="table-scroll">
      <table className="data">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{fields.map((f) => <th key={f.key} scope="col">{f.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => {
            const h = highlights[r.id];
            return (
              <tr key={r.id} className={h ? 'is-flagged' : undefined}>
                {fields.map((f) => (
                  <td key={f.key} className={h?.fields.includes(f.key) ? 'is-suspect' : undefined}>
                    {f.key === 'id' && h ? <Link className="link" to={`/surfrider/anomalies/${h.anomalyId}`}>{r.id}</Link> : cellValue(f, r[f.key])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** { sessionId: { anomalyId, fields } } from anomalies, for SessionsTable. */
export function highlightsFrom(anomalies) {
  const out = {};
  for (const a of anomalies ?? []) {
    for (const id of a.affectedRecords) out[id] = { anomalyId: a.id, fields: a.highlightedFields };
  }
  return out;
}
