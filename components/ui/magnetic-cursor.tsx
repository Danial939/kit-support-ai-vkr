'use client';

import React, { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { vec2 } from 'vecteur/2d';

export interface MagneticCursorProps {
  children: React.ReactNode;
  magneticFactor?: number;
  lerpAmount?: number;
  hoverPadding?: number;
  hoverAttribute?: string;
  cursorSize?: number;
  cursorColor?: string;
  blendMode?: 'difference' | 'exclusion' | 'normal' | 'screen' | 'overlay';
  cursorClassName?: string;
  shape?: 'circle' | 'square' | 'rounded-square';
  disableOnTouch?: boolean;
  speedMultiplier?: number;
  maxScaleX?: number;
  maxScaleY?: number;
  contrastBoost?: number;
}

/** Desktop-only magnetic pointer. It leaves native touch and keyboard interaction intact. */
export function MagneticCursor({
  children,
  lerpAmount = 0.12,
  magneticFactor = 0.22,
  hoverPadding = 12,
  hoverAttribute = 'data-magnetic',
  cursorSize = 17,
  cursorColor = '#ffffff',
  blendMode = 'difference',
  cursorClassName = '',
  shape = 'circle',
  disableOnTouch = true,
  speedMultiplier = 0.018,
  maxScaleX = 0.45,
  maxScaleY = 0.22,
  contrastBoost = 1,
}: MagneticCursorProps) {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cursorEl = cursorRef.current;
    if (!cursorEl) return;

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if ((disableOnTouch && isTouch) || !isFinePointer || prefersReducedMotion) return;

    const current = vec2(-100, -100);
    const target = vec2(-100, -100);
    const previous = vec2(-100, -100);
    const state = { hovered: false, detaching: false };
    const cleanup: Array<() => void> = [];

    gsap.set(cursorEl, { xPercent: -50, yPercent: -50, opacity: 0 });
    document.body.classList.add('has-magnetic-cursor');

    const update = () => {
      if (state.hovered) return;
      current.lerp(target, lerpAmount);
      const dx = current.x - previous.x;
      const dy = current.y - previous.y;
      previous.x = current.x;
      previous.y = current.y;
      const speed = Math.hypot(dx, dy) * speedMultiplier;
      gsap.set(cursorEl, {
        x: current.x,
        y: current.y,
        scaleX: 1 + Math.min(speed, maxScaleX),
        scaleY: 1 - Math.min(speed, maxScaleY),
        rotate: Math.atan2(dy, dx) * (180 / Math.PI),
        overwrite: 'auto',
      });
    };

    const initializePosition = (event: PointerEvent) => {
      current.x = event.clientX;
      current.y = event.clientY;
      target.x = event.clientX;
      target.y = event.clientY;
      previous.x = event.clientX;
      previous.y = event.clientY;
      gsap.set(cursorEl, { x: event.clientX, y: event.clientY, opacity: 1 });
    };

    const onMouseMove = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
      const inside = event.clientX >= 0 && event.clientX <= window.innerWidth && event.clientY >= 0 && event.clientY <= window.innerHeight;
      gsap.to(cursorEl, { opacity: inside ? 1 : 0, duration: 0.18, overwrite: 'auto' });
      const targetElement = event.target as HTMLElement | null;
      if (targetElement && ['INPUT', 'TEXTAREA'].includes(targetElement.tagName)) {
        gsap.to(cursorEl, { scaleX: 0.72, scaleY: 1.25, duration: 0.2, overwrite: 'auto' });
      }
    };

    const handleMouseLeave = () => gsap.to(cursorEl, { opacity: 0, duration: 0.2 });
    const handleMouseEnter = () => gsap.to(cursorEl, { opacity: 1, duration: 0.2 });

    gsap.ticker.add(update);
    window.addEventListener('pointermove', initializePosition, { once: true });
    window.addEventListener('pointermove', onMouseMove);
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('mouseenter', handleMouseEnter);

    const magneticElements = Array.from(document.querySelectorAll<HTMLElement>(`[${hoverAttribute}]`));
    magneticElements.forEach((element) => {
      const xTo = gsap.quickTo(element, 'x', { duration: 0.8, ease: 'elastic.out(1, 0.36)' });
      const yTo = gsap.quickTo(element, 'y', { duration: 0.8, ease: 'elastic.out(1, 0.36)' });

      const handlePointerEnter = () => {
        state.hovered = true;
        state.detaching = false;
        const bounds = element.getBoundingClientRect();
        const computed = window.getComputedStyle(element);
        const color = element.getAttribute('data-magnetic-color') || cursorColor;
        const padding = hoverPadding * (1 + magneticFactor);
        gsap.killTweensOf(cursorEl);
        gsap.to(cursorEl, {
          x: bounds.left + bounds.width / 2,
          y: bounds.top + bounds.height / 2,
          width: bounds.width + padding * 2,
          height: bounds.height + padding * 2,
          borderRadius: computed.borderRadius || '999px',
          backgroundColor: color,
          scaleX: 1,
          scaleY: 1,
          rotate: 0,
          duration: 0.28,
          ease: 'power3.out',
          overwrite: 'all',
        });
      };

      const handlePointerMove = (event: PointerEvent) => {
        const bounds = element.getBoundingClientRect();
        xTo((event.clientX - (bounds.left + bounds.width / 2)) * magneticFactor);
        yTo((event.clientY - (bounds.top + bounds.height / 2)) * magneticFactor);
      };

      const handlePointerLeave = (event: PointerEvent) => {
        target.x = event.clientX;
        target.y = event.clientY;
        current.x = event.clientX;
        current.y = event.clientY;
        previous.x = event.clientX;
        previous.y = event.clientY;
        state.hovered = false;
        state.detaching = true;
        gsap.killTweensOf(cursorEl);
        gsap.to(cursorEl, {
          width: cursorSize,
          height: cursorSize,
          borderRadius: shape === 'circle' ? '50%' : shape === 'square' ? '0' : '9px',
          backgroundColor: cursorColor,
          scaleX: 1,
          scaleY: 1,
          duration: 0.32,
          ease: 'power3.out',
          overwrite: 'all',
          onComplete: () => { state.detaching = false; },
        });
        xTo(0);
        yTo(0);
      };

      element.addEventListener('pointerenter', handlePointerEnter);
      element.addEventListener('pointermove', handlePointerMove);
      element.addEventListener('pointerleave', handlePointerLeave);
      cleanup.push(() => {
        element.removeEventListener('pointerenter', handlePointerEnter);
        element.removeEventListener('pointermove', handlePointerMove);
        element.removeEventListener('pointerleave', handlePointerLeave);
        gsap.killTweensOf(element);
      });
    });

    return () => {
      gsap.ticker.remove(update);
      window.removeEventListener('pointermove', initializePosition);
      window.removeEventListener('pointermove', onMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('mouseenter', handleMouseEnter);
      cleanup.forEach((dispose) => dispose());
      gsap.killTweensOf(cursorEl);
      document.body.classList.remove('has-magnetic-cursor');
    };
  }, [
    disableOnTouch, hoverAttribute, hoverPadding, magneticFactor, lerpAmount,
    cursorColor, cursorSize, shape, speedMultiplier, maxScaleX, maxScaleY,
  ]);

  const styles: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    zIndex: 10000,
    pointerEvents: 'none',
    willChange: 'transform, width, height, border-radius',
    backgroundColor: cursorColor,
    mixBlendMode: blendMode,
    width: cursorSize,
    height: cursorSize,
    borderRadius: shape === 'circle' ? '50%' : shape === 'square' ? '0' : '9px',
    backdropFilter: contrastBoost !== 1 ? `contrast(${contrastBoost})` : 'none',
    WebkitBackdropFilter: contrastBoost !== 1 ? `contrast(${contrastBoost})` : 'none',
  };

  return (
    <>
      <div ref={cursorRef} className={`magnetic-cursor ${cursorClassName}`} style={styles} aria-hidden="true" />
      {children}
    </>
  );
}
