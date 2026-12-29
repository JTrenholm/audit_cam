import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampParam,
  computeCoverCrop,
  computeRingOffsetFrames,
  estimateFrequencyHz,
  formatClipFilename,
  formatExportFilename,
  processHeatmapFrame,
  processMotionFrame,
  processSequenceFrame,
  processSlitScanFrame,
  processStrobeFrame,
  processTimeLagFrame,
  processTrailHoldFrame,
  processVibrationFrame,
  rgbaToLuminance,
} from './visionEngine';

test('rgbaToLuminance uses integer Rec.601 formula (77*R + 150*G + 29*B) >> 8', () => {
  const rgba = new Uint8ClampedArray([
    255, 255, 255, 255,
    0, 0, 0, 255,
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
  ]);
  const out = new Uint8Array(5);
  rgbaToLuminance(rgba, out);
  assert.deepEqual(Array.from(out), [255, 0, 76, 149, 28]);
});

test('computeCoverCrop preserves exact portrait aspect ratio without stretching', () => {
  // Landscape 1280x720 source cropped into 320x640 (1:2 portrait)
  const crop = computeCoverCrop(1280, 720, 320, 640);
  assert.equal(crop.sh, 720);
  assert.equal(crop.sw, 360);
  assert.equal(crop.sx, 460);
  assert.equal(crop.sy, 0);
});

test('processMotionFrame gates below Noise Cut, boosts 3.2x, decays trails, and inverts cleanly', () => {
  const prev = new Uint8Array([100, 100, 100]);
  const curr = new Uint8Array([100, 112, 140]); // diffs: 0, 12 (<=15), 40 (>15 => 128)
  const trail = new Float32Array(3);
  const out = new Uint8ClampedArray(12);

  processMotionFrame(curr, prev, trail, out, 15, 80, false);
  assert.equal(out[0], 0);
  assert.equal(out[4], 0);
  assert.equal(out[8], 128);

  // Decay by 80% on static next frame (128 * 0.8 = 102.4 -> 102)
  processMotionFrame(curr, curr, trail, out, 15, 80, false);
  assert.equal(out[8], 102);

  // Invert turns black pixel 0 into 255
  processMotionFrame(curr, curr, trail, out, 15, 0, true);
  assert.equal(out[0], 255);
});

test('processHeatmapFrame accumulates heat and draws crisp white contour edges between bands', () => {
  const width = 3;
  const height = 1;
  const prev = new Uint8Array([0, 0, 0]);
  const curr = new Uint8Array([0, 200, 0]); // center pixel moves strongly
  const heat = new Float32Array(3);
  const bands = new Uint8Array(3);
  const out = new Uint8ClampedArray(12);

  // Accumulate with sensitivity 10, fade 0, contours ON
  processHeatmapFrame(curr, prev, heat, bands, width, height, out, 10, 0, true, false);
  assert.equal(heat[0], 0);
  assert.ok(heat[1] > 50);
  // Pixel 0 borders pixel 1 which jumped to a higher contour band => white contour edge (#FFFFFF)
  assert.equal(out[0], 255);
  // Pixel 1 borders pixel 2 (band 0) => white contour edge (#FFFFFF)
  assert.equal(out[4], 255);
  // Pixel 2 has no right neighbor and stays black
  assert.equal(out[8], 0);
});

test('processSequenceFrame stamps moving pixels onto composite on gap ticks while preserving static background', () => {
  const bg = new Uint8Array([20, 20, 20]);
  const comp = new Uint8Array([20, 20, 20]);
  const moving = new Uint8Array([20, 220, 20]); // pixel 1 differs by 200 > cutoff 28
  const out = new Uint8ClampedArray(12);

  // Stamp tick occurs
  processSequenceFrame(moving, bg, comp, out, 28, true, 0, false);
  assert.equal(comp[0], 20);
  assert.equal(comp[1], 220);

  // Object moves away; pixel 1 stays stamped in composite
  processSequenceFrame(bg, bg, comp, out, 28, false, 1, false);
  assert.equal(out[0], 20);
  assert.equal(out[4], 220);
});

test('processTrailHoldFrame locks brightest peak or darkest ink accurately', () => {
  const hold = new Float32Array(2);
  const out = new Uint8ClampedArray(8);

  // Brightest mode
  processTrailHoldFrame(new Uint8Array([50, 200]), hold, out, 'brightest', 0, true, false);
  processTrailHoldFrame(new Uint8Array([180, 40]), hold, out, 'brightest', 0, false, false);
  assert.equal(out[0], 180);
  assert.equal(out[4], 200);

  // Darkest mode
  processTrailHoldFrame(new Uint8Array([200, 120]), hold, out, 'darkest', 0, true, false);
  processTrailHoldFrame(new Uint8Array([40, 220]), hold, out, 'darkest', 0, false, false);
  assert.equal(out[0], 40);
  assert.equal(out[4], 120);
});

test('processTimeLagFrame separates brightened (#FFFFFF), darkened (#737373), and unchanged (#000000)', () => {
  const past = new Uint8Array([100, 100, 100]);
  const curr = new Uint8Array([150, 50, 105]);
  const out = new Uint8ClampedArray(12);

  processTimeLagFrame(curr, past, out, 16, false);
  assert.equal(out[0], 255);
  assert.equal(out[4], 115);
  assert.equal(out[8], 0);
});

test('processSlitScanFrame marches center slice across vertical and horizontal axes', () => {
  const slit = new Uint8Array(8);
  const out = new Uint8ClampedArray(32);
  const frame1 = new Uint8Array([1, 2, 210, 4, 5, 6, 95, 8]);
  processSlitScanFrame(frame1, slit, 4, 2, 1, 'vertical', out, false);
  assert.equal(slit[3], 210);
  assert.equal(slit[7], 95);

  slit.fill(0);
  processSlitScanFrame(frame1, slit, 4, 2, 1, 'horizontal', out, false);
  assert.deepEqual(Array.from(slit.subarray(0, 4)), [5, 6, 95, 8]);
});

test('processStrobeFrame holds between pulses and blends previous capture on pulse', () => {
  const sCurr = new Uint8Array(2);
  const sPrev = new Uint8Array(2);
  const out = new Uint8ClampedArray(8);

  processStrobeFrame(new Uint8Array([200, 100]), sCurr, sPrev, out, 40, true, true, false);
  // Hold frame between pulses
  processStrobeFrame(new Uint8Array([0, 0]), sCurr, sPrev, out, 40, false, false, false);
  assert.equal(out[0], 200);
  // Pulse captures [0, 200]; ghostWeight = 0.2, currWeight = 0.8 -> [40, 180]
  processStrobeFrame(new Uint8Array([0, 200]), sCurr, sPrev, out, 40, true, false, false);
  assert.equal(out[0], 40);
  assert.equal(out[4], 180);
});

test('processVibrationFrame amplifies subtle baseline shift and estimateFrequencyHz locks onto sine wave', () => {
  const baseline = new Float32Array(2);
  const out = new Uint8ClampedArray(8);

  // Initialize baseline at [100, 100]
  processVibrationFrame(new Uint8Array([100, 100]), baseline, out, 10, 4, true, false);
  // Subtle +10 shift on pixel 0 (> noiseCut 4 => (10-4)*10 = 60), pixel 1 static
  const res = processVibrationFrame(new Uint8Array([110, 100]), baseline, out, 10, 4, false, false);
  assert.equal(out[0], 60);
  assert.equal(out[4], 0);
  assert.ok(res.motionEnergy > 0);
  assert.ok(res.signedDeltaMean > 0);

  // Synthetic 4.0 Hz sine wave over 1.5s at 60 Hz (90 samples)
  const samples = new Float32Array(90);
  const times = new Float64Array(90);
  for (let i = 0; i < 90; i++) {
    const tSec = i / 60;
    times[i] = tSec * 1000;
    samples[i] = Math.sin(2 * Math.PI * 4.0 * tSec);
  }
  const estHz = estimateFrequencyHz(samples, times, 90);
  assert.ok(Math.abs(estHz - 4.0) < 0.35, `Expected ~4.0 Hz, got ${estHz}`);
});

test('filename formatters, clampParam, and ring offset helpers work cleanly', () => {
  assert.equal(computeRingOffsetFrames(0.45), 14);
  assert.equal(computeRingOffsetFrames(1.5), 45);
  assert.equal(clampParam(0.47, 0.1, 1.5, 0.05), 0.45);
  const d = new Date(2026, 11, 28, 21, 5, 9);
  assert.equal(formatExportFilename(d), 'chronolens-20261228-210509.png');
  assert.equal(formatClipFilename('mp4', d), 'chronolens-clip-20261228-210509.mp4');
});
