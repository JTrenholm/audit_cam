import type { VisionMode } from '../types';

export interface ModeMeta {
  id: VisionMode;
  label: string;
  shortTitle: string;
  summary: string;
  tryAt: string;
}

export const MODE_LIST: ModeMeta[] = [
  {
    id: 'motion',
    label: 'MOTION',
    shortTitle: 'Only Moving Things Glow',
    summary: 'Deletes static scenery to pure black so only active movement glows white with fading trails.',
    tryAt: 'Bar-path arcs at the gym, swaying tree branches, or subtle movement in dim rooms.',
  },
  {
    id: 'heatmap',
    label: 'HEATMAP',
    shortTitle: 'Movement Density Map',
    summary: 'Accumulates motion over time into stark grayscale hotspots and white topographic contour rings.',
    tryAt: 'Room foot traffic, wind gusts through leaves, or posture sway over a 30-second set.',
  },
  {
    id: 'sequence',
    label: 'SEQUENCE',
    shortTitle: 'Action Multi-Exposure',
    summary: 'Locks a static scene and stamps crisp freeze-frame echoes at a steady millisecond gap.',
    tryAt: 'Prop the phone steady, tap SET SCENE, and toss a ball, jump, or record lift progressions.',
  },
  {
    id: 'trail',
    label: 'TRAIL HOLD',
    shortTitle: 'Peak Light / Dark Path',
    summary: 'Holds the brightest glow (LIGHT) or darkest ink (DARK) ever seen at every pixel until cleared.',
    tryAt: 'Light painting and sparks in BRIGHTEST, or dark birds against bright sky in DARKEST.',
  },
  {
    id: 'timelag',
    label: 'TIME LAG',
    shortTitle: 'Now vs. Past Ghost',
    summary: 'Compares now against 0.1–1.5s ago: brighter turns white, darker turns mid-gray, still turns black.',
    tryAt: 'Slow drifting clouds, simmering water, distant traffic, or brutal stillness checks.',
  },
  {
    id: 'slitscan',
    label: 'SLIT-SCAN',
    shortTitle: 'Time Turned Into Shape',
    summary: 'Freezes one spatial axis and marches the center slice across the frame so speed bends into curves.',
    tryAt: 'Waving hands, swinging pendulums, passing cars, or turning your head across the center line.',
  },
  {
    id: 'strobe',
    label: 'STROBE',
    shortTitle: 'Optical Tachometer',
    summary: 'Samples frames at an exact 0.5–60 Hz pulse with live RPM readout to freeze spinning motion.',
    tryAt: 'Ceiling fans, car pulleys, vibrating guitar strings, dripping faucets, or the demo fan.',
  },
  {
    id: 'vibration',
    label: 'VIBRATION',
    shortTitle: 'Micro-Motion & Flicker Lab',
    summary: 'Amplifies tiny brightness shifts against a rolling baseline with a live waveform, Stillness %, and Hz.',
    tryAt: 'Invisible LED flicker, engine or fan wobble, hand tremor, or steady tripod tests.',
  },
];

export const MODE_MAP: Record<VisionMode, ModeMeta> = MODE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<VisionMode, ModeMeta>,
);
