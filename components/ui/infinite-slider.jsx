'use client';

import { useEffect, useState } from 'react';
import { motion, useAnimationFrame, useMotionValue, useTransform } from 'framer-motion';
import useMeasure from 'react-use-measure';

export function InfiniteSlider({ children, gap = 48, speed = 42, speedOnHover = 14, className = '' }) {
  const [ref, bounds] = useMeasure();
  const x = useMotionValue(0);
  const [hovered, setHovered] = useState(false);
  const [reduced, setReduced] = useState(false);
  // The track holds two identical copies separated by `gap`. One copy plus its trailing gap
  // is exactly (trackWidth + gap) / 2, so the reset point is seamless with no visible jump.
  const loopWidth = (bounds.width + gap) / 2;

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useAnimationFrame((_, delta) => {
    if (!loopWidth || reduced) return;
    const next = x.get() - ((hovered ? speedOnHover : speed) * delta) / 1000;
    x.set(next <= -loopWidth ? next + loopWidth : next);
  });

  const transform = useTransform(x, (value) => `translate3d(${value}px,0,0)`);
  const items = Array.isArray(children) ? children : [children];

  return (
    <div className={`kit-infinite-slider ${className}`} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <motion.div ref={ref} className="kit-infinite-track" style={{ transform, gap }}>
        {[...items, ...items].map((child, index) => <div className="kit-infinite-item" key={index}>{child}</div>)}
      </motion.div>
    </div>
  );
}
