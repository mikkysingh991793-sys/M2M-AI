import {
  STUDIO_EFFECTS_CATALOG,
  type StudioColorGradingState,
  type StudioPhotoAdjustments,
} from '../../../shared/studioProject';

export interface ParsedCubeLut {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  table: Float32Array; // size * size * size * 3
}

export function parseCubeLutFile(content: string, fallbackTitle = 'Custom LUT'): ParsedCubeLut {
  const lines = content.split(/\r?\n/);
  let title = fallbackTitle;
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const entries: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m?.[1]) title = m[1].trim().slice(0, 64);
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const val = Number.parseInt(line.split(/\s+/)[1] || '0', 10);
      if (Number.isFinite(val) && val >= 2 && val <= 65) {
        size = val;
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const nums = line.split(/\s+/).slice(1).map(Number);
      if (nums.length >= 3 && nums.every(Number.isFinite)) {
        domainMin = [nums[0], nums[1], nums[2]];
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const nums = line.split(/\s+/).slice(1).map(Number);
      if (nums.length >= 3 && nums.every(Number.isFinite)) {
        domainMax = [nums[0], nums[1], nums[2]];
      }
      continue;
    }
    if (/^[+-]?\d/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && Number.isFinite(parts[2])) {
        entries.push(parts[0], parts[1], parts[2]);
      }
    }
  }

  if (size < 2) {
    const inferred = Math.round(Math.cbrt(entries.length / 3));
    if (inferred >= 2 && inferred * inferred * inferred * 3 === entries.length) {
      size = inferred;
    } else {
      throw new Error('Invalid .cube LUT: missing LUT_3D_SIZE header.');
    }
  }

  const expected = size * size * size * 3;
  if (entries.length < expected) {
    throw new Error(`Incomplete .cube LUT: expected ${expected / 3} RGB triplets.`);
  }

  return {
    title,
    size,
    domainMin,
    domainMax,
    table: new Float32Array(entries.slice(0, expected)),
  };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function sampleCubeLut(lut: ParsedCubeLut, rNorm: number, gNorm: number, bNorm: number): [number, number, number] {
  const s = lut.size;
  const maxIdx = s - 1;
  const rx = Math.max(0, Math.min(1, (rNorm - lut.domainMin[0]) / Math.max(1e-5, lut.domainMax[0] - lut.domainMin[0]))) * maxIdx;
  const gx = Math.max(0, Math.min(1, (gNorm - lut.domainMin[1]) / Math.max(1e-5, lut.domainMax[1] - lut.domainMin[1]))) * maxIdx;
  const bx = Math.max(0, Math.min(1, (bNorm - lut.domainMin[2]) / Math.max(1e-5, lut.domainMax[2] - lut.domainMin[2]))) * maxIdx;

  const r0 = Math.floor(rx);
  const g0 = Math.floor(gx);
  const b0 = Math.floor(bx);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);
  const fr = rx - r0;
  const fg = gx - g0;
  const fb = bx - b0;

  const at = (ri: number, gi: number, bi: number, ch: number) =>
    lut.table[((bi * s + gi) * s + ri) * 3 + ch];

  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c000 = at(r0, g0, b0, ch);
    const c100 = at(r1, g0, b0, ch);
    const c010 = at(r0, g1, b0, ch);
    const c110 = at(r1, g1, b0, ch);
    const c001 = at(r0, g0, b1, ch);
    const c101 = at(r1, g0, b1, ch);
    const c011 = at(r0, g1, b1, ch);
    const c111 = at(r1, g1, b1, ch);

    const c00 = c000 * (1 - fr) + c100 * fr;
    const c10 = c010 * (1 - fr) + c110 * fr;
    const c01 = c001 * (1 - fr) + c101 * fr;
    const c11 = c011 * (1 - fr) + c111 * fr;
    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;
    out[ch] = c0 * (1 - fb) + c1 * fb;
  }
  return out;
}

export function buildRealtimeCssFilter(
  adj: StudioPhotoAdjustments,
  colorGrading?: StudioColorGradingState,
  activeEffectId?: string,
  effectIntensityPct = 100
): string {
  const parts: string[] = [];
  const bright = 1 + adj.brightness / 120 + adj.exposure / 160;
  const cont = 1 + adj.contrast / 100 + adj.hdrStrength / 260;
  const sat = Math.max(0, 1 + adj.saturation / 100 + (colorGrading?.hslSat || 0) / 100);
  const hue = adj.hueShift + (colorGrading?.hslHue || 0);

  if (Math.abs(bright - 1) > 0.01) parts.push(`brightness(${bright.toFixed(3)})`);
  if (Math.abs(cont - 1) > 0.01) parts.push(`contrast(${cont.toFixed(3)})`);
  if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${sat.toFixed(3)})`);
  if (Math.abs(hue) > 0.5) parts.push(`hue-rotate(${Math.round(hue)}deg)`);
  if (adj.temperature > 0) parts.push(`sepia(${(adj.temperature / 260).toFixed(3)})`);
  if (adj.blur > 0.1) parts.push(`blur(${adj.blur.toFixed(1)}px)`);

  const effect = STUDIO_EFFECTS_CATALOG.find((e) => e.id === (activeEffectId || adj.lutPresetId));
  if (effect && effect.cssFilterTemplate !== 'none') {
    const intensityNorm = Math.max(0, Math.min(1, effectIntensityPct / 100));
    const resolved = effect.cssFilterTemplate.replace(/\{I\}/g, intensityNorm.toFixed(2));
    parts.push(resolved);
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function applyStudioPixelPipeline(
  imageData: ImageData,
  adj: StudioPhotoAdjustments,
  grading: StudioColorGradingState,
  options?: {
    cubeLut?: ParsedCubeLut | null;
    effectId?: string;
    effectIntensityPct?: number;
  }
): ImageData {
  const { width, height, data } = imageData;
  const out = new Uint8ClampedArray(data);

  const expMul = Math.pow(2, adj.exposure / 65);
  const brightOffset = (adj.brightness / 100) * 64 + (grading.hslLight / 100) * 55;
  const contFactor = (1 + adj.contrast / 100) * (1 + adj.hdrStrength / 280);
  const satFactor = Math.max(0, 1 + adj.saturation / 100 + grading.hslSat / 100);
  const tempShift = (adj.temperature / 100) * 32;
  const tintShift = (adj.tint / 100) * 26;
  const hiShift = (adj.highlights / 100) * 42;
  const shShift = (adj.shadows / 100) * 42;
  const lutMix = Math.max(0, Math.min(1, adj.lutIntensity / 100));
  const fxMix = Math.max(0, Math.min(1, (options?.effectIntensityPct ?? 100) / 100));

  const effect = STUDIO_EFFECTS_CATALOG.find((e) => e.id === (options?.effectId || adj.lutPresetId));
  const lutShift = effect?.lutShift;

  const cx = width / 2;
  const cy = height / 2;
  const maxDistSq = cx * cx + cy * cy || 1;
  const vigStrength = adj.vignette / 100;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = out[idx];
      let g = out[idx + 1];
      let b = out[idx + 2];

      // Exposure + brightness + shadows/highlights recovery
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const shMask = Math.max(0, 1 - lum * 2);
      const hiMask = Math.max(0, (lum - 0.5) * 2);

      r = r * expMul + brightOffset + shShift * shMask + hiShift * hiMask + tempShift - tintShift * 0.4;
      g = g * expMul + brightOffset + shShift * shMask + hiShift * hiMask + tintShift;
      b = b * expMul + brightOffset + shShift * shMask + hiShift * hiMask - tempShift - tintShift * 0.4;

      // Contrast around mid-grey
      r = (r - 128) * contFactor + 128;
      g = (g - 128) * contFactor + 128;
      b = (b - 128) * contFactor + 128;

      // Lift / Gamma / Gain color grading
      r = Math.pow(Math.max(0, Math.min(1, r / 255)) * grading.gain[0] + grading.lift[0], 1 / Math.max(0.25, grading.gamma[0])) * 255;
      g = Math.pow(Math.max(0, Math.min(1, g / 255)) * grading.gain[1] + grading.lift[1], 1 / Math.max(0.25, grading.gamma[1])) * 255;
      b = Math.pow(Math.max(0, Math.min(1, b / 255)) * grading.gain[2] + grading.lift[2], 1 / Math.max(0.25, grading.gamma[2])) * 255;

      // Saturation
      const avg = 0.299 * r + 0.587 * g + 0.114 * b;
      r = avg + (r - avg) * satFactor;
      g = avg + (g - avg) * satFactor;
      b = avg + (b - avg) * satFactor;

      // Effect preset LUT tint & film grain
      if (lutShift && fxMix > 0) {
        r = r * (1 + (lutShift.rMul - 1) * fxMix);
        g = g * (1 + (lutShift.gMul - 1) * fxMix);
        b = b * (1 + (lutShift.bMul - 1) * fxMix);
        if (lutShift.grain > 0) {
          const noise = (((x * 73856093) ^ (y * 19349663)) % 31) - 15;
          const gAmp = lutShift.grain * fxMix * 1.4;
          r += noise * gAmp;
          g += noise * gAmp;
          b += noise * gAmp;
        }
      }

      // 3D .cube LUT trilinear lookup
      if (options?.cubeLut && lutMix > 0) {
        const [lr, lg, lb] = sampleCubeLut(options.cubeLut, r / 255, g / 255, b / 255);
        r = r * (1 - lutMix) + lr * 255 * lutMix;
        g = g * (1 - lutMix) + lg * 255 * lutMix;
        b = b * (1 - lutMix) + lb * 255 * lutMix;
      }

      // Vignette falloff
      if (vigStrength > 0.01) {
        const dx = x - cx;
        const dy = y - cy;
        const distNorm = (dx * dx + dy * dy) / maxDistSq;
        const vigMul = Math.max(0.15, 1 - distNorm * vigStrength * 0.9);
        r *= vigMul;
        g *= vigMul;
        b *= vigMul;
      }

      out[idx] = clampByte(r);
      out[idx + 1] = clampByte(g);
      out[idx + 2] = clampByte(b);
    }
  }

  // Optional 3x3 unsharp pass when sharpen > 0
  if (adj.sharpen > 5 && width > 2 && height > 2) {
    const amount = (adj.sharpen / 100) * 0.75;
    const copy = new Uint8ClampedArray(out);
    const rowStride = width * 4;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * rowStride + x * 4;
        for (let c = 0; c < 3; c++) {
          const center = copy[idx + c];
          const avgNeighbor =
            (copy[idx - 4 + c] + copy[idx + 4 + c] + copy[idx - rowStride + c] + copy[idx + rowStride + c]) / 4;
          out[idx + c] = clampByte(center + (center - avgNeighbor) * amount);
        }
      }
    }
  }

  // Optional subtle skin smoothing / beauty diffusion
  if (adj.skinSmooth > 5 && width > 2 && height > 2) {
    const mix = (adj.skinSmooth / 100) * 0.5;
    const copy = new Uint8ClampedArray(out);
    const rowStride = width * 4;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * rowStride + x * 4;
        for (let c = 0; c < 3; c++) {
          const avg =
            (copy[idx + c] +
              copy[idx - 4 + c] +
              copy[idx + 4 + c] +
              copy[idx - rowStride + c] +
              copy[idx + rowStride + c]) /
            5;
          out[idx + c] = clampByte(copy[idx + c] * (1 - mix) + avg * mix);
        }
      }
    }
  }

  return new ImageData(out, width, height);
}

export function applyChromaKeyToImageData(
  imageData: ImageData,
  keyHex = '#00ff00',
  tolerance = 42
): ImageData {
  const cleanHex = keyHex.replace('#', '');
  const kr = Number.parseInt(cleanHex.slice(0, 2) || '00', 16) || 0;
  const kg = Number.parseInt(cleanHex.slice(2, 4) || 'ff', 16) || 255;
  const kb = Number.parseInt(cleanHex.slice(4, 6) || '00', 16) || 0;

  const threshold = Math.max(12, tolerance * 2.6);
  const out = new Uint8ClampedArray(imageData.data);
  for (let i = 0; i < out.length; i += 4) {
    const dr = out[i] - kr;
    const dg = out[i + 1] - kg;
    const db = out[i + 2] - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < threshold) {
      out[i + 3] = 0;
    } else if (dist < threshold * 1.35) {
      const alphaFactor = (dist - threshold) / (threshold * 0.35);
      out[i + 3] = Math.round(out[i + 3] * alphaFactor);
    }
  }
  return new ImageData(out, imageData.width, imageData.height);
}
