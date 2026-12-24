export interface FreeMotionVideoScene {
  title: string;
  caption: string;
  skyTop: string;
  skyBottom: string;
  accentColor: string;
  glowColor: string;
  cameraMotion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'orbit';
  particleStyle: 'rain' | 'embers' | 'stars' | 'snow' | 'confetti' | 'mist' | 'none';
  motif: 'city' | 'mountains' | 'space' | 'ocean' | 'car' | 'abstract' | 'hero';
}

export interface FreeMotionVideoPlan {
  title: string;
  mood: 'cinematic' | 'epic' | 'chill' | 'cyberpunk' | 'nature';
  musicNotesHz: number[];
  scenes: FreeMotionVideoScene[];
}

export type VideoAnimationMode = 'cinematic' | 'product_ad' | 'character';
export type VideoCameraMotionOption =
  | 'auto'
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'orbit'
  | 'breathing';
export type VideoEffectOption =
  | 'auto'
  | 'light_sweep'
  | 'sparkles'
  | 'bokeh'
  | 'mist'
  | 'rain'
  | 'embers'
  | 'snow'
  | 'none';
export type VideoAudioStyle = 'ambient' | 'upbeat' | 'none';
export type VideoAspectRatioOption = '16:9' | '9:16' | '1:1';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

function createParticles(
  count: number,
  w: number,
  h: number,
  style: string
): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const isRain = style === 'rain';
    const isEmbers = style === 'embers';
    const isBokeh = style === 'bokeh' || style === 'light_sweep';
    const isSparkle = style === 'sparkles';
    list.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: isRain
        ? -1.5
        : isEmbers
          ? (Math.random() - 0.5) * 1.4
          : isBokeh
            ? (Math.random() - 0.5) * 0.45
            : (Math.random() - 0.5) * 0.65,
      vy: isRain
        ? 10 + Math.random() * 7
        : isEmbers
          ? -(1.2 + Math.random() * 2.2)
          : isBokeh
            ? -(0.2 + Math.random() * 0.55)
            : isSparkle
              ? (Math.random() - 0.5) * 0.35
              : 0.4 + Math.random() * 1.1,
      size: isRain
        ? 12 + Math.random() * 14
        : isBokeh
          ? 12 + Math.random() * 28
          : isSparkle
            ? 2 + Math.random() * 4.5
            : 1.5 + Math.random() * 3.5,
      alpha: isBokeh ? 0.08 + Math.random() * 0.16 : 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
    });
  }
  return list;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawMotifLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: FreeMotionVideoScene,
  progress: number
) {
  ctx.save();
  const orbX = w * (scene.cameraMotion === 'pan_right' ? 0.68 - progress * 0.08 : 0.65 + progress * 0.06);
  const orbY = h * 0.26;
  const orbRadius = Math.min(w, h) * 0.13;
  const orbGrad = ctx.createRadialGradient(orbX, orbY, orbRadius * 0.1, orbX, orbY, orbRadius * 2.2);
  orbGrad.addColorStop(0, '#ffffff');
  orbGrad.addColorStop(0.28, scene.glowColor || '#93c5fd');
  orbGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbRadius * 2.2, 0, Math.PI * 2);
  ctx.fill();

  const shiftX = (progress - 0.5) * (w * 0.06);

  if (scene.motif === 'city' || scene.motif === 'hero') {
    const buildingCount = 14;
    const bw = w / buildingCount;
    for (let i = -1; i <= buildingCount; i++) {
      const seed = Math.abs(Math.sin((i + 3) * 12.9898));
      const bh = h * (0.28 + seed * 0.42);
      const bx = i * bw + shiftX * 0.5;
      const by = h - bh;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(9, 13, 28, 0.92)' : 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(bx, by, bw + 2, bh);

      ctx.fillStyle = scene.accentColor || '#38bdf8';
      ctx.globalAlpha = 0.22 + seed * 0.25;
      for (let wy = by + 16; wy < h - 24; wy += 22) {
        for (let wx = bx + 8; wx < bx + bw - 10; wx += 14) {
          if ((wx + wy + i) % 5 === 0) {
            ctx.fillRect(wx, wy, 5, 8);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  } else if (scene.motif === 'mountains') {
    const layers = [
      { yBase: h * 0.56, amp: h * 0.16, color: 'rgba(15, 32, 48, 0.72)', factor: 0.3 },
      { yBase: h * 0.68, amp: h * 0.14, color: 'rgba(11, 24, 38, 0.88)', factor: 0.6 },
      { yBase: h * 0.8, amp: h * 0.1, color: 'rgba(6, 15, 26, 0.96)', factor: 1 },
    ];
    for (const layer of layers) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 40; x += 40) {
        const y =
          layer.yBase -
          Math.abs(Math.sin((x + shiftX * layer.factor) * 0.008)) * layer.amp -
          Math.cos((x - shiftX * layer.factor) * 0.015) * (layer.amp * 0.35);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = layer.color;
      ctx.fill();
    }
  } else if (scene.motif === 'ocean') {
    const horizon = h * 0.56;
    const waterGrad = ctx.createLinearGradient(0, horizon, 0, h);
    waterGrad.addColorStop(0, scene.skyBottom);
    waterGrad.addColorStop(1, '#020617');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizon, w, h - horizon);

    ctx.strokeStyle = scene.accentColor || '#38bdf8';
    for (let r = 0; r < 14; r++) {
      const wy = horizon + (r / 14) * (h - horizon);
      const waveLen = w * (0.08 + (r / 14) * 0.25);
      const offset = Math.sin(progress * Math.PI * 4 + r) * 28;
      ctx.globalAlpha = 0.2 + (1 - r / 14) * 0.4;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(orbX - waveLen / 2 + offset, wy);
      ctx.lineTo(orbX + waveLen / 2 + offset, wy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (scene.motif === 'car') {
    const horizonY = h * 0.54;
    ctx.fillStyle = 'rgba(7, 10, 22, 0.88)';
    ctx.fillRect(0, horizonY, w, h - horizonY);

    ctx.strokeStyle = scene.accentColor || '#f43f5e';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.45;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + i * 16, horizonY);
      ctx.lineTo(w / 2 + i * (w * 0.14), h);
      ctx.stroke();
    }
    for (let j = 0; j < 10; j++) {
      const t = (j / 10 + progress * 2) % 1;
      const y = horizonY + Math.pow(t, 2) * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    for (let ribbon = 0; ribbon < 3; ribbon++) {
      ctx.beginPath();
      const baseY = h * (0.42 + ribbon * 0.14);
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= w; x += 24) {
        const y =
          baseY +
          Math.sin(x * 0.008 + progress * Math.PI * 2 + ribbon) * 34 +
          Math.cos(x * 0.014 - progress * Math.PI * 2) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = scene.accentColor || '#6366f1';
      ctx.globalAlpha = 0.14 + ribbon * 0.06;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

export async function renderFreeMotionVideo(params: {
  plan: FreeMotionVideoPlan;
  durationSeconds: number;
  aspectRatio: VideoAspectRatioOption;
  resolution: '720p' | '1080p';
  refImageDataUrl?: string;
  animationMode?: VideoAnimationMode;
  cameraMotionOverride?: VideoCameraMotionOption;
  effectOverride?: VideoEffectOption;
  audioStyle?: VideoAudioStyle;
  showCaptions?: boolean;
  adHeadline?: string;
  adCta?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ blobUrl: string; mimeType: string }> {
  const {
    plan,
    durationSeconds,
    aspectRatio,
    resolution,
    refImageDataUrl,
    animationMode = 'cinematic',
    cameraMotionOverride = 'auto',
    effectOverride = 'auto',
    audioStyle = 'ambient',
    showCaptions = true,
    adHeadline,
    adCta,
    onProgress,
  } = params;

  const isVertical = aspectRatio === '9:16';
  const isSquare = aspectRatio === '1:1';
  const width = isSquare
    ? resolution === '1080p'
      ? 1080
      : 720
    : isVertical
      ? resolution === '1080p'
        ? 720
        : 540
      : resolution === '1080p'
        ? 1280
        : 960;
  const height = isSquare
    ? width
    : isVertical
      ? resolution === '1080p'
        ? 1280
        : 960
      : resolution === '1080p'
        ? 720
        : 540;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('HTML5 Canvas 2D is unavailable in this browser.');
  }

  let refImg: HTMLImageElement | null = null;
  if (refImageDataUrl) {
    refImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = refImageDataUrl;
    });
  }

  const scenes: FreeMotionVideoScene[] =
    plan.scenes.length > 0
      ? plan.scenes
      : [
          {
            title: plan.title || 'AI Motion Scene',
            caption: 'M2M Free AI Motion Video Engine',
            skyTop: '#090d1f',
            skyBottom: '#1e1b4b',
            accentColor: '#38bdf8',
            glowColor: '#818cf8',
            cameraMotion: 'zoom_in',
            particleStyle: 'stars',
            motif: 'city',
          },
        ];

  const fps = 30;
  const totalFrames = Math.max(60, Math.round(durationSeconds * fps));
  const canvasStream = canvas.captureStream(fps);

  // Synthesize background audio track if requested and WebAudio is available
  let audioCtx: AudioContext | null = null;
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (audioStyle !== 'none') {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        audioCtx = new AudioCtor();
        const dest = audioCtx.createMediaStreamDestination();
        const master = audioCtx.createGain();
        master.gain.setValueAtTime(audioStyle === 'upbeat' ? 0.1 : 0.08, audioCtx.currentTime);
        master.connect(dest);

        const notes =
          plan.musicNotesHz.length > 0
            ? plan.musicNotesHz
            : audioStyle === 'upbeat'
              ? [261.63, 329.63, 392.0, 523.25]
              : [220, 261.63, 329.63, 392];

        if (audioStyle === 'upbeat') {
          // Rhythmic gentle pulse suited for product ads
          const stepSec = 0.5;
          const totalSteps = Math.max(2, Math.floor(durationSeconds / stepSec));
          for (let step = 0; step < totalSteps; step++) {
            const t = audioCtx.currentTime + step * stepSec;
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.type = step % 4 === 0 ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(notes[step % notes.length], t);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(step % 2 === 0 ? 0.22 : 0.12, t + 0.04);
            g.gain.exponentialRampToValueAtTime(0.0001, t + stepSec * 0.88);
            osc.connect(g);
            g.connect(master);
            osc.start(t);
            osc.stop(t + stepSec);
          }
        } else {
          notes.slice(0, 4).forEach((freq, idx) => {
            if (!audioCtx) return;
            const osc = audioCtx.createOscillator();
            const oscGain = audioCtx.createGain();
            osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
            oscGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
            oscGain.gain.linearRampToValueAtTime(
              0.22 / Math.max(1, notes.length),
              audioCtx.currentTime + 1.1
            );
            oscGain.gain.setValueAtTime(
              0.22 / Math.max(1, notes.length),
              audioCtx.currentTime + Math.max(1.3, durationSeconds - 0.9)
            );
            oscGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + durationSeconds);
            osc.connect(oscGain);
            oscGain.connect(master);
            osc.start();
            osc.stop(audioCtx.currentTime + durationSeconds + 0.1);
          });
        }

        const audioTrack = dest.stream.getAudioTracks()[0];
        if (audioTrack) tracks.push(audioTrack);
      }
    } catch {
      // Video-only recording if WebAudio is blocked
    }
  }

  const combinedStream = new MediaStream(tracks);
  const candidateMimes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  const selectedMime =
    candidateMimes.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || '';

  const recorder = new MediaRecorder(
    combinedStream,
    selectedMime ? { mimeType: selectedMime, videoBitsPerSecond: 3_000_000 } : undefined
  );
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const resolveActiveEffect = (scene: FreeMotionVideoScene): string => {
    if (effectOverride !== 'auto') return effectOverride;
    if (animationMode === 'product_ad') return 'light_sweep';
    if (animationMode === 'character') return 'bokeh';
    return scene.particleStyle;
  };

  const particlesByScene = scenes.map((sc) => {
    const activeEffect = resolveActiveEffect(sc);
    if (activeEffect === 'none') return [];
    const count =
      activeEffect === 'bokeh' || activeEffect === 'light_sweep'
        ? 22
        : activeEffect === 'sparkles'
          ? 42
          : 75;
    return createParticles(count, width, height, activeEffect);
  });

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: selectedMime || 'video/webm' }));
    };
    recorder.onerror = () =>
      reject(new Error('Video encoder encountered a browser recording error.'));
  });

  recorder.start(200);

  const frameDelayMs = Math.round(1000 / fps);
  const effectiveHeadline = adHeadline?.trim() || '';
  const effectiveCta = adCta?.trim() || '';

  for (let frame = 0; frame < totalFrames; frame++) {
    const globalProgress = frame / Math.max(1, totalFrames - 1);
    const easeInOut = 0.5 - Math.cos(globalProgress * Math.PI) / 2;
    const scaledScene = globalProgress * scenes.length;
    const sceneIdx = Math.min(scenes.length - 1, Math.floor(scaledScene));
    const sceneProgress = Math.min(1, scaledScene - sceneIdx);
    const scene = scenes[sceneIdx];
    const activeEffect = resolveActiveEffect(scene);
    const particles = particlesByScene[sceneIdx];

    // 1. Background gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, scene.skyTop || '#090d1f');
    skyGrad.addColorStop(1, scene.skyBottom || '#1e1b4b');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Reference Photo Motion Animation OR Procedural Cinematic Layers
    if (refImg) {
      ctx.save();
      const imgAspect = refImg.naturalWidth / Math.max(1, refImg.naturalHeight);
      const canvasAspect = width / height;

      // For product_ad on mismatched aspect ratios, draw soft blurred backdrop + crisp hero frame
      const aspectMismatch = Math.max(imgAspect / canvasAspect, canvasAspect / imgAspect) > 1.45;
      if (animationMode === 'product_ad' && aspectMismatch) {
        const bgScale =
          imgAspect > canvasAspect
            ? height / refImg.naturalHeight
            : width / refImg.naturalWidth;
        const bgW = refImg.naturalWidth * bgScale * 1.15;
        const bgH = refImg.naturalHeight * bgScale * 1.15;
        ctx.save();
        ctx.filter = 'blur(26px) brightness(0.55) saturate(1.25)';
        ctx.drawImage(refImg, (width - bgW) / 2, (height - bgH) / 2, bgW, bgH);
        ctx.restore();
      }

      const fitContain = animationMode === 'product_ad' && aspectMismatch;
      const baseScale = fitContain
        ? Math.min(width / refImg.naturalWidth, height / refImg.naturalHeight) * 0.88
        : imgAspect > canvasAspect
          ? height / refImg.naturalHeight
          : width / refImg.naturalWidth;

      const resolvedMotion =
        cameraMotionOverride !== 'auto'
          ? cameraMotionOverride
          : animationMode === 'character'
            ? 'breathing'
            : animationMode === 'product_ad'
              ? 'orbit'
              : scene.cameraMotion;

      let zoom = 1.06;
      let tx = 0;
      let ty = 0;
      let rot = 0;

      if (resolvedMotion === 'zoom_in') {
        zoom = fitContain ? 0.96 + easeInOut * 0.14 : 1.04 + easeInOut * 0.18;
      } else if (resolvedMotion === 'zoom_out') {
        zoom = fitContain ? 1.12 - easeInOut * 0.14 : 1.22 - easeInOut * 0.16;
      } else if (resolvedMotion === 'pan_left') {
        zoom = fitContain ? 1.02 : 1.16;
        tx = (0.5 - easeInOut) * width * (fitContain ? 0.05 : 0.09);
      } else if (resolvedMotion === 'pan_right') {
        zoom = fitContain ? 1.02 : 1.16;
        tx = (easeInOut - 0.5) * width * (fitContain ? 0.05 : 0.09);
      } else if (resolvedMotion === 'breathing') {
        // Gentle organic character dolly + breathing sway
        const breath = Math.sin(globalProgress * Math.PI * 2 * Math.max(1.5, durationSeconds / 4));
        zoom = (fitContain ? 1.0 : 1.08) + easeInOut * 0.08 + breath * 0.018;
        tx = Math.sin(globalProgress * Math.PI * 2) * width * 0.018;
        ty = breath * height * 0.012;
        rot = Math.sin(globalProgress * Math.PI * 2) * 0.012;
      } else {
        // Smooth studio orbit
        zoom = (fitContain ? 0.98 : 1.12) + Math.sin(globalProgress * Math.PI) * 0.07;
        tx = Math.sin(globalProgress * Math.PI * 2) * width * 0.028;
        ty = Math.cos(globalProgress * Math.PI * 2) * height * 0.018;
        rot = Math.sin(globalProgress * Math.PI * 2) * 0.008;
      }

      const drawW = refImg.naturalWidth * baseScale * zoom;
      const drawH = refImg.naturalHeight * baseScale * zoom;

      ctx.translate(width / 2 + tx, height / 2 + ty);
      if (rot !== 0) ctx.rotate(rot);

      if (fitContain) {
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 42;
        ctx.shadowOffsetY = 18;
      }
      ctx.drawImage(refImg, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      // Mode-specific studio lighting overlays
      if (animationMode === 'product_ad' || activeEffect === 'light_sweep') {
        ctx.save();
        // Moving diagonal specular sheen
        const sweepPos = -0.35 + ((globalProgress * 1.6) % 1.7);
        const cx = width * sweepPos;
        const sheen = ctx.createLinearGradient(cx - width * 0.18, 0, cx + width * 0.18, height * 0.55);
        sheen.addColorStop(0, 'rgba(255,255,255,0)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.2)');
        sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      if (animationMode === 'character') {
        // Pulsing warm/cool rim glow around portrait
        ctx.save();
        const pulse = 0.08 + Math.sin(globalProgress * Math.PI * 4) * 0.05;
        const rim = ctx.createRadialGradient(
          width * (0.5 + Math.sin(globalProgress * Math.PI * 2) * 0.12),
          height * 0.32,
          width * 0.06,
          width * 0.5,
          height * 0.5,
          width * 0.72
        );
        rim.addColorStop(0, `rgba(255,255,255,${pulse})`);
        rim.addColorStop(0.6, 'rgba(56,189,248,0.03)');
        rim.addColorStop(1, 'rgba(2,6,23,0.48)');
        ctx.fillStyle = rim;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      } else {
        // Subtle vignette for crisp depth
        ctx.save();
        const tint = ctx.createRadialGradient(
          width * 0.5,
          height * 0.42,
          width * 0.1,
          width * 0.5,
          height * 0.5,
          width * 0.78
        );
        tint.addColorStop(0, 'rgba(255,255,255,0.05)');
        tint.addColorStop(1, 'rgba(2,6,23,0.38)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    } else {
      drawMotifLayer(ctx, width, height, scene, sceneProgress);
    }

    // 3. Atmospheric Particles / Effects
    if (particles.length > 0 && activeEffect !== 'none') {
      ctx.save();
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y > height + 30) p.y = -20;
        if (p.y < -30) p.y = height + 20;
        if (p.x > width + 30) p.x = -20;
        if (p.x < -30) p.x = width + 20;

        if (activeEffect === 'rain') {
          ctx.globalAlpha = p.alpha;
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 3, p.y + p.size);
          ctx.stroke();
        } else if (activeEffect === 'embers') {
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        } else if (activeEffect === 'mist') {
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = 'rgba(226, 232, 240, 1)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 7, 0, Math.PI * 2);
          ctx.fill();
        } else if (activeEffect === 'bokeh' || activeEffect === 'light_sweep') {
          const twinkle = 0.65 + Math.sin(globalProgress * Math.PI * 6 + p.phase) * 0.35;
          ctx.globalAlpha = p.alpha * twinkle;
          const bGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          bGrad.addColorStop(0, scene.glowColor || '#ffffff');
          bGrad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (activeEffect === 'sparkles') {
          const twinkle = Math.max(0.15, Math.sin(globalProgress * Math.PI * 10 + p.phase));
          ctx.globalAlpha = p.alpha * twinkle;
          ctx.fillStyle = '#fef9c3';
          const s = p.size * (0.7 + twinkle * 0.7);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s * 1.8);
          ctx.lineTo(p.x + s * 0.45, p.y - s * 0.45);
          ctx.lineTo(p.x + s * 1.8, p.y);
          ctx.lineTo(p.x + s * 0.45, p.y + s * 0.45);
          ctx.lineTo(p.x, p.y + s * 1.8);
          ctx.lineTo(p.x - s * 0.45, p.y + s * 0.45);
          ctx.lineTo(p.x - s * 1.8, p.y);
          ctx.lineTo(p.x - s * 0.45, p.y - s * 0.45);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = activeEffect === 'confetti' ? scene.accentColor : '#f8fafc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 4. Optional Lower-Third Headline & Product Ad CTA Badge
    const fadeIn = Math.min(1, frame / 15);
    const fadeOut = Math.min(1, (totalFrames - frame) / 15);
    const overlayAlpha = Math.min(fadeIn, fadeOut);

    if (showCaptions || effectiveHeadline || effectiveCta) {
      ctx.save();
      ctx.globalAlpha = overlayAlpha * 0.94;
      const footerH = Math.round(height * 0.16);
      const footerGrad = ctx.createLinearGradient(0, height - footerH * 1.45, 0, height);
      footerGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
      footerGrad.addColorStop(1, 'rgba(2, 6, 23, 0.88)');
      ctx.fillStyle = footerGrad;
      ctx.fillRect(0, height - footerH * 1.45, width, footerH * 1.45);

      const padX = Math.round(width * 0.04);
      const headlineText =
        effectiveHeadline || (showCaptions ? scene.caption.slice(0, 72) : '');
      const kickerText = effectiveHeadline
        ? animationMode === 'product_ad'
          ? 'FEATURED PRODUCT'
          : scene.title.toUpperCase()
        : `SCENE ${sceneIdx + 1}/${scenes.length} · ${scene.title.toUpperCase()}`;

      if (showCaptions || effectiveHeadline) {
        const kickerSize = Math.max(11, Math.round(width * 0.017));
        const headSize = Math.max(15, Math.round(width * 0.028));
        ctx.fillStyle = scene.accentColor || '#38bdf8';
        ctx.font = `700 ${kickerSize}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(kickerText, padX, height - footerH * 0.54);

        ctx.fillStyle = '#f8fafc';
        ctx.font = `700 ${headSize}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(headlineText.slice(0, 56), padX, height - footerH * 0.22);
      }

      if (effectiveCta) {
        const ctaFontSize = Math.max(12, Math.round(width * 0.019));
        ctx.font = `800 ${ctaFontSize}px system-ui, -apple-system, sans-serif`;
        const metrics = ctx.measureText(effectiveCta.toUpperCase());
        const btnW = Math.round(metrics.width + ctaFontSize * 2.1);
        const btnH = Math.round(ctaFontSize * 2.2);
        const slideOffset = Math.max(0, (1 - Math.min(1, frame / 24)) * 18);
        const btnX = width - padX - btnW;
        const btnY = height - Math.round(footerH * 0.58) - btnH / 2 + slideOffset;

        ctx.fillStyle = scene.accentColor || '#38bdf8';
        drawRoundedRect(ctx, btnX, btnY, btnW, btnH, btnH / 2);
        ctx.fill();

        ctx.fillStyle = '#020617';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(effectiveCta.toUpperCase(), btnX + btnW / 2, btnY + btnH / 2 + 1);
      }

      ctx.restore();
    }

    // Gentle black fade at very start/end
    if (overlayAlpha < 1) {
      ctx.save();
      ctx.fillStyle = `rgba(2,6,23,${(1 - overlayAlpha) * 0.85})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    if (onProgress && (frame % 5 === 0 || frame === totalFrames - 1)) {
      onProgress(Math.round(((frame + 1) / totalFrames) * 100));
    }

    await new Promise((r) => setTimeout(r, frameDelayMs));
  }

  recorder.stop();
  const blob = await recordingDone;
  if (audioCtx) {
    void audioCtx.close().catch(() => {});
  }

  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType: blob.type || 'video/webm',
  };
}
