'use client';

/**
 * Lightweight local replacement for the decorative BorderBeam package.
 * Keeping it in the project avoids a runtime dependency for a purely visual effect.
 */
export function BorderBeam({ children, className = '', active = true, borderRadius = 24 }) {
  return (
    <div
      className={`local-border-beam ${active ? 'is-active' : ''} ${className}`}
      style={{ '--beam-radius': `${borderRadius}px` }}
    >
      <span className="local-border-beam-line" aria-hidden="true" />
      {children}
    </div>
  );
}
