/**
 * The lifebuoy: the one big control of the app. Tap to go in the water, tap to
 * come out. Sized for a wet thumb, readable in full sun.
 */
export function Buoy({ running, label, sub, children, onClick, disabled }) {
  return (
    <button type="button" className={`buoy${running ? ' buoy--running' : ''}`} onClick={onClick} disabled={disabled}>
      <span className="buoy__ring" aria-hidden="true" />
      <span className="buoy__face">
        {children}
        <span className="buoy__label">{label}</span>
        {sub && <span className="buoy__sub">{sub}</span>}
      </span>
    </button>
  );
}
