import React, { useEffect, useRef } from 'react';
import { MODE_LIST, MODE_MAP } from '../data/modeInfo';
import type {
  ScanAxis,
  TelemetryMetrics,
  TrailPolarity,
  VisionMode,
  VisionParams,
} from '../types';
import { NumericSlider } from './NumericSlider';
import { OscilloscopeStrip } from './OscilloscopeStrip';

interface BottomControlDeckProps {
  params: VisionParams;
  telemetry: TelemetryMetrics;
  showMeter: boolean;
  onChangeParams: (patch: Partial<VisionParams>) => void;
  onSelectMode: (mode: VisionMode) => void;
  onClearHeatmap: () => void;
  onSetSequenceScene: () => void;
  onClearSequenceEchoes: () => void;
  onClearTrailHold: () => void;
  onClearSlitScan: () => void;
}

export const BottomControlDeck: React.FC<BottomControlDeckProps> = ({
  params,
  telemetry,
  showMeter,
  onChangeParams,
  onSelectMode,
  onClearHeatmap,
  onSetSequenceScene,
  onClearSequenceEchoes,
  onClearTrailHold,
  onClearSlitScan,
}) => {
  const activeMeta = MODE_MAP[params.mode];
  const tabRefs = useRef<Partial<Record<VisionMode, HTMLButtonElement | null>>>(
    {},
  );

  useEffect(() => {
    const btn = tabRefs.current[params.mode];
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [params.mode]);

  const setAxis = (axis: ScanAxis) => {
    if (axis !== params.slitAxis) {
      onChangeParams({ slitAxis: axis });
      onClearSlitScan();
    }
  };

  const setPolarity = (polarity: TrailPolarity) => {
    if (polarity !== params.trailPolarity) {
      onChangeParams({ trailPolarity: polarity });
      onClearTrailHold();
    }
  };

  const shouldShowOscilloscope = params.mode === 'vibration' || showMeter;

  return (
    <section
      aria-label="Instrument Controls"
      className="fixed bottom-0 left-0 right-0 z-20 bg-[#0A0A0A]/85 backdrop-blur-sm border-t border-[#262626] pb-safe pt-2 px-2.5 sm:px-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="max-w-2xl mx-auto flex flex-col gap-1.5">
        {/* Live SVG Oscilloscope in VIBRATION mode or when SCOPE is toggled */}
        {shouldShowOscilloscope && <OscilloscopeStrip telemetry={telemetry} />}

        {/* Mode caption + mode-specific quick actions */}
        <div className="flex items-center justify-between gap-2 min-h-[30px]">
          {params.mode === 'strobe' ? (
            <span
              data-testid="strobe-readout"
              className="font-mono tabular-nums text-[11px] sm:text-[12px] font-semibold text-white tracking-[0.04em] whitespace-nowrap"
            >
              {params.strobePulseHz.toFixed(1)} Hz ·{' '}
              {Math.round(params.strobePulseHz * 60)} RPM
            </span>
          ) : (
            <span className="font-mono text-[11px] text-[#A3A3A3] tracking-tight truncate">
              {activeMeta.shortTitle}
            </span>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {params.mode === 'heatmap' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({ heatmapContours: !params.heatmapContours })
                  }
                  aria-pressed={params.heatmapContours}
                  aria-label="Toggle topographic contour rings"
                  className={`min-h-[32px] px-2 border font-mono text-[10px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                    params.heatmapContours
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-black text-[#A3A3A3] border-[#262626] hover:border-white hover:text-white'
                  }`}
                >
                  CONTOURS
                </button>
                <button
                  type="button"
                  onClick={onClearHeatmap}
                  aria-label="Clear heatmap accumulation"
                  className="min-h-[32px] px-2.5 border border-[#525252] bg-black text-white hover:border-white font-mono text-[10px] font-medium tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white"
                >
                  CLEAR
                </button>
              </>
            )}

            {params.mode === 'sequence' && (
              <>
                <button
                  type="button"
                  onClick={onSetSequenceScene}
                  aria-label="Capture static background scene"
                  className="min-h-[32px] px-2.5 border border-white bg-white text-black hover:bg-[#E5E5E5] font-mono text-[10px] font-semibold tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white"
                >
                  SET SCENE
                </button>
                <button
                  type="button"
                  onClick={onClearSequenceEchoes}
                  aria-label="Clear sequence echoes"
                  className="min-h-[32px] px-2 border border-[#525252] bg-black text-white hover:border-white font-mono text-[10px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white"
                >
                  CLEAR ECHOES
                </button>
              </>
            )}

            {params.mode === 'trail' && (
              <button
                type="button"
                onClick={onClearTrailHold}
                aria-label="Clear trail hold buffer"
                className="min-h-[32px] px-2.5 border border-[#525252] bg-black text-white hover:border-white font-mono text-[10px] font-medium tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white"
              >
                CLEAR
              </button>
            )}

            {params.mode === 'slitscan' && (
              <button
                type="button"
                onClick={onClearSlitScan}
                aria-label="Clear slit-scan ribbon"
                className="min-h-[32px] px-2.5 border border-[#525252] bg-black text-white hover:border-white font-mono text-[10px] font-medium tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white"
              >
                CLEAR
              </button>
            )}
          </div>
        </div>

        {/* Mode-Specific Focused Controls */}
        <div className="flex flex-col gap-0.5">
          {params.mode === 'motion' && (
            <>
              <NumericSlider
                id="motion-noise-cut"
                label="Noise Cut"
                value={params.motionNoiseCut}
                min={0}
                max={60}
                step={1}
                onChange={(motionNoiseCut) => onChangeParams({ motionNoiseCut })}
              />
              <NumericSlider
                id="motion-trail-hold"
                label="Trail Hold"
                value={params.motionTrailHold}
                min={0}
                max={97}
                step={1}
                unit="%"
                onChange={(motionTrailHold) => onChangeParams({ motionTrailHold })}
              />
            </>
          )}

          {params.mode === 'heatmap' && (
            <>
              <NumericSlider
                id="heatmap-sensitivity"
                label="Sensitivity"
                value={params.heatmapSensitivity}
                min={1}
                max={20}
                step={1}
                onChange={(heatmapSensitivity) =>
                  onChangeParams({ heatmapSensitivity })
                }
              />
              <NumericSlider
                id="heatmap-fade-speed"
                label="Fade Speed"
                value={params.heatmapFadeSpeed}
                min={0}
                max={10}
                step={1}
                onChange={(heatmapFadeSpeed) =>
                  onChangeParams({ heatmapFadeSpeed })
                }
              />
            </>
          )}

          {params.mode === 'sequence' && (
            <>
              <NumericSlider
                id="sequence-gap"
                label="Gap (ms)"
                value={params.sequenceGapMs}
                min={80}
                max={600}
                step={10}
                unit="ms"
                onChange={(sequenceGapMs) => onChangeParams({ sequenceGapMs })}
              />
              <NumericSlider
                id="sequence-cutoff"
                label="Cutoff"
                value={params.sequenceCutoff}
                min={10}
                max={70}
                step={1}
                onChange={(sequenceCutoff) => onChangeParams({ sequenceCutoff })}
              />
            </>
          )}

          {params.mode === 'trail' && (
            <>
              <div className="flex items-center gap-2 min-h-[38px]">
                <span className="w-[84px] shrink-0 font-mono text-[11px] text-[#A3A3A3] tracking-tight whitespace-nowrap select-none">
                  Peak Mode
                </span>
                <div
                  role="group"
                  aria-label="Peak light or dark mode"
                  className="grid grid-cols-2 flex-1 border border-[#262626] divide-x divide-[#262626]"
                >
                  <button
                    type="button"
                    onClick={() => setPolarity('brightest')}
                    aria-pressed={params.trailPolarity === 'brightest'}
                    className={`min-h-[36px] font-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                      params.trailPolarity === 'brightest'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-black text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    BRIGHTEST
                  </button>
                  <button
                    type="button"
                    onClick={() => setPolarity('darkest')}
                    aria-pressed={params.trailPolarity === 'darkest'}
                    className={`min-h-[36px] font-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                      params.trailPolarity === 'darkest'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-black text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    DARKEST
                  </button>
                </div>
              </div>
              <NumericSlider
                id="trail-fade"
                label="Fade"
                value={params.trailFadePct}
                min={0}
                max={10}
                step={1}
                unit="%"
                onChange={(trailFadePct) => onChangeParams({ trailFadePct })}
              />
            </>
          )}

          {params.mode === 'timelag' && (
            <>
              <NumericSlider
                id="timelag-offset"
                label="Lag (s)"
                value={params.timeLagOffsetSec}
                min={0.1}
                max={1.5}
                step={0.05}
                unit="s"
                onChange={(timeLagOffsetSec) =>
                  onChangeParams({ timeLagOffsetSec })
                }
              />
              <NumericSlider
                id="timelag-noise-cut"
                label="Noise Cut"
                value={params.timeLagNoiseCut}
                min={0}
                max={60}
                step={1}
                onChange={(timeLagNoiseCut) =>
                  onChangeParams({ timeLagNoiseCut })
                }
              />
            </>
          )}

          {params.mode === 'slitscan' && (
            <>
              <NumericSlider
                id="slit-sweep-speed"
                label="Sweep Speed"
                value={params.slitSweepSpeed}
                min={1}
                max={6}
                step={1}
                unit="px"
                onChange={(slitSweepSpeed) => onChangeParams({ slitSweepSpeed })}
              />
              <div className="flex items-center gap-2 min-h-[38px]">
                <span className="w-[84px] shrink-0 font-mono text-[11px] text-[#A3A3A3] tracking-tight whitespace-nowrap select-none">
                  Scan Axis
                </span>
                <div
                  role="group"
                  aria-label="Scan Axis"
                  className="grid grid-cols-2 flex-1 border border-[#262626] divide-x divide-[#262626]"
                >
                  <button
                    type="button"
                    onClick={() => setAxis('vertical')}
                    aria-pressed={params.slitAxis === 'vertical'}
                    className={`min-h-[36px] font-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                      params.slitAxis === 'vertical'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-black text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    VERTICAL
                  </button>
                  <button
                    type="button"
                    onClick={() => setAxis('horizontal')}
                    aria-pressed={params.slitAxis === 'horizontal'}
                    className={`min-h-[36px] font-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                      params.slitAxis === 'horizontal'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-black text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    HORIZONTAL
                  </button>
                </div>
              </div>
            </>
          )}

          {params.mode === 'strobe' && (
            <>
              <NumericSlider
                id="strobe-pulse"
                label="Pulse (Hz)"
                value={params.strobePulseHz}
                min={0.5}
                max={60}
                step={0.5}
                unit="Hz"
                onChange={(strobePulseHz) => onChangeParams({ strobePulseHz })}
              />
              <NumericSlider
                id="strobe-ghost"
                label="Ghost Mix"
                value={params.strobeGhostMix}
                min={0}
                max={80}
                step={1}
                unit="%"
                onChange={(strobeGhostMix) => onChangeParams({ strobeGhostMix })}
              />
            </>
          )}

          {params.mode === 'vibration' && (
            <>
              <NumericSlider
                id="vibration-gain"
                label="Amp Gain"
                value={params.vibrationGain}
                min={2}
                max={25}
                step={1}
                unit="×"
                onChange={(vibrationGain) => onChangeParams({ vibrationGain })}
              />
              <NumericSlider
                id="vibration-noise-cut"
                label="Noise Cut"
                value={params.vibrationNoiseCut}
                min={0}
                max={30}
                step={1}
                onChange={(vibrationNoiseCut) =>
                  onChangeParams({ vibrationNoiseCut })
                }
              />
            </>
          )}
        </div>

        {/* 8-Mode Horizontal Scroll Rail */}
        <div
          role="tablist"
          aria-label="Vision Modes"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5"
        >
          {MODE_LIST.map((mode) => {
            const active = params.mode === mode.id;
            return (
              <button
                key={mode.id}
                ref={(el) => {
                  tabRefs.current[mode.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectMode(mode.id)}
                className={`min-h-[42px] px-3 border font-mono text-[11px] tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                  active
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-black text-[#A3A3A3] border-[#262626] hover:border-white hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
