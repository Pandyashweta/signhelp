import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Delete,
  Download,
  Eye,
  EyeOff,
  ScanFace,
  SlidersHorizontal,
  Space,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CameraStatus } from '../hooks/useHandTracking';
import type { StabilityConfig } from '../lib/stabilityBuffer';
import { ControlsPanel } from './ControlsPanel';

interface HeaderProps {
  status: CameraStatus;
  isRunning: boolean;
  visible: boolean;
  transcript: string;
  showSkeleton: boolean;
  faceEnabled: boolean;
  stabilityConfig: StabilityConfig;
  totalSamples: number;
  trainedLabelCount: number;
  dataSourceNote: string;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onToggleSkeleton: () => void;
  onToggleFace: () => void;
  onSpace: () => void;
  onBackspace: () => void;
  onClear: () => void;
  onChangeConfig: (next: StabilityConfig) => void;
  onOpenTrain: () => void;
  onPopoverOpenChange: (open: boolean) => void;
}

export function Header({
  status,
  isRunning,
  visible,
  transcript,
  showSkeleton,
  faceEnabled,
  stabilityConfig,
  totalSamples,
  trainedLabelCount,
  dataSourceNote,
  onStartCamera,
  onStopCamera,
  onToggleSkeleton,
  onToggleFace,
  onSpace,
  onBackspace,
  onClear,
  onChangeConfig,
  onOpenTrain,
  onPopoverOpenChange,
}: HeaderProps) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [timingOpen, setTimingOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const isBusy = status === 'loading-model' || status === 'requesting-camera';
  const hasText = transcript.trim().length > 0;
  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    onPopoverOpenChange(timingOpen);
  }, [timingOpen, onPopoverOpenChange]);

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
    };
  }, [speechSupported]);

  useEffect(() => {
    if (!timingOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setTimingOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTimingOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [timingOpen]);

  const handleCopy = async () => {
    if (!hasText) return;
    try {
      await navigator.clipboard.writeText(transcript.trim());
    } catch {
      const el = document.createElement('textarea');
      el.value = transcript.trim();
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSpeak = () => {
    if (!speechSupported || !hasText) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(transcript.trim());
    utterance.rate = 0.96;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleDownload = () => {
    if (!hasText) return;
    const blob = new Blob([`${transcript.trim()}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signcaption-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const btnShared =
    'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]';
  const btnDefault = `${btnShared} border-white/20 bg-[#141414]/85 text-[#FAFAFA] hover:border-white hover:bg-[#1F1F1F]`;
  const btnActive = `${btnShared} border-white bg-white text-[#0A0A0A] hover:bg-[#E5E5E5]`;
  const btnAccent = `${btnShared} border-[#C4552D] bg-[#C4552D] text-white hover:bg-[#A64320] hover:border-[#A64320]`;

  return (
    <header
      className={`pointer-events-none absolute inset-x-0 top-0 z-30 bg-transparent transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-3 px-4 py-3 sm:px-6 ${
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Text-only brand title */}
        <span className="font-serif text-lg sm:text-xl font-medium tracking-[-0.02em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] whitespace-nowrap shrink-0 select-none">
          SignCaption
        </span>

        {/* Floating caption & camera controls */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          <button
            type="button"
            onClick={onSpace}
            title="Insert space"
            aria-label="Insert space"
            className={btnDefault}
          >
            <Space className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Space</span>
          </button>

          <button
            type="button"
            onClick={onBackspace}
            disabled={!transcript.length}
            title="Backspace"
            aria-label="Backspace"
            className={btnDefault}
          >
            <Delete className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Backspace</span>
          </button>

          <button
            type="button"
            onClick={onClear}
            disabled={!transcript.length}
            title="Clear captions"
            aria-label="Clear captions"
            className={`${btnDefault} hover:border-[#C4552D]`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Clear</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!hasText}
            title="Copy transcript"
            aria-label="Copy transcript"
            className={btnDefault}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#C4552D]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {speechSupported && (
            <button
              type="button"
              onClick={handleSpeak}
              disabled={!hasText}
              title={speaking ? 'Stop speaking' : 'Speak transcript'}
              aria-label={speaking ? 'Stop speaking' : 'Speak transcript'}
              className={speaking ? btnAccent : btnDefault}
            >
              {speaking ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">{speaking ? 'Stop' : 'Speak'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={!hasText}
            title="Download transcript (.txt)"
            aria-label="Download transcript as .txt"
            className={btnDefault}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">.txt</span>
          </button>

          <button
            type="button"
            onClick={onToggleSkeleton}
            aria-pressed={showSkeleton}
            title={`Hand skeleton ${showSkeleton ? 'on' : 'off'}`}
            aria-label={`Hand skeleton ${showSkeleton ? 'on' : 'off'}`}
            className={showSkeleton ? btnActive : btnDefault}
          >
            {showSkeleton ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden md:inline">Skeleton</span>
          </button>

          <button
            type="button"
            onClick={onToggleFace}
            aria-pressed={faceEnabled}
            title={`Face detection ${faceEnabled ? 'on' : 'off'}`}
            aria-label={`Face detection ${faceEnabled ? 'on' : 'off'}`}
            className={faceEnabled ? btnActive : btnDefault}
          >
            <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Face</span>
          </button>

          {/* Timing / threshold controls popover */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setTimingOpen((o) => !o)}
              aria-expanded={timingOpen}
              title="Caption timing settings"
              aria-label="Caption timing settings"
              className={timingOpen ? btnActive : btnDefault}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Controls</span>
            </button>

            {timingOpen && (
              <div className="fixed right-4 top-14 z-50 w-[min(340px,calc(100vw-2rem))] max-h-[calc(100dvh-6.5rem)] overflow-y-auto border border-white/20 bg-[#121212] p-5 text-[#FAFAFA] shadow-lg">
                <ControlsPanel
                  config={stabilityConfig}
                  onChangeConfig={onChangeConfig}
                  totalSamples={totalSamples}
                  trainedLabelCount={trainedLabelCount}
                  dataSourceNote={dataSourceNote}
                  onOpenTrain={() => {
                    setTimingOpen(false);
                    onOpenTrain();
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Camera Start/Stop action */}
        <div className="shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={onStopCamera}
              className="inline-flex items-center gap-1.5 h-8 border border-white/30 bg-[#141414]/85 px-3 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-white hover:bg-[#1F1F1F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 h-8 border border-[#C4552D] bg-[#C4552D] px-3 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#A64320] hover:border-[#A64320] disabled:opacity-60 disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isBusy ? 'Starting...' : 'Start Camera'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
