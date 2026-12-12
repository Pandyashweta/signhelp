import type { RefObject } from 'react';
import { AlertCircle, Camera, EyeOff, Hand, Loader2 } from 'lucide-react';
import type { CameraStatus } from '../hooks/useHandTracking';
import type { Prediction } from '../lib/classifier';
import { wrapTranscriptToLines } from '../lib/stabilityBuffer';

interface CameraStageProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  status: CameraStatus;
  errorMessage: string | null;
  delegateUsed: 'GPU' | 'CPU' | null;
  handCount: number;
  prediction: Prediction | null;
  holdProgress: number;
  spaceProgress: number;
  transcript: string;
  isRecording: boolean;
  recordingLabel: string;
  recordingProgress: number;
  recordingTarget: number;
  onStartCamera: () => void;
}

export function CameraStage({
  videoRef,
  canvasRef,
  status,
  errorMessage,
  delegateUsed,
  handCount,
  prediction,
  holdProgress,
  spaceProgress,
  transcript,
  isRecording,
  recordingLabel,
  recordingProgress,
  recordingTarget,
  onStartCamera,
}: CameraStageProps) {
  const isLive = status === 'ready';
  const lines = wrapTranscriptToLines(transcript, 44);
  // Keep the most recent 3 lines in the DOM so line[-3] fades smoothly out while the last 2 lines stay crisp.
  const fadingLine = lines.length > 2 ? lines[lines.length - 3] : null;
  const visibleLines = lines.slice(-2);

  const confidencePct = prediction ? Math.round(prediction.confidence * 100) : 0;

  return (
    <div className="relative">
      {/* Main 16:9 camera frame (taller 4:3 on narrow mobile screens for comfortable framing) */}
      <div className="relative aspect-[4/3] sm:aspect-video w-full overflow-hidden border border-[#1F1D1A] bg-[#1A1815]">
        {/* Front camera video, horizontally mirrored */}
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover scale-x-[-1] transition-opacity duration-200 ${
            isLive ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Skeleton overlay canvas, mirrored identically to the video */}
        <canvas
          ref={canvasRef}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover scale-x-[-1] transition-opacity duration-150 ${
            isLive ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Top-left Live Prediction Badge (editorial ink card, no glassmorphism) */}
        {isLive && (
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-10 w-[184px] sm:w-[206px] border border-[#F6F2EA]/25 bg-[#1A1815]/92 px-3.5 py-2.5 text-[#F6F2EA]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] tracking-wide text-[#C9C1B4]">
                {isRecording ? 'Recording' : 'Detected'}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#C9C1B4]">
                {isRecording
                  ? `${recordingProgress}/${recordingTarget}`
                  : prediction && handCount > 0
                    ? `${confidencePct}%`
                    : '—'}
              </span>
            </div>

            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="font-serif text-2xl sm:text-[1.75rem] leading-tight font-medium tracking-tight text-[#F6F2EA] truncate">
                {isRecording
                  ? recordingLabel
                  : handCount > 0 && prediction
                    ? prediction.label
                    : '—'}
              </span>
              {!isRecording && handCount > 0 && (
                <span className="text-[11px] text-[#B8AFA1] shrink-0">
                  {handCount === 2 ? '2 hands' : '1 hand'}
                </span>
              )}
            </div>

            {/* Confidence bar */}
            <div className="mt-2 h-1.5 w-full bg-[#F6F2EA]/18 overflow-hidden">
              <div
                className="h-full bg-[#C4552D] transition-[width] duration-75"
                style={{
                  width: `${
                    isRecording
                      ? Math.round((recordingProgress / Math.max(1, recordingTarget)) * 100)
                      : handCount > 0 && prediction
                        ? confidencePct
                        : 0
                  }%`,
                }}
              />
            </div>

            {/* Hold-to-commit stability progress line (~700ms) */}
            {!isRecording && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <div className="h-[3px] flex-1 bg-[#F6F2EA]/12 overflow-hidden">
                  <div
                    className="h-full bg-[#F6F2EA] transition-[width] duration-75"
                    style={{
                      width: `${Math.round((holdProgress > 0 ? holdProgress : spaceProgress) * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-[10px] text-[#B8AFA1] whitespace-nowrap">
                  {holdProgress > 0.05
                    ? 'hold'
                    : spaceProgress > 0.05
                      ? 'space'
                      : 'ready'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Top-right subtle recording banner when capturing training samples */}
        {isLive && isRecording && (
          <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10 border border-[#C4552D] bg-[#C4552D] px-3 py-1.5 text-xs font-medium text-[#FAF7F1]">
            Hold &ldquo;{recordingLabel}&rdquo; steady ({recordingProgress}/{recordingTarget})
          </div>
        )}

        {/* Bottom Broadcast-Style Subtitle Bar (last 2 lines visible; older line fades out) */}
        <div
          aria-live="polite"
          aria-atomic="false"
          className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#141210]/95 via-[#141210]/88 to-transparent px-4 pt-8 pb-3.5 sm:px-6 sm:pb-4"
        >
          <div className="mx-auto max-w-2xl text-center">
            {fadingLine && (
              <p
                key={`fade-${fadingLine.id}`}
                className="text-xs sm:text-sm text-[#F6F2EA]/30 leading-snug truncate transition-opacity duration-300"
              >
                {fadingLine.text}
              </p>
            )}

            {visibleLines.length > 0 ? (
              <div className="mt-0.5 space-y-0.5">
                {visibleLines.map((line, idx) => {
                  const isCurrentLine = idx === visibleLines.length - 1;
                  return (
                    <p
                      key={`line-${line.id}`}
                      className={`animate-subtitle-enter font-sans tracking-[0.01em] leading-snug ${
                        isCurrentLine
                          ? 'text-lg sm:text-2xl font-medium text-[#FAF7F1]'
                          : 'text-base sm:text-lg text-[#FAF7F1]/72'
                      }`}
                    >
                      <span className="bg-[#141210]/85 px-2 py-0.5 box-decoration-clone">
                        {line.text}
                        {isCurrentLine && isLive && (
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-[1em] w-[2px] align-[-0.12em] bg-[#C4552D]"
                          />
                        )}
                      </span>
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm sm:text-base text-[#D6CFC2]/85">
                {isLive
                  ? 'Show a sign and hold steady for ~0.7 s to begin captions.'
                  : 'Subtitles will appear here once your camera starts.'}
              </p>
            )}
          </div>
        </div>

        {/* Non-live states: Idle, Loading, Permission Denied, No Camera, Paused */}
        {!isLive && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#EDE7DC] px-6 text-center text-[#1F1D1A]">
            {status === 'idle' && (
              <div className="max-w-md space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#1F1D1A] bg-[#F6F2EA]">
                  <Hand className="h-6 w-6 text-[#1F1D1A]" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-medium text-[#1F1D1A] text-balance">
                  Ready when you are
                </h2>
                <p className="text-sm leading-relaxed text-[#5B564D]">
                  Start your webcam to track up to two hands and turn static ASL letters and starter word signs into live captions. All tracking runs locally in your browser—no video is ever uploaded.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onStartCamera}
                    className="inline-flex items-center gap-2 border border-[#C4552D] bg-[#C4552D] px-5 py-2.5 text-sm font-medium text-[#FAF7F1] cursor-pointer transition-colors hover:bg-[#A64320] hover:border-[#A64320] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1D1A]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Turn On Camera</span>
                  </button>
                </div>
              </div>
            )}

            {(status === 'loading-model' || status === 'requesting-camera') && (
              <div className="max-w-sm space-y-3">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#C4552D]" aria-hidden="true" />
                <h2 className="font-serif text-xl font-medium text-[#1F1D1A]">
                  {status === 'loading-model'
                    ? 'Loading hand landmark model'
                    : 'Waiting for camera permission'}
                </h2>
                <p className="text-sm text-[#5B564D]">
                  {status === 'loading-model'
                    ? 'Downloading MediaPipe WASM and hand_landmarker.task directly to your browser...'
                    : 'Please allow webcam access when your browser prompts you.'}
                </p>
                {delegateUsed && (
                  <p className="text-xs text-[#7A7469]">Delegate: {delegateUsed}</p>
                )}
              </div>
            )}

            {status === 'paused-hidden' && (
              <div className="max-w-sm space-y-2.5">
                <EyeOff className="mx-auto h-7 w-7 text-[#5B564D]" aria-hidden="true" />
                <h2 className="font-serif text-xl font-medium text-[#1F1D1A]">
                  Tracking paused while tab is hidden
                </h2>
                <p className="text-sm text-[#5B564D]">
                  Return to this tab to resume live recognition automatically.
                </p>
              </div>
            )}

            {(status === 'permission-denied' || status === 'no-camera' || status === 'error') && (
              <div className="max-w-md space-y-3.5">
                <div className="mx-auto flex h-11 w-11 items-center justify-center border border-[#C4552D] bg-[#FAF7F1]">
                  <AlertCircle className="h-5 w-5 text-[#C4552D]" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-xl font-medium text-[#1F1D1A]">
                  {status === 'permission-denied'
                    ? 'Camera permission blocked'
                    : status === 'no-camera'
                      ? 'No camera detected'
                      : 'Could not start hand tracking'}
                </h2>
                <p className="text-sm leading-relaxed text-[#5B564D]">
                  {errorMessage}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onStartCamera}
                    className="inline-flex items-center gap-2 border border-[#1F1D1A] bg-[#FAF7F1] px-4 py-2 text-sm font-medium text-[#1F1D1A] cursor-pointer transition-colors hover:bg-[#F6F2EA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
