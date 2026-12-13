import type { RefObject } from 'react';
import { AlertCircle, Camera, EyeOff, Hand, Loader2 } from 'lucide-react';
import type { CameraStatus } from '../hooks/useHandTracking';
import type { Prediction } from '../lib/classifier';
import type { FaceAnalysis } from '../lib/faceAnalysis';
import { wrapTranscriptToLines } from '../lib/stabilityBuffer';

interface CameraStageProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  status: CameraStatus;
  errorMessage: string | null;
  delegateUsed: 'GPU' | 'CPU' | null;
  handCount: number;
  prediction: Prediction | null;
  faceEnabled: boolean;
  faceAnalysis: FaceAnalysis | null;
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
  faceEnabled,
  faceAnalysis,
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
  const lines = wrapTranscriptToLines(transcript, 52);
  const fadingLine = lines.length > 2 ? lines[lines.length - 3] : null;
  const visibleLines = lines.slice(-2);
  const confidencePct = prediction ? Math.round(prediction.confidence * 100) : 0;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1A1815]">
      {/* Front camera video filling the entire main surface, horizontally mirrored */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`h-full w-full object-cover scale-x-[-1] transition-opacity duration-200 ${
          isLive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Skeleton overlay canvas matching the mirrored full-screen video */}
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover scale-x-[-1] transition-opacity duration-150 ${
          isLive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Top-left Live Prediction Badge */}
      {isLive && (
        <div className="absolute top-14 left-4 sm:top-16 sm:left-6 z-10 w-[196px] sm:w-[220px] border border-[#F6F2EA]/25 bg-[#1A1815]/88 px-3.5 py-2.5 text-[#F6F2EA]">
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
            <span className="font-serif text-2xl sm:text-[1.85rem] leading-tight font-medium tracking-tight text-[#F6F2EA] truncate">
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

          {/* Hold-to-commit stability progress (~700ms) */}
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

      {/* Active recording notice OR Top-right Face Expression & Rough Estimate HUD */}
      {isLive && isRecording ? (
        <div className="absolute top-14 right-4 sm:top-16 sm:right-6 z-10 border border-[#C4552D] bg-[#C4552D] px-3 py-1.5 text-xs font-medium text-[#FAF7F1]">
          Hold &ldquo;{recordingLabel}&rdquo; steady ({recordingProgress}/{recordingTarget})
        </div>
      ) : isLive && faceEnabled ? (
        <div className="absolute top-14 right-4 sm:top-16 sm:right-6 z-10 w-[196px] sm:w-[224px] border border-[#F6F2EA]/25 bg-[#1A1815]/88 px-3.5 py-2.5 text-[#F6F2EA]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] tracking-wide text-[#C9C1B4]">Face</span>
            <span className="font-mono text-[11px] tabular-nums text-[#C9C1B4]">
              {faceAnalysis ? `${Math.round(faceAnalysis.expressionConfidence * 100)}%` : '—'}
            </span>
          </div>

          <div className="mt-0.5 font-serif text-xl sm:text-[1.4rem] leading-tight font-medium tracking-tight text-[#F6F2EA] truncate">
            {faceAnalysis ? faceAnalysis.expression : 'No face'}
          </div>

          {/* Expression confidence bar */}
          <div className="mt-2 h-1.5 w-full bg-[#F6F2EA]/18 overflow-hidden">
            <div
              className="h-full bg-[#C4552D] transition-[width] duration-150"
              style={{
                width: `${faceAnalysis ? Math.round(faceAnalysis.expressionConfidence * 100) : 0}%`,
              }}
            />
          </div>

          {/* Clearly labeled rough visual guesses */}
          {faceAnalysis && (
            <dl className="mt-2.5 space-y-1 border-t border-[#F6F2EA]/15 pt-2 text-[11px]">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#B8AFA1]">Age</dt>
                <dd className="font-mono tabular-nums text-[#FAF7F1]">{faceAnalysis.ageRange}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#B8AFA1]">Height</dt>
                <dd className="font-mono tabular-nums text-[#FAF7F1]">{faceAnalysis.heightRange}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#B8AFA1]">Weight</dt>
                <dd className="font-mono tabular-nums text-[#FAF7F1]">{faceAnalysis.weightRange}</dd>
              </div>
              <p className="pt-1 font-serif italic text-[10px] text-[#B8AFA1]/80">
                rough visual guess · not a measurement
              </p>
            </dl>
          )}
        </div>
      ) : null}

      {/* Bottom Broadcast-Style Subtitle Bar (last 2 lines visible; older line fades out) */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#141210]/92 via-[#141210]/70 to-transparent px-4 pt-12 pb-14 sm:px-8 sm:pb-16"
      >
        <div className="mx-auto max-w-3xl text-center">
          {fadingLine && (
            <p
              key={`fade-${fadingLine.id}`}
              className="text-xs sm:text-sm text-[#F6F2EA]/30 leading-snug truncate transition-opacity duration-300"
            >
              {fadingLine.text}
            </p>
          )}

          {visibleLines.length > 0 ? (
            <div className="mt-0.5 space-y-1">
              {visibleLines.map((line, idx) => {
                const isCurrentLine = idx === visibleLines.length - 1;
                return (
                  <p
                    key={`line-${line.id}`}
                    className={`animate-subtitle-enter font-sans tracking-[0.01em] leading-snug ${
                      isCurrentLine
                        ? 'text-xl sm:text-3xl font-medium text-[#FAF7F1]'
                        : 'text-base sm:text-xl text-[#FAF7F1]/72'
                    }`}
                  >
                    <span className="bg-[#141210]/85 px-2.5 py-0.5 box-decoration-clone">
                      {line.text}
                      {isCurrentLine && isLive && (
                        <span
                          aria-hidden="true"
                          className="ml-1 inline-block h-[0.95em] w-[2px] align-[-0.12em] bg-[#C4552D]"
                        />
                      )}
                    </span>
                  </p>
                );
              })}
            </div>
          ) : (
            <p className="text-sm sm:text-base text-[#D6CFC2]/90">
              {isLive
                ? 'Hold a static ASL letter or word sign steady for ~0.7 s to begin captions.'
                : 'Live subtitles will appear here once your camera starts.'}
            </p>
          )}
        </div>
      </div>

      {/* Non-live states: Idle, Loading, Permission Denied, No Camera, Paused */}
      {!isLive && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0A0A0A] px-6 text-center text-[#FAFAFA]">
          {status === 'idle' && (
            <div className="max-w-md space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center border border-white/25 bg-[#141414]">
                <Hand className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-white text-balance">
                Live sign subtitles
              </h1>
              <p className="text-sm leading-relaxed text-[#A3A3A3]">
                Recognizes static ASL letters (A–Z, skipping motion signs J &amp; Z) plus HELLO, YES, NO, THANKS, and I-LOVE-YOU. Runs 100% locally in your browser.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onStartCamera}
                  className="inline-flex items-center gap-2 border border-[#C4552D] bg-[#C4552D] px-5 py-2.5 text-sm font-medium text-white cursor-pointer transition-colors hover:bg-[#A64320] hover:border-[#A64320] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Turn On Camera</span>
                </button>
              </div>
              <p className="font-serif italic text-xs text-[#8A8A8A]">
                hold your hand steady for ~0.7 s · video never leaves your device
              </p>
            </div>
          )}

          {(status === 'loading-model' || status === 'requesting-camera') && (
            <div className="max-w-sm space-y-3">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#C4552D]" aria-hidden="true" />
              <h2 className="font-serif text-xl font-medium text-white">
                {status === 'loading-model'
                  ? 'Loading hand & face models'
                  : 'Waiting for camera permission'}
              </h2>
              <p className="text-sm text-[#A3A3A3]">
                {status === 'loading-model'
                  ? 'Loading MediaPipe WASM and landmark models directly in your browser...'
                  : 'Please allow webcam access when your browser prompts you.'}
              </p>
              {delegateUsed && (
                <p className="text-xs text-[#8A8A8A]">Delegate: {delegateUsed}</p>
              )}
            </div>
          )}

          {status === 'paused-hidden' && (
            <div className="max-w-sm space-y-2.5">
              <EyeOff className="mx-auto h-7 w-7 text-[#A3A3A3]" aria-hidden="true" />
              <h2 className="font-serif text-xl font-medium text-white">
                Tracking paused while tab is hidden
              </h2>
              <p className="text-sm text-[#A3A3A3]">
                Return to this tab to resume live recognition automatically.
              </p>
            </div>
          )}

          {(status === 'permission-denied' || status === 'no-camera' || status === 'error') && (
            <div className="max-w-md space-y-3.5">
              <div className="mx-auto flex h-11 w-11 items-center justify-center border border-[#C4552D] bg-[#141414]">
                <AlertCircle className="h-5 w-5 text-[#C4552D]" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-xl font-medium text-white">
                {status === 'permission-denied'
                  ? 'Camera permission blocked'
                  : status === 'no-camera'
                    ? 'No camera detected'
                    : 'Could not start hand tracking'}
              </h2>
              <p className="text-sm leading-relaxed text-[#A3A3A3]">{errorMessage}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onStartCamera}
                  className="inline-flex items-center gap-2 border border-white/30 bg-[#141414] px-4 py-2 text-sm font-medium text-white cursor-pointer transition-colors hover:border-white hover:bg-[#1F1F1F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
