import { LETTER_SIGNS, WORD_SIGNS, type SignDefinition } from '../lib/signs';

interface SignGuideProps {
  sampleCounts: Record<string, number>;
  onSelectForTraining: (label: string) => void;
}

/**
 * Clean, original inline SVG schematic depicting finger states for a sign on a dark canvas:
 * - Extended fingers stand upright in terracotta (#C4552D)
 * - Bent / hooked fingers arch softly in crisp white (#FAFAFA)
 * - Curled fingers rest tucked into the palm
 */
function SignSchematic({ sign }: { sign: SignDefinition }) {
  if (!sign.supported || !sign.fingers) {
    return (
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="40" height="40" stroke="#2A2A2A" strokeDasharray="3 3" />
        <path d="M14 14L30 30M30 14L14 30" stroke="#666666" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  const [thumb, index, middle, ring, pinky] = sign.fingers;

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
      <rect x="0.75" y="0.75" width="42.5" height="42.5" fill="#0D0D0D" stroke="#2A2A2A" strokeWidth="1" />
      <g transform={`rotate(${rotation} 22 24)`}>
        {/* Palm silhouette */}
        <path
          d="M14 23H33V31C33 34.3 30.3 37 27 37H20C16.7 37 14 34.3 14 31V23Z"
          fill="#181818"
          stroke="#FAFAFA"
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
            stroke="#FAFAFA"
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
            stroke="#7A7A7A"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}

        {/* Four fingers */}
        {fingerStates.map((state, idx) => {
          const x = fingerX[idx];
          const topY = idx === 1 ? 8 : idx === 3 ? 12 : 9.5;
          if (state === 2) {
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
            return (
              <path
                key={idx}
                d={`M${x} 23 L${x} 16.5 Q${x} 13.5 ${x - 2.5} 15.5`}
                stroke="#FAFAFA"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            );
          }
          return (
            <circle
              key={idx}
              cx={x}
              cy={23}
              r="1.8"
              fill="#141414"
              stroke="#8A8A8A"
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
      className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 sm:py-8 text-[#FAFAFA]"
      aria-labelledby="guide-heading"
    >
      {/* How-to-use intro */}
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-2.5">
          <h2
            id="guide-heading"
            className="font-serif text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-white text-balance"
          >
            How to use &amp; sign reference
          </h2>
          <p className="font-serif italic text-sm text-[#A3A3A3]">
            A realistic pocket chart for static signs.
          </p>
        </div>

        <div className="lg:col-span-8 grid gap-6 sm:grid-cols-3 text-sm leading-relaxed text-[#A3A3A3]">
          <div className="space-y-1.5 border-t border-[#2A2A2A] pt-3">
            <h3 className="font-serif text-base font-medium text-white">
              01. Face even light
            </h3>
            <p>
              Keep one hand centered at chest or shoulder height. Left and right hands are mirrored automatically so one model fits both.
            </p>
          </div>
          <div className="space-y-1.5 border-t border-[#2A2A2A] pt-3">
            <h3 className="font-serif text-base font-medium text-white">
              02. Hold for ~0.7 s
            </h3>
            <p>
              A letter commits only after holding steadily, preventing flickers. Drop your hand for 1.5 s (or press Space) to end a word.
            </p>
          </div>
          <div className="space-y-1.5 border-t border-[#2A2A2A] pt-3">
            <h3 className="font-serif text-base font-medium text-white">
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
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#2A2A2A] pb-2">
          <h3 className="font-serif text-lg font-medium text-white">
            Starter word signs (5)
          </h3>
          <span className="text-xs text-[#8A8A8A]">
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
                className="group flex items-start gap-3 border border-[#2A2A2A] bg-[#141414] p-3 text-left cursor-pointer transition-colors hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
              >
                <SignSchematic sign={sign} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-serif text-sm font-medium text-white group-hover:text-[#C4552D] transition-colors">
                      {sign.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8A8A8A]">
                      {count}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-snug text-[#A3A3A3]">
                    {sign.cue}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 26 Letters Reference Chart */}
      <div className="mt-9 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#2A2A2A] pb-2">
          <h3 className="font-serif text-lg font-medium text-white">
            ASL fingerspelling alphabet (A–Z)
          </h3>
          <span className="text-xs text-[#8A8A8A]">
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
                  className="flex items-start gap-3 border border-dashed border-[#2A2A2A] bg-[#101010] p-3 text-left opacity-75"
                >
                  <SignSchematic sign={sign} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-serif text-base font-medium text-[#737373] line-through">
                        {sign.label}
                      </span>
                      <span className="text-[11px] text-[#737373]">
                        motion, not supported
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-[#737373]">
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
                className="group flex items-start gap-3 border border-[#2A2A2A] bg-[#141414] p-3 text-left cursor-pointer transition-colors hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4552D]"
              >
                <SignSchematic sign={sign} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-serif text-base font-medium text-white group-hover:text-[#C4552D] transition-colors">
                      {sign.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8A8A8A]">
                      {count} samples
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-[#A3A3A3]">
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
