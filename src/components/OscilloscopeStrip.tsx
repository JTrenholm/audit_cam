import React from 'react';
import type { TelemetryMetrics } from '../types';

interface OscilloscopeStripProps {
  telemetry: TelemetryMetrics;
}

export const OscilloscopeStrip: React.FC<OscilloscopeStripProps> = ({
  telemetry,
}) => {
  const { stillnessScore, oscillationHz, waveform } = telemetry;
  const width = 260;
  const height = 34;
  const midY = height / 2;

  let points = `0,${midY} ${width},${midY}`;
  if (waveform.length > 1) {
    const stepX = width / (waveform.length - 1);
    const coords: string[] = new Array(waveform.length);
    for (let i = 0; i < waveform.length; i++) {
      const x = (i * stepX).toFixed(1);
      const y = (midY - waveform[i] * (midY - 3)).toFixed(1);
      coords[i] = `${x},${y}`;
    }
    points = coords.join(' ');
  }

  return (
    <div
      data-testid="oscilloscope-strip"
      className="bg-[#0A0A0A]/90 border border-[#262626] px-2.5 py-1.5 flex flex-col gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[10px] sm:text-[11px]">
        <span className="text-white font-semibold tracking-[0.06em] whitespace-nowrap">
          STILLNESS {String(stillnessScore).padStart(2, '0')}%
        </span>
        <span className="text-[#A3A3A3] tracking-[0.06em] whitespace-nowrap">
          PULSE ~{oscillationHz.toFixed(1)} Hz
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Live motion oscilloscope waveform, stillness ${stillnessScore} percent, pulse ${oscillationHz.toFixed(1)} hertz`}
        className="w-full h-[32px] block bg-black border border-[#262626]"
      >
        <line
          x1="0"
          y1={midY}
          x2={width}
          y2={midY}
          stroke="#262626"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <polyline
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
      </svg>
    </div>
  );
};
