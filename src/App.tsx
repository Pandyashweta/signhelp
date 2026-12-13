import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Sliders, X } from 'lucide-react';
import { Header } from './components/Header';
import { CameraStage } from './components/CameraStage';
import { TrainPanel } from './components/TrainPanel';
import { SignGuide } from './components/SignGuide';
import { useHandTracking, type HandFramePayload } from './hooks/useHandTracking';
import {
  classifyLandmarks,
  countSamplesByLabel,
  fetchStarterSamples,
  loadLocalSamples,
  parseDatasetJson,
  saveLocalSamples,
  serializeDatasetForExport,
  type Prediction,
  type SignSample,
} from './lib/classifier';
import {
  appendSignToTranscript,
  DEFAULT_STABILITY_CONFIG,
  StabilityBuffer,
  type StabilityConfig,
} from './lib/stabilityBuffer';
import { extractSamplesFromVideoFile } from './lib/videoTrainer';
import type { FaceAnalysis } from './lib/faceAnalysis';

const RECORD_TARGET_SAMPLES = 30;
// Capture one training sample every ~65 ms (~15 samples/sec -> ~2 s for 30 samples)
// so slight natural wrist drift is recorded instead of 30 identical consecutive frames.
const RECORD_INTERVAL_MS = 65;

type FooterDrawer = 'none' | 'train' | 'guide';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeDrawer, setActiveDrawer] = useState<FooterDrawer>('none');
  const [headerPopoverOpen, setHeaderPopoverOpen] = useState<boolean>(false);
  const [chromeVisible, setChromeVisible] = useState<boolean>(true);
  const hideTimerRef = useRef<number | null>(null);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(true);
  const [faceEnabled, setFaceEnabled] = useState<boolean>(true);
  const [transcript, setTranscript] = useState<string>('');
  const [stabilityConfig, setStabilityConfig] = useState<StabilityConfig>(
    DEFAULT_STABILITY_CONFIG
  );

  // Sample dataset state (persisted in localStorage, seeded from public/samples.json)
  const [samples, setSamples] = useState<SignSample[]>([]);
  const [dataSourceNote, setDataSourceNote] = useState<string>('Loading starter samples...');

  // Live inference UI state
  const [handCount, setHandCount] = useState<number>(0);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [faceAnalysis, setFaceAnalysis] = useState<FaceAnalysis | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [spaceProgress, setSpaceProgress] = useState<number>(0);

  // Train Mode recording state
  const [selectedLabel, setSelectedLabel] = useState<string>('A');
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingProgress, setRecordingProgress] = useState<number>(0);

  // Refs read inside the rAF hand-tracking callback so it never stales or restarts
  const samplesRef = useRef<SignSample[]>([]);
  samplesRef.current = samples;

  const transcriptRef = useRef<string>(transcript);
  transcriptRef.current = transcript;

  const configRef = useRef<StabilityConfig>(stabilityConfig);
  configRef.current = stabilityConfig;

  const bufferRef = useRef<StabilityBuffer>(new StabilityBuffer());

  const recordingRef = useRef<{
    active: boolean;
    label: string;
    captured: SignSample[];
    lastCaptureMs: number;
  }>({
    active: false,
    label: 'A',
    captured: [],
    lastCaptureMs: 0,
  });

  // Load saved localStorage samples or fall back to public/samples.json on mount
  useEffect(() => {
    let cancelled = false;

    async function initSamples() {
      const local = loadLocalSamples();
      if (local && local.length > 0) {
        if (!cancelled) {
          setSamples(local);
          setDataSourceNote('Loaded from your browser localStorage.');
        }
        return;
      }

      const starter = await fetchStarterSamples();
      if (!cancelled) {
        setSamples(starter);
        setDataSourceNote(
          starter.length > 0
            ? 'Loaded starter dataset from public/samples.json.'
            : 'No starter samples found. Record your own in Train Mode.'
        );
      }
    }

    initSamples();
    return () => {
      cancelled = true;
    };
  }, []);

  // Close open drawer with Escape key
  useEffect(() => {
    if (activeDrawer === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveDrawer('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrawer]);

  const commitSamples = useCallback((next: SignSample[], note?: string) => {
    setSamples(next);
    saveLocalSamples(next);
    if (note) setDataSourceNote(note);
  }, []);

  const finishRecording = useCallback(() => {
    const rec = recordingRef.current;
    rec.active = false;
    const captured = rec.captured;
    rec.captured = [];

    setIsRecording(false);
    setRecordingProgress(0);

    if (captured.length > 0) {
      const merged = [...samplesRef.current, ...captured];
      commitSamples(
        merged,
        `Saved ${captured.length} new samples for "${rec.label}" in browser storage.`
      );
    }
  }, [commitSamples]);

  const handleStartRecording = useCallback(() => {
    recordingRef.current = {
      active: true,
      label: selectedLabel,
      captured: [],
      lastCaptureMs: 0,
    };
    bufferRef.current.reset();
    setHoldProgress(0);
    setSpaceProgress(0);
    setRecordingProgress(0);
    setIsRecording(true);
  }, [selectedLabel]);

  const handleStopRecording = useCallback(() => {
    finishRecording();
  }, [finishRecording]);

  // Throttle React state updates for HUD gauges to ~15 Hz while detection runs up to ~28 Hz.
  const lastUiSyncMsRef = useRef<number>(0);

  const handleFrame = useCallback(
    (frame: HandFramePayload) => {
      const now = frame.timestampMs;

      // Branch 1: Train Mode active sample recording
      if (recordingRef.current.active) {
        if (
          frame.primaryVector &&
          now - recordingRef.current.lastCaptureMs >= RECORD_INTERVAL_MS
        ) {
          recordingRef.current.lastCaptureMs = now;
          recordingRef.current.captured.push({
            label: recordingRef.current.label,
            vector: frame.primaryVector,
            custom: true,
          });
          const count = recordingRef.current.captured.length;
          setRecordingProgress(count);

          if (count >= RECORD_TARGET_SAMPLES) {
            finishRecording();
          }
        }

        if (now - lastUiSyncMsRef.current >= 80) {
          lastUiSyncMsRef.current = now;
          setHandCount(frame.handCount);
        }
        return;
      }

      // Branch 2: Live KNN + ASL geometry classification + stability buffer
      const hasHand = frame.handCount > 0 && frame.primaryVector !== null;
      const pred =
        hasHand && frame.primaryVector
          ? classifyLandmarks(frame.primaryVector, samplesRef.current, { k: 5 })
          : null;

      const currentText = transcriptRef.current;
      const hasTrailingWord = currentText.length > 0 && !currentText.endsWith(' ');

      const snap = bufferRef.current.update(
        pred?.label ?? null,
        pred?.confidence ?? 0,
        hasHand,
        hasTrailingWord,
        now,
        configRef.current
      );

      if (snap.committedEvent) {
        if (snap.committedEvent.type === 'sign') {
          const labelToAdd = snap.committedEvent.label;
          setTranscript((prev) => appendSignToTranscript(prev, labelToAdd));
        } else if (snap.committedEvent.type === 'space') {
          setTranscript((prev) => (prev.length > 0 && !prev.endsWith(' ') ? `${prev} ` : prev));
        }
      }

      if (now - lastUiSyncMsRef.current >= 65 || snap.committedEvent) {
        lastUiSyncMsRef.current = now;
        setHandCount(frame.handCount);
        setPrediction(pred);
        setFaceAnalysis(frame.face);
        setHoldProgress(snap.holdProgress);
        setSpaceProgress(snap.spaceProgress);
      }
    },
    [finishRecording]
  );

  const { status, errorMessage, delegateUsed, isRunning, startCamera, stopCamera } =
    useHandTracking({
      videoRef,
      canvasRef,
      showSkeleton,
      faceEnabled,
      onFrame: handleFrame,
    });

  // Reset live gauges if camera stops
  useEffect(() => {
    if (!isRunning) {
      bufferRef.current.reset();
      if (recordingRef.current.active) {
        finishRecording();
      }
      setHandCount(0);
      setPrediction(null);
      setFaceAnalysis(null);
      setHoldProgress(0);
      setSpaceProgress(0);
      setChromeVisible(true);
    }
  }, [isRunning, finishRecording]);

  // Auto-hide transparent header & footer after 2.4 s of inactivity while camera is live
  const bumpChromeVisibility = useCallback(() => {
    setChromeVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (status === 'ready' && activeDrawer === 'none' && !headerPopoverOpen) {
      hideTimerRef.current = window.setTimeout(() => {
        setChromeVisible(false);
      }, 2400);
    }
  }, [status, activeDrawer, headerPopoverOpen]);

  useEffect(() => {
    bumpChromeVisibility();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [bumpChromeVisibility]);

  const showFloatingChrome =
    status !== 'ready' || activeDrawer !== 'none' || headerPopoverOpen || chromeVisible;

  // Transcript manual controls
  const handleSpace = useCallback(() => {
    setTranscript((prev) => (prev.length > 0 && !prev.endsWith(' ') ? `${prev} ` : prev));
  }, []);

  const handleBackspace = useCallback(() => {
    setTranscript((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setTranscript('');
    bufferRef.current.reset();
  }, []);

  // Dataset management actions
  const sampleCounts = useMemo(() => countSamplesByLabel(samples), [samples]);
  const trainedLabelCount = useMemo(() => Object.keys(sampleCounts).length, [sampleCounts]);

  const handleClearLabel = useCallback(
    (label: string) => {
      const filtered = samples.filter((s) => s.label !== label);
      commitSamples(filtered, `Removed samples for "${label}".`);
    },
    [samples, commitSamples]
  );

  const handleExportJson = useCallback(() => {
    const content = serializeDatasetForExport(samples);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'signcaption-samples.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [samples]);

  const handleImportJson = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      try {
        const text = await file.text();
        const parsed = parseDatasetJson(JSON.parse(text));
        if (!parsed || parsed.length === 0) {
          return {
            ok: false,
            message: 'No valid 63-value landmark samples found in that JSON file.',
          };
        }
        const imported = parsed.map((sample) => ({ ...sample, custom: true }));
        commitSamples(imported, `Imported ${imported.length} custom samples from ${file.name}.`);
        return {
          ok: true,
          message: `Imported ${imported.length} samples across ${Object.keys(countSamplesByLabel(imported)).length} signs.`,
        };
      } catch {
        return { ok: false, message: 'Could not read JSON file. Check that it is valid JSON.' };
      }
    },
    [commitSamples]
  );

  const handleResetStarter = useCallback(async () => {
    const starter = await fetchStarterSamples();
    commitSamples(starter, 'Restored starter dataset from public/samples.json.');
  }, [commitSamples]);

  const handleTrainFromVideo = useCallback(
    async (
      file: File,
      label: string,
      onProgress: (scanned: number, total: number, found: number) => void
    ): Promise<{ ok: boolean; message: string }> => {
      try {
        const result = await extractSamplesFromVideoFile(file, label, {
          targetSamples: RECORD_TARGET_SAMPLES,
          onProgress,
        });
        if (result.samples.length === 0) {
          return {
            ok: false,
            message: `No hands were detected across ${result.framesScanned} frames of ${file.name}.`,
          };
        }
        const merged = [...samplesRef.current, ...result.samples];
        commitSamples(
          merged,
          `Added ${result.samples.length} samples for "${label}" from ${file.name}.`
        );
        return {
          ok: true,
          message: `Extracted ${result.samples.length} hand samples for "${label}" from ${file.name}.`,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Could not extract hand samples from that video.',
        };
      }
    },
    [commitSamples]
  );

  const handleSelectSignFromGuide = useCallback((label: string) => {
    setSelectedLabel(label);
    setActiveDrawer('train');
  }, []);

  const toggleDrawer = useCallback((drawer: 'train' | 'guide') => {
    setActiveDrawer((prev) => (prev === drawer ? 'none' : drawer));
  }, []);

  return (
    <div
      onMouseMove={bumpChromeVisibility}
      onTouchStart={bumpChromeVisibility}
      onFocusCapture={bumpChromeVisibility}
      className="relative h-dvh w-screen overflow-hidden bg-[#0A0A0A] text-[#FAFAFA]"
    >
      {/* Full-screen 100% edge-to-edge camera surface */}
      <main className="relative h-full w-full overflow-hidden">
        <CameraStage
          videoRef={videoRef}
          canvasRef={canvasRef}
          status={status}
          errorMessage={errorMessage}
          delegateUsed={delegateUsed}
          handCount={handCount}
          prediction={prediction}
          faceEnabled={faceEnabled}
          faceAnalysis={faceAnalysis}
          holdProgress={holdProgress}
          spaceProgress={spaceProgress}
          transcript={transcript}
          isRecording={isRecording}
          recordingLabel={selectedLabel}
          recordingProgress={recordingProgress}
          recordingTarget={RECORD_TARGET_SAMPLES}
          onStartCamera={startCamera}
        />
      </main>

      {/* Transparent floating header (auto-hides during pure camera view) */}
      <Header
        status={status}
        isRunning={isRunning}
        visible={showFloatingChrome}
        transcript={transcript}
        showSkeleton={showSkeleton}
        faceEnabled={faceEnabled}
        stabilityConfig={stabilityConfig}
        totalSamples={samples.length}
        trainedLabelCount={trainedLabelCount}
        dataSourceNote={dataSourceNote}
        onStartCamera={startCamera}
        onStopCamera={stopCamera}
        onToggleSkeleton={() => setShowSkeleton((s) => !s)}
        onToggleFace={() => {
          setFaceEnabled((prev) => {
            if (prev) setFaceAnalysis(null);
            return !prev;
          });
        }}
        onSpace={handleSpace}
        onBackspace={handleBackspace}
        onClear={handleClear}
        onChangeConfig={setStabilityConfig}
        onOpenTrain={() => setActiveDrawer('train')}
        onPopoverOpenChange={setHeaderPopoverOpen}
      />

      {/* Transparent floating footer: ONLY Train Mode and Sign Guide */}
      <footer
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-transparent transition-opacity duration-200 ${
          showFloatingChrome ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className={`flex items-center justify-center gap-3 px-4 pb-3.5 pt-2 ${
            showFloatingChrome ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleDrawer('train')}
            aria-pressed={activeDrawer === 'train'}
            className={`inline-flex items-center justify-center gap-2 h-9 px-4 border text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D] ${
              activeDrawer === 'train'
                ? 'border-[#C4552D] bg-[#C4552D] text-white'
                : 'border-white/25 bg-[#141414]/85 text-white hover:border-white hover:bg-[#1F1F1F]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Train Mode</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('guide')}
            aria-pressed={activeDrawer === 'guide'}
            className={`inline-flex items-center justify-center gap-2 h-9 px-4 border text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D] ${
              activeDrawer === 'guide'
                ? 'border-[#C4552D] bg-[#C4552D] text-white'
                : 'border-white/25 bg-[#141414]/85 text-white hover:border-white hover:bg-[#1F1F1F]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Guide</span>
          </button>
        </div>
      </footer>

      {/* Train Mode side sheet (keeps live camera visible on the left while recording) */}
      {activeDrawer === 'train' && (
        <aside
          aria-label="Train Mode"
          className="absolute inset-y-0 right-0 z-40 flex w-full max-w-[380px] flex-col border-l border-[#2A2A2A] bg-[#0F0F0F] text-[#FAFAFA]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#2A2A2A] px-5 py-3.5">
            <h2 className="font-serif text-lg font-medium text-white">Train Mode</h2>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              aria-label="Close Train Mode"
              className="inline-flex h-8 w-8 items-center justify-center border border-white/20 bg-[#181818] text-white cursor-pointer transition-colors hover:border-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            <TrainPanel
              selectedLabel={selectedLabel}
              onSelectLabel={setSelectedLabel}
              sampleCounts={sampleCounts}
              totalSamples={samples.length}
              isCameraRunning={isRunning}
              handPresent={handCount > 0}
              isRecording={isRecording}
              recordingProgress={recordingProgress}
              recordingTarget={RECORD_TARGET_SAMPLES}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
              onTrainFromVideo={handleTrainFromVideo}
              onClearLabel={handleClearLabel}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onResetStarter={handleResetStarter}
              onStartCamera={startCamera}
            />
          </div>
        </aside>
      )}

      {/* Sign Guide overlay sheet */}
      {activeDrawer === 'guide' && (
        <div
          role="dialog"
          aria-label="Sign Guide"
          className="absolute inset-0 z-40 flex flex-col bg-[#0A0A0A] text-[#FAFAFA]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#2A2A2A] px-5 py-3 sm:px-8">
            <span className="font-serif text-lg font-medium text-white">Sign Guide</span>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              aria-label="Close Sign Guide"
              className="inline-flex items-center gap-1.5 border border-white/25 bg-[#141414] px-3 py-1.5 text-xs font-medium text-white cursor-pointer transition-colors hover:border-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <SignGuide
              sampleCounts={sampleCounts}
              onSelectForTraining={handleSelectSignFromGuide}
            />
          </div>
        </div>
      )}
    </div>
  );
}
