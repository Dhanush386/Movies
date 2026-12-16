import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * TheaterStage3D
 * Real-time Three.js PBR 3D Cinema Auditorium backdrop rendered around the crisp native <video> screen.
 * Samples left/center/right frame colors from the active <video> element to drive reflective obsidian
 * stage floor illumination, acoustic side-wall bounce lighting, and volumetric projector rays.
 */
export function TheaterStage3D({ videoRef, isPlaying }) {
  const containerRef = useRef(null);
  const videoRefLatest = useRef(videoRef);
  const playingRef = useRef(isPlaying);

  useEffect(() => {
    videoRefLatest.current = videoRef;
  }, [videoRef]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (
      import.meta.env.MODE === 'test' ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return undefined;
    }

    const container = containerRef.current;
    if (!container) return undefined;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer = null;
    let scene = null;
    let camera = null;
    let frameId = 0;
    let disposed = false;
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };

    try {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x050609, 0.095);

      camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 35);
      camera.position.set(0, 0.45, 5.4);
      camera.lookAt(0, 0.08, -1.2);

      const ambient = new THREE.AmbientLight(0x111524, 0.75);
      scene.add(ambient);

      // Dynamic screen-driven color bounce lights
      const leftScreenLight = new THREE.PointLight(0x2843ff, 5.5, 11, 1.4);
      leftScreenLight.position.set(-2.3, 0.55, -1.1);
      scene.add(leftScreenLight);

      const rightScreenLight = new THREE.PointLight(0x2843ff, 5.5, 11, 1.4);
      rightScreenLight.position.set(2.3, 0.55, -1.1);
      scene.add(rightScreenLight);

      const centerScreenLight = new THREE.PointLight(0x5272ff, 4.2, 12, 1.4);
      centerScreenLight.position.set(0, 0.7, -0.9);
      scene.add(centerScreenLight);

      // Reflective obsidian auditorium stage floor
      const floorMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x090b10,
          metalness: 0.42,
          roughness: 0.16,
          clearcoat: 0.95,
          clearcoatRoughness: 0.1,
        })
      );
      const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(24, 16)), floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, -1.25, -2.0);
      scene.add(floor);

      // Subtle glowing cobalt architectural stage trim strip
      const stageStripMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x1f2de6,
          transparent: true,
          opacity: 0.55,
        })
      );
      const stageStrip = new THREE.Mesh(
        track(new THREE.BoxGeometry(7.2, 0.018, 0.04)),
        stageStripMat
      );
      stageStrip.position.set(0, -1.23, -1.55);
      scene.add(stageStrip);

      // Acoustic angled wall baffle ribs along left and right auditorium walls
      const baffleMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x12151e,
          metalness: 0.5,
          roughness: 0.42,
        })
      );
      const ribGeom = track(new RoundedBoxGeometry(0.22, 4.6, 0.48, 2, 0.04));
      for (let side of [-1, 1]) {
        for (let i = 0; i < 4; i += 1) {
          const rib = new THREE.Mesh(ribGeom, baffleMat);
          rib.position.set(side * (4.15 + i * 0.28), 0.35, -0.4 + i * 1.15);
          rib.rotation.y = side * -0.26;
          scene.add(rib);
        }
      }

      // Foreground theater row silhouettes at bottom edge for cinema seating depth
      const seatMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x0b0d13,
          metalness: 0.2,
          roughness: 0.72,
        })
      );
      const seatGeom = track(new RoundedBoxGeometry(0.86, 0.65, 0.34, 3, 0.08));
      for (let i = -3; i <= 3; i += 1) {
        const seat = new THREE.Mesh(seatGeom, seatMat);
        seat.position.set(i * 0.96, -1.22, 2.55 + Math.abs(i) * 0.05);
        seat.rotation.x = -0.14;
        scene.add(seat);
      }

      // Overhead translucent projector volumetric beam cone
      const beamMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x3b60ff,
          transparent: true,
          opacity: 0.045,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamCone = new THREE.Mesh(
        track(new THREE.ConeGeometry(2.65, 6.2, 32, 1, true)),
        beamMat
      );
      beamCone.position.set(0, 1.55, 0.85);
      beamCone.rotation.x = Math.PI * 0.56;
      scene.add(beamCone);

      // Tiny offscreen canvas to sample live video frame edge colors
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = 12;
      sampleCanvas.height = 6;
      const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

      const targetLeft = new THREE.Color(0x1f2de6);
      const targetCenter = new THREE.Color(0x415eff);
      const targetRight = new THREE.Color(0x1f2de6);
      const curLeft = new THREE.Color(0x1f2de6);
      const curCenter = new THREE.Color(0x415eff);
      const curRight = new THREE.Color(0x1f2de6);

      let targetCamX = 0;
      let targetCamY = 0.45;
      const onMouseMove = (e) => {
        if (reducedMotion) return;
        const rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        targetCamX = nx * 0.42;
        targetCamY = 0.45 - ny * 0.22;
      };
      window.addEventListener('mousemove', onMouseMove, { passive: true });

      const resize = () => {
        if (!container || !renderer || !camera) return;
        const nw = container.clientWidth || 960;
        const nh = container.clientHeight || 540;
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(container);

      let lastSample = 0;
      const animate = (now) => {
        if (disposed) return;
        frameId = window.requestAnimationFrame(animate);
        if (document.visibilityState === 'hidden') return;

        // Sample video frame RGB smoothly at ~10 fps while playing
        const vEl = videoRefLatest.current?.current;
        if (
          vEl &&
          vEl.readyState >= 2 &&
          vEl.videoWidth > 0 &&
          sampleCtx &&
          now - lastSample > 100
        ) {
          lastSample = now;
          try {
            sampleCtx.drawImage(vEl, 0, 0, 12, 6);
            const data = sampleCtx.getImageData(0, 2, 12, 2).data;
            // Average columns 1..2 (left), 5..6 (center), 9..10 (right)
            const avgCol = (cStart) => {
              let r = 0;
              let g = 0;
              let b = 0;
              for (let row = 0; row < 2; row += 1) {
                for (let c = cStart; c < cStart + 2; c += 1) {
                  const idx = (row * 12 + c) * 4;
                  r += data[idx];
                  g += data[idx + 1];
                  b += data[idx + 2];
                }
              }
              return [r / 1020, g / 1020, b / 1020];
            };
            const [lr, lg, lb] = avgCol(1);
            const [cr, cg, cb] = avgCol(5);
            const [rr, rg, rb] = avgCol(9);
            // Keep rich saturation even on dark movie scenes
            targetLeft.setRGB(Math.max(0.06, lr), Math.max(0.08, lg), Math.max(0.18, lb));
            targetCenter.setRGB(Math.max(0.08, cr), Math.max(0.12, cg), Math.max(0.26, cb));
            targetRight.setRGB(Math.max(0.06, rr), Math.max(0.08, rg), Math.max(0.18, rb));
          } catch {
            // Cross-origin or empty decode frame fallback cleanly
          }
        }

        curLeft.lerp(targetLeft, 0.08);
        curCenter.lerp(targetCenter, 0.08);
        curRight.lerp(targetRight, 0.08);

        leftScreenLight.color.copy(curLeft);
        centerScreenLight.color.copy(curCenter);
        rightScreenLight.color.copy(curRight);
        beamMat.color.copy(curCenter);
        beamMat.opacity = playingRef.current ? 0.065 : 0.03;

        camera.position.x += (targetCamX - camera.position.x) * 0.06;
        camera.position.y += (targetCamY - camera.position.y) * 0.06;
        camera.lookAt(0, 0.08, -1.2);

        renderer.render(scene, camera);
      };

      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(animate);

      return () => {
        disposed = true;
        if (frameId) window.cancelAnimationFrame(frameId);
        ro.disconnect();
        window.removeEventListener('mousemove', onMouseMove);
        disposables.forEach((d) => d?.dispose?.());
        renderer?.dispose?.();
        if (renderer?.domElement?.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch {
      return undefined;
    }
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-6 -bottom-10 -top-6 -z-10 overflow-hidden rounded-3xl"
    />
  );
}
