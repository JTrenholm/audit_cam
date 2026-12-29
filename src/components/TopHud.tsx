import React from 'react';
import type { FacingMode, GridMode, SourceMode } from '../types';

interface TopHudProps {
  source: SourceMode;
  facingMode: FacingMode;
  frozen: boolean;
  gridMode: GridMode;
  invert: boolean;
  showMeter: boolean;
  isVibrationMode: boolean;
  recording: boolean;
  recordElapsedSec: number;
  justSaved: boolean;
  cameraBusy: boolean;
  onToggleSource: () => void;
  onToggleRecord: () => void;
  onSnapPng: () => void;
  onToggleFreeze: () => void;
  onCycleGrid: () => void;
  onFlipCamera: () => void;
  onToggleInvert: () => void;
  onToggleMeter: () => void;
  onOpenHelp: () => void;
}

function formatRecTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = String(s % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export const TopHud: React.FC<TopHudProps> = ({
  source,
  facingMode,
  frozen,
  gridMode,
  invert,
  showMeter,
  isVibrationMode,
  recording,
  recordElapsedSec,
  justSaved,
  cameraBusy,
  onToggleSource,
  onToggleRecord,
  onSnapPng,
  onToggleFreeze,
  onCycleGrid,
  onFlipCamera,
  onToggleInvert,
  onToggleMeter,
  onOpenHelp,
}) => {
  const gridLabel =
    gridMode === 'off' ? 'GRID' : gridMode === 'thirds' ? 'GRID 3×3' : 'LEVEL';

  const meterActive = showMeter || isVibrationMode;

  const secondaryTools = (
    <>
      <button
        type="button"
        onClick={onToggleFreeze}
        aria-pressed={frozen}
        aria-label={frozen ? 'Resume live viewfinder' : 'Freeze frame'}
        className={`min-h-[34px] md:min-h-[38px] px-2 border font-mono text-[10px] md:text-[11px] tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
          frozen
            ? 'bg-white text-black border-white font-semibold'
            : 'bg-black text-[#E5E5E5] border-[#262626] hover:border-white hover:text-white'
        }`}
      >
        FREEZE
      </button>

      <button
        type="button"
        onClick={onCycleGrid}
        aria-label={`Grid overlay ${gridMode}. Tap to cycle off, rule of thirds, and tilt level`}
        className={`min-h-[34px] md:min-h-[38px] px-2 border font-mono text-[10px] md:text-[11px] tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
          gridMode !== 'off'
            ? 'bg-white text-black border-white font-semibold'
            : 'bg-black text-[#E5E5E5] border-[#262626] hover:border-white hover:text-white'
        }`}
      >
        {gridLabel}
      </button>

      <button
        type="button"
        onClick={onFlipCamera}
        aria-pressed={facingMode === 'user'}
        aria-label={
          facingMode === 'environment'
            ? 'Flip to front camera'
            : 'Flip to rear camera'
        }
        className={`min-h-[34px] md:min-h-[38px] px-2 border font-mono text-[10px] md:text-[11px] tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
          facingMode === 'user'
            ? 'bg-white text-black border-white font-semibold'
            : 'bg-black text-[#E5E5E5] border-[#262626] hover:border-white hover:text-white'
        }`}
      >
        FLIP
      </button>

      <button
        type="button"
        onClick={onToggleInvert}
        aria-pressed={invert}
        aria-label="Invert white-on-black and black-on-white"
        className={`min-h-[34px] md:min-h-[38px] px-2 border font-mono text-[10px] md:text-[11px] tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
          invert
            ? 'bg-white text-black border-white font-semibold'
            : 'bg-black text-[#E5E5E5] border-[#262626] hover:border-white hover:text-white'
        }`}
      >
        INVERT
      </button>

      <button
        type="button"
        onClick={onToggleMeter}
        aria-pressed={meterActive}
        aria-label={
          meterActive
            ? 'Hide live oscilloscope meter'
            : 'Show live oscilloscope meter'
        }
        className={`min-h-[34px] md:min-h-[38px] px-2 border font-mono text-[10px] md:text-[11px] tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
          meterActive
            ? 'bg-white text-black border-white font-semibold'
            : 'bg-black text-[#A3A3A3] border-[#262626] hover:border-white hover:text-white'
        }`}
      >
        SCOPE
      </button>
    </>
  );

  return (
    <header
      className="fixed top-0 left-0 right-0 z-20 bg-[#0A0A0A]/85 backdrop-blur-sm border-b border-[#262626] pt-safe pb-1.5 md:pb-2 px-2.5 sm:px-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="max-w-6xl mx-auto flex flex-col gap-1.5">
        {/* Primary Row: Brand + Source on left; Capture + Desktop tools + Help on right */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[12px] sm:text-[13px] font-semibold tracking-[0.09em] text-white whitespace-nowrap select-none">
              CHRONOLENS
            </span>

            <button
              type="button"
              onClick={onToggleSource}
              disabled={cameraBusy}
              aria-label={
                source === 'live'
                  ? 'Source live camera. Tap to switch to demo mode'
                  : 'Source synthetic demo. Tap to try live camera'
              }
              className={`min-h-[36px] md:min-h-[38px] px-2 border font-mono text-[10px] sm:text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                source === 'live'
                  ? 'bg-white text-black border-white'
                  : 'bg-black text-white border-[#525252] hover:border-white'
              } ${cameraBusy ? 'opacity-60' : ''}`}
            >
              {cameraBusy ? '...' : source === 'live' ? 'LIVE' : 'DEMO'}
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleRecord}
              aria-pressed={recording}
              aria-label={
                recording
                  ? `Stop recording clip (${formatRecTime(recordElapsedSec)})`
                  : 'Record video clip'
              }
              className={`min-h-[36px] md:min-h-[38px] px-2.5 border font-mono tabular-nums text-[10px] sm:text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                recording
                  ? 'bg-white text-black border-white animate-pulse'
                  : 'bg-black text-white border-[#525252] hover:border-white'
              }`}
            >
              {recording ? `■ ${formatRecTime(recordElapsedSec)}` : 'REC'}
            </button>

            <button
              type="button"
              onClick={onSnapPng}
              aria-label="Snap PNG image"
              className={`min-h-[36px] md:min-h-[38px] px-2.5 border font-mono text-[10px] sm:text-[11px] tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                justSaved
                  ? 'bg-white text-black border-white font-semibold'
                  : 'bg-black text-[#E5E5E5] border-[#262626] hover:border-white hover:text-white'
              }`}
            >
              {justSaved ? 'SAVED' : 'SNAP'}
            </button>

            {/* Desktop inline utility cluster */}
            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              {secondaryTools}
            </div>

            <button
              type="button"
              onClick={onOpenHelp}
              aria-label="Open ChronoLens guide"
              className="min-h-[36px] md:min-h-[38px] min-w-[34px] md:min-w-[38px] border border-[#262626] bg-black text-[#E5E5E5] hover:border-white hover:text-white font-mono text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-white"
            >
              ?
            </button>
          </div>
        </div>

        {/* Mobile Secondary Utility Strip (guarantees zero crowding or overflow at 360px) */}
        <div className="grid grid-cols-5 gap-1 md:hidden">{secondaryTools}</div>
      </div>
    </header>
  );
};
