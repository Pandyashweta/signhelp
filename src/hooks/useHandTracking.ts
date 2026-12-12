import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  drawHandSkeletons,
  normalizeLandmarks,
  selectPrimaryHandIndex,
} from '../lib/landmarks';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Keep inference under ~30 fps (~28.5 fps ceiling) to stay cool on laptops and phones.
const MIN_FRAME_INTERVAL_MS = 35;

export type CameraStatus =
  | 'idle'
  | 'loading-model'
  | 'requesting-camera'
  | 'ready'
  | 'paused-hidden'
  | 'permission-denied'
  | 'no-camera'
  | 'error';

export interface HandFramePayload {
  timestampMs: number;
  handCount: number;
  primaryVector: number[] | null;
  primaryHandedness: string | null;
  allLandmarks: NormalizedLandmark[][];
}

interface UseHandTrackingOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  showSkeleton: boolean;
  onFrame: (frame: HandFramePayload) => void;
}

export interface UseHandTrackingReturn {
  status: CameraStatus;
  errorMessage: string | null;
  delegateUsed: 'GPU' | 'CPU' | null;
  isRunning: boolean;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
}

/**
 * Manages the webcam MediaStream, MediaPipe HandLandmarker lifecycle (GPU with CPU fallback),
 * skeleton overlay rendering, and a <=30fps requestAnimationFrame detection loop that pauses
 * automatically whenever the browser tab is hidden.
 */
export function useHandTracking({
  videoRef,
  canvasRef,
  showSkeleton,
  onFrame,
}: UseHandTrackingOptions): UseHandTrackingReturn {
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [delegateUsed, setDelegateUsed] = useState<'GPU' | 'CPU' | null>(null);

  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastDetectMsRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const runningRef = useRef<boolean>(false);

  // Keep latest callbacks/flags in refs so the rAF loop never needs to restart when toggled.
  const showSkeletonRef = useRef(showSkeleton);
  showSkeletonRef.current = showSkeleton;

  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [canvasRef]);

  const loadLandmarker = useCallback(async (): Promise<HandLandmarker> => {
    if (landmarkerRef.current) {
      return landmarkerRef.current;
    }

    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

    const baseOptions = {
      modelAssetPath: MODEL_URL,
    };

    const sharedOptions = {
      runningMode: 'VIDEO' as const,
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };

    // Try GPU delegate first, then fall back cleanly to CPU if WebGL/GPU fails.
    try {
      const gpuLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        ...sharedOptions,
      });
      landmarkerRef.current = gpuLandmarker;
      setDelegateUsed('GPU');
      return gpuLandmarker;
    } catch {
      const cpuLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        ...sharedOptions,
      });
      landmarkerRef.current = cpuLandmarker;
      setDelegateUsed('CPU');
      return cpuLandmarker;
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    runningRef.current = false;
    stopLoop();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }

    lastVideoTimeRef.current = -1;
    clearCanvas();
    setStatus('idle');
    setErrorMessage(null);
  }, [clearCanvas, stopLoop, videoRef]);

  const runLoop = useCallback(() => {
    const tick = (nowMs: number) => {
      if (!runningRef.current) return;

      // Pause inference completely while tab is backgrounded.
      if (document.hidden) {
        rafIdRef.current = null;
        return;
      }

      rafIdRef.current = requestAnimationFrame(tick);

      if (nowMs - lastDetectMsRef.current < MIN_FRAME_INTERVAL_MS) {
        return;
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const landmarker = landmarkerRef.current;

      if (!video || !landmarker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        return;
      }

      // Skip duplicate frames when the camera hasn't produced a new timestamp yet.
      if (video.currentTime === lastVideoTimeRef.current) {
        return;
      }
      lastVideoTimeRef.current = video.currentTime;
      lastDetectMsRef.current = nowMs;

      let result: HandLandmarkerResult | null = null;
      try {
        result = landmarker.detectForVideo(video, nowMs);
      } catch {
        return;
      }

      const allLandmarks = result?.landmarks ?? [];
      const handCount = allLandmarks.length;
      const primaryIndex = handCount > 0 ? selectPrimaryHandIndex(allLandmarks) : 0;

      // Sync overlay canvas resolution to the intrinsic webcam stream dimensions.
      if (canvas) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 480;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (showSkeletonRef.current && handCount > 0) {
            drawHandSkeletons(ctx, canvas.width, canvas.height, allLandmarks, primaryIndex);
          } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }
      }

      let primaryVector: number[] | null = null;
      let primaryHandedness: string | null = null;

      if (handCount > 0) {
        const handednessList = result.handedness ?? result.handednesses ?? [];
        primaryHandedness = handednessList[primaryIndex]?.[0]?.categoryName ?? null;
        const aspectRatio =
          video.videoWidth > 0 && video.videoHeight > 0
            ? video.videoWidth / video.videoHeight
            : 1;
        primaryVector = normalizeLandmarks(
          allLandmarks[primaryIndex],
          primaryHandedness ?? undefined,
          aspectRatio
        );
      }

      onFrameRef.current({
        timestampMs: nowMs,
        handCount,
        primaryVector,
        primaryHandedness,
        allLandmarks,
      });
    };

    stopLoop();
    rafIdRef.current = requestAnimationFrame(tick);
  }, [canvasRef, stopLoop, videoRef]);

  const startCamera = useCallback(async () => {
    if (runningRef.current) return;

    setErrorMessage(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('no-camera');
      setErrorMessage(
        'Camera access is unavailable in this browser. Open this page over HTTPS on a device with a webcam.'
      );
      return;
    }

    try {
      setStatus('loading-model');
      await loadLandmarker();
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error
          ? `Could not load MediaPipe HandLandmarker (${err.message}). Check your internet connection for jsDelivr / Google model storage.`
          : 'Could not load MediaPipe HandLandmarker.'
      );
      return;
    }

    setStatus('requesting-camera');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });

      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setStatus('error');
        setErrorMessage('Video element was not mounted.');
        return;
      }

      video.srcObject = stream;
      await video.play();

      runningRef.current = true;
      lastVideoTimeRef.current = -1;
      lastDetectMsRef.current = 0;

      if (document.hidden) {
        setStatus('paused-hidden');
      } else {
        setStatus('ready');
        runLoop();
      }
    } catch (err) {
      const domErr = err as DOMException | Error;
      const name = domErr?.name ?? '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatus('permission-denied');
        setErrorMessage(
          'Camera permission was denied. Allow camera access in your browser address bar, then try again.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setStatus('no-camera');
        setErrorMessage('No webcam was found on this device.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setStatus('error');
        setErrorMessage('Your camera appears to be in use by another app or tab.');
      } else {
        setStatus('error');
        setErrorMessage(domErr?.message || 'Unable to start the webcam.');
      }
    }
  }, [loadLandmarker, runLoop, videoRef]);

  // Pause detection when tab is hidden; resume automatically when tab returns.
  useEffect(() => {
    const handleVisibility = () => {
      if (!runningRef.current) return;
      if (document.hidden) {
        stopLoop();
        setStatus('paused-hidden');
      } else {
        setStatus('ready');
        runLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runLoop, stopLoop]);

  // Cleanup stream and MediaPipe instance on unmount.
  useEffect(() => {
    return () => {
      runningRef.current = false;
      stopLoop();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // ignore cleanup errors
        }
        landmarkerRef.current = null;
      }
    };
  }, [stopLoop]);

  // Clear canvas immediately if user toggles skeleton off while running.
  useEffect(() => {
    if (!showSkeleton) {
      clearCanvas();
    }
  }, [showSkeleton, clearCanvas]);

  return {
    status,
    errorMessage,
    delegateUsed,
    isRunning: status === 'ready' || status === 'paused-hidden',
    startCamera,
    stopCamera,
  };
}
