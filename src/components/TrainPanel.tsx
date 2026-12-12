import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Film, Loader2, RotateCcw, Trash2, Upload } from 'lucide-react';
import { LETTER_SIGNS, WORD_SIGNS, SUPPORTED_SIGN_MAP } from '../lib/signs';

interface TrainPanelProps {
  selectedLabel: string;
  onSelectLabel: (label: string) => void;
  sampleCounts: Record<string, number>;
  totalSamples: number;
  isCameraRunning: boolean;
  handPresent: boolean;
  isRecording: boolean;
  recordingProgress: number;
  recordingTarget: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onTrainFromVideo: (
    file: File,
    label: string,
    onProgress: (scanned: number, total: number, found: number) => void
  ) => Promise<{ ok: boolean; message: string }>;
  onClearLabel: (label: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => Promise<{ ok: boolean; message: string }>;
  onResetStarter: () => Promise<void>;
  onStartCamera: () => void;
}

export function TrainPanel({
  selectedLabel,
  onSelectLabel,
  sampleCounts,
  totalSamples,
  isCameraRunning,
  handPresent,
  isRecording,
  recordingProgress,
  recordingTarget,
  onStartRecording,
  onStopRecording,
  onTrainFromVideo,
  onClearLabel,
  onExportJson,
  onImportJson,
  onResetStarter,
  onStartCamera,
}: TrainPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [videoScan, setVideoScan] = useState<{
    active: boolean;
    scanned: number;
    total: number;
    found: number;
  }>({ active: false, scanned: 0, total: 0, found: 0 });

  const selectedSign = SUPPORTED_SIGN_MAP[selectedLabel];
  const currentCount = sampleCounts[selectedLabel] ?? 0;

  // SVG progress ring geometry
  const ringRadius = 22;
  const circumference = 2 * Math.PI * ringRadius;
  const pct = isRecording ? recordingProgress / Math.max(1, recordingTarget) : 0;
  const dashOffset = circumference * (1 - pct);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = await onImportJson(file);
    setNotice({ kind: result.ok ? 'info' : 'error', text: result.message });
  };

  const handleVideoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    setVideoScan({ active: true, scanned: 0, total: 36, found: 0 });
    const result = await onTrainFromVideo(file, selectedLabel, (scanned, total, found) => {
      setVideoScan({ active: true, scanned, total, found });
    });
    setVideoScan({ active: false, scanned: 0, total: 0, found: 0 });
    setNotice({ kind: result.ok ? 'info' : 'error', text: result.message });
  };

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    await onResetStarter();
    setNotice({ kind: 'info', text: 'Restored starter dataset from public/samples.json.' });
  };

  return (
    <div className="space-y-5">
      <p className="font-serif italic text-sm leading-relaxed text-[#5B564D]">
        Pick a sign below, record ~30 webcam frames (front or back-of-hand angle), or extract samples from a local sign video clip.
      </p>

      {/* Recording studio block */}
      <div className="border border-[#D6CFC2] bg-[#F6F2EA] p-4 space-y-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-xs text-[#7A7469]">Selected sign</span>
            <h3 className="font-serif text-xl font-medium text-[#1F1D1A]">{selectedLabel}</h3>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#5B564D]">
            {currentCount} {currentCount === 1 ? 'sample' : 'samples'}
          </span>
        </div>

        {selectedSign && (
          <p className="text-xs leading-relaxed text-[#5B564D]">{selectedSign.cue}</p>
        )}

        {!isCameraRunning ? (
          <button
            type="button"
            onClick={onStartCamera}
            disabled={videoScan.active}
            className="w-full border border-[#C4552D] bg-[#C4552D] px-4 py-2.5 text-sm font-medium text-[#FAF7F1] cursor-pointer transition-colors hover:bg-[#A64320] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1D1A]"
          >
            Start Camera to Record
          </button>
        ) : (
          <div className="flex items-center gap-3.5">
            {/* Progress Ring + Record Button */}
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
              <svg className="h-14 w-14 -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
                <circle
                  cx="26"
                  cy="26"
                  r={ringRadius}
                  fill="none"
                  stroke="#D6CFC2"
                  strokeWidth="3.5"
                />
                <circle
                  cx="26"
                  cy="26"
                  r={ringRadius}
                  fill="none"
                  stroke="#C4552D"
                  strokeWidth="3.5"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  className="transition-[stroke-dashoffset] duration-75"
                />
              </svg>
              <span className="absolute font-mono text-[11px] font-medium tabular-nums text-[#1F1D1A]">
                {isRecording ? `${recordingProgress}` : `${recordingTarget}`}
              </span>
            </div>

            <div className="flex-1 space-y-1.5">
              <button
                type="button"
                disabled={videoScan.active}
                onClick={isRecording ? onStopRecording : onStartRecording}
                className={`w-full border px-4 py-2 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1D1A] ${
                  isRecording
                    ? 'animate-record-pulse border-[#C4552D] bg-[#C4552D] text-[#FAF7F1]'
                    : 'border-[#C4552D] bg-[#C4552D] text-[#FAF7F1] hover:bg-[#A64320]'
                }`}
              >
                {isRecording
                  ? `Stop (${recordingProgress}/${recordingTarget})`
                  : `Record ${recordingTarget} Samples`}
              </button>
              <p className="text-[11px] text-[#5B564D]">
                {isRecording
                  ? handPresent
                    ? 'Capturing landmarks — keep holding steady.'
                    : 'Waiting for a hand in frame...'
                  : handPresent
                    ? 'Hand detected. Press Record when ready.'
                    : 'Hold your hand in front of the camera.'}
              </p>
            </div>
          </div>
        )}

        {/* Train directly from a local sign video clip (.mp4 / .webm / .mov) */}
        <div className="border-t border-[#D6CFC2] pt-3 space-y-1.5">
          <button
            type="button"
            disabled={isRecording || videoScan.active}
            onClick={() => videoInputRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-2 border border-[#D6CFC2] bg-[#FAF7F1] px-3 py-2 text-xs font-medium text-[#1F1D1A] whitespace-nowrap cursor-pointer transition-colors hover:border-[#1F1D1A] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            {videoScan.active ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C4552D]" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  Scanning clip ({videoScan.found} found · {videoScan.scanned}/{videoScan.total})
                </span>
              </>
            ) : (
              <>
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Train &ldquo;{selectedLabel}&rdquo; from Video Clip</span>
              </>
            )}
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/*"
            onChange={handleVideoFileChange}
            className="hidden"
          />
          <p className="text-[11px] leading-snug text-[#7A7469]">
            Upload a local .mp4/.webm clip of this sign to extract landmarks in your browser (YouTube URLs cannot be scanned directly due to browser CORS restrictions).
          </p>
        </div>

        {currentCount > 0 && !isRecording && !videoScan.active && (
          <div className="flex justify-end pt-1 border-t border-[#D6CFC2]">
            <button
              type="button"
              onClick={() => {
                onClearLabel(selectedLabel);
                setNotice({ kind: 'info', text: `Cleared samples for "${selectedLabel}".` });
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#5B564D] cursor-pointer hover:text-[#C4552D] transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear &ldquo;{selectedLabel}&rdquo; samples</span>
            </button>
          </div>
        )}
      </div>

      {/* 5 Word signs picker */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#1F1D1A]">Word signs (5)</span>
          <span className="text-[11px] text-[#7A7469]">static holds</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {WORD_SIGNS.map((sign) => {
            const count = sampleCounts[sign.id] ?? 0;
            const active = selectedLabel === sign.id;
            return (
              <button
                key={sign.id}
                type="button"
                disabled={isRecording}
                onClick={() => onSelectLabel(sign.id)}
                className={`flex items-center justify-between border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C4552D] ${
                  active
                    ? 'border-[#C4552D] bg-[#C4552D] text-[#FAF7F1]'
                    : 'border-[#D6CFC2] bg-[#FAF7F1] text-[#1F1D1A] hover:border-[#1F1D1A]'
                }`}
              >
                <span className="font-medium truncate">{sign.label}</span>
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums shrink-0 ${
                    active ? 'text-[#FAF7F1]/85' : 'text-[#7A7469]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Letters A-Z picker (J and Z explicitly marked unsupported) */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#1F1D1A]">Letters A–Z</span>
          <span className="text-[11px] text-[#7A7469]">J &amp; Z require motion</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {LETTER_SIGNS.map((sign) => {
            const count = sampleCounts[sign.id] ?? 0;
            const active = selectedLabel === sign.id;

            if (!sign.supported) {
              return (
                <div
                  key={sign.id}
                  title={`${sign.label}: motion, not supported`}
                  className="flex flex-col items-center justify-center border border-dashed border-[#D6CFC2] bg-[#EDE7DC]/70 py-1.5 text-center text-[#7A7469] select-none"
                >
                  <span className="text-xs font-medium line-through">{sign.label}</span>
                  <span className="text-[9px] leading-none mt-0.5">motion</span>
                </div>
              );
            }

            return (
              <button
                key={sign.id}
                type="button"
                disabled={isRecording}
                onClick={() => onSelectLabel(sign.id)}
                title={`${sign.label} — ${count} samples`}
                className={`flex flex-col items-center justify-center border py-1.5 text-center transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C4552D] ${
                  active
                    ? 'border-[#C4552D] bg-[#C4552D] text-[#FAF7F1]'
                    : 'border-[#D6CFC2] bg-[#FAF7F1] text-[#1F1D1A] hover:border-[#1F1D1A]'
                }`}
              >
                <span className="text-xs font-semibold leading-none">{sign.label}</span>
                <span
                  className={`mt-1 font-mono text-[10px] leading-none tabular-nums ${
                    active
                      ? 'text-[#FAF7F1]/85'
                      : count >= 20
                        ? 'text-[#C4552D]'
                        : 'text-[#7A7469]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Persistence: localStorage auto-save + Export / Import JSON + Reset */}
      <div className="space-y-2.5 border-t border-[#D6CFC2] pt-4">
        <div className="flex items-baseline justify-between text-xs text-[#5B564D]">
          <span>Saved in browser storage</span>
          <span className="font-mono tabular-nums text-[#1F1D1A]">{totalSamples} total</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onExportJson();
              setNotice({ kind: 'info', text: 'Exported samples.json to your downloads.' });
            }}
            className="inline-flex items-center justify-center gap-1.5 border border-[#D6CFC2] bg-[#FAF7F1] px-3 py-2 text-xs font-medium text-[#1F1D1A] whitespace-nowrap cursor-pointer transition-colors hover:border-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 border border-[#D6CFC2] bg-[#FAF7F1] px-3 py-2 text-xs font-medium text-[#1F1D1A] whitespace-nowrap cursor-pointer transition-colors hover:border-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex w-full items-center justify-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs text-[#5B564D] cursor-pointer transition-colors hover:border-[#1F1D1A] hover:text-[#1F1D1A]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{confirmReset ? 'Click again to restore starter set' : 'Reset to starter samples'}</span>
        </button>

        {notice && (
          <p
            className={`text-xs leading-snug ${
              notice.kind === 'error' ? 'text-[#C4552D] font-medium' : 'text-[#5B564D]'
            }`}
          >
            {notice.text}
          </p>
        )}
      </div>
    </div>
  );
}
