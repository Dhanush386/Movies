import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function drawSyncedCinemaFrame(ctx, w, h, elapsed, isMobilePortrait = false) {
  // Deep cinema sky & horizon gradient (golden dusk / cobalt night contrast)
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0, '#071126');
  sky.addColorStop(0.45, '#132b59');
  sky.addColorStop(0.82, '#c86a3a');
  sky.addColorStop(1, '#f3b667');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle volumetric sun/horizon disc moving gently with camera drift
  const driftX = Math.sin(elapsed * 0.35) * (w * 0.04);
  const sunX = w * 0.56 + driftX;
  const sunY = h * 0.52;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, w * 0.32);
  sunGlow.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
  sunGlow.addColorStop(0.25, 'rgba(247, 173, 92, 0.45)');
  sunGlow.addColorStop(1, 'rgba(19, 43, 89, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Layered silhouette mountain ridges for genuine widescreen film depth
  ctx.fillStyle = '#0e172c';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.68);
  ctx.lineTo(w * 0.24, h * 0.54);
  ctx.lineTo(w * 0.52, h * 0.63);
  ctx.lineTo(w * 0.78, h * 0.51);
  ctx.lineTo(w, h * 0.61);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Foreground dark reflective water / ocean horizon with shimmering highlights
  const water = ctx.createLinearGradient(0, h * 0.65, 0, h);
  water.addColorStop(0, '#0c162b');
  water.addColorStop(1, '#04060c');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  ctx.fillStyle = 'rgba(248, 194, 114, 0.24)';
  for (let i = 0; i < 8; i += 1) {
    const rw = (w * 0.22) * (1 - i * 0.09);
    const rx = sunX - rw / 2 + Math.sin(elapsed * 1.4 + i) * 6;
    const ry = h * 0.67 + i * (h * 0.032);
    ctx.fillRect(rx, ry, rw, 2.5);
  }

  // Letterbox cinema matte bars
  const barH = isMobilePortrait ? h * 0.14 : h * 0.09;
  ctx.fillStyle = '#06070a';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);

  // Crisp CineSync overlay telemetry HUD inside screen
  ctx.fillStyle = 'rgba(238, 240, 243, 0.9)';
  ctx.font = `600 ${Math.round(w * 0.028)}px "Host Grotesk", system-ui, sans-serif`;
  ctx.fillText('K7M2P9 · 1080P SYNC', w * 0.05, barH * 0.65);

  // Live green dot + timecode
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(w * 0.88, barH * 0.54, Math.max(3, w * 0.009), 0, Math.PI * 2);
  ctx.fill();

  // Bottom playback progress bar
  const progY = h - barH * 0.55;
  const progW = w * 0.72;
  const progX = w * 0.05;
  const pct = 0.28 + ((elapsed * 0.012) % 0.65);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(progX, progY, progW, Math.max(3, h * 0.01));
  ctx.fillStyle = '#1f2de6';
  ctx.fillRect(progX, progY, progW * pct, Math.max(3, h * 0.01));

  ctx.fillStyle = 'rgba(238,240,243,0.75)';
  ctx.font = `500 ${Math.round(w * 0.024)}px "JetBrains Mono", monospace`;
  ctx.fillText('00:42:18', w * 0.8, progY + h * 0.01);

  if (isMobilePortrait) {
    // Extra mobile chat bubbles under player preview
    ctx.fillStyle = '#0f1218';
    ctx.fillRect(w * 0.05, h * 0.74, w * 0.9, h * 0.075);
    ctx.fillStyle = '#eef0f3';
    ctx.font = `500 ${Math.round(w * 0.04)}px "Host Grotesk", sans-serif`;
    ctx.fillText('Rohan: Audio & video synced', w * 0.09, h * 0.787);
  }
}

function createKeyboardTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a0b0e';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#181b22';
  const rows = 5;
  const cols = 14;
  const padX = 16;
  const padY = 16;
  const keyW = (c.width - padX * 2) / cols - 4;
  const keyH = (c.height - padY * 2) / rows - 5;
  for (let r = 0; r < rows; r += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (r === rows - 1 && col >= 4 && col <= 9) {
        if (col === 4) {
          ctx.fillRect(padX + col * (keyW + 4), padY + r * (keyH + 5), keyW * 6 + 20, keyH);
        }
        continue;
      }
      ctx.fillRect(padX + col * (keyW + 4), padY + r * (keyH + 5), keyW, keyH);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function RealisticHero3D() {
  const containerRef = useRef(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (
      import.meta.env.MODE === 'test' ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      setWebglReady(false);
      return undefined;
    }

    const container = containerRef.current;
    if (!container) return undefined;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      pausedRef.current = true;
      setPaused(true);
    }

    let renderer = null;
    let scene = null;
    let camera = null;
    let envRT = null;
    let frameId = 0;
    let disposed = false;

    const disposables = [];
    const track = (item) => {
      disposables.push(item);
      return item;
    };

    try {
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 520;

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();

      // Studio HDR Environment reflections (PMREM + RoomEnvironment)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.85;
      roomEnv.dispose();
      pmrem.dispose();

      camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 40);
      const applyCameraFraming = (aspect) => {
        const pullBack = aspect < 1.15 ? 7.25 : 5.55;
        const elev = aspect < 1.15 ? 2.05 : 1.7;
        camera.position.set(0.28, elev, pullBack);
        camera.lookAt(0.24, 0.32, 0.12);
      };
      applyCameraFraming(w / h);

      // Studio Softbox Key + Cobalt Rim + Cool Ambient Fill
      const hemi = new THREE.HemisphereLight(0xf6f8fc, 0x161b26, 0.55);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.3);
      keyLight.position.set(3.2, 5.6, 3.8);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -3.2;
      keyLight.shadow.camera.right = 3.2;
      keyLight.shadow.camera.top = 3.2;
      keyLight.shadow.camera.bottom = -3.2;
      keyLight.shadow.bias = -0.0005;
      scene.add(keyLight);

      const rimLight = new THREE.SpotLight(0x2843ff, 5.5, 12, Math.PI * 0.35, 0.6, 1.2);
      rimLight.position.set(-3.4, 3.1, -2.5);
      scene.add(rimLight);

      const screenBounce = new THREE.PointLight(0x5272ff, 1.25, 4.5);
      screenBounce.position.set(-0.35, 0.85, 0.65);
      scene.add(screenBounce);

      // Floor Shadow Catcher + Subtle Studio Pedestal
      const shadowMat = track(new THREE.ShadowMaterial({ opacity: 0.28 }));
      const shadowFloor = new THREE.Mesh(
        track(new THREE.PlaneGeometry(14, 14)),
        shadowMat
      );
      shadowFloor.rotation.x = -Math.PI / 2;
      shadowFloor.position.y = -0.34;
      shadowFloor.receiveShadow = true;
      scene.add(shadowFloor);

      const pedestalMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x111319,
          metalness: 0.4,
          roughness: 0.16,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
        })
      );
      const pedestal = new THREE.Mesh(
        track(new THREE.CylinderGeometry(2.05, 2.16, 0.065, 64)),
        pedestalMat
      );
      pedestal.position.set(0.22, -0.375, 0.08);
      pedestal.receiveShadow = true;
      scene.add(pedestal);

      const ringMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x1f2de6,
          emissive: 0x1f2de6,
          emissiveIntensity: 0.65,
          metalness: 0.5,
          roughness: 0.25,
        })
      );
      const pedestalRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(2.06, 0.012, 16, 96)),
        ringMat
      );
      pedestalRing.rotation.x = Math.PI / 2;
      pedestalRing.position.set(0.22, -0.34, 0.08);
      scene.add(pedestalRing);

      // Root interactive rig group
      const rigGroup = new THREE.Group();
      scene.add(rigGroup);

      // Shared materials
      const aluminumMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x242933,
          metalness: 0.9,
          roughness: 0.22,
          clearcoat: 0.3,
          clearcoatRoughness: 0.25,
        })
      );
      const darkChassisMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x101217,
          metalness: 0.65,
          roughness: 0.38,
        })
      );
      const glassBezelMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x050609,
          metalness: 0.15,
          roughness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
        })
      );
      const titaniumMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x7b8699,
          metalness: 0.94,
          roughness: 0.18,
          clearcoat: 0.4,
        })
      );

      // Live synchronized CanvasTextures for Laptop (16:10) and Mobile Phone (9:16)
      const laptopCanvas = document.createElement('canvas');
      laptopCanvas.width = 640;
      laptopCanvas.height = 400;
      const laptopCtx = laptopCanvas.getContext('2d');
      drawSyncedCinemaFrame(laptopCtx, laptopCanvas.width, laptopCanvas.height, 0, false);
      const laptopTex = track(new THREE.CanvasTexture(laptopCanvas));
      laptopTex.colorSpace = THREE.SRGBColorSpace;

      const phoneCanvas = document.createElement('canvas');
      phoneCanvas.width = 360;
      phoneCanvas.height = 640;
      const phoneCtx = phoneCanvas.getContext('2d');
      drawSyncedCinemaFrame(phoneCtx, phoneCanvas.width, phoneCanvas.height, 0, true);
      const phoneTex = track(new THREE.CanvasTexture(phoneCanvas));
      phoneTex.colorSpace = THREE.SRGBColorSpace;

      const keyTex = track(createKeyboardTexture());

      // === 1. HOST LAPTOP ===
      const laptopGroup = new THREE.Group();
      laptopGroup.position.set(-0.52, -0.3, -0.18);
      laptopGroup.rotation.y = 0.34;
      rigGroup.add(laptopGroup);

      // Base deck
      const baseDeck = new THREE.Mesh(
        track(new RoundedBoxGeometry(2.24, 0.075, 1.48, 4, 0.028)),
        aluminumMat
      );
      baseDeck.castShadow = true;
      baseDeck.receiveShadow = true;
      laptopGroup.add(baseDeck);

      // Recessed keyboard bed
      const keyMat = track(
        new THREE.MeshStandardMaterial({
          map: keyTex,
          roughness: 0.55,
          metalness: 0.15,
        })
      );
      const keyBed = new THREE.Mesh(track(new THREE.PlaneGeometry(1.78, 0.72)), keyMat);
      keyBed.rotation.x = -Math.PI / 2;
      keyBed.position.set(0, 0.039, -0.18);
      laptopGroup.add(keyBed);

      // Glass Force Touch trackpad
      const padMesh = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.78, 0.008, 0.44, 2, 0.004)),
        glassBezelMat
      );
      padMesh.position.set(0, 0.037, 0.44);
      laptopGroup.add(padMesh);

      // Hinge clutch cylinder
      const hinge = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.028, 0.028, 1.82, 20)),
        darkChassisMat
      );
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(0, 0.042, -0.71);
      laptopGroup.add(hinge);

      // Lid Pivot
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.042, -0.71);
      lidPivot.rotation.x = -0.22;
      laptopGroup.add(lidPivot);

      const lidShell = new THREE.Mesh(
        track(new RoundedBoxGeometry(2.24, 1.46, 0.042, 4, 0.02)),
        aluminumMat
      );
      lidShell.position.set(0, 0.74, -0.02);
      lidShell.castShadow = true;
      lidPivot.add(lidShell);

      const bezelPlate = new THREE.Mesh(
        track(new RoundedBoxGeometry(2.18, 1.4, 0.01, 2, 0.005)),
        glassBezelMat
      );
      bezelPlate.position.set(0, 0.74, 0.003);
      lidPivot.add(bezelPlate);

      const laptopScreenMat = track(
        new THREE.MeshBasicMaterial({
          map: laptopTex,
          toneMapped: false,
        })
      );
      const laptopScreen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(2.08, 1.3)),
        laptopScreenMat
      );
      laptopScreen.position.set(0, 0.75, 0.01);
      lidPivot.add(laptopScreen);

      // === 2. GUEST SMARTPHONE ===
      const phoneGroup = new THREE.Group();
      phoneGroup.position.set(1.25, 0.48, 0.56);
      phoneGroup.rotation.set(-0.12, -0.44, 0.03);
      rigGroup.add(phoneGroup);

      const phoneBody = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.76, 1.54, 0.072, 5, 0.06)),
        titaniumMat
      );
      phoneBody.castShadow = true;
      phoneBody.receiveShadow = true;
      phoneGroup.add(phoneBody);

      const phoneGlass = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.71, 1.48, 0.012, 4, 0.045)),
        glassBezelMat
      );
      phoneGlass.position.set(0, 0, 0.034);
      phoneGroup.add(phoneGlass);

      const phoneScreenMat = track(
        new THREE.MeshBasicMaterial({
          map: phoneTex,
          toneMapped: false,
        })
      );
      const phoneScreen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.66, 1.38)),
        phoneScreenMat
      );
      phoneScreen.position.set(0, 0, 0.042);
      phoneGroup.add(phoneScreen);

      // Dynamic Island capsule + side volume buttons for hardware realism
      const island = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.18, 0.045, 0.006, 2, 0.02)),
        darkChassisMat
      );
      island.position.set(0, 0.62, 0.044);
      phoneGroup.add(island);

      const sideButton = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.018, 0.16, 0.022, 2, 0.008)),
        titaniumMat
      );
      sideButton.position.set(-0.382, 0.14, 0);
      phoneGroup.add(sideButton);

      // === 3. LIVE WEBRTC STREAM DATA ARC ===
      const streamCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.15, 0.76, -0.15),
        new THREE.Vector3(0.55, 1.32, 0.32),
        new THREE.Vector3(1.18, 0.65, 0.48)
      );
      const arcGeom = track(new THREE.TubeGeometry(streamCurve, 44, 0.014, 12, false));
      const arcMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x3b66ff,
          emissive: 0x1f2de6,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.45,
          roughness: 0.15,
        })
      );
      const streamArc = new THREE.Mesh(arcGeom, arcMat);
      rigGroup.add(streamArc);

      const pulseGeom = track(new THREE.SphereGeometry(0.036, 16, 16));
      const pulseMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
        })
      );
      const pulses = Array.from({ length: 5 }, (_, idx) => {
        const m = new THREE.Mesh(pulseGeom, pulseMat);
        rigGroup.add(m);
        return { mesh: m, offset: idx / 5 };
      });

      // Drag-to-orbit & smooth damped pointer tracking
      let targetRotY = 0;
      let targetRotX = 0;
      let currentRotY = 0;
      let currentRotX = 0;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;

      const onPointerDown = (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        container.setPointerCapture?.(e.pointerId);
      };
      const onPointerMove = (e) => {
        const rect = container.getBoundingClientRect();
        if (dragging) {
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          targetRotY = Math.max(-0.68, Math.min(0.68, targetRotY + dx * 0.008));
          targetRotX = Math.max(-0.24, Math.min(0.28, targetRotX + dy * 0.005));
        } else if (rect.width > 0 && rect.height > 0 && !pausedRef.current) {
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          targetRotY = nx * 0.24;
          targetRotX = ny * 0.12;
        }
      };
      const onPointerUp = () => {
        dragging = false;
      };
      const onPointerLeave = () => {
        dragging = false;
        targetRotY = 0;
        targetRotX = 0;
      };

      const dom = renderer.domElement;
      dom.addEventListener('pointerdown', onPointerDown);
      dom.addEventListener('pointermove', onPointerMove);
      dom.addEventListener('pointerup', onPointerUp);
      dom.addEventListener('pointerleave', onPointerLeave);

      // Resize observer
      const resize = () => {
        if (!container || !renderer || !camera) return;
        const nw = container.clientWidth || 560;
        const nh = container.clientHeight || 520;
        const aspect = nw / nh;
        camera.aspect = aspect;
        applyCameraFraming(aspect);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(container);

      // Pause automatically offscreen
      let visible = true;
      const io = new IntersectionObserver(
        (entries) => {
          visible = Boolean(entries[0]?.isIntersecting);
        },
        { threshold: 0.05 }
      );
      io.observe(container);

      const startTime = performance.now();
      let lastVideoRedraw = 0;

      const animate = (now) => {
        if (disposed) return;
        frameId = window.requestAnimationFrame(animate);
        if (!visible || document.visibilityState === 'hidden') return;

        const elapsed = pausedRef.current ? 0 : (now - startTime) * 0.001;

        if (!pausedRef.current) {
          // Hover levitation on phone + subtle camera sway
          phoneGroup.position.y = 0.48 + Math.sin(elapsed * 1.45) * 0.045;
          const idleYaw = Math.sin(elapsed * 0.48) * 0.075;
          currentRotY += (targetRotY + (dragging ? 0 : idleYaw) - currentRotY) * 0.07;
          currentRotX += (targetRotX - currentRotX) * 0.07;
          rigGroup.rotation.y = currentRotY;
          rigGroup.rotation.x = currentRotX;

          // Update live photonic packets along curve
          pulses.forEach((p) => {
            const t = (elapsed * 0.42 + p.offset) % 1;
            streamCurve.getPointAt(t, p.mesh.position);
            const scale = 0.65 + Math.sin(t * Math.PI) * 0.55;
            p.mesh.scale.setScalar(scale);
          });

          // Redraw synced movie CanvasTextures cleanly at ~20 fps
          if (now - lastVideoRedraw > 48) {
            lastVideoRedraw = now;
            drawSyncedCinemaFrame(laptopCtx, laptopCanvas.width, laptopCanvas.height, elapsed, false);
            drawSyncedCinemaFrame(phoneCtx, phoneCanvas.width, phoneCanvas.height, elapsed, true);
            laptopTex.needsUpdate = true;
            phoneTex.needsUpdate = true;
          }
        } else {
          // Even when paused, allow manual drag orbit inspection
          currentRotY += (targetRotY - currentRotY) * 0.1;
          currentRotX += (targetRotX - currentRotX) * 0.1;
          rigGroup.rotation.y = currentRotY;
          rigGroup.rotation.x = currentRotX;
        }

        renderer.render(scene, camera);
      };

      // Initial render frame right away
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(animate);

      return () => {
        disposed = true;
        if (frameId) window.cancelAnimationFrame(frameId);
        io.disconnect();
        ro.disconnect();
        dom.removeEventListener('pointerdown', onPointerDown);
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerup', onPointerUp);
        dom.removeEventListener('pointerleave', onPointerLeave);
        disposables.forEach((d) => d?.dispose?.());
        envRT?.dispose?.();
        renderer?.dispose?.();
        if (dom.parentNode === container) {
          container.removeChild(dom);
        }
      };
    } catch {
      setWebglReady(false);
      return undefined;
    }
  }, []);

  return (
    <div
      className="relative h-full w-full select-none overflow-hidden rounded-[inherit]"
      style={{
        background:
          'radial-gradient(85% 75% at 72% 28%, rgba(31, 45, 230, 0.22), rgba(226, 229, 234, 0.9) 64%, #e2e5ea 100%)',
      }}
      role="img"
      aria-label="Interactive 3D Watch Party Laptop and Mobile Phone Synchronized Screening"
    >
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        style={{ touchAction: 'pan-y' }}
      />

      {!webglReady && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="cinema-3d-frame w-full max-w-md bg-[#0b0c0e] p-5 text-[#eef0f3]">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-mono">Room K7M2P9</span>
              <span className="text-emerald-400">Live 1080p</span>
            </div>
            <div className="mt-3 aspect-video rounded-lg bg-gradient-to-br from-[#071126] via-[#1f2de6]/40 to-[#c86a3a]/60" />
          </div>
        </div>
      )}

      {webglReady && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? 'Play 3D studio animation' : 'Pause 3D studio animation'}
          className="absolute bottom-3.5 right-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-black/10 bg-white/90 text-[#0b0c0e] shadow-sm transition hover:bg-white"
        >
          {paused ? (
            <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
              <polygon points="3,2 10,6 3,10" fill="currentColor" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="2.5" y="2" width="2.4" height="8" rx="0.6" fill="currentColor" />
              <rect x="7.1" y="2" width="2.4" height="8" rx="0.6" fill="currentColor" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}
