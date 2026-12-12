import { Camera, CameraOff } from 'lucide-react';
import type { CameraStatus } from '../hooks/useHandTracking';

interface HeaderProps {
  status: CameraStatus;
  isRunning: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onNavigate: (section: 'live' | 'train' | 'guide') => void;
  activeTab: 'controls' | 'train';
}

export function Header({
  status,
  isRunning,
  onStartCamera,
  onStopCamera,
  onNavigate,
  activeTab,
}: HeaderProps) {
  const isBusy = status === 'loading-model' || status === 'requesting-camera';

  return (
    <header className="border-b border-[#D6CFC2] bg-[#F6F2EA]">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4 sm:px-8">
        {/* Brand mark + short tagline */}
        <div className="flex items-baseline gap-3.5 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('live');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4552D]"
          >
            {/* Editorial hand-and-caption ink mark */}
            <svg
              width="26"
              height="26"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="1.5" y="1.5" width="25" height="25" rx="3" stroke="#1F1D1A" strokeWidth="1.5" />
              <path
                d="M10 15.5V8.8C10 8.1 10.5 7.5 11.2 7.5C11.9 7.5 12.4 8.1 12.4 8.8V13.2M12.4 13.2V7.6C12.4 6.9 13 6.3 13.7 6.3C14.4 6.3 14.9 6.9 14.9 7.6V13.2M14.9 13.2V8.6C14.9 7.9 15.5 7.3 16.2 7.3C16.9 7.3 17.4 7.9 17.4 8.6V15.4C17.4 17.8 15.6 19.5 13.3 19.5H12.5C10.5 19.5 9.2 18.2 8.7 16.4L7.7 13.4C7.5 12.7 7.9 12 8.6 11.8C9.2 11.6 9.8 12 10 12.6"
                stroke="#1F1D1A"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="6.5" y1="22.8" x2="15.5" y2="22.8" stroke="#C4552D" strokeWidth="2" strokeLinecap="round" />
              <line x1="18.2" y1="22.8" x2="21.5" y2="22.8" stroke="#1F1D1A" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span className="font-serif text-[1.35rem] font-medium tracking-[-0.02em] text-[#1F1D1A]">
              SignCaption
            </span>
          </a>
          <span className="hidden lg:inline text-sm text-[#5B564D] truncate">
            Live ASL fingerspelling &amp; starter sign subtitles, locally in your browser.
          </span>
        </div>

        {/* Navigation links + primary camera button */}
        <div className="flex items-center gap-6 shrink-0">
          <nav className="hidden sm:flex items-center gap-6 text-sm text-[#5B564D]" aria-label="Primary">
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className={`whitespace-nowrap shrink-0 cursor-pointer pb-0.5 transition-colors hover:text-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4552D] ${
                activeTab === 'controls' ? 'text-[#1F1D1A] border-b border-[#1F1D1A]' : ''
              }`}
            >
              Live Captions
            </button>
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className={`whitespace-nowrap shrink-0 cursor-pointer pb-0.5 transition-colors hover:text-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4552D] ${
                activeTab === 'train' ? 'text-[#1F1D1A] border-b border-[#1F1D1A]' : ''
              }`}
            >
              Train Mode
            </button>
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="whitespace-nowrap shrink-0 cursor-pointer pb-0.5 transition-colors hover:text-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4552D]"
            >
              Sign Guide
            </button>
          </nav>

          {isRunning ? (
            <button
              type="button"
              onClick={onStopCamera}
              className="inline-flex items-center gap-2 border border-[#1F1D1A] bg-[#FAF7F1] px-4 py-2 text-sm font-medium text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#EDE7DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
            >
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              <span>Stop Camera</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              disabled={isBusy}
              className="inline-flex items-center gap-2 border border-[#C4552D] bg-[#C4552D] px-4 py-2 text-sm font-medium text-[#FAF7F1] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#A64320] hover:border-[#A64320] disabled:opacity-60 disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1D1A]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{isBusy ? 'Starting...' : 'Start Camera'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
