import { formatSignForTranscript, isWordSign } from './signs';

export interface StabilityConfig {
  /** How long a single sign must remain stable before committing (ms). Default ~700 ms. */
  holdMs: number;
  /** Minimum cooldown after committing before the same sign can commit again (ms). */
  cooldownMs: number;
  /** Minimum classifier confidence required to enter or stay in the stability window. */
  minConfidence: number;
  /** Duration of no hand in view before automatically inserting a space (ms). Default 1500 ms. */
  autoSpaceMs: number;
  /** Whether automatic space insertion on no-hand pause is enabled. */
  autoSpaceEnabled: boolean;
}

export const DEFAULT_STABILITY_CONFIG: StabilityConfig = {
  holdMs: 700,
  cooldownMs: 950,
  minConfidence: 0.5,
  autoSpaceMs: 1500,
  autoSpaceEnabled: true,
};

export interface StabilitySnapshot {
  /** Currently held candidate label, if any. */
  candidateLabel: string | null;
  /** Normalized progress 0..1 toward committing the held candidate. */
  holdProgress: number;
  /** Normalized progress 0..1 toward inserting an auto-space when hand leaves frame. */
  spaceProgress: number;
  /** Non-null on the exact tick a sign or space is committed. */
  committedEvent:
    | { type: 'sign'; label: string; isWord: boolean }
    | { type: 'space' }
    | null;
}

/**
 * StabilityBuffer turns noisy frame-by-frame KNN predictions into steady subtitle text:
 *
 * 1. Hold window (`holdMs`, ~700 ms):
 *    Tracks a single `candidateLabel` and the timestamp it was first seen consecutively
 *    above `minConfidence`. Allows brief single-frame glitches (up to `graceMs` = 160 ms)
 *    without resetting progress so tiny webcam jitters do not break a hold.
 *
 * 2. Cooldown & repeat guard (`cooldownMs`):
 *    Once a sign commits, it enters a cooldown window and requires either a different sign,
 *    hand removal, or full cooldown expiry before the same sign can trigger again.
 *    This stops steady hands from spamming "AAAAA".
 *
 * 3. Pause-to-space (`autoSpaceMs`, ~1500 ms):
 *    When no hand is detected for 1.5 seconds (and there is an unfinished word in the
 *    transcript), emits a single `'space'` event once until another sign is committed.
 */
export class StabilityBuffer {
  private candidateLabel: string | null = null;
  private candidateStartMs = 0;
  private lastSeenCandidateMs = 0;

  private lastCommittedLabel: string | null = null;
  private lastCommitMs = 0;
  private mustReleaseSameLabel = false;

  private noHandStartMs: number | null = null;
  private autoSpaceFired = false;

  private readonly graceMs = 160;

  reset(): void {
    this.candidateLabel = null;
    this.candidateStartMs = 0;
    this.lastSeenCandidateMs = 0;
    this.lastCommittedLabel = null;
    this.lastCommitMs = 0;
    this.mustReleaseSameLabel = false;
    this.noHandStartMs = null;
    this.autoSpaceFired = false;
  }

  /**
   * Call once per processed video frame.
   *
   * @param label Predicted sign label, or null if no hand / no prediction
   * @param confidence Prediction confidence 0..1
   * @param hasHand Whether MediaPipe detected at least one hand in this frame
   * @param hasTrailingWord Whether the transcript currently ends mid-word (not a space/empty)
   * @param nowMs Current monotonic timestamp in milliseconds (e.g. performance.now())
   * @param config Current stability parameters
   */
  update(
    label: string | null,
    confidence: number,
    hasHand: boolean,
    hasTrailingWord: boolean,
    nowMs: number,
    config: StabilityConfig
  ): StabilitySnapshot {
    // Case A: No hand in frame -> track auto-space timer and clear active hold.
    if (!hasHand) {
      this.candidateLabel = null;
      this.mustReleaseSameLabel = false;

      if (this.noHandStartMs === null) {
        this.noHandStartMs = nowMs;
      }

      if (config.autoSpaceEnabled && hasTrailingWord && !this.autoSpaceFired) {
        const elapsed = nowMs - this.noHandStartMs;
        const spaceProgress = Math.min(1, elapsed / config.autoSpaceMs);

        if (elapsed >= config.autoSpaceMs) {
          this.autoSpaceFired = true;
          return {
            candidateLabel: null,
            holdProgress: 0,
            spaceProgress: 1,
            committedEvent: { type: 'space' },
          };
        }

        return {
          candidateLabel: null,
          holdProgress: 0,
          spaceProgress,
          committedEvent: null,
        };
      }

      return {
        candidateLabel: null,
        holdProgress: 0,
        spaceProgress: 0,
        committedEvent: null,
      };
    }

    // Hand is visible: reset no-hand timer.
    this.noHandStartMs = null;

    // Case B: Hand is visible, but prediction is below confidence threshold.
    if (!label || confidence < config.minConfidence) {
      if (this.candidateLabel && nowMs - this.lastSeenCandidateMs > this.graceMs) {
        this.candidateLabel = null;
        this.mustReleaseSameLabel = false;
      }
      return {
        candidateLabel: this.candidateLabel,
        holdProgress: this.candidateLabel
          ? Math.min(1, (nowMs - this.candidateStartMs) / config.holdMs)
          : 0,
        spaceProgress: 0,
        committedEvent: null,
      };
    }

    // If the user switched to a different sign, lift the repeat guard immediately.
    if (label !== this.lastCommittedLabel) {
      this.mustReleaseSameLabel = false;
    }

    // Still waiting for cooldown or release after committing this exact same label.
    if (
      label === this.lastCommittedLabel &&
      (nowMs - this.lastCommitMs < config.cooldownMs || this.mustReleaseSameLabel)
    ) {
      // Allow re-committing the same double letter (e.g. "LL" in HELLO) after 1.6x cooldown
      // if the user deliberately holds it past the cooldown pause.
      if (nowMs - this.lastCommitMs >= config.cooldownMs * 1.6) {
        this.mustReleaseSameLabel = false;
      } else {
        this.candidateLabel = null;
        return {
          candidateLabel: null,
          holdProgress: 0,
          spaceProgress: 0,
          committedEvent: null,
        };
      }
    }

    // Start or continue timing this candidate sign.
    if (this.candidateLabel !== label) {
      this.candidateLabel = label;
      this.candidateStartMs = nowMs;
      this.lastSeenCandidateMs = nowMs;
      return {
        candidateLabel: label,
        holdProgress: 0,
        spaceProgress: 0,
        committedEvent: null,
      };
    }

    this.lastSeenCandidateMs = nowMs;
    const heldFor = nowMs - this.candidateStartMs;
    const holdProgress = Math.min(1, heldFor / config.holdMs);

    if (heldFor >= config.holdMs) {
      this.lastCommittedLabel = label;
      this.lastCommitMs = nowMs;
      this.mustReleaseSameLabel = true;
      this.candidateLabel = null;
      this.autoSpaceFired = false;

      return {
        candidateLabel: label,
        holdProgress: 1,
        spaceProgress: 0,
        committedEvent: {
          type: 'sign',
          label,
          isWord: isWordSign(label),
        },
      };
    }

    return {
      candidateLabel: label,
      holdProgress,
      spaceProgress: 0,
      committedEvent: null,
    };
  }
}

/**
 * Append a committed sign label to the transcript string.
 * - Letters append directly onto the current word (e.g. "H" + "I" -> "HI").
 * - Word signs (HELLO, THANKS, etc.) insert surrounding spaces cleanly so they
 *   always stand as complete words.
 */
export function appendSignToTranscript(current: string, label: string): string {
  const formatted = formatSignForTranscript(label);
  if (isWordSign(label)) {
    const trimmed = current.trimEnd();
    return trimmed.length > 0 ? `${trimmed} ${formatted} ` : `${formatted} `;
  }
  return current + formatted;
}

export interface CaptionLine {
  id: number;
  text: string;
}

/**
 * Wrap the transcript into clean broadcast-style subtitle lines (roughly `maxChars` per line)
 * so the subtitle bar can show the most recent 2 lines while older lines fade away.
 */
export function wrapTranscriptToLines(transcript: string, maxChars = 42): CaptionLine[] {
  if (!transcript) return [];

  const tokens = transcript.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isLast = i === tokens.length - 1;
    const separator = currentLine.length > 0 ? ' ' : '';

    // Handle very long unbroken fingerspelled strings gracefully.
    if (token.length > maxChars) {
      if (currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = '';
      }
      for (let start = 0; start < token.length; start += maxChars) {
        const chunk = token.slice(start, start + maxChars);
        if (start + maxChars < token.length) {
          lines.push(chunk);
        } else {
          currentLine = chunk;
        }
      }
      continue;
    }

    if ((currentLine + separator + token).length <= maxChars) {
      currentLine = currentLine + separator + token;
    } else {
      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
      currentLine = token;
    }

    if (isLast && transcript.endsWith(' ') && currentLine.length > 0 && !currentLine.endsWith(' ')) {
      currentLine += ' ';
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines.map((text, idx) => ({ id: idx, text }));
}
