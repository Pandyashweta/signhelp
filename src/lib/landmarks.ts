import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export const LANDMARK_COUNT = 21;
export const FEATURE_LENGTH = LANDMARK_COUNT * 3; // 63 floats: 21 landmarks x (x, y, z)

/**
 * Fallback MediaPipe 21-point hand skeleton connections in case HandLandmarker.HAND_CONNECTIONS
 * has not been initialized yet.
 */
export const HAND_CONNECTIONS_FALLBACK: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],        // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // Index
  [5, 9], [9, 10], [10, 11], [11, 12],   // Middle
  [9, 13], [13, 14], [14, 15], [15, 16], // Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],                               // Palm base
];

export const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

/**
 * Normalize a single hand's 21 MediaPipe landmarks into a 63-number feature vector:
 *
 * 1. Aspect-ratio correction (isotropic coordinates):
 *    MediaPipe returns `x` normalized by videoWidth and `y` normalized by videoHeight,
 *    while `z` shares the scale of `x`. On a 16:9 webcam, raw `x` is squished by 9/16.
 *    Multiplying `dx` and `dz` by `aspectRatio = videoWidth / videoHeight` restores true
 *    physical hand proportions on both landscape laptops and portrait phones.
 *
 * 2. Translation invariance (wrist-centered):
 *    Subtract landmark 0 (the wrist) from every landmark so the hand's position
 *    anywhere inside the camera frame does not affect classification.
 *
 * 3. Handedness invariance (left-hand mirroring):
 *    If MediaPipe reports the hand as "Left", flip the x-coordinate (`dx = -dx`)
 *    so both left and right hands map into one shared canonical coordinate space.
 *
 * 4. Scale invariance:
 *    Divide every coordinate by the maximum 3D Euclidean distance from the wrist
 *    so a hand close to the webcam and a hand farther away produce identical unit vectors.
 */
export function normalizeLandmarks(
  landmarks: NormalizedLandmark[],
  handednessCategory?: string,
  aspectRatio = 1
): number[] | null {
  if (!landmarks || landmarks.length !== LANDMARK_COUNT) {
    return null;
  }

  const wrist = landmarks[0];
  const mirrorX = handednessCategory?.toLowerCase() === 'left' ? -1 : 1;
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.2 ? aspectRatio : 1;

  const centered: Array<[number, number, number]> = new Array(LANDMARK_COUNT);
  let maxDist = 0;

  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const pt = landmarks[i];
    const dx = (pt.x - wrist.x) * safeAspect * mirrorX;
    const dy = pt.y - wrist.y;
    const dz = ((pt.z ?? 0) - (wrist.z ?? 0)) * safeAspect;

    centered[i] = [dx, dy, dz];

    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxDist) {
      maxDist = dist;
    }
  }

  if (maxDist < 1e-5) {
    return null;
  }

  const vector: number[] = new Array(FEATURE_LENGTH);
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const [dx, dy, dz] = centered[i];
    const offset = i * 3;
    vector[offset] = Number((dx / maxDist).toFixed(4));
    vector[offset + 1] = Number((dy / maxDist).toFixed(4));
    vector[offset + 2] = Number((dz / maxDist).toFixed(4));
  }

  return vector;
}

/**
 * Unpack a 63-number normalized landmark vector into 21 [x, y, z] tuples.
 */
export function unpackVectorToPoints(vector: number[]): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = new Array(LANDMARK_COUNT);
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const o = i * 3;
    pts[i] = [vector[o], vector[o + 1], vector[o + 2]];
  }
  return pts;
}

/**
 * Pick the primary hand when up to 2 hands are detected:
 * choose the hand with the largest bounding area in the camera frame.
 */
export function selectPrimaryHandIndex(allLandmarks: NormalizedLandmark[][]): number {
  if (allLandmarks.length <= 1) return 0;

  let bestIndex = 0;
  let bestSpan = -1;

  for (let h = 0; h < allLandmarks.length; h++) {
    const pts = allLandmarks[h];
    if (!pts || pts.length === 0) continue;
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    const span = (maxX - minX) * (maxY - minY);
    if (span > bestSpan) {
      bestSpan = span;
      bestIndex = h;
    }
  }

  return bestIndex;
}

/**
 * Draw hand landmarks and connections onto the overlay canvas.
 * The canvas itself is mirrored via CSS (`scale-x-[-1]`) along with the front-camera video,
 * so normalized (x, y) coordinates map directly onto canvas pixel coordinates.
 */
export function drawHandSkeletons(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  allLandmarks: NormalizedLandmark[][],
  primaryIndex: number
): void {
  ctx.clearRect(0, 0, width, height);
  if (!allLandmarks || allLandmarks.length === 0) return;

  const connections: Array<[number, number]> =
    HandLandmarker.HAND_CONNECTIONS?.length
      ? HandLandmarker.HAND_CONNECTIONS.map((c) => [c.start, c.end])
      : HAND_CONNECTIONS_FALLBACK;

  allLandmarks.forEach((landmarks, handIdx) => {
    const isPrimary = handIdx === primaryIndex;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = isPrimary ? 2.5 : 1.75;
    ctx.strokeStyle = isPrimary ? 'rgba(246, 242, 234, 0.92)' : 'rgba(246, 242, 234, 0.52)';

    ctx.beginPath();
    for (const [startIdx, endIdx] of connections) {
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      if (!a || !b) continue;
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
    }
    ctx.stroke();

    for (let i = 0; i < landmarks.length; i++) {
      const pt = landmarks[i];
      const x = pt.x * width;
      const y = pt.y * height;
      const isTip = FINGERTIP_INDICES.has(i);
      const isWrist = i === 0;

      ctx.beginPath();
      const radius = isTip ? (isPrimary ? 5 : 3.5) : isWrist ? 5.5 : 3.2;
      ctx.arc(x, y, radius, 0, Math.PI * 2);

      if (isTip && isPrimary) {
        ctx.fillStyle = '#C4552D';
      } else if (isWrist) {
        ctx.fillStyle = '#1F1D1A';
      } else {
        ctx.fillStyle = isPrimary ? '#F6F2EA' : 'rgba(246, 242, 234, 0.65)';
      }
      ctx.fill();

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#1F1D1A';
      ctx.stroke();
    }
    ctx.restore();
  });
}
