'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Монохромный луч по контуру. Анимация включается только пока блок виден на экране,
 * поэтому при прокрутке не перерисовываются скрытые карточки.
 */
export function BorderBeam({ children, className = '', active = true, borderRadius = 24 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '120px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const animate = active && visible;
  return (
    <div ref={ref} className={`local-border-beam ${className}`.trim()} style={{ '--beam-radius': `${borderRadius}px` }}>
      {children}
      <span className={`local-border-beam-line${animate ? ' is-active' : ''}`} aria-hidden="true" />
    </div>
  );
}

export default BorderBeam;
