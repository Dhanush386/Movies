import React, { useRef } from 'react';

/**
 * TiltPanel3D
 * Adds hardware-accelerated 3D perspective depth and subtle specular sheen on desktop fine pointers.
 * Remains completely flat on touch devices and reduced-motion setups.
 */
export function TiltPanel3D({ children, className = '', maxTilt = 3.2 }) {
  const cardRef = useRef(null);

  const canTilt = () => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return (
      window.matchMedia('(pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  };

  const handleMouseMove = (e) => {
    const el = cardRef.current;
    if (!el || !canTilt()) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * maxTilt * 2;
    const rx = (0.5 - py) * maxTilt * 2;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  return (
    <div className="stage-3d-perspective">
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`card-3d-surface ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
