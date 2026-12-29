import React, { useEffect, useState } from 'react';
import { clampParam } from '../utils/visionEngine';

interface NumericSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (nextValue: number) => void;
}

function formatNumber(value: number, step: number): string {
  const decimals = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
  return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
}

export const NumericSlider: React.FC<NumericSliderProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => {
  const [draft, setDraft] = useState(() => formatNumber(value, step));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraft(formatNumber(value, step));
    }
  }, [value, step, editing]);

  const commitDraft = (raw: string) => {
    const parsed = Number.parseFloat(raw.trim());
    if (Number.isFinite(parsed)) {
      const clamped = clampParam(parsed, min, max, step);
      onChange(clamped);
      setDraft(formatNumber(clamped, step));
    } else {
      setDraft(formatNumber(value, step));
    }
  };

  return (
    <div
      className="flex items-center gap-2 min-h-[38px]"
      onClick={(e) => e.stopPropagation()}
    >
      <label
        htmlFor={id}
        className="w-[82px] shrink-0 font-mono text-[11px] text-[#A3A3A3] tracking-tight whitespace-nowrap select-none"
      >
        {label}
      </label>

      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(clampParam(Number(e.target.value), min, max, step))}
        className="mono-slider flex-1 min-w-0"
      />

      <div className="flex items-center gap-1 shrink-0">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          aria-label={`${label} value`}
          value={draft}
          onFocus={(e) => {
            setEditing(true);
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setEditing(false);
            commitDraft(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft(draft);
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setDraft(formatNumber(value, step));
              setEditing(false);
              e.currentTarget.blur();
            }
          }}
          className="w-[62px] h-[34px] px-1.5 bg-black border border-[#262626] focus:border-white focus:outline-none text-white font-mono tabular-nums text-base leading-none text-right rounded-[2px]"
        />
        <span
          aria-hidden="true"
          className="w-[22px] font-mono text-[10px] text-[#A3A3A3] text-left select-none whitespace-nowrap"
        >
          {unit}
        </span>
      </div>
    </div>
  );
};
