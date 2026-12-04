import { useState } from 'react';
import { Loader2, Send, Trash2 } from 'lucide-react';
import { submitSession } from '../lib/outbox.js';
import { duration, hour, localDate, longDate, minutesBetween } from '../lib/format.js';
import { labelOf } from '../lib/reference.js';
import { Chips, Section, Stepper } from '../components/Controls.jsx';

/**
 * After the session: the Surfrider form, in a few taps. Everything typed is
 * kept on the phone (draft) until it is sent, so nothing is lost on a reload.
 */
export function SessionForm({ draft, waterman, reference, onChange, onDiscard, onSent }) {
  const [editTimes, setEditTimes] = useState(!draft.timer);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const set = (patch) => onChange({ ...draft, ...patch });
  const setTime = (key) => (e) => set({ [key]: e.target.value, timer: false });
  const attendance = draft.attendance ?? {};
  const minutes = minutesBetween(draft.startTime, draft.endTime);

  const submit = async (event) => {
    event.preventDefault();
    if (!(minutes > 0)) {
      setEditTimes(true);
      setError('Indiquez l’heure d’entrée et de sortie de l’eau (la sortie après l’entrée).');
      return;
    }
    setSending(true);
    setError(null);
    const body = {
      clientId: draft.clientId,
      waterman,
      spotId: draft.spot.id,
      activity: draft.activity,
      date: draft.date,
      startTime: draft.startTime,
      endTime: draft.endTime,
      timer: draft.timer,
      attendance,
      products: draft.products ?? [],
      productsOther: draft.productsOther,
      wasteLevel: draft.wasteLevel ?? null,
      pollution: draft.pollution ?? [],
      notes: draft.notes,
    };
    try {
      const out = await submitSession(body, draft.spot);
      onSent({ ...out, draft });
    } catch (e) {
      setError(e.message);
      setSending(false);
    }
  };

  return (
    <form className="session-form" onSubmit={submit} noValidate>
      <header className="recap">
        <h1 className="display">{draft.timer ? 'Bien rentré·e' : 'Session déjà faite'}</h1>
        <p className="recap__line">
          <strong>{draft.spot.label}</strong>, {draft.spot.commune}
          <span className="tag">{labelOf(reference?.activities, draft.activity)}</span>
        </p>
        {draft.forgottenTimer && (
          <p className="note note--warn" role="status">
            Le chrono a tourné jusqu’au lendemain : indiquez l’heure à laquelle vous êtes sorti·e de l’eau.
          </p>
        )}
        {!editTimes ? (
          <div className="recap__time">
            <span className="recap__duration">{duration(minutes)}</span>
            <span>
              {longDate(draft.date)}, de {hour(draft.startTime)} à {hour(draft.endTime)}
              <button type="button" className="link link--button" onClick={() => setEditTimes(true)}>Corriger</button>
            </span>
          </div>
        ) : (
          <div className="time-grid">
            <label className="field">
              <span className="field__label">Date</span>
              <input type="date" value={draft.date} max={localDate(new Date())} onChange={setTime('date')} required />
            </label>
            <label className="field">
              <span className="field__label">Entrée dans l’eau</span>
              <input type="time" value={draft.startTime} onChange={setTime('startTime')} required />
            </label>
            <label className="field">
              <span className="field__label">Sortie de l’eau</span>
              <input type="time" value={draft.endTime} onChange={setTime('endTime')} required />
            </label>
            <p className="field__help time-grid__total">
              {minutes > 0 ? `Durée dans l’eau : ${duration(minutes)}` : 'Indiquez l’heure d’entrée et de sortie.'}
            </p>
          </div>
        )}
      </header>

      <Section title="Ce que vous avez vu dans l’eau" hint="Déchets et signes de pollution, même petits.">
        <Chips legend="Quantité de déchets" multiple={false} options={reference?.wasteLevels} value={draft.wasteLevel} onChange={(v) => set({ wasteLevel: v })} />
        <Chips legend="Signes de pollution" tone="alert" options={reference?.pollution} value={draft.pollution ?? []} onChange={(v) => set({ pollution: v })} />
      </Section>

      <Section title="Qui était là ?" hint="Une estimation suffit. Laissez vide si vous n’avez pas compté.">
        <div className="steppers">
          {reference?.attendance.map((a) => (
            <Stepper key={a.code} label={a.label} value={attendance[a.code] ?? null} onChange={(v) => set({ attendance: { ...attendance, [a.code]: v } })} />
          ))}
        </div>
      </Section>

      <Section title="Produits utilisés aujourd’hui" hint="Ils finissent en partie dans l’eau : Surfrider les suit.">
        <Chips legend="Produits" options={reference?.products} value={draft.products ?? []} onChange={(v) => set({ products: v })} />
        {draft.products?.includes('autre') && (
          <label className="field">
            <span className="field__label">Autre produit</span>
            <input value={draft.productsOther ?? ''} maxLength={120} onChange={(e) => set({ productsOther: e.target.value })} />
          </label>
        )}
      </Section>

      <Section title="Un mot de plus ?">
        <label className="field">
          <span className="sr-only">Remarques</span>
          <textarea rows={3} maxLength={500} value={draft.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Ex. eau marron après la pluie près de l’exutoire" />
        </label>
      </Section>

      {error && <p className="note note--bad" role="alert">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="btn btn--primary btn--block" disabled={sending}>
          {sending ? <Loader2 className="spin" size={20} aria-hidden="true" /> : <Send size={20} aria-hidden="true" />}
          Envoyer la session
        </button>
        {confirmDiscard ? (
          <div className="confirm">
            <span>Supprimer cette session sans l’envoyer ?</span>
            <button type="button" className="btn btn--small btn--danger" onClick={onDiscard}>Supprimer</button>
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setConfirmDiscard(false)}>Garder</button>
          </div>
        ) : (
          <button type="button" className="btn btn--ghost btn--block" onClick={() => setConfirmDiscard(true)}>
            <Trash2 size={18} aria-hidden="true" /> Supprimer sans envoyer
          </button>
        )}
      </div>
    </form>
  );
}
