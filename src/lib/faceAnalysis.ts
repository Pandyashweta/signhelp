import type { Category, NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface FaceAnalysis {
  detected: boolean;
  expression: string;
  expressionConfidence: number; // 0..1
  ageRange: string;
  heightRange: string;
  weightRange: string;
}

export interface RoughEstimateState {
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  lastTextureMs: number;
  cachedTexture: number;
}

export function createRoughEstimateState(): RoughEstimateState {
  return {
    age: null,
    heightCm: null,
    weightKg: null,
    lastTextureMs: 0,
    cachedTexture: 0.25,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Classifies live facial expression from MediaPipe FaceLandmarker's 52 ARKit blendshapes.
 */
export function classifyFacialExpression(
  categories: Category[]
): { expression: string; confidence: number } {
  const map: Record<string, number> = {};
  for (let i = 0; i < categories.length; i++) {
    map[categories[i].categoryName] = categories[i].score;
  }

  const get = (name: string) => map[name] ?? 0;

  const smile = (get('mouthSmileLeft') + get('mouthSmileRight')) * 0.5;
  const frown = (get('mouthFrownLeft') + get('mouthFrownRight')) * 0.5;
  const browDown = (get('browDownLeft') + get('browDownRight')) * 0.5;
  const browInnerUp = get('browInnerUp');
  const browOuterL = get('browOuterUpLeft');
  const browOuterR = get('browOuterUpRight');
  const browOuter = (browOuterL + browOuterR) * 0.5;
  const browAsym = Math.abs(browOuterL - browOuterR);
  const eyeWide = (get('eyeWideLeft') + get('eyeWideRight')) * 0.5;
  const eyeSquint = (get('eyeSquintLeft') + get('eyeSquintRight')) * 0.5;
  const blinkL = get('eyeBlinkLeft');
  const blinkR = get('eyeBlinkRight');
  const jawOpen = get('jawOpen');
  const pucker = get('mouthPucker');
  const funnel = get('mouthFunnel');
  const cheekPuff = get('cheekPuff');
  const sneer = (get('noseSneerLeft') + get('noseSneerRight')) * 0.5;
  const mouthPress = (get('mouthPressLeft') + get('mouthPressRight')) * 0.5;

  const candidates: Array<{ expression: string; score: number }> = [
    {
      expression: 'Laughing',
      score: smile > 0.42 && jawOpen > 0.2 ? clamp(smile * 0.65 + jawOpen * 0.55, 0, 0.99) : 0,
    },
    {
      expression: 'Smiling',
      score: smile > 0.3 ? clamp(smile * 0.95 + eyeSquint * 0.15, 0, 0.97) : 0,
    },
    {
      expression: 'Surprised',
      score:
        jawOpen > 0.22 && (browInnerUp > 0.18 || browOuter > 0.2 || eyeWide > 0.22)
          ? clamp(jawOpen * 0.45 + browInnerUp * 0.35 + eyeWide * 0.35, 0, 0.98)
          : 0,
    },
    {
      expression: 'Winking',
      score:
        Math.abs(blinkL - blinkR) > 0.38 &&
        Math.max(blinkL, blinkR) > 0.48 &&
        Math.min(blinkL, blinkR) < 0.28
          ? clamp(Math.abs(blinkL - blinkR) * 1.15, 0, 0.96)
          : 0,
    },
    {
      expression: 'Puffing Cheeks',
      score: cheekPuff > 0.32 ? clamp(cheekPuff * 1.1, 0, 0.96) : 0,
    },
    {
      expression: 'Pouting',
      score:
        pucker > 0.42 && smile < 0.22
          ? clamp(pucker * 0.9 + funnel * 0.2, 0, 0.95)
          : 0,
    },
    {
      expression: 'Angry',
      score:
        browDown > 0.32 && (sneer > 0.16 || frown > 0.16 || mouthPress > 0.25)
          ? clamp(browDown * 0.6 + sneer * 0.35 + frown * 0.3, 0, 0.96)
          : 0,
    },
    {
      expression: 'Sad / Frowning',
      score:
        frown > 0.28 && smile < 0.15
          ? clamp(frown * 0.8 + browInnerUp * 0.35, 0, 0.94)
          : 0,
    },
    {
      expression: 'Curious',
      score:
        (browAsym > 0.2 || (browInnerUp > 0.25 && jawOpen < 0.18)) && smile < 0.25
          ? clamp(Math.max(browAsym * 1.25, browInnerUp * 0.85), 0, 0.92)
          : 0,
    },
    {
      expression: 'Focused',
      score:
        browDown > 0.26 && smile < 0.18 && jawOpen < 0.15
          ? clamp(browDown * 0.85 + eyeSquint * 0.2, 0, 0.9)
          : 0,
    },
    {
      expression: 'Open Mouth',
      score: jawOpen > 0.42 && smile < 0.22 ? clamp(jawOpen * 0.92, 0, 0.95) : 0,
    },
  ];

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  if (!top || top.score < 0.34) {
    return {
      expression: 'Neutral',
      confidence: clamp(1 - (top?.score ?? 0) * 1.1, 0.55, 0.94),
    };
  }

  return { expression: top.expression, confidence: top.score };
}

// Shared tiny offscreen canvas for sampling normalized forehead/cheek skin texture
let textureCanvas: HTMLCanvasElement | null = null;
let textureCtx: CanvasRenderingContext2D | null = null;

function sampleFaceTexture(
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[]
): number | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const top = landmarks[10];
  const brow = landmarks[9];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  if (!top || !brow || !leftCheek || !rightCheek) return null;

  const minX = clamp(Math.min(leftCheek.x, rightCheek.x) + 0.02, 0, 0.95);
  const maxX = clamp(Math.max(leftCheek.x, rightCheek.x) - 0.02, minX + 0.02, 1);
  const minY = clamp(top.y, 0, 0.95);
  const maxY = clamp(brow.y + (brow.y - top.y) * 0.6, minY + 0.02, 1);

  const sx = minX * video.videoWidth;
  const sy = minY * video.videoHeight;
  const sw = Math.max(8, (maxX - minX) * video.videoWidth);
  const sh = Math.max(8, (maxY - minY) * video.videoHeight);

  if (!textureCanvas) {
    textureCanvas = document.createElement('canvas');
    textureCanvas.width = 28;
    textureCanvas.height = 20;
    textureCtx = textureCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!textureCtx) return null;

  try {
    textureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, 28, 20);
    const { data } = textureCtx.getImageData(0, 0, 28, 20);

    // Compute normalized local luminance gradient energy (robust to overall brightness)
    let meanLuma = 0;
    const luma = new Float32Array(28 * 20);
    for (let i = 0; i < luma.length; i++) {
      const o = i * 4;
      const y = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
      luma[i] = y;
      meanLuma += y;
    }
    meanLuma = Math.max(20, meanLuma / luma.length);

    let gradSum = 0;
    let count = 0;
    for (let r = 1; r < 19; r++) {
      for (let c = 1; c < 27; c++) {
        const idx = r * 28 + c;
        const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
        const gy = Math.abs(luma[idx + 28] - luma[idx - 28]);
        gradSum += (gx + gy) / meanLuma;
        count++;
      }
    }
    return clamp(gradSum / Math.max(1, count), 0.04, 0.65);
  } catch {
    return null;
  }
}

function formatFeetInches(cm: number): string {
  const totalIn = Math.round(cm / 2.54);
  const ft = Math.floor(totalIn / 12);
  const inches = totalIn % 12;
  return `${ft}'${inches}"`;
}

/**
 * Produces clearly-labeled ROUGH visual guesses for age, height, and weight from
 * 2D facial landmark ratios and normalized skin texture variance.
 *
 * Note: A single uncalibrated webcam cannot truly measure real age, height, or weight;
 * these values are smoothed anthropometric visual approximations for fun/rough reference.
 */
export function analyzeFaceFrame(
  landmarks: NormalizedLandmark[],
  blendshapes: Category[] | undefined,
  aspectRatio: number,
  video: HTMLVideoElement,
  nowMs: number,
  state: RoughEstimateState
): FaceAnalysis {
  const expr = blendshapes?.length
    ? classifyFacialExpression(blendshapes)
    : { expression: 'Neutral', confidence: 0.7 };

  const distIso = (i: number, j: number) => {
    const a = landmarks[i];
    const b = landmarks[j];
    if (!a || !b) return 0;
    return Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y);
  };

  // Core craniofacial proportions (scale-invariant ratios)
  const faceHeight = Math.max(distIso(10, 152), 0.05);   // Forehead top -> chin
  const faceWidth = Math.max(distIso(234, 454), 0.04);   // Bizygomatic width
  const jawWidth = Math.max(distIso(172, 397), 0.03);    // Bigonial jaw width
  const upperFaceH = Math.max(distIso(9, 0), 0.02);      // Glabella -> upper lip
  const lowerFaceH = Math.max(distIso(2, 152), 0.02);    // Nose base -> chin
  const eyeSpan = Math.max(distIso(33, 263), 0.02);      // Outer eye corners

  const whRatio = faceWidth / faceHeight;                // Typical ~0.72 - 0.90
  const jawRatio = jawWidth / faceWidth;                 // Typical ~0.72 - 0.88
  const fwhr = faceWidth / Math.max(upperFaceH, 0.02);   // Facial width-to-height ratio ~1.65 - 2.15
  const eyeToFace = eyeSpan / faceWidth;                 // Youthful faces have slightly higher ratio
  const lowerThird = lowerFaceH / faceHeight;            // Elongates slightly with maturity

  // Sample skin region texture every ~600 ms
  if (nowMs - state.lastTextureMs > 600) {
    state.lastTextureMs = nowMs;
    const sampled = sampleFaceTexture(video, landmarks);
    if (sampled !== null) {
      state.cachedTexture = state.cachedTexture * 0.7 + sampled * 0.3;
    }
  }

  // 1. Rough Age Guess (years) from craniofacial maturity + normalized texture
  const maturityCue = clamp((lowerThird - 0.31) * 95, -8, 12);
  const eyeYouthCue = clamp((0.64 - eyeToFace) * 65, -8, 10);
  const textureCue = clamp((state.cachedTexture - 0.14) * 78, -6, 26);
  const rawAge = clamp(25 + maturityCue + eyeYouthCue + textureCue, 16, 66);

  // 2. Rough Height Guess (cm) from craniofacial elongation & cranial proportion band
  // Narrower/longer facial proportions & stronger lower-third gently shift the anthropometric range.
  const elongation = clamp((0.83 - whRatio) * 85, -10, 12);
  const jawHeightCue = clamp((jawRatio - 0.79) * 55, -6, 8);
  const rawHeightCm = clamp(170 + elongation + jawHeightCue, 152, 192);

  // 3. Rough Weight Guess (kg) from height band + facial width/fullness BMI proxy
  const heightM = rawHeightCm / 100;
  const fwhrBmiOffset = clamp((fwhr - 1.85) * 9.5, -3.5, 6.5);
  const jawFullnessOffset = clamp((jawRatio - 0.79) * 22, -2.5, 4.5);
  const estBmi = clamp(22.2 + fwhrBmiOffset + jawFullnessOffset, 17.5, 33.5);
  const rawWeightKg = clamp(estBmi * heightM * heightM, 45, 118);

  // Smooth heavily over time so rough guesses stay steady instead of jumping every frame
  const alpha = state.age === null ? 1 : 0.08;
  state.age = state.age === null ? rawAge : state.age + (rawAge - state.age) * alpha;
  state.heightCm =
    state.heightCm === null
      ? rawHeightCm
      : state.heightCm + (rawHeightCm - state.heightCm) * alpha;
  state.weightKg =
    state.weightKg === null
      ? rawWeightKg
      : state.weightKg + (rawWeightKg - state.weightKg) * alpha;

  const ageMid = Math.round(state.age);
  const hMid = Math.round(state.heightCm);
  const wMid = Math.round(state.weightKg);

  return {
    detected: true,
    expression: expr.expression,
    expressionConfidence: expr.confidence,
    ageRange: `~${Math.max(15, ageMid - 3)}–${ageMid + 3} yrs`,
    heightRange: `~${hMid - 3}–${hMid + 3} cm (${formatFeetInches(hMid)})`,
    weightRange: `~${Math.max(42, wMid - 4)}–${wMid + 4} kg`,
  };
}

// Key facial anchor indices (brows, eye corners, nose tip, lip corners) for a clean editorial overlay
const FACE_ANCHOR_INDICES = [10, 152, 234, 454, 33, 263, 133, 362, 1, 61, 291, 70, 300];

/**
 * Draws clean, minimal editorial corner brackets and subtle anchor dots around the detected face.
 */
export function drawFaceOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: NormalizedLandmark[]
): void {
  if (!landmarks || landmarks.length < 400) return;

  let minX = 1, maxX = 0, minY = 1, maxY = 0;
  for (let i = 0; i < landmarks.length; i++) {
    const p = landmarks[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const x1 = minX * width;
  const y1 = minY * height;
  const x2 = maxX * width;
  const y2 = maxY * height;
  const pad = Math.min(x2 - x1, y2 - y1) * 0.08;
  const bx1 = x1 - pad;
  const by1 = y1 - pad;
  const bx2 = x2 + pad;
  const by2 = y2 + pad;
  const corner = Math.max(14, Math.min(28, (bx2 - bx1) * 0.14));

  ctx.save();
  ctx.strokeStyle = 'rgba(246, 242, 234, 0.78)';
  ctx.lineWidth = 1.75;
  ctx.lineCap = 'square';

  ctx.beginPath();
  // Top-left
  ctx.moveTo(bx1, by1 + corner);
  ctx.lineTo(bx1, by1);
  ctx.lineTo(bx1 + corner, by1);
  // Top-right
  ctx.moveTo(bx2 - corner, by1);
  ctx.lineTo(bx2, by1);
  ctx.lineTo(bx2, by1 + corner);
  // Bottom-left
  ctx.moveTo(bx1, by2 - corner);
  ctx.lineTo(bx1, by2);
  ctx.lineTo(bx1 + corner, by2);
  // Bottom-right
  ctx.moveTo(bx2 - corner, by2);
  ctx.lineTo(bx2, by2);
  ctx.lineTo(bx2, by2 - corner);
  ctx.stroke();

  // Subtle terracotta anchor points at eyes, brows, and mouth corners
  for (const idx of FACE_ANCHOR_INDICES) {
    const pt = landmarks[idx];
    if (!pt) continue;
    ctx.beginPath();
    ctx.arc(pt.x * width, pt.y * height, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = idx === 61 || idx === 291 || idx === 70 || idx === 300 ? '#C4552D' : 'rgba(246, 242, 234, 0.75)';
    ctx.fill();
  }
  ctx.restore();
}
