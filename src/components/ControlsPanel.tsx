import type { StabilityConfig } from '../lib/stabilityBuffer';

interface ControlsPanelProps {
  config: StabilityConfig;
  onChangeConfig: (next: StabilityConfig) => void;
  totalSamples: number;
  trainedLabelCount: number;
  dataSourceNote: string;
  onOpenTrain: () => void;
}

export function ControlsPanel({
  config,
  onChangeConfig,
  totalSamples,
  trainedLabelCount,
  dataSourceNote,
  onOpenTrain,
}: ControlsPanelProps) {
  return (
    <div className="space-y-6">
      {/* Margin note */}
      <p className="font-serif italic text-sm leading-relaxed text-[#5B564D]">
        Hold each handshape steady until the white bar fills. Drop your hand out of frame for 1.5 seconds to finish a word.
      </p>

      {/* Stability timing controls */}
      <div className="space-y-4 border-t border-[#D6CFC2] pt-5">
        <h3 className="font-serif text-base font-medium text-[#1F1D1A]">
          Caption Timing
        </h3>

        <label className="block space-y-1.5">
          <div className="flex items-baseline justify-between text-xs text-[#5B564D]">
            <span>Hold duration to commit</span>
            <span className="font-mono tabular-nums text-[#1F1D1A]">{config.holdMs} ms</span>
          </div>
          <input
            type="range"
            min={400}
            max={1200}
            step={50}
            value={config.holdMs}
            onChange={(e) =>
              onChangeConfig({ ...config, holdMs: Number(e.target.value) })
            }
            className="w-full accent-[#C4552D] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#7A7469]">
            <span>Faster (400 ms)</span>
            <span>Steadier (1200 ms)</span>
          </div>
        </label>

        <label className="block space-y-1.5">
          <div className="flex items-baseline justify-between text-xs text-[#5B564D]">
            <span>Minimum confidence</span>
            <span className="font-mono tabular-nums text-[#1F1D1A]">
              {Math.round(config.minConfidence * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.35}
            max={0.85}
            step={0.05}
            value={config.minConfidence}
            onChange={(e) =>
              onChangeConfig({ ...config, minConfidence: Number(e.target.value) })
            }
            className="w-full accent-[#C4552D] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-[#7A7469]">
            <span>Lenient (35%)</span>
            <span>Strict (85%)</span>
          </div>
        </label>

        <div className="flex items-start justify-between gap-3 pt-1">
          <div>
            <span className="block text-sm font-medium text-[#1F1D1A]">
              Auto-space on hand pause
            </span>
            <span className="block text-xs text-[#5B564D]">
              Inserts a space after 1.5 s with no hand in frame.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.autoSpaceEnabled}
            onClick={() =>
              onChangeConfig({
                ...config,
                autoSpaceEnabled: !config.autoSpaceEnabled,
              })
            }
            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D] ${
              config.autoSpaceEnabled
                ? 'border-[#C4552D] bg-[#C4552D]'
                : 'border-[#B8AFA1] bg-[#EDE7DC]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 bg-[#FAF7F1] transition-transform ${
                config.autoSpaceEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Dataset summary & quick jump to Train Mode */}
      <div className="space-y-3 border-t border-[#D6CFC2] pt-5">
        <h3 className="font-serif text-base font-medium text-[#1F1D1A]">
          Active Sign Model
        </h3>
        <div className="text-xs text-[#5B564D] space-y-1">
          <p className="font-mono tabular-nums text-[#1F1D1A]">
            {totalSamples} samples · {trainedLabelCount} / 29 signs
          </p>
          <p>{dataSourceNote}</p>
        </div>
        <p className="text-xs leading-relaxed text-[#5B564D]">
          Hands and camera angles vary a lot. Recording ~30 samples of your own hand in Train Mode makes accuracy noticeably sharper.
        </p>
        <button
          type="button"
          onClick={onOpenTrain}
          className="w-full border border-[#1F1D1A] bg-[#F6F2EA] px-4 py-2 text-sm font-medium text-[#1F1D1A] cursor-pointer transition-colors hover:bg-[#1F1D1A] hover:text-[#FAF7F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
        >
          Open Train Mode
        </button>
      </div>

      {/* Honest scope note */}
      <div className="border-t border-[#D6CFC2] pt-5 text-xs leading-relaxed text-[#5B564D] space-y-1.5">
        <p className="font-medium text-[#1F1D1A]">Realistic scope</p>
        <p>
          Recognizes 24 static ASL letters (A–Z except J and Z, which require motion) plus 5 static word signs: HELLO, YES, NO, THANKS, and I-LOVE-YOU. It does not translate full grammatical ASL sentences.
        </p>
      </div>
    </div>
  );
}
