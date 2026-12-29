import type {
  ScanAxis,
  SourceMode,
  TelemetryMetrics,
  TrailPolarity,
  VisionParams,
} from '../types';

export const RING_BUFFER_SIZE = 48;
export const RING_SAMPLE_RATE_HZ = 30;
export const RING_SAMPLE_INTERVAL_MS = 1000 / RING_SAMPLE_RATE_HZ;
export const TELEMETRY_WINDOW = 90;

/**
 * Clamps and snaps a numeric parameter to its valid step precision.
 */
export function clampParam(
  value: number,
  min: number,
  max: number,
  step: number,
): number {
  if (!Number.isFinite(value)) return min;
  const clamped = Math.min(max, Math.max(min, value));
  if (step <= 0) return clamped;
  const decimals = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
  const snapped = Math.round((clamped - min) / step) * step + min;
  const factor = 10 ** decimals;
  return Math.min(max, Math.max(min, Math.round(snapped * factor) / factor));
}

/**
 * Computes ring buffer frame lag offset for a target delay in seconds.
 */
export function computeRingOffsetFrames(
  timeOffsetSec: number,
  ringSize: number = RING_BUFFER_SIZE,
  sampleRateHz: number = RING_SAMPLE_RATE_HZ,
): number {
  const raw = Math.round(timeOffsetSec * sampleRateHz);
  return Math.max(1, Math.min(ringSize - 1, raw));
}

/**
 * Formats PNG snapshot filename: chronolens-YYYYMMDD-HHMMSS.png
 */
export function formatExportFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `chronolens-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.png`;
}

/**
 * Formats recorded clip filename: chronolens-clip-YYYYMMDD-HHMMSS.<ext>
 */
export function formatClipFilename(
  ext: string = 'webm',
  date: Date = new Date(),
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const cleanExt = ext.replace(/^\./, '') || 'webm';
  return `chronolens-clip-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.${cleanExt}`;
}

/**
 * Computes exact center-crop source rectangle (sx, sy, sw, sh) so video fills
 * the target aspect ratio without stretching or squishing.
 */
export function computeCoverCrop(
  videoW: number,
  videoH: number,
  targetW: number,
  targetH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const safeVW = Math.max(1, videoW);
  const safeVH = Math.max(1, videoH);
  const safeTW = Math.max(1, targetW);
  const safeTH = Math.max(1, targetH);

  const videoAspect = safeVW / safeVH;
  const targetAspect = safeTW / safeTH;

  if (videoAspect > targetAspect) {
    const sw = safeVH * targetAspect;
    return { sx: (safeVW - sw) * 0.5, sy: 0, sw, sh: safeVH };
  }
  const sh = safeVW / targetAspect;
  return { sx: 0, sy: (safeVH - sh) * 0.5, sw: safeVW, sh };
}

/**
 * Fast integer luminance conversion: Y = (77*R + 150*G + 29*B) >> 8
 */
export function rgbaToLuminance(
  rgba: Uint8ClampedArray,
  outLuma: Uint8Array,
): void {
  const count = outLuma.length;
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    outLuma[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8;
  }
}

/**
 * MODE 1: MOTION (Only Moving Things Glow)
 */
export function processMotionFrame(
  currLuma: Uint8Array,
  prevLuma: Uint8Array,
  trailBuffer: Float32Array,
  outRgba: Uint8ClampedArray,
  noiseCut: number,
  trailHoldPct: number,
  invert: boolean,
): void {
  const count = currLuma.length;
  const decay = Math.max(0, Math.min(0.97, trailHoldPct / 100));
  const cut = Math.max(0, noiseCut);

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const diff = Math.abs(currLuma[i] - prevLuma[i]);
    let signal = 0;
    if (diff > cut) {
      const boosted = diff * 3.2;
      signal = boosted > 255 ? 255 : boosted;
    }

    let next = trailBuffer[i] * decay;
    if (next < 0.75) next = 0;
    if (signal > next) next = signal;
    trailBuffer[i] = next;

    const luma = next >= 254.5 ? 255 : next <= 0.5 ? 0 : (next + 0.5) | 0;
    const v = invert ? 255 - luma : luma;

    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * Maps accumulated heat (0..255) to discrete topographic contour band index (0..6).
 */
function heatToBand(heat: number): number {
  if (heat < 18) return 0;
  if (heat < 55) return 1;
  if (heat < 98) return 2;
  if (heat < 142) return 3;
  if (heat < 186) return 4;
  if (heat < 224) return 5;
  return 6;
}

const BAND_SHADES = [0, 26, 56, 92, 132, 174, 212];

/**
 * MODE 2: HEATMAP (Movement Density Map with Optional Topographic Contours)
 */
export function processHeatmapFrame(
  currLuma: Uint8Array,
  prevLuma: Uint8Array,
  heatBuffer: Float32Array,
  bandScratch: Uint8Array,
  width: number,
  height: number,
  outRgba: Uint8ClampedArray,
  sensitivity: number,
  fadeSpeed: number,
  contours: boolean,
  invert: boolean,
): void {
  const count = width * height;
  const gain = Math.max(1, sensitivity) * 0.05;
  const fadeDrop = Math.max(0, fadeSpeed) * 0.14;
  const noiseFloor = 12;

  for (let i = 0; i < count; i++) {
    const diff = Math.abs(currLuma[i] - prevLuma[i]);
    let h = heatBuffer[i];
    if (fadeDrop > 0 && h > 0) {
      h = h > fadeDrop ? h - fadeDrop : 0;
    }
    if (diff > noiseFloor) {
      h += (diff - noiseFloor) * gain;
      if (h > 255) h = 255;
    }
    heatBuffer[i] = h;
    if (contours) {
      bandScratch[i] = heatToBand(h);
    }
  }

  if (!contours) {
    for (let i = 0, p = 0; i < count; i++, p += 4) {
      const luma = (heatBuffer[i] + 0.5) | 0;
      const v = invert ? 255 - luma : luma;
      outRgba[p] = v;
      outRgba[p + 1] = v;
      outRgba[p + 2] = v;
      outRgba[p + 3] = 255;
    }
    return;
  }

  // Topographic iso-bands with crisp #FFFFFF contour edges
  const maxX = width - 1;
  const maxY = height - 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const b = bandScratch[i];
      let isEdge = false;
      if (x < maxX && bandScratch[i + 1] !== b) isEdge = true;
      else if (y < maxY && bandScratch[i + width] !== b) isEdge = true;

      const luma = isEdge ? 255 : BAND_SHADES[b];
      const v = invert ? 255 - luma : luma;
      const p = i << 2;
      outRgba[p] = v;
      outRgba[p + 1] = v;
      outRgba[p + 2] = v;
      outRgba[p + 3] = 255;
    }
  }
}

/**
 * MODE 3: SEQUENCE (Action Multi-Exposure / Chronophotography)
 * Stamps moving pixels differing from bgPlate by > cutoff onto persistent composite every gapMs.
 */
export function processSequenceFrame(
  currLuma: Uint8Array,
  bgPlate: Uint8Array,
  composite: Uint8Array,
  outRgba: Uint8ClampedArray,
  cutoff: number,
  shouldStamp: boolean,
  stampCount: number,
  invert: boolean,
): void {
  const count = currLuma.length;
  const cut = Math.max(1, cutoff);

  if (shouldStamp) {
    // Gently age older echoes once > 10 stamps accumulate so motion reads crisply
    const ageOld = stampCount >= 10;
    for (let i = 0; i < count; i++) {
      if (ageOld) {
        composite[i] = ((composite[i] * 7 + bgPlate[i]) >> 3) & 255;
      }
      if (Math.abs(currLuma[i] - bgPlate[i]) > cut) {
        composite[i] = currLuma[i];
      }
    }
  }

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    // Show persistent stamped echoes plus live foreground silhouette
    const liveForeground = Math.abs(currLuma[i] - bgPlate[i]) > cut;
    const luma = liveForeground
      ? ((currLuma[i] * 3 + composite[i]) >> 2)
      : composite[i];
    const v = invert ? 255 - luma : luma;
    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * MODE 4: TRAIL HOLD (Peak Brightest or Darkest Pixel Tracer)
 */
export function processTrailHoldFrame(
  currLuma: Uint8Array,
  holdBuffer: Float32Array,
  outRgba: Uint8ClampedArray,
  polarity: TrailPolarity,
  fadePct: number,
  isFirstFrame: boolean,
  invert: boolean,
): void {
  const count = currLuma.length;
  const fadeAlpha = Math.max(0, Math.min(10, fadePct)) * 0.004;

  if (isFirstFrame) {
    for (let i = 0; i < count; i++) {
      holdBuffer[i] = currLuma[i];
    }
  } else if (polarity === 'brightest') {
    for (let i = 0; i < count; i++) {
      const c = currLuma[i];
      let h = holdBuffer[i];
      if (fadeAlpha > 0 && h > c) {
        h -= (h - c) * fadeAlpha;
      }
      if (c > h) h = c;
      holdBuffer[i] = h;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const c = currLuma[i];
      let h = holdBuffer[i];
      if (fadeAlpha > 0 && h < c) {
        h += (c - h) * fadeAlpha;
      }
      if (c < h) h = c;
      holdBuffer[i] = h;
    }
  }

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const luma = (holdBuffer[i] + 0.5) | 0;
    const v = invert ? 255 - luma : luma;
    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * MODE 5: TIME LAG (Past vs. Now Ghost)
 * Brightness increase -> #FFFFFF (255), decrease -> #737373 (115), unchanged -> #000000 (0)
 */
export function processTimeLagFrame(
  currLuma: Uint8Array,
  pastLuma: Uint8Array,
  outRgba: Uint8ClampedArray,
  noiseCut: number,
  invert: boolean,
): void {
  const count = currLuma.length;
  const cut = Math.max(0, noiseCut);
  const posVal = invert ? 0 : 255;
  const negVal = invert ? 140 : 115;
  const zeroVal = invert ? 255 : 0;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const delta = currLuma[i] - pastLuma[i];
    let v = zeroVal;
    if (delta > cut) v = posVal;
    else if (delta < -cut) v = negVal;

    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * MODE 6: SLIT-SCAN (Time Turned Into Shape)
 */
export function processSlitScanFrame(
  currLuma: Uint8Array,
  slitBuffer: Uint8Array,
  width: number,
  height: number,
  sweepSpeed: number,
  axis: ScanAxis,
  outRgba: Uint8ClampedArray,
  invert: boolean,
): void {
  const speed = Math.max(1, Math.min(6, Math.round(sweepSpeed)));

  if (axis === 'vertical') {
    const cx = width >> 1;
    const clampedSpeed = Math.min(speed, width);
    const writeStart = width - clampedSpeed;
    for (let y = 0; y < height; y++) {
      const rowStart = y * width;
      if (clampedSpeed < width) {
        slitBuffer.copyWithin(rowStart, rowStart + clampedSpeed, rowStart + width);
      }
      const sample = currLuma[rowStart + cx];
      slitBuffer.fill(sample, rowStart + writeStart, rowStart + width);
    }
  } else {
    const cy = height >> 1;
    const clampedSpeed = Math.min(speed, height);
    const srcRowStart = cy * width;
    if (clampedSpeed < height) {
      slitBuffer.copyWithin(clampedSpeed * width, 0, (height - clampedSpeed) * width);
    }
    const centerRow = currLuma.subarray(srcRowStart, srcRowStart + width);
    for (let r = 0; r < clampedSpeed; r++) {
      slitBuffer.set(centerRow, r * width);
    }
  }

  const count = width * height;
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const v = invert ? 255 - slitBuffer[i] : slitBuffer[i];
    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * MODE 7: STROBE (Optical Tachometer / Freeze Spin)
 */
export function processStrobeFrame(
  currLuma: Uint8Array,
  strobeCurr: Uint8Array,
  strobePrev: Uint8Array,
  outRgba: Uint8ClampedArray,
  ghostMixPct: number,
  shouldSample: boolean,
  isFirstSample: boolean,
  invert: boolean,
): void {
  if (shouldSample || isFirstSample) {
    if (isFirstSample) {
      strobeCurr.set(currLuma);
      strobePrev.set(currLuma);
    } else {
      strobePrev.set(strobeCurr);
      strobeCurr.set(currLuma);
    }
  }

  const ghostWeight = (Math.max(0, Math.min(80, ghostMixPct)) / 100) * 0.5;
  const currWeight = 1 - ghostWeight;
  const count = currLuma.length;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const blended = (strobeCurr[i] * currWeight + strobePrev[i] * ghostWeight + 0.5) | 0;
    const v = invert ? 255 - blended : blended;
    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }
}

/**
 * MODE 8: VIBRATION (Micro-Motion, Flicker & Stillness Lab)
 * Updates exponential rolling baseline (0.85 / 0.15) and amplifies tiny shifts.
 * Returns raw mean signed brightness shift and normalized motion energy (0..100).
 */
export function processVibrationFrame(
  currLuma: Uint8Array,
  baseline: Float32Array,
  outRgba: Uint8ClampedArray,
  gain: number,
  noiseCut: number,
  isFirstFrame: boolean,
  invert: boolean,
): { motionEnergy: number; signedDeltaMean: number } {
  const count = currLuma.length;
  const cut = Math.max(0, noiseCut);
  const amp = Math.max(2, gain);

  if (isFirstFrame) {
    for (let i = 0; i < count; i++) {
      baseline[i] = currLuma[i];
    }
  }

  let absDiffSum = 0;
  let signedDeltaSum = 0;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const c = currLuma[i];
    const b = baseline[i];
    const signedDelta = c - b;
    const absDiff = signedDelta < 0 ? -signedDelta : signedDelta;

    // Update exponential rolling baseline
    baseline[i] = b * 0.85 + c * 0.15;

    let luma = 0;
    if (absDiff > cut) {
      absDiffSum += absDiff - cut;
      signedDeltaSum += signedDelta;
      const amplified = (absDiff - cut) * amp;
      luma = amplified >= 255 ? 255 : (amplified + 0.5) | 0;
    }

    const v = invert ? 255 - luma : luma;
    outRgba[p] = v;
    outRgba[p + 1] = v;
    outRgba[p + 2] = v;
    outRgba[p + 3] = 255;
  }

  const meanAbs = count > 0 ? absDiffSum / count : 0;
  const signedDeltaMean = count > 0 ? signedDeltaSum / count : 0;
  // Scale meanAbs into intuitive 0..100 energy percentage
  const motionEnergy = Math.min(100, Math.max(0, meanAbs * 6.5));
  return { motionEnergy, signedDeltaMean };
}

/**
 * Estimates dominant oscillation frequency (Hz) from zero-crossings over a rolling window.
 */
export function estimateFrequencyHz(
  samples: ArrayLike<number>,
  timestampsMs: ArrayLike<number>,
  count: number,
  minAmplitude: number = 0.03,
): number {
  if (count < 8) return 0;

  let sum = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < count; i++) {
    const v = samples[i];
    sum += v;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  if (maxVal - minVal < minAmplitude) return 0;

  const mean = sum / count;
  const durationSec = (timestampsMs[count - 1] - timestampsMs[0]) * 0.001;
  if (durationSec <= 0.08) return 0;

  let crossings = 0;
  let prevCentered = samples[0] - mean;
  for (let i = 1; i < count; i++) {
    const currCentered = samples[i] - mean;
    if (
      (prevCentered <= 0 && currCentered > 0) ||
      (prevCentered >= 0 && currCentered < 0)
    ) {
      crossings++;
    }
    prevCentered = currCentered;
  }

  const hz = crossings / (2 * durationSec);
  return Number.isFinite(hz) ? Math.min(30, Math.max(0, hz)) : 0;
}

/**
 * Procedural monochrome Synthetic Motion Demo for preview / fallback testing:
 * - Stationary architectural calibration grid (disappears in Motion/Heatmap)
 * - Swinging weighted pendulum (great for Motion, Heatmap, Sequence, Slit-Scan)
 * - Fast-spinning 4-blade fan at 1.5 rev/s (freezes dead still at 6 Hz / 12 Hz in Strobe)
 * - Drifting rain particles
 * - Subtle pulsing corner square at 3.5 Hz (ideal for Vibration oscilloscope lock)
 */
export class SyntheticMotionScene {
  private readonly particleCount = 34;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pvx: Float32Array;
  private readonly pvy: Float32Array;
  private readonly pLen: Float32Array;
  private readonly pShade: Uint8Array;
  private lastTimeSec = 0;
  private initialized = false;

  constructor() {
    const n = this.particleCount;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pvx = new Float32Array(n);
    this.pvy = new Float32Array(n);
    this.pLen = new Float32Array(n);
    this.pShade = new Uint8Array(n);
    this.seedParticles();
  }

  private seedParticles(): void {
    let seed = 420817;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < this.particleCount; i++) {
      this.px[i] = nextRand();
      this.py[i] = nextRand();
      this.pvx[i] = (nextRand() - 0.5) * 0.04;
      this.pvy[i] = 0.14 + nextRand() * 0.3;
      this.pLen[i] = 4 + nextRand() * 7;
      this.pShade[i] = Math.round(165 + nextRand() * 90);
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
  ): void {
    const dt = this.initialized
      ? Math.min(0.05, Math.max(0.001, timeSec - this.lastTimeSec))
      : 0.016;
    this.lastTimeSec = timeSec;
    this.initialized = true;

    const minDim = Math.min(width, height);

    // 1. Pitch-black base
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    // 2. Stationary architectural grid (vanishes completely in Motion & Heatmap)
    const gridStep = Math.max(24, Math.round(minDim / 9));
    ctx.strokeStyle = '#323232';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = gridStep; x < width; x += gridStep) {
      const gx = x + 0.5;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
    }
    for (let y = gridStep; y < height; y += gridStep) {
      const gy = y + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
    }
    ctx.stroke();

    // 3. Subtle pulsing corner square (3.5 Hz micro-oscillation for VIBRATION lab)
    const sqSize = Math.max(22, Math.round(minDim * 0.095));
    const sqX = Math.round(width * 0.09);
    const sqY = Math.round(height * 0.2);
    const pulseWave = Math.sin(timeSec * Math.PI * 2 * 3.5);
    const sqLum = Math.round(44 + pulseWave * 22);
    ctx.fillStyle = `rgb(${sqLum},${sqLum},${sqLum})`;
    ctx.fillRect(sqX, sqY, sqSize, sqSize);
    ctx.strokeStyle = '#404040';
    ctx.lineWidth = 1;
    ctx.strokeRect(sqX + 0.5, sqY + 0.5, sqSize - 1, sqSize - 1);

    // 4. Drifting monochrome particles
    ctx.lineCap = 'round';
    for (let i = 0; i < this.particleCount; i++) {
      let x = this.px[i] + this.pvx[i] * dt;
      let y = this.py[i] + this.pvy[i] * dt;
      if (y > 1.04) {
        y = -0.04;
        x = (x + 0.37) % 1;
      }
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      this.px[i] = x;
      this.py[i] = y;

      const sx = x * width;
      const sy = y * height;
      const shade = this.pShade[i];
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = i % 5 === 0 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - this.pvx[i] * 16, sy - this.pLen[i]);
      ctx.stroke();
    }

    // 5. Fast-spinning 4-blade fan (1.5 rev/s -> 4-blade symmetry at 6.0 Hz & 12.0 Hz for STROBE)
    const fanX = width * 0.78;
    const fanY = height * 0.28;
    const fanR = Math.max(24, minDim * 0.13);
    const fanAngle = timeSec * Math.PI * 2 * 1.5;

    ctx.save();
    ctx.translate(fanX, fanY);
    // Stationary outer housing ring
    ctx.strokeStyle = '#4a4a4a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, fanR + 4, 0, Math.PI * 2);
    ctx.stroke();

    // 4 rotating blades (blade 0 has a bright index notch so full-rev 1.5 Hz is also distinct)
    ctx.rotate(fanAngle);
    for (let b = 0; b < 4; b++) {
      ctx.save();
      ctx.rotate((b * Math.PI) / 2);
      ctx.fillStyle = b === 0 ? '#ffffff' : '#d4d4d4';
      ctx.beginPath();
      ctx.moveTo(3, -3.5);
      ctx.lineTo(fanR, -fanR * 0.22);
      ctx.lineTo(fanR, fanR * 0.22);
      ctx.lineTo(3, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 6. Swinging physical pendulum (crosses center vertical & horizontal slits cleanly)
    const pivotX = width * 0.5;
    const pivotY = height * 0.16;
    const armLen = minDim * 0.44;
    const pendAngle = 0.76 * Math.sin(timeSec * 2.05);
    const bobX = pivotX + Math.sin(pendAngle) * armLen;
    const bobY = pivotY + Math.cos(pendAngle) * armLen;
    const bobR = Math.max(9.5, minDim * 0.044);

    // Rod
    ctx.strokeStyle = '#e5e5e5';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(bobX, bobY);
    ctx.stroke();

    // Pivot anchor
    ctx.fillStyle = '#525252';
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // High-contrast ringed bob
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bobX, bobY, bobR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(bobX, bobY, bobR * 0.52, 0, Math.PI * 2);
    ctx.stroke();

    // Orbiting satellite around the pendulum bob
    const satAngle = timeSec * 4.8;
    const satX = bobX + Math.cos(satAngle) * (bobR + 8);
    const satY = bobY + Math.sin(satAngle) * (bobR + 8);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(satX, satY, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Stateful zero-allocation 8-mode monochrome vision engine.
 * Allocates typed arrays once per resolution change and reuses them every frame.
 */
export class ChronoVisionEngine {
  private width = 0;
  private height = 0;

  private currLuma = new Uint8Array(0);
  private prevLuma = new Uint8Array(0);
  private trailBuffer = new Float32Array(0);

  // Heatmap
  private heatBuffer = new Float32Array(0);
  private bandScratch = new Uint8Array(0);

  // Sequence (chronophotography)
  private seqBgPlate = new Uint8Array(0);
  private seqComposite = new Uint8Array(0);
  private seqInitialized = false;
  private lastSeqStampMs = 0;
  private seqStampCount = 0;

  // Trail Hold (peak brightest / darkest)
  private trailHoldBuffer = new Float32Array(0);
  private trailHoldInitialized = false;
  private lastTrailPolarity: TrailPolarity = 'brightest';

  // Time Lag ring buffer (48 frames)
  private ringFrames: Uint8Array[] = [];
  private ringHead = 0;
  private ringInitialized = false;
  private lastRingSampleMs = 0;

  // Slit-Scan
  private slitBuffer = new Uint8Array(0);

  // Strobe
  private strobeCurr = new Uint8Array(0);
  private strobePrev = new Uint8Array(0);
  private strobeInitialized = false;
  private lastStrobeSampleMs = 0;

  // Vibration & Telemetry
  private vibBaseline = new Float32Array(0);
  private vibInitialized = false;
  private oscSamples = new Float32Array(TELEMETRY_WINDOW);
  private oscTimes = new Float64Array(TELEMETRY_WINDOW);
  private oscHead = 0;
  private oscCount = 0;
  private orderedSamples = new Float32Array(TELEMETRY_WINDOW);
  private orderedTimes = new Float64Array(TELEMETRY_WINDOW);
  private latestEnergy = 0;
  private latestStillness = 100;
  private latestHz = 0;

  private hasPrevFrame = false;
  private outImageData: ImageData | null = null;
  private workCanvas: HTMLCanvasElement;
  private workCtx: CanvasRenderingContext2D;
  private outputCanvas: HTMLCanvasElement;
  private outputCtx: CanvasRenderingContext2D;
  private syntheticScene = new SyntheticMotionScene();

  constructor() {
    this.workCanvas = document.createElement('canvas');
    const wCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wCtx) throw new Error('Unable to initialize 2D working context');
    this.workCtx = wCtx;

    this.outputCanvas = document.createElement('canvas');
    const oCtx = this.outputCanvas.getContext('2d');
    if (!oCtx) throw new Error('Unable to initialize 2D output context');
    this.outputCtx = oCtx;
  }

  ensureResolution(width: number, height: number): void {
    const safeW = Math.max(64, Math.round(width));
    const safeH = Math.max(64, Math.round(height));
    if (safeW === this.width && safeH === this.height) return;

    this.width = safeW;
    this.height = safeH;
    this.workCanvas.width = safeW;
    this.workCanvas.height = safeH;
    this.outputCanvas.width = safeW;
    this.outputCanvas.height = safeH;

    const pixelCount = safeW * safeH;
    this.currLuma = new Uint8Array(pixelCount);
    this.prevLuma = new Uint8Array(pixelCount);
    this.trailBuffer = new Float32Array(pixelCount);

    this.heatBuffer = new Float32Array(pixelCount);
    this.bandScratch = new Uint8Array(pixelCount);

    this.seqBgPlate = new Uint8Array(pixelCount);
    this.seqComposite = new Uint8Array(pixelCount);
    this.seqInitialized = false;
    this.seqStampCount = 0;

    this.trailHoldBuffer = new Float32Array(pixelCount);
    this.trailHoldInitialized = false;

    const ringBacking = new Uint8Array(pixelCount * RING_BUFFER_SIZE);
    this.ringFrames = new Array(RING_BUFFER_SIZE);
    for (let i = 0; i < RING_BUFFER_SIZE; i++) {
      this.ringFrames[i] = ringBacking.subarray(i * pixelCount, (i + 1) * pixelCount);
    }
    this.ringHead = 0;
    this.ringInitialized = false;
    this.lastRingSampleMs = 0;

    this.slitBuffer = new Uint8Array(pixelCount);

    this.strobeCurr = new Uint8Array(pixelCount);
    this.strobePrev = new Uint8Array(pixelCount);
    this.strobeInitialized = false;
    this.lastStrobeSampleMs = 0;

    this.vibBaseline = new Float32Array(pixelCount);
    this.vibInitialized = false;
    this.oscHead = 0;
    this.oscCount = 0;

    this.hasPrevFrame = false;
    this.outImageData = this.outputCtx.createImageData(safeW, safeH);
  }

  clearHeatmap(): void {
    this.heatBuffer.fill(0);
  }

  setSequenceScene(): void {
    if (this.hasPrevFrame) {
      this.seqBgPlate.set(this.currLuma);
      this.seqComposite.set(this.currLuma);
      this.seqInitialized = true;
      this.seqStampCount = 0;
      this.lastSeqStampMs = 0;
    } else {
      this.seqInitialized = false;
    }
  }

  clearSequenceEchoes(): void {
    if (this.seqInitialized) {
      this.seqComposite.set(this.seqBgPlate);
      this.seqStampCount = 0;
      this.lastSeqStampMs = 0;
    }
  }

  clearTrailHold(): void {
    this.trailHoldInitialized = false;
  }

  clearSlitScan(): void {
    this.slitBuffer.fill(0);
  }

  resetHistory(): void {
    this.trailBuffer.fill(0);
    this.heatBuffer.fill(0);
    this.slitBuffer.fill(0);
    this.hasPrevFrame = false;
    this.ringInitialized = false;
    this.strobeInitialized = false;
    this.seqInitialized = false;
    this.seqStampCount = 0;
    this.trailHoldInitialized = false;
    this.vibInitialized = false;
    this.oscHead = 0;
    this.oscCount = 0;
  }

  getTelemetrySnapshot(): TelemetryMetrics {
    const n = this.oscCount;
    const waveform: number[] = new Array(n);
    if (n > 0) {
      // Normalize waveform cleanly around mean for crisp SVG display
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const idx = (this.oscHead - n + i + TELEMETRY_WINDOW) % TELEMETRY_WINDOW;
        const v = this.oscSamples[idx];
        this.orderedSamples[i] = v;
        sum += v;
      }
      const mean = sum / n;
      let maxAbs = 0.04;
      for (let i = 0; i < n; i++) {
        const a = Math.abs(this.orderedSamples[i] - mean);
        if (a > maxAbs) maxAbs = a;
      }
      for (let i = 0; i < n; i++) {
        waveform[i] = Math.max(-1, Math.min(1, (this.orderedSamples[i] - mean) / maxAbs));
      }
    }

    return {
      motionEnergy: this.latestEnergy,
      stillnessScore: this.latestStillness,
      oscillationHz: this.latestHz,
      waveform,
    };
  }

  processFrame(
    nowMs: number,
    params: VisionParams,
    source: SourceMode,
    video: HTMLVideoElement | null,
    mirrorHorizontal: boolean,
    trackTelemetry: boolean,
  ): HTMLCanvasElement | null {
    if (this.width === 0 || this.height === 0 || !this.outImageData) return null;

    // 1. Acquire source frame onto workCanvas with exact aspect-ratio cover crop
    if (
      source === 'live' &&
      video &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      this.drawCoverVideo(video, mirrorHorizontal);
    } else {
      this.syntheticScene.render(this.workCtx, this.width, this.height, nowMs * 0.001);
    }

    // 2. Convert RGBA to 8-bit grayscale luminance
    const srcImage = this.workCtx.getImageData(0, 0, this.width, this.height);
    rgbaToLuminance(srcImage.data, this.currLuma);

    if (!this.hasPrevFrame) {
      this.prevLuma.set(this.currLuma);
      this.hasPrevFrame = true;
    }

    // 3. Maintain 48-frame ring buffer at steady 30 Hz
    if (!this.ringInitialized) {
      for (let i = 0; i < RING_BUFFER_SIZE; i++) {
        this.ringFrames[i].set(this.currLuma);
      }
      this.ringHead = 0;
      this.lastRingSampleMs = nowMs;
      this.ringInitialized = true;
    } else if (nowMs - this.lastRingSampleMs >= RING_SAMPLE_INTERVAL_MS) {
      this.ringHead = (this.ringHead + 1) % RING_BUFFER_SIZE;
      this.ringFrames[this.ringHead].set(this.currLuma);
      this.lastRingSampleMs = nowMs;
    }

    const outRgba = this.outImageData.data;

    // 4. Execute active vision mode
    switch (params.mode) {
      case 'motion': {
        processMotionFrame(
          this.currLuma,
          this.prevLuma,
          this.trailBuffer,
          outRgba,
          params.motionNoiseCut,
          params.motionTrailHold,
          params.invert,
        );
        break;
      }

      case 'heatmap': {
        processHeatmapFrame(
          this.currLuma,
          this.prevLuma,
          this.heatBuffer,
          this.bandScratch,
          this.width,
          this.height,
          outRgba,
          params.heatmapSensitivity,
          params.heatmapFadeSpeed,
          params.heatmapContours,
          params.invert,
        );
        break;
      }

      case 'sequence': {
        if (!this.seqInitialized) {
          this.seqBgPlate.set(this.currLuma);
          this.seqComposite.set(this.currLuma);
          this.seqInitialized = true;
          this.lastSeqStampMs = nowMs;
          this.seqStampCount = 0;
        }
        const shouldStamp = nowMs - this.lastSeqStampMs >= params.sequenceGapMs;
        processSequenceFrame(
          this.currLuma,
          this.seqBgPlate,
          this.seqComposite,
          outRgba,
          params.sequenceCutoff,
          shouldStamp,
          this.seqStampCount,
          params.invert,
        );
        if (shouldStamp) {
          this.lastSeqStampMs = nowMs;
          this.seqStampCount++;
        }
        break;
      }

      case 'trail': {
        if (this.lastTrailPolarity !== params.trailPolarity) {
          this.lastTrailPolarity = params.trailPolarity;
          this.trailHoldInitialized = false;
        }
        processTrailHoldFrame(
          this.currLuma,
          this.trailHoldBuffer,
          outRgba,
          params.trailPolarity,
          params.trailFadePct,
          !this.trailHoldInitialized,
          params.invert,
        );
        this.trailHoldInitialized = true;
        break;
      }

      case 'timelag': {
        const offsetFrames = computeRingOffsetFrames(params.timeLagOffsetSec);
        const pastIndex =
          (this.ringHead - offsetFrames + RING_BUFFER_SIZE) % RING_BUFFER_SIZE;
        processTimeLagFrame(
          this.currLuma,
          this.ringFrames[pastIndex],
          outRgba,
          params.timeLagNoiseCut,
          params.invert,
        );
        break;
      }

      case 'slitscan': {
        processSlitScanFrame(
          this.currLuma,
          this.slitBuffer,
          this.width,
          this.height,
          params.slitSweepSpeed,
          params.slitAxis,
          outRgba,
          params.invert,
        );
        break;
      }

      case 'strobe': {
        const periodMs = 1000 / Math.max(0.5, Math.min(60, params.strobePulseHz));
        const shouldSample =
          !this.strobeInitialized || nowMs - this.lastStrobeSampleMs >= periodMs;
        processStrobeFrame(
          this.currLuma,
          this.strobeCurr,
          this.strobePrev,
          outRgba,
          params.strobeGhostMix,
          shouldSample,
          !this.strobeInitialized,
          params.invert,
        );
        if (shouldSample) {
          this.lastStrobeSampleMs = nowMs;
          this.strobeInitialized = true;
        }
        break;
      }

      case 'vibration': {
        const res = processVibrationFrame(
          this.currLuma,
          this.vibBaseline,
          outRgba,
          params.vibrationGain,
          params.vibrationNoiseCut,
          !this.vibInitialized,
          params.invert,
        );
        this.vibInitialized = true;
        this.recordTelemetrySample(nowMs, res.motionEnergy, res.signedDeltaMean);
        break;
      }
    }

    // Also compute lightweight telemetry when meter is toggled on in non-vibration modes
    if (trackTelemetry && params.mode !== 'vibration') {
      const len = this.currLuma.length;
      let diffSum = 0;
      let signedSum = 0;
      let sampled = 0;
      for (let i = 0; i < len; i += 4) {
        const d = this.currLuma[i] - this.prevLuma[i];
        const ad = d < 0 ? -d : d;
        if (ad > 4) {
          diffSum += ad - 4;
          signedSum += d;
        }
        sampled++;
      }
      const energy = sampled > 0 ? Math.min(100, (diffSum / sampled) * 6.5) : 0;
      const signedMean = sampled > 0 ? signedSum / sampled : 0;
      this.recordTelemetrySample(nowMs, energy, signedMean);
    }

    // 5. Commit current frame to prevLuma
    this.prevLuma.set(this.currLuma);

    // 6. Blit processed RGBA to outputCanvas
    this.outputCtx.putImageData(this.outImageData, 0, 0);
    return this.outputCanvas;
  }

  private recordTelemetrySample(
    nowMs: number,
    motionEnergy: number,
    signedDeltaMean: number,
  ): void {
    this.latestEnergy = motionEnergy;
    this.latestStillness = Math.max(0, Math.min(100, Math.round(100 - motionEnergy)));

    this.oscSamples[this.oscHead] = signedDeltaMean;
    this.oscTimes[this.oscHead] = nowMs;
    this.oscHead = (this.oscHead + 1) % TELEMETRY_WINDOW;
    if (this.oscCount < TELEMETRY_WINDOW) {
      this.oscCount++;
    }

    if (this.oscCount >= 12) {
      const n = this.oscCount;
      for (let i = 0; i < n; i++) {
        const idx = (this.oscHead - n + i + TELEMETRY_WINDOW) % TELEMETRY_WINDOW;
        this.orderedSamples[i] = this.oscSamples[idx];
        this.orderedTimes[i] = this.oscTimes[idx];
      }
      this.latestHz = estimateFrequencyHz(
        this.orderedSamples,
        this.orderedTimes,
        n,
        0.025,
      );
    }
  }

  private drawCoverVideo(video: HTMLVideoElement, mirrorHorizontal: boolean): void {
    const { sx, sy, sw, sh } = computeCoverCrop(
      video.videoWidth,
      video.videoHeight,
      this.width,
      this.height,
    );

    this.workCtx.save();
    if (mirrorHorizontal) {
      this.workCtx.translate(this.width, 0);
      this.workCtx.scale(-1, 1);
    }
    this.workCtx.drawImage(video, sx, sy, sw, sh, 0, 0, this.width, this.height);
    this.workCtx.restore();
  }
}
