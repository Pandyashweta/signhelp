import { LETTER_SIGNS, WORD_SIGNS, type SignDefinition } from '../lib/signs';

interface SignGuideProps {
  sampleCounts: Record<string, number>;
  onSelectForTraining: (label: string) => void;
}

/**
 * Clean, original inline SVG schematic depicting finger states for a sign:
 * - Extended fingers stand upright in terracotta ink (#C4552D)
 * - Bent / hooked / pinched fingers arch softly in charcoal (#1F1D1A)
 * - Curled fingers rest tucked into the palm
 * - Orientation arrow hints at sideways / downward / brow-salute / chin posture
 */
function SignSchematic({ sign }: { sign: SignDefinition }) {
  if (!sign.supported || !sign.fingers) {
    return (
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="40" height="40" stroke="#D6CFC2" strokeDasharray="3 3" />
        <path d="M14 14L30 30M30 14L14 30" stroke="#7A7469" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  const [thumb, index, middle, ring, pinky] = sign.fingers;

  // Rotation for hand orientation cues
  const rotation =
    sign.orientation === 'side'
      ? -70
      : sign.orientation === 'down'
        ? 165
        : sign.orientation === 'salute'
          ? -18
          : sign.orientation === 'chin'
            ? -32
            : 0;

  const fingerX = [16, 21, 26, 31];
  const fingerStates = [index, middle, ring, pinky];

  return (
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="0.75" y="0.75" width="42.5" height="42.5" fill="#F6F2EA" stroke="#D6CFC2" strokeWidth="1" />
      <g transform={`rotate(${rotation} 22 24)`}>
        {/* Palm silhouette */}
        <path
          d="M14 23H33V31C33 34.3 30.3 37 27 37H20C16.7 37 14 34.3 14 31V23Z"
          fill="#FAF7F1"
          stroke="#1F1D1A"
          strokeWidth="1.3"
        />

        {/* Thumb */}
        {thumb === 2 && (
          <path
            d="M14 28L8.5 22.5"
            stroke="#C4552D"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        )}
        {thumb === 1 && (
          <path
            d="M14 27L11 23L14.5 21"
            stroke="#1F1D1A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {thumb === 3 && (
          <path
            d="M14 27.5L21 25.5"
            stroke="#C4552D"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        )}
        {thumb === 0 && (
          <path
            d="M14.5 28.5L19.5 29"
            stroke="#7A7469"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}

        {/* Four fingers: index, middle, ring, pinky */}
        {fingerStates.map((state, idx) => {
          const x = fingerX[idx];
          const topY = idx === 1 ? 8 : idx === 3 ? 12 : 9.5;
          if (state === 2) {
            // Extended upright
            return (
              <line
                key={idx}
                x1={x}
                y1={23}
                x2={x}
                y2={topY}
                stroke="#C4552D"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            );
          }
          if (state === 3) {
            // Pinching or crossed
            return (
              <path
                key={idx}
                d={`M${x} 23 Q${x - 1.5} 15 ${x + (idx % 2 === 0 ? 2.5 : -2.5)} 13`}
                stroke="#C4552D"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
            );
          }
          if (state === 1) {
            // Hooked / curved
            return (
              <path
                key={idx}
                d={`M${x} 23 L${x} 16.5 Q${x} 13.5 ${x - 2.5} 15.5`}
                stroke="#1F1D1A"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            );
          }
          // Curled into palm
          return (
            <circle
              key={idx}
              cx={x}
              cy={23}
              r="1.8"
              fill="#FAF7F1"
              stroke="#5B564D"
              strokeWidth="1.3"
            />
          );
        })}
      </g>
    </svg>
  );
}

export function SignGuide({ sampleCounts, onSelectForTraining }: SignGuideProps) {
  return (
    <section
      id="sign-guide"
      className="mt-12 border-t border-[#D6CFC2] pt-10 pb-16"
      aria-labelledby="guide-heading"
    >
      {/* Editorial How-to-use intro */}
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-2.5">
          <h2
            id="guide-heading"
            className="font-serif text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#1F1D1A] text-balance"
          >
            How to use &amp; sign reference
          </h2>
          <p className="font-serif italic text-sm text-[#5B564D]">
            A realistic pocket chart for static signs.
          </p>
        </div>

        <div className="lg:col-span-8 grid gap-6 sm:grid-cols-3 text-sm leading-relaxed text-[#5B564D]">
          <div className="space-y-1.5 border-t border-[#D6CFC2] pt-3">
            <h3 className="font-serif text-base font-medium text-[#1F1D1A]">
              01. Face even light
            </h3>
            <p>
              Keep one hand centered at chest or shoulder height. Left and right hands are mirrored automatically so one model fits both.
            </p>
          </div>
          <div className="space-y-1.5 border-t border-[#D6CFC2] pt-3">
            <h3 className="font-serif text-base font-medium text-[#1F1D1A]">
              02. Hold for ~0.7 s
            </h3>
            <p>
              A letter commits only after holding steadily, preventing flickers. Drop your hand for 1.5 s (or press Space) to end a word.
            </p>
          </div>
          <div className="space-y-1.5 border-t border-[#D6CFC2] pt-3">
            <h3 className="font-serif text-base font-medium text-[#1F1D1A]">
              03. Train your hand
            </h3>
            <p>
              Starter poses are included, but recording ~30 samples of your own hand in Train Mode makes similar letters (like M, N, S, T) much sharper.
            </p>
          </div>
        </div>
      </div>

      {/* 5 Supported Word Signs */}
      <div className="mt-10 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D6CFC2] pb-2">
          <h3 className="font-serif text-lg font-medium text-[#1F1D1A]">
            Starter word signs (5)
          </h3>
          <span className="text-xs text-[#7A7469]">
            Click any card to record custom samples in Train Mode
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {WORD_SIGNS.map((sign) => {
            const count = sampleCounts[sign.id] ?? 0;
            return (
              <button
                key={sign.id}
                type="button"
                onClick={() => onSelectForTraining(sign.id)}
                className="group flex items-start gap-3 border border-[#D6CFC2] bg-[#FAF7F1] p-3 text-left cursor-pointer transition-colors hover:border-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
              >
                <SignSchematic sign={sign} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-serif text-sm font-medium text-[#1F1D1A] group-hover:text-[#C4552D] transition-colors">
                      {sign.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#7A7469]">
                      {count}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-snug text-[#5B564D]">
                    {sign.cue}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 26 Letters Reference Chart (24 static supported + J & Z marked motion) */}
      <div className="mt-9 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D6CFC2] pb-2">
          <h3 className="font-serif text-lg font-medium text-[#1F1D1A]">
            ASL fingerspelling alphabet (A–Z)
          </h3>
          <span className="text-xs text-[#7A7469]">
            24 static letters supported · J and Z require motion
          </span>
        </div>

        <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {LETTER_SIGNS.map((sign) => {
            const count = sampleCounts[sign.id] ?? 0;

            if (!sign.supported) {
              return (
                <div
                  key={sign.id}
                  className="flex items-start gap-3 border border-dashed border-[#D6CFC2] bg-[#EDE7DC]/60 p-3 text-left opacity-80"
                >
                  <SignSchematic sign={sign} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-serif text-base font-medium text-[#5B564D] line-through">
                        {sign.label}
                      </span>
                      <span className="text-[11px] text-[#7A7469]">
                        motion, not supported
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-[#7A7469]">
                      {sign.cue}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={sign.id}
                type="button"
                onClick={() => onSelectForTraining(sign.id)}
                className="group flex items-start gap-3 border border-[#D6CFC2] bg-[#FAF7F1] p-3 text-left cursor-pointer transition-colors hover:border-[#1F1D1A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
              >
                <SignSchematic sign={sign} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-serif text-base font-medium text-[#1F1D1A] group-hover:text-[#C4552D] transition-colors">
                      {sign.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#7A7469]">
                      {count} samples
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-[#5B564D]">
                    {sign.cue}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
