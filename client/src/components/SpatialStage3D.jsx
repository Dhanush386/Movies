import React, { useEffect, useRef } from 'react';

/**
 * SpatialStage3D
 * Dynamically mounts design-taste-frontend WebGL 3D shaders (`dotted-globe` or `orb-sphere`)
 * onto a non-blocking spatial background layer for app screens, freeing WebGL contexts cleanly on unmount.
 */
export function SpatialStage3D({
  effect = 'dotted-globe',
  theme = 'light',
  className = '',
  seed = '19',
  params = null,
}) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (
      import.meta.env.MODE === 'test' ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return undefined;
    }

    const host = hostRef.current;
    if (!host) return undefined;

    let destroyed = false;
    let ctrl = null;

    const mountEffect = async () => {
      try {
        const fxUrl = `${window.location.origin}/assets/effects/fx.js`;
        const fxMod = await import(/* @vite-ignore */ fxUrl);
        if (destroyed || !hostRef.current) return;

        const palette =
          theme === 'dark'
            ? {
                bg: '#0b0c0e',
                surface: '#17181a',
                ink: '#eef0f3',
                muted: '#9ca3af',
                accent: '#1f2de6',
              }
            : {
                bg: '#eef0f3',
                surface: '#e2e5ea',
                ink: '#0b0c0e',
                muted: '#5d6470',
                accent: '#1f2de6',
              };

        const defaultParams =
          effect === 'dotted-globe'
            ? {
                speed: 3.2,
                size: 0.86,
                spacing: 7.5,
                dot: 1.15,
                arcs: 4.0,
                tilt: 18,
                glow: 0.55,
                calm: 0.45,
                calmX: 0.5,
                calmY: 0.52,
              }
            : {
                size: 0.42,
                rim: 0.9,
                innerContrast: 0.58,
                stars: 72,
                glow: 0.42,
                speed: 0.055,
                orbX: 0.78,
                orbY: 0.42,
                calm: 0.55,
                calmX: 0.35,
                calmY: 0.55,
              };

        ctrl = await fxMod.mount(hostRef.current, effect, {
          palette,
          seed,
          params: { ...defaultParams, ...(params || {}) },
        });
      } catch {
        // Fallback silently to clean base background when WebGL is unavailable
      }
    };

    mountEffect();

    return () => {
      destroyed = true;
      try {
        ctrl?.destroy?.();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [effect, theme, seed, params]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
}
