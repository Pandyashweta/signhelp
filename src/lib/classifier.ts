import { classifyAslGeometry } from './aslGeometry';
import { FEATURE_LENGTH } from './landmarks';

export interface SignSample {
  label: string;
  vector: number[]; // length 63
  /** True for samples recorded by the user in Train Mode (prioritized over starter prototypes). */
  custom?: boolean;
}

export interface SampleDataset {
  version: number;
  updatedAt: string;
  samples: SignSample[];
}

export interface Prediction {
  label: string;
  confidence: number; // 0..1
  nearestDistance: number;
  source: 'trained-knn' | 'asl-model';
  runnerUp?: { label: string; confidence: number };
}

// Bumped to v2 so previously cached pre-fix starter samples refresh automatically.
export const STORAGE_KEY = 'signcaption_samples_v2';

/**
 * Weighted Euclidean distance between two 63-dimensional normalized landmark vectors.
 * Monocular `z` from MediaPipe HandLandmarker is noisier than 2D `(x, y)`, so we weight
 * `dz` by 0.45 to keep finger shape matching crisp and stable across webcams.
 */
function weightedLandmarkDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < FEATURE_LENGTH; i += 3) {
    const dx = a[i] - b[i];
    const dy = a[i + 1] - b[i + 1];
    const dz = (a[i + 2] - b[i + 2]) * 0.45;
    sum += dx * dx + dy * dy + dz * dz;
  }
  return Math.sqrt(sum);
}

interface KnnRawResult {
  scores: Map<string, number>;
  nearestDistance: number;
  bestLabel: string;
  bestConfidence: number;
}

function runWeightedKnn(
  vector: number[],
  samples: SignSample[],
  k: number,
  maxDistance: number
): KnnRawResult | null {
  if (!samples.length) return null;

  const effectiveK = Math.min(k, samples.length);
  const neighbors: Array<{ label: string; dist: number }> = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.vector.length !== FEATURE_LENGTH) continue;
    const dist = weightedLandmarkDistance(vector, s.vector);

    if (neighbors.length < effectiveK) {
      neighbors.push({ label: s.label, dist });
      neighbors.sort((a, b) => a.dist - b.dist);
    } else if (dist < neighbors[neighbors.length - 1].dist) {
      neighbors[neighbors.length - 1] = { label: s.label, dist };
      neighbors.sort((a, b) => a.dist - b.dist);
    }
  }

  if (neighbors.length === 0) return null;

  const eps = 1e-4;
  const weights = new Map<string, number>();
  let totalWeight = 0;

  for (const n of neighbors) {
    const weight = 1 / ((n.dist + eps) * (n.dist + eps));
    weights.set(n.label, (weights.get(n.label) ?? 0) + weight);
    totalWeight += weight;
  }

  const nearestDistance = neighbors[0].dist;
  const proximity = Math.max(0, Math.min(1, 1 - nearestDistance / maxDistance));
  const scale = 0.25 + 0.75 * proximity;

  const scores = new Map<string, number>();
  let bestLabel = neighbors[0].label;
  let bestConfidence = 0;

  for (const [label, w] of weights.entries()) {
    const conf = Math.max(0, Math.min(1, (w / totalWeight) * scale));
    scores.set(label, conf);
    if (conf > bestConfidence) {
      bestConfidence = conf;
      bestLabel = label;
    }
  }

  return { scores, nearestDistance, bestLabel, bestConfidence };
}

/**
 * Hybrid ASL Landmark Classifier:
 *
 * 1. User-trained KNN (`custom === true`):
 *    Whenever the user records samples in Train Mode, real webcam KNN matches take top
 *    priority so the classifier adapts directly to the user's hand and lighting.
 *
 * 2. Built-in Biomechanical ASL Geometric Model + Starter KNN (`public/samples.json`):
 *    Provides reliable zero-shot recognition for all 24 static letters (A-I, K-Y) and
 *    5 starter word signs (HELLO, YES, NO, THANKS, I-LOVE-YOU) right out of the box,
 *    even before the user records custom samples.
 */
export function classifyLandmarks(
  vector: number[],
  samples: SignSample[],
  options?: { k?: number; maxDistance?: number }
): Prediction | null {
  if (vector.length !== FEATURE_LENGTH) {
    return null;
  }

  const k = options?.k ?? 5;
  const maxDistance = options?.maxDistance ?? 2.05;

  // 1. Evaluate built-in invariant ASL geometry model across all 29 supported signs.
  const geoRanked = classifyAslGeometry(vector);
  const geoMap = new Map<string, number>();
  for (const item of geoRanked) {
    geoMap.set(item.label, item.score);
  }

  // 2. Partition user-recorded samples vs starter dataset samples.
  const customSamples: SignSample[] = [];
  const starterSamples: SignSample[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].custom) {
      customSamples.push(samples[i]);
    } else {
      starterSamples.push(samples[i]);
    }
  }

  const customKnn =
    customSamples.length > 0 ? runWeightedKnn(vector, customSamples, k, 1.45) : null;
  const starterKnn =
    starterSamples.length > 0 ? runWeightedKnn(vector, starterSamples, k, maxDistance) : null;

  // If the user recorded custom samples and the live hand closely matches them, trust KNN directly.
  if (customKnn && customKnn.nearestDistance < 0.72 && customKnn.bestConfidence >= 0.52) {
    const rankedCustom = Array.from(customKnn.scores.entries())
      .map(([label, conf]) => {
        const geoBoost = (geoMap.get(label) ?? 0) * 0.12;
        return { label, confidence: Math.min(0.99, conf * 0.92 + geoBoost) };
      })
      .sort((a, b) => b.confidence - a.confidence);

    return {
      label: rankedCustom[0].label,
      confidence: rankedCustom[0].confidence,
      nearestDistance: customKnn.nearestDistance,
      source: 'trained-knn',
      runnerUp: rankedCustom[1],
    };
  }

  // Otherwise fuse built-in ASL geometry + starter KNN + any partial custom KNN signal.
  const candidateLabels = new Set<string>(geoMap.keys());
  if (starterKnn) {
    for (const label of starterKnn.scores.keys()) candidateLabels.add(label);
  }
  if (customKnn) {
    for (const label of customKnn.scores.keys()) candidateLabels.add(label);
  }

  const fused: Array<{ label: string; score: number }> = [];
  for (const label of candidateLabels) {
    const g = geoMap.get(label) ?? 0;
    const s = starterKnn?.scores.get(label) ?? 0;
    const c = customKnn?.scores.get(label) ?? 0;

    // Geometry carries primary rotation/proportion-invariant weight out of the box,
    // reinforced by starter KNN proximity and any user-recorded KNN signal.
    const combined =
      customKnn && c > 0.25
        ? Math.min(0.98, g * 0.42 + c * 0.52 + s * 0.06)
        : Math.min(0.98, g * 0.82 + s * 0.18);

    fused.push({ label, score: combined });
  }

  fused.sort((a, b) => b.score - a.score);
  if (fused.length === 0) return null;

  const best = fused[0];
  const second = fused[1];

  // Calibrate confidence using both absolute score and margin over runner-up so clear signs
  // read ~70-96% while ambiguous transition frames stay below the commit threshold.
  const margin = second ? Math.max(0, best.score - second.score) : best.score;
  const calibrated = Math.max(
    0,
    Math.min(0.98, best.score * 0.85 + Math.min(0.22, margin * 0.55))
  );

  return {
    label: best.label,
    confidence: calibrated,
    nearestDistance: customKnn?.nearestDistance ?? starterKnn?.nearestDistance ?? 1,
    source: customKnn && (customKnn.scores.get(best.label) ?? 0) > 0.35 ? 'trained-knn' : 'asl-model',
    runnerUp: second && second.score > 0.2 ? { label: second.label, confidence: second.score } : undefined,
  };
}

/**
 * Count recorded samples per sign label.
 */
export function countSamplesByLabel(samples: SignSample[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of samples) {
    counts[s.label] = (counts[s.label] ?? 0) + 1;
  }
  return counts;
}

/**
 * Validate raw JSON parsed from localStorage, public/samples.json, or a user upload.
 */
export function parseDatasetJson(raw: unknown): SignSample[] | null {
  if (!raw || typeof raw !== 'object') return null;

  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { samples?: unknown }).samples)
      ? (raw as { samples: unknown[] }).samples
      : null;

  if (!list) return null;

  const valid: SignSample[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { label?: unknown; vector?: unknown; custom?: unknown };
    if (
      typeof candidate.label === 'string' &&
      candidate.label.trim().length > 0 &&
      Array.isArray(candidate.vector) &&
      candidate.vector.length === FEATURE_LENGTH &&
      candidate.vector.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      valid.push({
        label: candidate.label.trim().toUpperCase(),
        vector: candidate.vector as number[],
        ...(candidate.custom === true ? { custom: true } : {}),
      });
    }
  }

  return valid;
}

export function loadLocalSamples(): SignSample[] | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    return parseDatasetJson(parsed);
  } catch {
    return null;
  }
}

export function saveLocalSamples(samples: SignSample[]): boolean {
  try {
    const payload: SampleDataset = {
      version: 2,
      updatedAt: new Date().toISOString(),
      samples,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export async function fetchStarterSamples(): Promise<SignSample[]> {
  try {
    const res = await fetch('/samples.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const json = await res.json();
    return parseDatasetJson(json) ?? [];
  } catch {
    return [];
  }
}

export function serializeDatasetForExport(samples: SignSample[]): string {
  const payload: SampleDataset = {
    version: 2,
    updatedAt: new Date().toISOString(),
    samples,
  };
  return JSON.stringify(payload, null, 2);
}
