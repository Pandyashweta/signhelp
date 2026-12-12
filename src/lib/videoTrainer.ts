import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { normalizeLandmarks, selectPrimaryHandIndex } from './landmarks';
import type { SignSample } from './classifier';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let imageLandmarkerPromise: Promise<HandLandmarker> | null = null;

async function getImageLandmarker(): Promise<HandLandmarker> {
  if (!imageLandmarkerPromise) {
    imageLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
      const baseOptions = { modelAssetPath: MODEL_URL };
      const shared = {
        runningMode: 'IMAGE' as const,
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
      };
      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { ...baseOptions, delegate: 'GPU' },
          ...shared,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { ...baseOptions, delegate: 'CPU' },
          ...shared,
        });
      }
    })().catch((err) => {
      imageLandmarkerPromise = null;
      throw err;
    });
  }
  return imageLandmarkerPromise;
}

function waitForEvent(target: EventTarget, eventName: string, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for video ${eventName}.`));
    }, timeoutMs);

    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Could not decode this video file in your browser.'));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onEvent);
      target.removeEventListener('error', onError);
    };

    target.addEventListener(eventName, onEvent, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

export interface VideoExtractionResult {
  samples: SignSample[];
  framesScanned: number;
}

/**
 * Extracts normalized 21-point hand landmark training samples from a local video file
 * (.mp4, .webm, .mov) 100% client-side using MediaPipe HandLandmarker in IMAGE mode.
 *
 * Samples frames evenly across the clip (up to `targetSamples`, default 30) so a short
 * 2–10 second sign clip yields a rich set of angle/motion-settled training vectors.
 */
export async function extractSamplesFromVideoFile(
  file: File,
  label: string,
  options?: {
    targetSamples?: number;
    onProgress?: (scanned: number, total: number, found: number) => void;
  }
): Promise<VideoExtractionResult> {
  const targetSamples = options?.targetSamples ?? 30;
  const landmarker = await getImageLandmarker();

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await waitForEvent(video, 'loadedmetadata');

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (duration <= 0.05) {
      throw new Error('Video appears empty or has no playable duration.');
    }

    // Scan slightly more probe frames than targetSamples so frames without a hand can be skipped.
    const probeCount = Math.min(Math.max(targetSamples + 12, 36), 60);
    const startT = Math.min(0.15, duration * 0.05);
    const endT = Math.max(startT, duration - Math.min(0.15, duration * 0.05));
    const step = probeCount > 1 ? (endT - startT) / (probeCount - 1) : 0;

    const aspectRatio =
      video.videoWidth > 0 && video.videoHeight > 0
        ? video.videoWidth / video.videoHeight
        : 1;

    const samples: SignSample[] = [];
    let framesScanned = 0;

    for (let i = 0; i < probeCount && samples.length < targetSamples; i++) {
      const seekTime = Math.min(duration - 0.01, Math.max(0, startT + i * step));

      const seekPromise = waitForEvent(video, 'seeked', 4000);
      video.currentTime = seekTime;
      await seekPromise;

      framesScanned++;

      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const result = landmarker.detect(video);
        const allLandmarks = result.landmarks ?? [];
        if (allLandmarks.length > 0) {
          const primaryIdx = selectPrimaryHandIndex(allLandmarks);
          const handednessList = result.handedness ?? result.handednesses ?? [];
          const handedness = handednessList[primaryIdx]?.[0]?.categoryName;
          const vector = normalizeLandmarks(allLandmarks[primaryIdx], handedness, aspectRatio);
          if (vector) {
            samples.push({ label, vector, custom: true });
          }
        }
      }

      options?.onProgress?.(framesScanned, probeCount, samples.length);
    }

    return { samples, framesScanned };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
