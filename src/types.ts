export type VisionMode =
  | 'motion'
  | 'heatmap'
  | 'sequence'
  | 'trail'
  | 'timelag'
  | 'slitscan'
  | 'strobe'
  | 'vibration';

export type ScanAxis = 'vertical' | 'horizontal';
export type TrailPolarity = 'brightest' | 'darkest';
export type GridMode = 'off' | 'thirds' | 'level';
export type SourceMode = 'demo' | 'live';
export type FacingMode = 'environment' | 'user';

export interface VisionParams {
  mode: VisionMode;
  // 1. MOTION
  motionNoiseCut: number; // 0..60, default 15
  motionTrailHold: number; // 0..97 (%), default 82
  // 2. HEATMAP
  heatmapSensitivity: number; // 1..20, default 6
  heatmapFadeSpeed: number; // 0..10, default 1 (0 = permanent)
  heatmapContours: boolean; // default true
  // 3. SEQUENCE
  sequenceGapMs: number; // 80..600 (ms), default 200
  sequenceCutoff: number; // 10..70, default 28
  // 4. TRAIL HOLD
  trailPolarity: TrailPolarity; // 'brightest' | 'darkest'
  trailFadePct: number; // 0..10 (%), default 0
  // 5. TIME LAG
  timeLagOffsetSec: number; // 0.1..1.5 (s), default 0.45
  timeLagNoiseCut: number; // 0..60, default 16
  // 6. SLIT-SCAN
  slitSweepSpeed: number; // 1..6 (px), default 2
  slitAxis: ScanAxis; // 'vertical' | 'horizontal'
  // 7. STROBE
  strobePulseHz: number; // 0.5..60 (Hz), default 8
  strobeGhostMix: number; // 0..80 (%), default 25
  // 8. VIBRATION
  vibrationGain: number; // 2..25 (x), default 10
  vibrationNoiseCut: number; // 0..30, default 4
  // Global modifiers
  invert: boolean;
}

export interface TelemetryMetrics {
  motionEnergy: number; // 0..100
  stillnessScore: number; // 0..100
  oscillationHz: number; // Hz
  waveform: number[]; // recent normalized samples (-1..1)
}

export const DEFAULT_VISION_PARAMS: VisionParams = {
  mode: 'motion',
  motionNoiseCut: 15,
  motionTrailHold: 82,
  heatmapSensitivity: 6,
  heatmapFadeSpeed: 1,
  heatmapContours: true,
  sequenceGapMs: 200,
  sequenceCutoff: 28,
  trailPolarity: 'brightest',
  trailFadePct: 0,
  timeLagOffsetSec: 0.45,
  timeLagNoiseCut: 16,
  slitSweepSpeed: 2,
  slitAxis: 'vertical',
  strobePulseHz: 8,
  strobeGhostMix: 25,
  vibrationGain: 10,
  vibrationNoiseCut: 4,
  invert: false,
};

export const INITIAL_TELEMETRY: TelemetryMetrics = {
  motionEnergy: 0,
  stillnessScore: 100,
  oscillationHz: 0,
  waveform: [],
};
