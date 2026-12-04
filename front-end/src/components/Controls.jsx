import { Minus, Plus } from 'lucide-react';

/** Multi-select (or single-select) chips: big targets for wet fingers. */
export function Chips({ options = [], value, onChange, multiple = true, tone, legend }) {
  const selected = multiple ? new Set(value) : new Set(value ? [value] : []);
  const toggle = (code) => {
    if (!multiple) return onChange(value === code ? null : code);
    const next = new Set(selected);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return onChange(options.map((o) => o.code).filter((c) => next.has(c)));
  };
  return (
    <fieldset className="chips">
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => (
        <button
          key={o.code}
          type="button"
          className={`chip${tone ? ` chip--${tone}` : ''}`}
          aria-pressed={selected.has(o.code)}
          onClick={() => toggle(o.code)}
        >
          {o.label}
        </button>
      ))}
    </fieldset>
  );
}

/** Count with − / + ; empty means "not counted" (different from 0). */
export function Stepper({ label, value, onChange, max = 9999 }) {
  const set = (n) => onChange(n === null ? null : Math.min(max, Math.max(0, n)));
  return (
    <div className="stepper">
      <span className="stepper__label">{label}</span>
      <div className="stepper__controls">
        <button type="button" className="stepper__btn" onClick={() => set(value ? value - 1 : null)} disabled={value == null} aria-label={`Moins de ${label.toLowerCase()}`}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <input
          className="stepper__value"
          inputMode="numeric"
          value={value ?? ''}
          placeholder="non compté"
          aria-label={label}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            set(digits === '' ? null : Number(digits));
          }}
        />
        <button type="button" className="stepper__btn" onClick={() => set((value ?? 0) + 1)} aria-label={`Plus de ${label.toLowerCase()}`}>
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function Section({ title, hint, children }) {
  return (
    <section className="section">
      <h2 className="section__title">{title}</h2>
      {hint && <p className="section__hint">{hint}</p>}
      {children}
    </section>
  );
}
