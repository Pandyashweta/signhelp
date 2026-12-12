export type SignKind = 'letter' | 'word';

export interface SignDefinition {
  id: string;
  label: string;
  spokenText: string;
  kind: SignKind;
  supported: boolean;
  cue: string;
  /** Finger state hint for the inline SVG schematic: 0=curled, 1=bent/hooked, 2=extended, 3=crossed/touching */
  fingers?: [number, number, number, number, number]; // [thumb, index, middle, ring, pinky]
  orientation?: 'up' | 'side' | 'down' | 'salute' | 'chin';
}

export const LETTER_SIGNS: SignDefinition[] = [
  { id: 'A', label: 'A', spokenText: 'A', kind: 'letter', supported: true, cue: 'Closed fist, thumb upright against the side of the index finger.', fingers: [2, 0, 0, 0, 0], orientation: 'up' },
  { id: 'B', label: 'B', spokenText: 'B', kind: 'letter', supported: true, cue: 'Four fingers straight and together; thumb folded across the palm.', fingers: [0, 2, 2, 2, 2], orientation: 'up' },
  { id: 'C', label: 'C', spokenText: 'C', kind: 'letter', supported: true, cue: 'All fingers curved with thumb opposite to form a clear C shape.', fingers: [1, 1, 1, 1, 1], orientation: 'side' },
  { id: 'D', label: 'D', spokenText: 'D', kind: 'letter', supported: true, cue: 'Index finger straight up; middle, ring, and pinky touch the thumb.', fingers: [1, 2, 0, 0, 0], orientation: 'up' },
  { id: 'E', label: 'E', spokenText: 'E', kind: 'letter', supported: true, cue: 'Fingers curled downward onto the thumb tucked across the palm.', fingers: [0, 1, 1, 1, 1], orientation: 'up' },
  { id: 'F', label: 'F', spokenText: 'F', kind: 'letter', supported: true, cue: 'Index fingertip meets thumb tip in a circle; other three fingers upright.', fingers: [3, 3, 2, 2, 2], orientation: 'up' },
  { id: 'G', label: 'G', spokenText: 'G', kind: 'letter', supported: true, cue: 'Index finger and thumb pointing sideways, parallel to each other.', fingers: [2, 2, 0, 0, 0], orientation: 'side' },
  { id: 'H', label: 'H', spokenText: 'H', kind: 'letter', supported: true, cue: 'Index and middle fingers together pointing horizontally sideways.', fingers: [0, 2, 2, 0, 0], orientation: 'side' },
  { id: 'I', label: 'I', spokenText: 'I', kind: 'letter', supported: true, cue: 'Closed fist with only the pinky finger raised straight up.', fingers: [0, 0, 0, 0, 2], orientation: 'up' },
  { id: 'J', label: 'J', spokenText: 'J', kind: 'letter', supported: false, cue: 'Motion sign (pinky traces a J) — not supported by static frame recognition.' },
  { id: 'K', label: 'K', spokenText: 'K', kind: 'letter', supported: true, cue: 'Index and middle raised in a V; thumb wedged between them.', fingers: [2, 2, 2, 0, 0], orientation: 'up' },
  { id: 'L', label: 'L', spokenText: 'L', kind: 'letter', supported: true, cue: 'Index finger up and thumb extended out at a right angle.', fingers: [2, 2, 0, 0, 0], orientation: 'up' },
  { id: 'M', label: 'M', spokenText: 'M', kind: 'letter', supported: true, cue: 'Thumb tucked underneath the first three folded fingers.', fingers: [0, 1, 1, 1, 0], orientation: 'up' },
  { id: 'N', label: 'N', spokenText: 'N', kind: 'letter', supported: true, cue: 'Thumb tucked underneath the folded index and middle fingers.', fingers: [0, 1, 1, 0, 0], orientation: 'up' },
  { id: 'O', label: 'O', spokenText: 'O', kind: 'letter', supported: true, cue: 'All fingertips curve forward to meet the thumb tip in an O.', fingers: [3, 3, 3, 3, 3], orientation: 'side' },
  { id: 'P', label: 'P', spokenText: 'P', kind: 'letter', supported: true, cue: 'Same handshape as K, tilted downward so the middle finger points down.', fingers: [2, 2, 2, 0, 0], orientation: 'down' },
  { id: 'Q', label: 'Q', spokenText: 'Q', kind: 'letter', supported: true, cue: 'Same handshape as G, pointing straight downward.', fingers: [2, 2, 0, 0, 0], orientation: 'down' },
  { id: 'R', label: 'R', spokenText: 'R', kind: 'letter', supported: true, cue: 'Index and middle fingers raised and crossed tightly together.', fingers: [0, 3, 3, 0, 0], orientation: 'up' },
  { id: 'S', label: 'S', spokenText: 'S', kind: 'letter', supported: true, cue: 'Tight fist with the thumb wrapped across the front of the fingers.', fingers: [3, 0, 0, 0, 0], orientation: 'up' },
  { id: 'T', label: 'T', spokenText: 'T', kind: 'letter', supported: true, cue: 'Fist with thumb tucked between the index and middle fingers.', fingers: [1, 0, 0, 0, 0], orientation: 'up' },
  { id: 'U', label: 'U', spokenText: 'U', kind: 'letter', supported: true, cue: 'Index and middle fingers straight up and pressed together.', fingers: [0, 2, 2, 0, 0], orientation: 'up' },
  { id: 'V', label: 'V', spokenText: 'V', kind: 'letter', supported: true, cue: 'Index and middle fingers straight up and spread apart in a V.', fingers: [0, 2, 2, 0, 0], orientation: 'up' },
  { id: 'W', label: 'W', spokenText: 'W', kind: 'letter', supported: true, cue: 'Index, middle, and ring fingers upright and spread; thumb holds pinky.', fingers: [0, 2, 2, 2, 0], orientation: 'up' },
  { id: 'X', label: 'X', spokenText: 'X', kind: 'letter', supported: true, cue: 'Fist with the index finger raised and bent into a hook.', fingers: [0, 1, 0, 0, 0], orientation: 'up' },
  { id: 'Y', label: 'Y', spokenText: 'Y', kind: 'letter', supported: true, cue: 'Thumb and pinky extended wide; middle three fingers folded.', fingers: [2, 0, 0, 0, 2], orientation: 'up' },
  { id: 'Z', label: 'Z', spokenText: 'Z', kind: 'letter', supported: false, cue: 'Motion sign (index traces a Z) — not supported by static frame recognition.' },
];

export const WORD_SIGNS: SignDefinition[] = [
  {
    id: 'HELLO',
    label: 'HELLO',
    spokenText: 'hello',
    kind: 'word',
    supported: true,
    cue: 'Open flat hand angled out from the brow/temple like a crisp salute (hold steady).',
    fingers: [2, 2, 2, 2, 2],
    orientation: 'salute',
  },
  {
    id: 'YES',
    label: 'YES',
    spokenText: 'yes',
    kind: 'word',
    supported: true,
    cue: 'Closed S-fist tilted slightly forward in a nodding hold.',
    fingers: [3, 0, 0, 0, 0],
    orientation: 'down',
  },
  {
    id: 'NO',
    label: 'NO',
    spokenText: 'no',
    kind: 'word',
    supported: true,
    cue: 'Index and middle fingertips pinched cleanly onto the thumb tip, pointing forward.',
    fingers: [3, 3, 3, 0, 0],
    orientation: 'side',
  },
  {
    id: 'THANKS',
    label: 'THANKS',
    spokenText: 'thanks',
    kind: 'word',
    supported: true,
    cue: 'Flat open palm angled slightly upward/forward from chin height.',
    fingers: [2, 2, 2, 2, 2],
    orientation: 'chin',
  },
  {
    id: 'I-LOVE-YOU',
    label: 'I-LOVE-YOU',
    spokenText: 'I love you',
    kind: 'word',
    supported: true,
    cue: 'Thumb, index, and pinky extended; middle and ring fingers curled down.',
    fingers: [2, 2, 0, 0, 2],
    orientation: 'up',
  },
];

export const ALL_SIGNS: SignDefinition[] = [...LETTER_SIGNS, ...WORD_SIGNS];
export const SUPPORTED_SIGNS: SignDefinition[] = ALL_SIGNS.filter((s) => s.supported);
export const SUPPORTED_SIGN_MAP: Record<string, SignDefinition> = Object.fromEntries(
  SUPPORTED_SIGNS.map((s) => [s.id, s])
);

export function isWordSign(label: string): boolean {
  return SUPPORTED_SIGN_MAP[label]?.kind === 'word';
}

export function formatSignForTranscript(label: string): string {
  if (label === 'I-LOVE-YOU') return 'I LOVE YOU';
  return label;
}
