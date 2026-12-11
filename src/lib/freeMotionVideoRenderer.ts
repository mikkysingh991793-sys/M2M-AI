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

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

function createParticles(count: number, w: number, h: number, style: FreeMotionVideoScene['particleStyle']): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const isRain = style === 'rain';
    const isEmbers = style === 'embers';
    list.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: isRain ? -1.5 : isEmbers ? (Math.random() - 0.5) * 1.4 : (Math.random() - 0.5) * 0.6,
      vy: isRain ? 10 + Math.random() * 7 : isEmbers ? -(1.2 + Math.random() * 2.2) : 0.4 + Math.random() * 1.1,
      size: isRain ? 12 + Math.random() * 14 : 1.5 + Math.random() * 3.5,
      alpha: 0.25 + Math.random() * 0.65,
    });
  }
  return list;
}

function drawMotifLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: FreeMotionVideoScene,
  progress: number
) {
  ctx.save();
  // Atmospheric celestial orb / moon / sun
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
    // Distant skyline silhouettes with lit windows
    const buildingCount = 14;
    const bw = w / buildingCount;
    for (let i = -1; i <= buildingCount; i++) {
      const seed = Math.abs(Math.sin((i + 3) * 12.9898));
      const bh = h * (0.28 + seed * 0.42);
      const bx = i * bw + shiftX * 0.5;
      const by = h - bh;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(9, 13, 28, 0.92)' : 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(bx, by, bw + 2, bh);

      // Subtle window lights
      ctx.fillStyle = scene.accentColor || '#38bdf8';
      ctx.globalAlpha = 0.22 + (seed * 0.25);
      for (let wy = by + 16; wy < h - 24; wy += 22) {
        for (let wx = bx + 8; wx < bx + bw - 10; wx += 14) {
          if (((wx + wy + i) % 5) === 0) {
            ctx.fillRect(wx, wy, 5, 8);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  } else if (scene.motif === 'mountains') {
    // Layered mountain ridges + waterfall/mist shimmer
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
    // Neon retro perspective highway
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
      const t = ((j / 10) + progress * 2) % 1;
      const y = horizonY + Math.pow(t, 2) * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    // Dynamic flowing aurora / space nebula waves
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
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p';
  refImageDataUrl?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ blobUrl: string; mimeType: string }> {
  const { plan, durationSeconds, aspectRatio, resolution, refImageDataUrl, onProgress } = params;

  const isVertical = aspectRatio === '9:16';
  // Use smooth crisp render resolution that encodes cleanly in real-time across desktop & mobile
  const width = isVertical ? (resolution === '1080p' ? 720 : 540) : resolution === '1080p' ? 1280 : 960;
  const height = isVertical ? (resolution === '1080p' ? 1280 : 960) : resolution === '1080p' ? 720 : 540;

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

  const scenes = plan.scenes.length > 0 ? plan.scenes : [
    {
      title: plan.title || 'AI Motion Scene',
      caption: 'M2M Free AI Motion Video Engine',
      skyTop: '#090d1f',
      skyBottom: '#1e1b4b',
      accentColor: '#38bdf8',
      glowColor: '#818cf8',
      cameraMotion: 'zoom_in' as const,
      particleStyle: 'stars' as const,
      motif: 'city' as const,
    },
  ];

  const fps = 30;
  const totalFrames = Math.max(60, Math.round(durationSeconds * fps));
  const canvasStream = canvas.captureStream(fps);

  // Synthesize gentle ambient background audio track if WebAudio + MediaStreamDestination available
  let audioCtx: AudioContext | null = null;
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) {
      audioCtx = new AudioCtor();
      const dest = audioCtx.createMediaStreamDestination();
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.08, audioCtx.currentTime);
      master.connect(dest);

      const notes = plan.musicNotesHz.length > 0 ? plan.musicNotesHz : [220, 261.63, 329.63, 392];
      notes.slice(0, 4).forEach((freq, idx) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const oscGain = audioCtx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        oscGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        oscGain.gain.linearRampToValueAtTime(0.22 / Math.max(1, notes.length), audioCtx.currentTime + 1.2);
        oscGain.gain.setValueAtTime(0.22 / Math.max(1, notes.length), audioCtx.currentTime + Math.max(1.5, durationSeconds - 1));
        oscGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + durationSeconds);
        osc.connect(oscGain);
        oscGain.connect(master);
        osc.start();
        osc.stop(audioCtx.currentTime + durationSeconds + 0.1);
      });

      const audioTrack = dest.stream.getAudioTracks()[0];
      if (audioTrack) tracks.push(audioTrack);
    }
  } catch {
    // Video-only recording if WebAudio is blocked
  }

  const combinedStream = new MediaStream(tracks);
  const candidateMimes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  const selectedMime =
    candidateMimes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';

  const recorder = new MediaRecorder(
    combinedStream,
    selectedMime ? { mimeType: selectedMime, videoBitsPerSecond: 2_600_000 } : undefined
  );
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const particlesByScene = scenes.map((sc) =>
    createParticles(sc.particleStyle === 'none' ? 0 : 75, width, height, sc.particleStyle)
  );

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: selectedMime || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('Video encoder encountered a browser recording error.'));
  });

  recorder.start(200);

  const frameDelayMs = Math.round(1000 / fps);
  for (let frame = 0; frame < totalFrames; frame++) {
    const globalProgress = frame / Math.max(1, totalFrames - 1);
    const scaledScene = globalProgress * scenes.length;
    const sceneIdx = Math.min(scenes.length - 1, Math.floor(scaledScene));
    const sceneProgress = Math.min(1, scaledScene - sceneIdx);
    const scene = scenes[sceneIdx];
    const particles = particlesByScene[sceneIdx];

    // 1. Background sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, scene.skyTop || '#090d1f');
    skyGrad.addColorStop(1, scene.skyBottom || '#1e1b4b');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Reference Photo Ken Burns Animation OR Procedural Cinematic Layers
    if (refImg) {
      ctx.save();
      const imgAspect = refImg.naturalWidth / Math.max(1, refImg.naturalHeight);
      const canvasAspect = width / height;
      const baseScale = imgAspect > canvasAspect ? height / refImg.naturalHeight : width / refImg.naturalWidth;
      let zoom = 1.08;
      let tx = 0;
      let ty = 0;
      if (scene.cameraMotion === 'zoom_in') {
        zoom = 1.04 + globalProgress * 0.16;
      } else if (scene.cameraMotion === 'zoom_out') {
        zoom = 1.2 - globalProgress * 0.14;
      } else if (scene.cameraMotion === 'pan_left') {
        zoom = 1.15;
        tx = (0.5 - globalProgress) * width * 0.09;
      } else if (scene.cameraMotion === 'pan_right') {
        zoom = 1.15;
        tx = (globalProgress - 0.5) * width * 0.09;
      } else {
        zoom = 1.12 + Math.sin(globalProgress * Math.PI) * 0.06;
        tx = Math.sin(globalProgress * Math.PI * 2) * width * 0.03;
        ty = Math.cos(globalProgress * Math.PI * 2) * height * 0.02;
      }
      const drawW = refImg.naturalWidth * baseScale * zoom;
      const drawH = refImg.naturalHeight * baseScale * zoom;
      ctx.drawImage(refImg, (width - drawW) / 2 + tx, (height - drawH) / 2 + ty, drawW, drawH);

      // Subtle atmospheric glow overlay
      const tint = ctx.createRadialGradient(width * 0.5, height * 0.35, 20, width * 0.5, height * 0.5, width * 0.75);
      tint.addColorStop(0, 'rgba(255,255,255,0.06)');
      tint.addColorStop(1, 'rgba(2,6,23,0.42)');
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else {
      drawMotifLayer(ctx, width, height, scene, sceneProgress);
    }

    // 3. Particles (Rain, Embers, Stars, Mist, Snow, Confetti)
    if (particles.length > 0) {
      ctx.save();
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y > height) p.y = 0;
        if (p.y < 0) p.y = height;
        if (p.x > width) p.x = 0;
        if (p.x < 0) p.x = width;

        ctx.globalAlpha = p.alpha;
        if (scene.particleStyle === 'rain') {
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 3, p.y + p.size);
          ctx.stroke();
        } else if (scene.particleStyle === 'embers') {
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        } else if (scene.particleStyle === 'mist') {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 7, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = scene.particleStyle === 'confetti' ? scene.accentColor : '#f8fafc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 4. Cinematic letterbox fade & subtle bottom caption bar
    const fadeIn = Math.min(1, frame / 15);
    const fadeOut = Math.min(1, (totalFrames - frame) / 15);
    const barAlpha = Math.min(fadeIn, fadeOut) * 0.92;
    ctx.save();
    ctx.globalAlpha = barAlpha;
    const footerH = Math.round(height * 0.14);
    const footerGrad = ctx.createLinearGradient(0, height - footerH * 1.4, 0, height);
    footerGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
    footerGrad.addColorStop(1, 'rgba(2, 6, 23, 0.88)');
    ctx.fillStyle = footerGrad;
    ctx.fillRect(0, height - footerH * 1.4, width, footerH * 1.4);

    ctx.fillStyle = scene.accentColor || '#38bdf8';
    ctx.font = `700 ${Math.round(width * 0.017)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`SCENE ${sceneIdx + 1}/${scenes.length} · ${scene.title.toUpperCase()}`, 28, height - footerH * 0.56);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.round(width * 0.022)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(scene.caption.slice(0, 72), 28, height - footerH * 0.24);
    ctx.restore();

    if (onProgress && (frame % 6 === 0 || frame === totalFrames - 1)) {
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
