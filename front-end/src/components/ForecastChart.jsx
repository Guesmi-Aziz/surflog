import { useLayoutEffect, useRef, useState } from 'react';
import { compass, hourOf, kmh, meters, seconds } from '../lib/conditions.js';

const PAD = { left: 34, right: 8 };
const WAVE_H = 110;
const TIDE_H = 96;
const TIDE_INSET = { top: 20, bottom: 24 }; // room for the PM / BM labels
const AXIS_H = 22;
const GAP = 28; // room for the tide chart title

/** Width of the container, kept up to date. */
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const niceMax = (v) => Math.max(1, Math.ceil(v * 2) / 2);

/**
 * Next 24 hours as two small charts sharing the hour axis: wave height (bars)
 * and sea level (line). Two measures, two scales, so two charts, never a dual
 * axis. One crosshair drives both, with the full hour in the tooltip.
 */
export function ForecastChart({ hours, tides }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const n = hours.length;
  if (!n) return null;

  const plotW = Math.max(200, width) - PAD.left - PAD.right;
  const step = plotW / n;
  const barW = Math.max(3, step - 2); // 2px surface gap between bars
  const x = (i) => PAD.left + i * step;

  const waveMax = niceMax(Math.max(...hours.map((h) => h.waveHeight ?? 0)));
  const yWave = (v) => WAVE_H - (v / waveMax) * (WAVE_H - 8);
  const waveTicks = waveMax <= 2 ? [0.5, 1, 1.5, 2].filter((t) => t <= waveMax) : [1, 2, 3, 4, 5, 6].filter((t) => t <= waveMax);

  const levels = hours.map((h) => h.seaLevel).filter((v) => v != null);
  const hasTide = levels.length > 1;
  const lo = Math.min(...levels);
  const hi = Math.max(...levels);
  const span = Math.max(hi - lo, 0.2);
  const tideTop = WAVE_H + AXIS_H + GAP;
  const yTide = (v) => tideTop + TIDE_INSET.top + (1 - (v - lo) / span) * (TIDE_H - TIDE_INSET.top - TIDE_INSET.bottom);
  const tidePath = hours
    .map((h, i) => (h.seaLevel == null ? null : `${x(i) + step / 2},${yTide(h.seaLevel)}`))
    .filter(Boolean)
    .join(' L ');
  const inWindow = new Set(hours.map((h) => h.time));
  const tideMarks = (tides ?? []).filter((t) => inWindow.has(t.time));

  const totalH = hasTide ? tideTop + TIDE_H + 4 : WAVE_H + AXIS_H;
  const pick = (clientX, rect) => {
    const i = Math.floor((clientX - rect.left - PAD.left) / step);
    setActive(i >= 0 && i < n ? i : null);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') setActive((i) => Math.min(n - 1, (i ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, (i ?? 1) - 1));
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  };
  const a = active != null ? hours[active] : null;

  return (
    <div className="forecast" ref={ref}>
      {/* Readout above the chart: never hidden under the finger or over the bars */}
      <p className="forecast__readout" aria-live="polite">
        {a ? (
          <>
            <strong>{hourOf(a.time)}</strong> vagues {meters(a.waveHeight)}, {seconds(a.wavePeriod)} {compass(a.waveDirection)} ;
            vent {kmh(a.windSpeed)} {compass(a.windDirection)}
            {a.seaLevel != null && <> ; hauteur d’eau {meters(a.seaLevel)}</>}
          </>
        ) : (
          'Touchez le graphique pour le détail d’une heure.'
        )}
      </p>
      <p className="forecast__title">Hauteur des vagues</p>
      <svg
        className="forecast__svg"
        width={width}
        height={totalH}
        role="img"
        aria-label="Prévisions heure par heure : hauteur des vagues et marée. Flèches gauche et droite pour parcourir les heures."
        tabIndex={0}
        onKeyDown={onKey}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        onBlur={() => setActive(null)}
      >
        {/* Recessive grid and y labels */}
        {waveTicks.map((t) => (
          <g key={t}>
            <line className="forecast__grid" x1={PAD.left} x2={PAD.left + plotW} y1={yWave(t)} y2={yWave(t)} />
            <text className="forecast__tick" x={PAD.left - 6} y={yWave(t) + 4} textAnchor="end">{t.toLocaleString('fr-FR')} m</text>
          </g>
        ))}
        <line className="forecast__base" x1={PAD.left} x2={PAD.left + plotW} y1={WAVE_H} y2={WAVE_H} />

        {/* Wave bars: rounded data end, square on the baseline */}
        {hours.map((h, i) => {
          if (h.waveHeight == null) return null;
          const top = yWave(h.waveHeight);
          const hgt = WAVE_H - top;
          const r = Math.min(4, barW / 2, hgt);
          const x0 = x(i) + (step - barW) / 2;
          return (
            <path
              key={h.time}
              className={`forecast__bar${active === i ? ' is-active' : ''}`}
              d={`M${x0},${WAVE_H} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${WAVE_H} Z`}
            />
          );
        })}

        {/* Hour axis: every 3 h, day change marked */}
        {hours.map((h, i) => {
          const H = Number(h.time.slice(11, 13));
          if (i === 0 || H % 3 !== 0) return null;
          return (
            <text key={h.time} className={`forecast__tick${H === 0 ? ' forecast__tick--day' : ''}`} x={x(i) + step / 2} y={WAVE_H + 16} textAnchor="middle">
              {H === 0 ? 'demain' : `${H}h`}
            </text>
          );
        })}
        <text className="forecast__tick forecast__tick--day" x={x(0) + step / 2} y={WAVE_H + 16} textAnchor="middle">{hourOf(hours[0].time)}</text>

        {hasTide && (
          <g>
            <text className="forecast__subtitle" x={0} y={tideTop - 6}>Marée (hauteur d’eau)</text>
            <path className="forecast__tide" d={`M ${tidePath}`} />
            {tideMarks.map((t) => {
              const i = hours.findIndex((h) => h.time === t.time);
              const cx = x(i) + step / 2;
              const cy = yTide(t.seaLevel);
              const label = `${t.type === 'haute' ? 'PM' : 'BM'} ${hourOf(t.time)}`;
              return (
                <g key={t.time}>
                  <circle className="forecast__tide-dot" cx={cx} cy={cy} r={4} />
                  <text className="forecast__tick forecast__tick--strong" x={Math.min(Math.max(cx, PAD.left + 16), PAD.left + plotW - 16)} y={t.type === 'haute' ? cy - 9 : cy + 18} textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Crosshair across both charts */}
        {a && <line className="forecast__cross" x1={x(active) + step / 2} x2={x(active) + step / 2} y1={0} y2={totalH} />}
        {a && hasTide && a.seaLevel != null && <circle className="forecast__tide-dot forecast__tide-dot--active" cx={x(active) + step / 2} cy={yTide(a.seaLevel)} r={5} />}
      </svg>

      <p className="forecast__legend">PM : pleine mer, BM : basse mer.</p>
    </div>
  );
}
