import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type FaceLandmarkerResult,
  type HandLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  drawHandSkeletons,
  normalizeLandmarks,
  selectPrimaryHandIndex,
} from '../lib/landmarks';
import {
  analyzeFaceFrame,
  createRoughEstimateState,
  drawFaceOverlay,
  type FaceAnalysis,
} from '../lib/faceAnalysis';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Keep hand inference under ~30 fps (~28.5 fps ceiling) and face inference at ~10 fps.
const MIN_FRAME_INTERVAL_MS = 35;
const FACE_INTERVAL_MS = 100;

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
  face: FaceAnalysis | null;
}

interface UseHandTrackingOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  showSkeleton: boolean;
  faceEnabled: boolean;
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
 * Manages the webcam MediaStream, MediaPipe HandLandmarker + FaceLandmarker lifecycle
 * (GPU with CPU fallback), skeleton/face overlay rendering, and a <=30fps requestAnimationFrame
 * detection loop that pauses automatically whenever the browser tab is hidden.
 */
export function useHandTracking({
  videoRef,
  canvasRef,
  showSkeleton,
  faceEnabled,
  onFrame,
}: UseHandTrackingOptions): UseHandTrackingReturn {
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [delegateUsed, setDelegateUsed] = useState<'GPU' | 'CPU' | null>(null);

  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastDetectMsRef = useRef<number>(0);
  const lastFaceMsRef = useRef<number>(0);
  const lastFaceLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const lastFaceAnalysisRef = useRef<FaceAnalysis | null>(null);
  const roughStateRef = useRef(createRoughEstimateState());
  const lastVideoTimeRef = useRef<number>(-1);
  const runningRef = useRef<boolean>(false);

  const showSkeletonRef = useRef(showSkeleton);
  showSkeletonRef.current = showSkeleton;

  const faceEnabledRef = useRef(faceEnabled);
  faceEnabledRef.current = faceEnabled;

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

  const loadModels = useCallback(async (): Promise<void> => {
    if (landmarkerRef.current && faceLandmarkerRef.current) {
      return;
    }

    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

    if (!landmarkerRef.current) {
      const handShared = {
        runningMode: 'VIDEO' as const,
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
          ...handShared,
        });
        setDelegateUsed('GPU');
      } catch {
        landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
          ...handShared,
        });
        setDelegateUsed('CPU');
      }
    }

    // Load FaceLandmarker non-fatally so hand tracking still works even if face model fails
    if (!faceLandmarkerRef.current) {
      const faceShared = {
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
          ...faceShared,
        });
      } catch {
        try {
          faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
            ...faceShared,
          });
        } catch {
          faceLandmarkerRef.current = null;
        }
      }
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
    lastFaceLandmarksRef.current = null;
    lastFaceAnalysisRef.current = null;
    roughStateRef.current = createRoughEstimateState();
    clearCanvas();
    setStatus('idle');
    setErrorMessage(null);
  }, [clearCanvas, stopLoop, videoRef]);

  const runLoop = useCallback(() => {
    const tick = (nowMs: number) => {
      if (!runningRef.current) return;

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

      if (video.currentTime === lastVideoTimeRef.current) {
        return;
      }
      lastVideoTimeRef.current = video.currentTime;
      lastDetectMsRef.current = nowMs;

      const aspectRatio =
        video.videoWidth > 0 && video.videoHeight > 0
          ? video.videoWidth / video.videoHeight
          : 1;

      let handResult: HandLandmarkerResult | null = null;
      try {
        handResult = landmarker.detectForVideo(video, nowMs);
      } catch {
        return;
      }

      // Run FaceLandmarker at ~10 fps when enabled
      if (faceEnabledRef.current && faceLandmarkerRef.current) {
        if (nowMs - lastFaceMsRef.current >= FACE_INTERVAL_MS) {
          lastFaceMsRef.current = nowMs;
          let faceResult: FaceLandmarkerResult | null = null;
          try {
            faceResult = faceLandmarkerRef.current.detectForVideo(video, nowMs);
          } catch {
            faceResult = null;
          }

          const facePts = faceResult?.faceLandmarks?.[0];
          if (facePts && facePts.length > 0) {
            lastFaceLandmarksRef.current = facePts;
            const blendCategories = faceResult?.faceBlendshapes?.[0]?.categories;
            lastFaceAnalysisRef.current = analyzeFaceFrame(
              facePts,
              blendCategories,
              aspectRatio,
              video,
              nowMs,
              roughStateRef.current
            );
          } else {
            lastFaceLandmarksRef.current = null;
            lastFaceAnalysisRef.current = null;
            roughStateRef.current = createRoughEstimateState();
          }
        }
      } else {
        lastFaceLandmarksRef.current = null;
        lastFaceAnalysisRef.current = null;
      }

      const allLandmarks = handResult?.landmarks ?? [];
      const handCount = allLandmarks.length;
      const primaryIndex = handCount > 0 ? selectPrimaryHandIndex(allLandmarks) : 0;

      if (canvas) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 480;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (showSkeletonRef.current) {
            drawHandSkeletons(ctx, canvas.width, canvas.height, allLandmarks, primaryIndex);
            if (faceEnabledRef.current && lastFaceLandmarksRef.current) {
              drawFaceOverlay(ctx, canvas.width, canvas.height, lastFaceLandmarksRef.current);
            }
          } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }
      }

      let primaryVector: number[] | null = null;
      let primaryHandedness: string | null = null;

      if (handCount > 0) {
        const handednessList = handResult.handedness ?? handResult.handednesses ?? [];
        primaryHandedness = handednessList[primaryIndex]?.[0]?.categoryName ?? null;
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
        face: faceEnabledRef.current ? lastFaceAnalysisRef.current : null,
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
      await loadModels();
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error
          ? `Could not load MediaPipe models (${err.message}). Check your internet connection for jsDelivr / Google model storage.`
          : 'Could not load MediaPipe models.'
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
      lastFaceMsRef.current = 0;
      roughStateRef.current = createRoughEstimateState();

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
  }, [loadModels, runLoop, videoRef]);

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
          // ignore
        }
        landmarkerRef.current = null;
      }
      if (faceLandmarkerRef.current) {
        try {
          faceLandmarkerRef.current.close();
        } catch {
          // ignore
        }
        faceLandmarkerRef.current = null;
      }
    };
  }, [stopLoop]);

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
