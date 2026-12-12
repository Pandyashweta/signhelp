import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { CameraStage } from './components/CameraStage';
import { TranscriptBar } from './components/TranscriptBar';
import { ControlsPanel } from './components/ControlsPanel';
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

const RECORD_TARGET_SAMPLES = 30;
// Capture one training sample every ~65 ms (~15 samples/sec -> ~2 s for 30 samples)
// so slight natural wrist drift is recorded instead of 30 identical consecutive frames.
const RECORD_INTERVAL_MS = 65;

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<'controls' | 'train'>('controls');
  const [showSkeleton, setShowSkeleton] = useState<boolean>(true);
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

      // Branch 2: Live KNN classification + stability buffer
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
      setHoldProgress(0);
      setSpaceProgress(0);
    }
  }, [isRunning, finishRecording]);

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

  const handleNavigate = useCallback((section: 'live' | 'train' | 'guide') => {
    if (section === 'guide') {
      document.getElementById('sign-guide')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    setActiveTab(section === 'train' ? 'train' : 'controls');
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleSelectSignFromGuide = useCallback((label: string) => {
    setSelectedLabel(label);
    setActiveTab('train');
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div id="top" className="min-h-screen bg-[#F6F2EA] text-[#1F1D1A]">
      <Header
        status={status}
        isRunning={isRunning}
        onStartCamera={startCamera}
        onStopCamera={stopCamera}
        onNavigate={handleNavigate}
        activeTab={activeTab}
      />

      <main className="mx-auto max-w-[1360px] px-5 pt-6 sm:px-8 sm:pt-8">
        {/* Editorial title & subtle margin note above the workspace */}
        <div
          ref={workspaceRef}
          className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <h1 className="font-serif text-2xl sm:text-[2rem] font-medium leading-tight tracking-[-0.02em] text-[#1F1D1A]">
              Live Sign Subtitles
            </h1>
            <p className="mt-1 text-sm text-[#5B564D]">
              Static ASL letters (A–Z, excluding motion signs J &amp; Z) plus HELLO, YES, NO, THANKS, and I-LOVE-YOU.
            </p>
          </div>
          <p className="font-serif italic text-xs sm:text-sm text-[#7A7469] sm:text-right">
            hold your hand steady for ~0.7 s · pause 1.5 s for a space
          </p>
        </div>

        {/* Main 2-column layout: large video panel + narrow editorial sidebar */}
        <div className="grid items-start gap-7 lg:grid-cols-12">
          {/* Left column: Camera stage + Subtitle bar + Transcript controls */}
          <div className="lg:col-span-8">
            <CameraStage
              videoRef={videoRef}
              canvasRef={canvasRef}
              status={status}
              errorMessage={errorMessage}
              delegateUsed={delegateUsed}
              handCount={handCount}
              prediction={prediction}
              holdProgress={holdProgress}
              spaceProgress={spaceProgress}
              transcript={transcript}
              isRecording={isRecording}
              recordingLabel={selectedLabel}
              recordingProgress={recordingProgress}
              recordingTarget={RECORD_TARGET_SAMPLES}
              onStartCamera={startCamera}
            />

            <TranscriptBar
              transcript={transcript}
              showSkeleton={showSkeleton}
              onToggleSkeleton={() => setShowSkeleton((s) => !s)}
              onSpace={handleSpace}
              onBackspace={handleBackspace}
              onClear={handleClear}
            />
          </div>

          {/* Right column: Narrow editorial sidebar with Controls & Train Mode tabs */}
          <aside
            aria-label="Controls and training sidebar"
            className="lg:col-span-4 border border-[#D6CFC2] bg-[#FAF7F1]"
          >
            {/* Segmented tab switcher */}
            <div className="grid grid-cols-2 border-b border-[#D6CFC2] bg-[#EDE7DC]/60">
              <button
                type="button"
                onClick={() => setActiveTab('controls')}
                className={`py-3 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#C4552D] ${
                  activeTab === 'controls'
                    ? 'bg-[#FAF7F1] text-[#1F1D1A] border-b-2 border-b-[#C4552D] -mb-[1px]'
                    : 'text-[#5B564D] hover:text-[#1F1D1A]'
                }`}
              >
                Controls
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('train')}
                className={`py-3 text-sm font-medium whitespace-nowrap cursor-pointer border-l border-[#D6CFC2] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#C4552D] ${
                  activeTab === 'train'
                    ? 'bg-[#FAF7F1] text-[#1F1D1A] border-b-2 border-b-[#C4552D] -mb-[1px]'
                    : 'text-[#5B564D] hover:text-[#1F1D1A]'
                }`}
              >
                Train Mode
              </button>
            </div>

            <div className="p-5">
              {activeTab === 'controls' ? (
                <ControlsPanel
                  config={stabilityConfig}
                  onChangeConfig={setStabilityConfig}
                  totalSamples={samples.length}
                  trainedLabelCount={trainedLabelCount}
                  dataSourceNote={dataSourceNote}
                  onOpenTrain={() => setActiveTab('train')}
                />
              ) : (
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
              )}
            </div>
          </aside>
        </div>

        {/* How to use + inline SVG reference chart */}
        <SignGuide
          sampleCounts={sampleCounts}
          onSelectForTraining={handleSelectSignFromGuide}
        />
      </main>

      <footer className="border-t border-[#D6CFC2] bg-[#F6F2EA]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs text-[#7A7469] sm:px-8">
          <p>
            SignCaption — 100% client-side MediaPipe HandLandmarker &amp; KNN classifier. No servers, no accounts, no paid APIs.
          </p>
          <p>Webcam video never leaves your device.</p>
        </div>
      </footer>
    </div>
  );
}
