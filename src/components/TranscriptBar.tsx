import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Delete,
  Download,
  Eye,
  EyeOff,
  Space,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface TranscriptBarProps {
  transcript: string;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  onSpace: () => void;
  onBackspace: () => void;
  onClear: () => void;
}

export function TranscriptBar({
  transcript,
  showSkeleton,
  onToggleSkeleton,
  onSpace,
  onBackspace,
  onClear,
}: TranscriptBarProps) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const hasText = transcript.trim().length > 0;
  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSupported]);

  const handleCopy = async () => {
    if (!hasText) return;
    try {
      await navigator.clipboard.writeText(transcript.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback textarea copy if clipboard API is restricted inside an iframe
      const el = document.createElement('textarea');
      el.value = transcript.trim();
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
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
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `signcaption-transcript-${dateStamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-4 border border-[#D6CFC2] bg-[#FAF7F1]">
      {/* Action buttons row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6CFC2] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSpace}
            className="inline-flex items-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs sm:text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Space className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Space</span>
          </button>

          <button
            type="button"
            onClick={onBackspace}
            disabled={!transcript.length}
            className="inline-flex items-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs sm:text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1F1D1A] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Delete className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Backspace</span>
          </button>

          <button
            type="button"
            onClick={onClear}
            disabled={!transcript.length}
            className="inline-flex items-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs sm:text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#C4552D] hover:text-[#C4552D] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleSkeleton}
            aria-pressed={showSkeleton}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D] ${
              showSkeleton
                ? 'border-[#1F1D1A] bg-[#1F1D1A] text-[#FAF7F1]'
                : 'border-[#D6CFC2] bg-[#F6F2EA] text-[#1F1D1A] hover:border-[#1F1D1A]'
            }`}
          >
            {showSkeleton ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Skeleton {showSkeleton ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!hasText}
            className="inline-flex items-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs sm:text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1F1D1A] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#C4552D]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {speechSupported && (
            <button
              type="button"
              onClick={handleSpeak}
              disabled={!hasText}
              className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D] ${
                speaking
                  ? 'border-[#C4552D] bg-[#C4552D] text-[#FAF7F1]'
                  : 'border-[#D6CFC2] bg-[#F6F2EA] text-[#1F1D1A] hover:border-[#1F1D1A]'
              }`}
            >
              {speaking ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{speaking ? 'Stop' : 'Speak'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={!hasText}
            className="inline-flex items-center gap-1.5 border border-[#D6CFC2] bg-[#F6F2EA] px-3 py-1.5 text-xs sm:text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[#1F1D1A] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download .txt</span>
          </button>
        </div>
      </div>

      {/* Full rolling transcript ledger */}
      <div className="px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-xs text-[#7A7469]">Full transcript</span>
          <span className="font-mono text-xs tabular-nums text-[#7A7469]">
            {transcript.trim() ? `${transcript.trim().split(/\s+/).length} words` : '0 words'} · {transcript.length} chars
          </span>
        </div>
        <div className="mt-1.5 min-h-[3.25rem] max-h-32 overflow-y-auto text-[15px] leading-relaxed text-[#1F1D1A] break-words">
          {transcript ? (
            <span>{transcript}</span>
          ) : (
            <span className="italic font-serif text-[#7A7469]">
              Committed letters and word signs collect here for copying, speech, or .txt export.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
