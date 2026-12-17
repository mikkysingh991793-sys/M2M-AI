import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { gameAudio } from '../gameAudio';

export type ThreeMode = 'threejs_racer' | 'threejs_flight';

interface ThreeRacingGameProps {
  mode: ThreeMode;
  onScoreChange?: (score: number, level: number) => void;
  onGameOver: (finalScore: number, levelReached: number) => void;
}

interface TouchSteerState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  boost: boolean;
}

interface ActiveObstacle {
  mesh: THREE.Object3D;
  kind: 'barrier' | 'ring';
  hitRadius: number;
  collected: boolean;
}

function buildCompositeCyberCraft(): { group: THREE.Group; rotors: THREE.Mesh[] } {
  const group = new THREE.Group();
  const rotors: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.24,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x16c7df,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    metalness: 0.4,
    roughness: 0.2,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: 0x8055f7,
    emissive: 0x6d28d9,
    emissiveIntensity: 0.5,
    metalness: 0.5,
    roughness: 0.25,
  });

  // Main fuselage
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 2.5), bodyMat);
  group.add(hull);

  // Cockpit canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.34, 1.05), cyanMat);
  canopy.position.set(0, 0.3, -0.15);
  group.add(canopy);

  // Swept left & right wings
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.95), violetMat);
  leftWing.position.set(-1.05, -0.02, 0.35);
  leftWing.rotation.z = 0.1;
  group.add(leftWing);

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.95), violetMat);
  rightWing.position.set(1.05, -0.02, 0.35);
  rightWing.rotation.z = -0.1;
  group.add(rightWing);

  // Twin thruster pods
  const podGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.65, 12);
  podGeo.rotateX(Math.PI / 2);
  const leftPod = new THREE.Mesh(podGeo, cyanMat);
  leftPod.position.set(-0.42, 0, 1.32);
  group.add(leftPod);

  const rightPod = new THREE.Mesh(podGeo, cyanMat);
  rightPod.position.set(0.42, 0, 1.32);
  group.add(rightPod);

  return { group, rotors };
}

function buildCompositeQuadDrone(): { group: THREE.Group; rotors: THREE.Mesh[] } {
  const group = new THREE.Group();
  const rotors: THREE.Mesh[] = [];

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x172038,
    metalness: 0.68,
    roughness: 0.28,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x16c7df,
    emissive: 0x16c7df,
    emissiveIntensity: 0.9,
    metalness: 0.3,
    roughness: 0.2,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: 0x8055f7,
    emissive: 0x8055f7,
    emissiveIntensity: 0.55,
  });

  // Core chassis + gimbal nose
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 1.25), frameMat);
  group.add(core);

  const sensor = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), cyanMat);
  sensor.position.set(0, -0.02, -0.68);
  group.add(sensor);

  // 4 diagonal arms + spinning rotor rings
  const offsets: [number, number][] = [
    [-0.95, -0.82],
    [0.95, -0.82],
    [-0.95, 0.82],
    [0.95, 0.82],
  ];
  for (const [ox, oz] of offsets) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.25), frameMat);
    arm.position.set(ox * 0.5, 0.04, oz * 0.5);
    arm.lookAt(ox, 0.04, oz);
    group.add(arm);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 20), violetMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(ox, 0.14, oz);
    group.add(ring);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.02, 0.09), cyanMat);
    blade.position.set(ox, 0.16, oz);
    group.add(blade);
    rotors.push(blade);
  }

  return { group, rotors };
}

export function ThreeRacingGame({
  mode,
  onScoreChange,
  onGameOver,
}: ThreeRacingGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const touchRef = useRef<TouchSteerState>({
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  });

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [runSeed, setRunSeed] = useState(1);
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [shields, setShields] = useState(3);
  const [speedKmh, setSpeedKmh] = useState(280);
  const [gameEnded, setGameEnded] = useState(false);
  const [webglNote, setWebglNote] = useState<string | null>(null);
  const [webglFatalError, setWebglFatalError] = useState<string | null>(null);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onScoreRef = useRef(onScoreChange);
  onScoreRef.current = onScoreChange;
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;

  useEffect(() => {
    gameAudio.muted = muted;
  }, [muted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setGameEnded(false);
    setPaused(false);
    setScore(0);
    setLevel(1);
    setShields(3);
    setWebglFatalError(null);
    setWebglNote(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFatalError(
        'WebGL 3D acceleration is unavailable in this browser context. Try enabling hardware acceleration or use 2D Phaser / Board games.'
      );
      return;
    }

    // Detect software WebGL renderer cleanly without blocking UA
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/SwiftShader|llvmpipe|softpipe/i.test(gpuName)) {
        setWebglNote(`Running on software WebGL (${gpuName.slice(0, 40)})`);
      }
    } catch {
      // Ignore extension errors
    }

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090E1D');
    scene.fog = new THREE.FogExp2('#090E1D', 0.016);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 180);
    camera.position.set(0, 3.3, 7.6);
    camera.lookAt(0, 0.6, -12);

    // 3-point atmospheric lighting
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x101629, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(6, 12, 8);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x8055f7, 6, 42);
    rimLight.position.set(-5, 4, 2);
    scene.add(rimLight);

    // Track floor + rails
    const gridHelper = new THREE.GridHelper(180, 45, 0x16c7df, 0x1e293b);
    gridHelper.position.set(0, -0.7, -50);
    scene.add(gridHelper);

    const railGeo = new THREE.BoxGeometry(0.24, 0.35, 180);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x8055f7,
      emissive: 0x8055f7,
      emissiveIntensity: 0.7,
    });
    const leftRail = new THREE.Mesh(railGeo, railMat);
    leftRail.position.set(-6.5, -0.45, -55);
    scene.add(leftRail);
    const rightRail = new THREE.Mesh(railGeo, railMat);
    rightRail.position.set(6.5, -0.45, -55);
    scene.add(rightRail);

    // Player craft
    const craft =
      mode === 'threejs_flight' ? buildCompositeQuadDrone() : buildCompositeCyberCraft();
    craft.group.position.set(0, mode === 'threejs_flight' ? 1.4 : 0.1, 1.4);
    scene.add(craft.group);

    // Shared geometries/materials for obstacles & rings
    const barrierGeo = new THREE.BoxGeometry(2.1, 1.45, 0.9);
    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.55,
      metalness: 0.5,
      roughness: 0.3,
    });
    const ringGeo = new THREE.TorusGeometry(1.15, 0.14, 10, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x16c7df,
      emissive: 0x16c7df,
      emissiveIntensity: 0.95,
      metalness: 0.4,
      roughness: 0.2,
    });

    const objects: ActiveObstacle[] = [];
    const scratchCamTarget = new THREE.Vector3();

    let localScore = 0;
    let localLevel = 1;
    let localShields = 3;
    let boostTimer = 0;
    let invulnTimer = 0;
    let spawnCooldown = 0.5;
    let ended = false;
    let rafId = 0;
    let lastTime = performance.now();

    const spawnRow = () => {
      const laneX = (Math.random() - 0.5) * 9.5;
      const laneY = mode === 'threejs_flight' ? 0.5 + Math.random() * 3.4 : 0.25;
      const isRing = Math.random() < 0.45;
      if (isRing) {
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(laneX, mode === 'threejs_flight' ? laneY : 0.85, -105);
        scene.add(ring);
        objects.push({ mesh: ring, kind: 'ring', hitRadius: 1.75, collected: false });
      } else {
        const barrier = new THREE.Mesh(barrierGeo, barrierMat);
        barrier.position.set(laneX, laneY, -105);
        scene.add(barrier);
        objects.push({ mesh: barrier, kind: 'barrier', hitRadius: 1.45, collected: false });
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pausedRef.current || ended) {
        renderer.render(scene, camera);
        return;
      }

      const k = keysRef.current;
      const t = touchRef.current;
      const moveLeft = Boolean(k.ArrowLeft || k.KeyA || t.left);
      const moveRight = Boolean(k.ArrowRight || k.KeyD || t.right);
      const moveUp = Boolean(k.ArrowUp || k.KeyW || t.up);
      const moveDown = Boolean(k.ArrowDown || k.KeyS || t.down);
      const triggerBoost = Boolean(k.Space || t.boost);

      if (triggerBoost && boostTimer <= 0) {
        boostTimer = 0.8;
        gameAudio.playJump();
      }

      if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
      if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);

      const baseSpeed = 28 + localLevel * 5.5 + (boostTimer > 0 ? 16 : 0);
      setSpeedKmh(Math.round(baseSpeed * 9.5));

      const steerX = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
      craft.group.position.x = THREE.MathUtils.clamp(
        craft.group.position.x + steerX * dt * 11.5,
        -5.3,
        5.3
      );
      craft.group.rotation.z = THREE.MathUtils.lerp(craft.group.rotation.z, -steerX * 0.34, dt * 8);

      if (mode === 'threejs_flight') {
        const steerY = (moveUp ? 1 : 0) - (moveDown ? 1 : 0);
        craft.group.position.y = THREE.MathUtils.clamp(
          craft.group.position.y + steerY * dt * 6.5,
          0.35,
          4.2
        );
        craft.group.rotation.x = THREE.MathUtils.lerp(craft.group.rotation.x, steerY * 0.25, dt * 7);
        for (const blade of craft.rotors) {
          blade.rotation.y += dt * 26;
        }
      } else {
        craft.group.position.y = 0.1 + Math.sin(now * 0.008) * 0.06;
      }

      // Scroll track grid seamlessly
      gridHelper.position.z += baseSpeed * dt;
      if (gridHelper.position.z > -46) {
        gridHelper.position.z -= 4;
      }

      // Spawn obstacles & boost rings
      spawnCooldown -= dt;
      if (spawnCooldown <= 0) {
        spawnRow();
        spawnCooldown = Math.max(0.24, 0.72 - localLevel * 0.07);
      }

      localScore += Math.round(dt * (22 + localLevel * 6));
      const nextLevel = 1 + Math.floor(localScore / 1200);
      if (nextLevel > localLevel) {
        localLevel = nextLevel;
        gameAudio.playWin();
      }

      // Advance active entities & test collision
      for (let i = objects.length - 1; i >= 0; i--) {
        const item = objects[i];
        item.mesh.position.z += baseSpeed * dt;
        if (item.kind === 'ring') {
          item.mesh.rotation.z += dt * 2.5;
        }

        const dx = item.mesh.position.x - craft.group.position.x;
        const dy = item.mesh.position.y - craft.group.position.y;
        const dz = item.mesh.position.z - craft.group.position.z;
        const planarDist = Math.hypot(dx, mode === 'threejs_flight' ? dy : 0);

        if (!item.collected && Math.abs(dz) < 1.25 && planarDist < item.hitRadius) {
          item.collected = true;
          if (item.kind === 'ring') {
            localScore += 180;
            boostTimer = Math.max(boostTimer, 0.65);
            gameAudio.playPickup();
            scene.remove(item.mesh);
            objects.splice(i, 1);
            continue;
          } else if (invulnTimer <= 0) {
            invulnTimer = 1.2;
            localShields -= 1;
            gameAudio.playHit();
            scene.remove(item.mesh);
            objects.splice(i, 1);
            if (localShields <= 0) {
              ended = true;
              setShields(0);
              setScore(localScore);
              setLevel(localLevel);
              setGameEnded(true);
              gameAudio.playFail();
              onScoreRef.current?.(localScore, localLevel);
              onGameOverRef.current(localScore, localLevel);
              break;
            }
            continue;
          }
        }

        if (item.mesh.position.z > 10) {
          scene.remove(item.mesh);
          objects.splice(i, 1);
        }
      }

      // Flash player mesh during brief invulnerability
      craft.group.visible = invulnTimer <= 0 || Math.floor(invulnTimer * 12) % 2 === 0;

      // Smooth follow camera
      scratchCamTarget.set(
        craft.group.position.x * 0.45,
        craft.group.position.y + 2.7,
        7.5
      );
      camera.position.lerp(scratchCamTarget, dt * 6);
      camera.lookAt(craft.group.position.x * 0.65, craft.group.position.y + 0.35, -14);

      setScore(localScore);
      setLevel(localLevel);
      setShields(localShields);
      onScoreRef.current?.(localScore, localLevel);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
      barrierGeo.dispose();
      barrierMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [mode, runSeed]);

  const bindTouch = (key: keyof TouchSteerState) => ({
    onPointerDown: () => {
      touchRef.current[key] = true;
    },
    onPointerUp: () => {
      touchRef.current[key] = false;
    },
    onPointerLeave: () => {
      touchRef.current[key] = false;
    },
    onPointerCancel: () => {
      touchRef.current[key] = false;
    },
  });

  if (webglFatalError) {
    return (
      <div className="p-8 rounded-2xl border border-amber-500/30 bg-[#101629] text-white text-center space-y-3">
        <p className="text-sm font-semibold text-amber-300">WebGL 3D Renderer Notice</p>
        <p className="text-xs text-[#A4ADC2] max-w-md mx-auto">{webglFatalError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Solid Three.js Telemetry Bar (No backdrop-filter over WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#101629] border border-[#8055F7]/35 text-white">
        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
          <span>
            SCORE: <strong className="text-[#16C7DF]">{score.toLocaleString()}</strong>
          </span>
          <span>
            SECTOR: <strong className="text-[#8055F7]">{level}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-[#A4ADC2]">
            <Gauge className="w-3.5 h-3.5 text-[#16C7DF]" />
            <strong className="text-white">{speedKmh}</strong> km/h
          </span>
          <span>
            HULL: <strong className="text-emerald-400">{'♥'.repeat(Math.max(0, shields))}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {webglNote && (
            <span className="hidden md:inline text-[11px] text-amber-300 mr-2">{webglNote}</span>
          )}
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42] text-xs font-semibold inline-flex items-center gap-1"
          >
            {paused ? <Play className="w-3.5 h-3.5 text-[#16C7DF]" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute 3D audio' : 'Mute 3D audio'}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42]"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-[#16C7DF]" />}
          </button>
          <button
            type="button"
            onClick={() => setRunSeed((s) => s + 1)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg border border-white/15 bg-[#172038] hover:bg-[#202B42] text-xs font-semibold inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>
        </div>
      </div>

      {/* Three.js WebGL Stage */}
      <div className="relative rounded-2xl overflow-hidden border border-[#8055F7]/40 bg-[#090E1D] shadow-2xl">
        <div
          ref={mountRef}
          className="w-full aspect-[16/9] min-h-[290px] max-h-[520px] touch-none select-none"
        />

        {paused && !gameEnded && (
          <div className="absolute inset-0 bg-[#101629]/90 flex flex-col items-center justify-center gap-3 text-white">
            <p className="font-display text-xl font-bold">Simulation Paused</p>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="min-h-[44px] px-6 py-2 rounded-xl m2m-gradient-primary text-white text-sm font-bold"
            >
              Resume
            </button>
          </div>
        )}

        {gameEnded && (
          <div className="absolute inset-0 bg-[#101629]/92 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-widest text-[#16C7DF]">3D Run Finished</p>
            <h3 className="font-display text-2xl sm:text-3xl font-extrabold">
              Score: {score.toLocaleString()}
            </h3>
            <p className="text-xs sm:text-sm text-[#A4ADC2]">
              Reached Sector {level} · Verified score check triggered
            </p>
            <button
              type="button"
              onClick={() => setRunSeed((s) => s + 1)}
              className="mt-2 min-h-[44px] px-6 py-2.5 rounded-xl m2m-gradient-primary text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Race Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Responsive Touch Steering + Nitro Pad */}
      <div className="flex items-center justify-between gap-3 px-2 select-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Steer Left"
            {...bindTouch('left')}
            className="min-h-[50px] min-w-[54px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#16C7DF] active:text-[#101629]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Steer Right"
            {...bindTouch('right')}
            className="min-h-[50px] min-w-[54px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#16C7DF] active:text-[#101629]"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          {mode === 'threejs_flight' && (
            <>
              <button
                type="button"
                aria-label="Pitch Up"
                {...bindTouch('up')}
                className="min-h-[50px] min-w-[54px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Pitch Down"
                {...bindTouch('down')}
                className="min-h-[50px] min-w-[54px] rounded-xl bg-[#172038] border border-white/15 text-white flex items-center justify-center active:bg-[#8055F7]"
              >
                <ArrowDown className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          {...bindTouch('boost')}
          className="min-h-[52px] px-5 rounded-2xl m2m-gradient-primary text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 active:scale-95"
        >
          <Zap className="w-4 h-4" />
          <span>NITRO BOOST</span>
        </button>
      </div>
    </div>
  );
}
