import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BottomControlDeck } from './components/BottomControlDeck';
import { HelpOverlay } from './components/HelpOverlay';
import { TopHud } from './components/TopHud';
import {
  DEFAULT_VISION_PARAMS,
  INITIAL_TELEMETRY,
  type FacingMode,
  type GridMode,
  type SourceMode,
  type TelemetryMetrics,
  type VisionMode,
  type VisionParams,
} from './types';
import {
  ChronoVisionEngine,
  formatClipFilename,
  formatExportFilename,
} from './utils/visionEngine';

const MAX_RECORD_SECONDS = 15;

function computeWorkDimensions(
  viewW: number,
  viewH: number,
): { width: number; height: number } {
  const safeW = Math.max(1, viewW);
  const safeH = Math.max(1, viewH);
  if (safeH >= safeW) {
    const width = 320;
    const height = Math.min(720, Math.max(320, Math.round((width * safeH) / safeW)));
    return { width, height };
  }
  const height = 300;
  const width = Math.min(640, Math.max(320, Math.round((height * safeW) / safeH)));
  return { width, height };
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const item of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(item.mimeType)
    ) {
      return item;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export default function App() {
  const [params, setParams] = useState<VisionParams>(DEFAULT_VISION_PARAMS);
  const [source, setSource] = useState<SourceMode>('demo');
  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [frozen, setFrozen] = useState(false);
  const [gridMode, setGridMode] = useState<GridMode>('off');
  const [tiltDeg, setTiltDeg] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showMeter, setShowMeter] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryMetrics>(INITIAL_TELEMETRY);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [justSaved, setJustSaved] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<ChronoVisionEngine | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<number | null>(null);
  const recordAutoStopRef = useRef<number | null>(null);

  // Synced refs so the 60 FPS RAF loop never tears down or triggers React re-renders
  const paramsRef = useRef<VisionParams>(params);
  const sourceRef = useRef<SourceMode>(source);
  const facingRef = useRef<FacingMode>(facingMode);
  const frozenRef = useRef<boolean>(frozen);
  const showMeterRef = useRef<boolean>(showMeter);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    facingRef.current = facingMode;
  }, [facingMode]);

  useEffect(() => {
    frozenRef.current = frozen;
  }, [frozen]);

  useEffect(() => {
    showMeterRef.current = showMeter;
  }, [showMeter]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearRecordTimers = useCallback(() => {
    if (recordIntervalRef.current !== null) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (recordAutoStopRef.current !== null) {
      window.clearTimeout(recordAutoStopRef.current);
      recordAutoStopRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearRecordTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore stop race
      }
    }
    setRecording(false);
    setRecordElapsedSec(0);
  }, [clearRecordTimers]);

  const startLiveCamera = useCallback(
    async (targetFacing: FacingMode, silentFail: boolean): Promise<boolean> => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!silentFail) {
          showNotice('Camera API unavailable — Demo active');
        }
        return false;
      }

      if (!silentFail) {
        setCameraBusy(true);
      }
      stopCameraStream();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 720 },
            height: { ideal: 1280 },
          },
          audio: false,
        });

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        engineRef.current?.resetHistory();
        setSource('live');
        if (!silentFail) setCameraBusy(false);
        return true;
      } catch {
        stopCameraStream();
        setSource('demo');
        if (!silentFail) {
          setCameraBusy(false);
          showNotice('Camera unavailable — Synthetic Demo active');
        }
        return false;
      }
    },
    [showNotice, stopCameraStream],
  );

  // Silent camera attempt on boot; Synthetic Demo runs immediately with zero wait
  useEffect(() => {
    let active = true;
    const bootCamera = async () => {
      if (!active) return;
      await startLiveCamera('environment', true);
    };
    void bootCamera();
    return () => {
      active = false;
      stopRecording();
      stopCameraStream();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [startLiveCamera, stopCameraStream, stopRecording]);

  // Listen safely to DeviceOrientationEvent when LEVEL reticle is active
  useEffect(() => {
    if (gridMode !== 'level') return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const portrait = window.innerHeight >= window.innerWidth;
      const raw = portrait ? event.gamma : event.beta;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const clamped = Math.max(-45, Math.min(45, raw));
        setTiltDeg(clamped);
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [gridMode]);

  // Core 60 FPS zero-allocation render loop
  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const displayCtx = canvas.getContext('2d', { alpha: false });
    if (!displayCtx) return;

    const engine = new ChronoVisionEngine();
    engineRef.current = engine;

    const syncSizes = () => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const targetW = Math.round(vw * dpr);
      const targetH = Math.round(vh * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const work = computeWorkDimensions(vw, vh);
      engine.ensureResolution(work.width, work.height);
    };

    syncSizes();
    window.addEventListener('resize', syncSizes);

    let rafId = 0;
    let lastTelemetryPushMs = 0;

    const tick = (nowMs: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (frozenRef.current) return;

      const currentParams = paramsRef.current;
      const mirror = sourceRef.current === 'live' && facingRef.current === 'user';
      const needsTelemetry =
        currentParams.mode === 'vibration' || showMeterRef.current;

      const processed = engine.processFrame(
        nowMs,
        currentParams,
        sourceRef.current,
        videoRef.current,
        mirror,
        needsTelemetry,
      );
      if (!processed) return;

      displayCtx.imageSmoothingEnabled = true;
      displayCtx.drawImage(processed, 0, 0, canvas.width, canvas.height);

      // Push telemetry to React at ~12 Hz only when OscilloscopeStrip is visible
      if (needsTelemetry && nowMs - lastTelemetryPushMs >= 85) {
        lastTelemetryPushMs = nowMs;
        setTelemetry(engine.getTelemetrySnapshot());
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSizes);
      engineRef.current = null;
    };
  }, []);

  const handleChangeParams = useCallback((patch: Partial<VisionParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectMode = useCallback((mode: VisionMode) => {
    setParams((prev) => {
      if (prev.mode === mode) return prev;
      return { ...prev, mode };
    });
    if (mode === 'slitscan') {
      engineRef.current?.clearSlitScan();
    } else if (mode === 'sequence') {
      engineRef.current?.setSequenceScene();
    } else if (mode === 'trail') {
      engineRef.current?.clearTrailHold();
    }
  }, []);

  const handleToggleSource = useCallback(() => {
    if (source === 'live') {
      stopCameraStream();
      engineRef.current?.resetHistory();
      setSource('demo');
      showNotice('Synthetic Demo active');
    } else {
      void startLiveCamera(facingMode, false);
    }
  }, [facingMode, showNotice, source, startLiveCamera, stopCameraStream]);

  const handleFlipCamera = useCallback(() => {
    const nextFacing: FacingMode =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (source === 'live') {
      void startLiveCamera(nextFacing, false);
    } else {
      showNotice(
        nextFacing === 'user' ? 'Front camera selected' : 'Rear camera selected',
      );
    }
  }, [facingMode, showNotice, source, startLiveCamera]);

  const handleToggleFreeze = useCallback(() => {
    setFrozen((prev) => !prev);
  }, []);

  const handleToggleInvert = useCallback(() => {
    setParams((prev) => ({ ...prev, invert: !prev.invert }));
  }, []);

  const handleCycleGrid = useCallback(() => {
    setGridMode((prev) => {
      const next: GridMode =
        prev === 'off' ? 'thirds' : prev === 'thirds' ? 'level' : 'off';

      // Safely request iOS 13+ orientation permission on user gesture when entering LEVEL
      if (next === 'level' && typeof window !== 'undefined') {
        const doe = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<'granted' | 'denied'>;
        };
        if (doe && typeof doe.requestPermission === 'function') {
          doe.requestPermission().catch(() => {});
        }
      }
      return next;
    });
  }, []);

  const handleSnapPng = useCallback(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;

    const filename = formatExportFilename(new Date());
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 120);

    const downloadUrl = (url: string, revoke: boolean) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revoke) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) return;
        downloadUrl(URL.createObjectURL(blob), true);
      }, 'image/png');
    } else {
      downloadUrl(canvas.toDataURL('image/png'), false);
    }

    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 900);
  }, []);

  const handleToggleRecord = useCallback(() => {
    if (recording) {
      stopRecording();
      return;
    }

    const canvas = displayCanvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function') {
      showNotice('Clip recording is unsupported in this browser');
      return;
    }

    const picked = pickSupportedRecorderMime();
    if (!picked) {
      showNotice('MediaRecorder is unsupported on this device');
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        const chunks = recordChunksRef.current;
        recordChunksRef.current = [];
        if (chunks.length > 0) {
          const blob = new Blob(chunks, {
            type: picked.mimeType || 'video/webm',
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = formatClipFilename(picked.ext, new Date());
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.setTimeout(() => URL.revokeObjectURL(url), 2000);
          showNotice(`Saved ${picked.ext.toUpperCase()} clip`);
        }
        recorderRef.current = null;
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordElapsedSec(0);

      const startedAt = Date.now();
      recordIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.min(
          MAX_RECORD_SECONDS,
          Math.floor((Date.now() - startedAt) / 1000),
        );
        setRecordElapsedSec(elapsed);
      }, 250);

      recordAutoStopRef.current = window.setTimeout(() => {
        stopRecording();
      }, MAX_RECORD_SECONDS * 1000);
    } catch {
      showNotice('Unable to start clip recorder on this device');
      stopRecording();
    }
  }, [recording, showNotice, stopRecording]);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.target === displayCanvasRef.current) {
        setHudVisible((prev) => !prev);
      }
    },
    [],
  );

  // Keyboard shortcuts for desktop inspection & power users
  useEffect(() => {
    const modeKeys: VisionMode[] = [
      'motion',
      'heatmap',
      'sequence',
      'trail',
      'timelag',
      'slitscan',
      'strobe',
      'vibration',
    ];
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < modeKeys.length) {
        handleSelectMode(modeKeys[idx]);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleToggleFreeze();
      } else if (e.key === 'h' || e.key === 'H') {
        setHudVisible((v) => !v);
      } else if (e.key === 'i' || e.key === 'I') {
        handleToggleInvert();
      } else if (e.key === 'g' || e.key === 'G') {
        handleCycleGrid();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCycleGrid, handleSelectMode, handleToggleFreeze, handleToggleInvert]);

  const isDeadLevel = Math.abs(tiltDeg) <= 1.5;

  return (
    <main
      data-testid="chronolens-root"
      data-mode={params.mode}
      data-source={source}
      data-frozen={frozen ? 'true' : 'false'}
      data-hud={hudVisible ? 'visible' : 'hidden'}
      data-inverted={params.invert ? 'true' : 'false'}
      data-grid={gridMode}
      data-recording={recording ? 'true' : 'false'}
      className="relative h-[100dvh] w-screen bg-black text-white overflow-hidden select-none"
    >
      {/* Hidden camera video element */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-hidden="true"
        className="hidden"
      />

      {/* Full-screen monochrome viewfinder canvas */}
      <canvas
        ref={displayCanvasRef}
        data-testid="viewfinder-canvas"
        onClick={handleCanvasClick}
        aria-label="ChronoLens monochrome viewfinder. Tap to hide or show controls."
        className="block h-full w-full touch-none cursor-pointer"
      />

      {/* Optional Rule-of-Thirds + Live Tilt-Level Reticle Overlay */}
      {gridMode !== 'off' && (
        <div
          data-testid="grid-overlay"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10"
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="h-full w-full block"
          >
            {/* Rule of thirds hairlines */}
            <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.2" />
            <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.2" />
            <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.2" />
            <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.2" />
          </svg>

          {/* Center Crosshair & Live Gyroscope Level Reticle */}
          <div className="fixed inset-0 flex items-center justify-center">
            <div className="relative flex flex-col items-center justify-center">
              {gridMode === 'thirds' ? (
                <svg width="32" height="32" viewBox="0 0 32 32" className="block">
                  <line x1="16" y1="2" x2="16" y2="11" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1" />
                  <line x1="16" y1="21" x2="16" y2="30" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1" />
                  <line x1="2" y1="16" x2="11" y2="16" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1" />
                  <line x1="21" y1="16" x2="30" y2="16" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1" />
                </svg>
              ) : (
                <div className="relative flex flex-col items-center gap-2">
                  {/* Fixed horizontal reference notches */}
                  <div className="relative w-[176px] h-[24px] flex items-center justify-center">
                    <span className="absolute left-0 w-3 h-[1px] bg-white/50" />
                    <span className="absolute right-0 w-3 h-[1px] bg-white/50" />
                    {/* Rotating horizon bar */}
                    <span
                      style={{ transform: `rotate(${(-tiltDeg).toFixed(1)}deg)` }}
                      className={`block transition-transform duration-75 ${
                        isDeadLevel
                          ? 'w-[144px] h-[2px] bg-white'
                          : 'w-[128px] h-[1px] bg-white/65'
                      }`}
                    />
                  </div>
                  <span
                    className={`px-2 py-0.5 font-mono tabular-nums text-[10px] tracking-[0.08em] border ${
                      isDeadLevel
                        ? 'bg-white text-black border-white font-semibold'
                        : 'bg-black/80 text-white border-[#262626]'
                    }`}
                  >
                    {isDeadLevel ? 'LEVEL ' : ''}
                    {tiltDeg.toFixed(1)}°
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Brief monochrome shutter flash on SNAP */}
      {shutterFlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-white/35"
        />
      )}

      {/* Subtle frozen indicator */}
      {frozen && hudVisible && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed top-[92px] md:top-[62px] left-1/2 -translate-x-1/2 z-20 bg-[#0A0A0A]/90 border border-[#262626] px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-white"
        >
          FRAME FROZEN
        </div>
      )}

      {/* Inline monochrome toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-[92px] md:top-[62px] left-1/2 -translate-x-1/2 z-30 bg-black/95 border border-[#525252] px-3 py-1.5 font-mono text-[11px] text-white whitespace-nowrap max-w-[92vw] truncate"
        >
          {notice}
        </div>
      )}

      {hudVisible ? (
        <>
          <TopHud
            source={source}
            facingMode={facingMode}
            frozen={frozen}
            gridMode={gridMode}
            invert={params.invert}
            showMeter={showMeter}
            isVibrationMode={params.mode === 'vibration'}
            recording={recording}
            recordElapsedSec={recordElapsedSec}
            justSaved={justSaved}
            cameraBusy={cameraBusy}
            onToggleSource={handleToggleSource}
            onToggleRecord={handleToggleRecord}
            onSnapPng={handleSnapPng}
            onToggleFreeze={handleToggleFreeze}
            onCycleGrid={handleCycleGrid}
            onFlipCamera={handleFlipCamera}
            onToggleInvert={handleToggleInvert}
            onToggleMeter={() => setShowMeter((prev) => !prev)}
            onOpenHelp={() => setHelpOpen(true)}
          />

          <BottomControlDeck
            params={params}
            telemetry={telemetry}
            showMeter={showMeter}
            onChangeParams={handleChangeParams}
            onSelectMode={handleSelectMode}
            onClearHeatmap={() => engineRef.current?.clearHeatmap()}
            onSetSequenceScene={() => {
              engineRef.current?.setSequenceScene();
              showNotice('Scene captured');
            }}
            onClearSequenceEchoes={() => {
              engineRef.current?.clearSequenceEchoes();
            }}
            onClearTrailHold={() => engineRef.current?.clearTrailHold()}
            onClearSlitScan={() => engineRef.current?.clearSlitScan()}
          />
        </>
      ) : (
        <div className="fixed top-3 right-3 z-20 pt-safe">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHudVisible(true);
            }}
            aria-label="Show HUD controls"
            className="min-h-[36px] px-3 bg-[#0A0A0A]/70 border border-[#333333] hover:border-white text-[#E5E5E5] hover:text-white font-mono text-[11px] tracking-[0.1em] backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-white"
          >
            HUD
          </button>
        </div>
      )}

      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </main>
  );
}
