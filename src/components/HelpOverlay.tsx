import React, { useEffect } from 'react';
import { MODE_LIST } from '../data/modeInfo';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface HelpOverlayProps {
  open: boolean;
  onClose: () => void;
}

export const HelpOverlay: React.FC<HelpOverlayProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chronolens-guide-title"
      className="fixed inset-0 z-40 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86dvh] bg-black border border-[#333333] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#262626] px-4 py-3 shrink-0">
          <h2
            id="chronolens-guide-title"
            className="font-mono text-xs sm:text-sm font-semibold tracking-[0.12em] text-white"
          >
            CHRONOLENS — 8-MODE GUIDE
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="min-h-[36px] px-3 border border-[#262626] text-xs font-mono text-[#E5E5E5] hover:border-white hover:text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            CLOSE
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-3 flex flex-col gap-3.5">
          <dl className="flex flex-col gap-3">
            {MODE_LIST.map((item) => (
              <div
                key={item.id}
                className="border-b border-[#1A1A1A] pb-2.5 last:border-b-0 last:pb-0 flex flex-col gap-0.5"
              >
                <dt className="font-mono text-xs font-semibold tracking-[0.08em] text-white">
                  {item.label}{' '}
                  <span className="font-normal text-[#A3A3A3]">
                    — {item.shortTitle}
                  </span>
                </dt>
                <dd className="text-[13px] leading-snug text-[#D4D4D4]">
                  {item.summary}
                </dd>
                <dd className="text-[12px] leading-snug text-[#A3A3A3]">
                  Try pointing it at: {item.tryAt}
                </dd>
              </div>
            ))}
          </dl>

          <div className="border-t border-[#262626] pt-3 flex flex-col gap-1.5 text-[11px] text-[#A3A3A3] font-mono">
            <p>
              <strong className="text-white">REC / SNAP:</strong> Record up to
              15s clips (.mp4/.webm) or save crisp PNG frames.
            </p>
            <p>
              <strong className="text-white">GRID / LEVEL:</strong> Cycle
              rule-of-thirds and live tilt-level horizon bar.
            </p>
            <p>
              <strong className="text-white">CLEAN VIEW:</strong> Tap anywhere
              on the viewfinder to hide all controls.
            </p>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => {
                void install();
              }}
              className="min-h-[44px] w-full bg-white text-black font-mono text-xs font-semibold tracking-[0.1em] hover:bg-[#E5E5E5] transition-colors shrink-0"
            >
              INSTALL OFFLINE APP
            </button>
          )}

          {!isInstalled && !isInstallable && isIOS && (
            <p className="border-t border-[#262626] pt-3 font-mono text-[11px] text-[#A3A3A3]">
              Install on iOS: tap Share in Safari, then choose Add to Home
              Screen.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
