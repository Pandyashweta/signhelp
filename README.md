# SignCaption

SignCaption turns live webcam sign language into real-time subtitles directly in the browser. It requires **no backend, no accounts, and no paid APIs**—everything runs locally using MediaPipe `HandLandmarker` (WASM + Google's public model) and a hand-written K-Nearest Neighbors (KNN) classifier.

## Scope

SignCaption focuses on **static handshapes** that can be recognized reliably from single video frames:

- **ASL fingerspelling letters (24 supported):** `A`–`I`, `K`–`Y`
- **Not supported (motion signs):** `J` and `Z` require dynamic finger movement and are explicitly marked as unsupported.
- **Starter word signs (5 supported):** `HELLO`, `YES`, `NO`, `THANKS`, `I-LOVE-YOU`

It does **not** attempt full grammatical ASL sentence translation.

## How It Works

1. **Hand Tracking (`src/hooks/useHandTracking.ts`):**
   - Loads `@mediapipe/tasks-vision` WASM from jsDelivr and `hand_landmarker.task` from Google's public model storage.
   - Uses the `GPU` delegate first with automatic `CPU` fallback.
   - Tracks up to 2 hands in a `requestAnimationFrame` loop capped under ~30 fps and pauses automatically when the browser tab is hidden.
2. **Landmark Normalization (`src/lib/landmarks.ts`):**
   - Subtracts landmark `0` (wrist) from all 21 landmarks for translation invariance.
   - Mirrors left-hand X coordinates so a single model handles both left and right hands.
   - Divides all coordinates by the maximum Euclidean distance from the wrist for scale invariance.
   - Produces a 63-number feature vector (`21 landmarks × (x, y, z)`).
3. **KNN Classifier (`src/lib/classifier.ts`):**
   - Inverse-distance weighted `k = 5` nearest-neighbor classifier over Euclidean distance.
   - Loads starter poses from `public/samples.json` on first visit and saves custom training data to `localStorage`.
4. **Stability Buffer (`src/lib/stabilityBuffer.ts`):**
   - Requires a sign to hold steadily for ~700 ms (adjustable in Controls) before committing to the subtitle bar.
   - Applies a cooldown so steady hands do not repeat letters accidentally.
   - Automatically inserts a space after 1.5 seconds with no hand in frame (or click **Space** manually).

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in Chrome, Edge, Safari, or Firefox (`localhost` is treated as a secure context by browsers so webcam access works locally).

To produce a static production build:

```bash
npm run build
npm run preview
```

## How to Train Your Own Hand

Starter samples are included in `public/samples.json`, but hand proportions, camera angles, and lighting differ from person to person. For the best accuracy:

1. Start your camera and switch the right sidebar to **Train Mode**.
2. Choose a letter or word sign (or click any sign in the **Sign Guide** below the video).
3. Hold the sign comfortably in view and click **Record 30 Samples**. Slightly tilt or shift your wrist while the progress ring fills so the classifier learns natural variation.
4. Your samples save automatically in `localStorage`.
5. Click **Export JSON** to back up your dataset, or replace `public/samples.json` with your exported file before deploying so your custom model ships by default.

## Deploy to Vercel

SignCaption compiles to a static site in `dist/` and deploys cleanly to Vercel's free tier:

1. Push this repository to GitHub (or GitLab / Bitbucket).
2. In the [Vercel Dashboard](https://vercel.com/new), click **Add New → Project** and import your repository.
3. Configure the build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

> **HTTPS & Camera Access:** Modern browsers require HTTPS to allow `navigator.mediaDevices.getUserMedia()`. Vercel provides automatic HTTPS on every preview and production URL, so webcam access works out of the box once deployed.

## Project Structure

```text
public/
  samples.json             # Starter normalized 21-landmark dataset (29 signs)
src/
  components/
    CameraStage.tsx        # Mirrored video, skeleton overlay, prediction badge, 2-line captions
    ControlsPanel.tsx      # Hold timing, confidence threshold, auto-space toggle
    Header.tsx             # Editorial masthead and Start/Stop Camera action
    SignGuide.tsx          # How to use + inline SVG reference chart
    TrainPanel.tsx         # Label picker, ~30-sample progress ring recorder, JSON export/import
    TranscriptBar.tsx      # Space, Backspace, Clear, Copy, Speak (SpeechSynthesis), Download .txt
  hooks/
    useHandTracking.ts     # MediaPipe HandLandmarker loader, GPU/CPU fallback, <=30fps rAF loop
  lib/
    classifier.ts          # Hand-written weighted KNN classifier & localStorage/JSON helpers
    landmarks.ts           # Wrist-centered, mirrored, scale-invariant normalization & skeleton drawing
    signs.ts               # Supported static A-Z letters (skipping J & Z) + 5 starter word signs
    stabilityBuffer.ts     # ~700ms hold window, cooldown, 1.5s auto-space, 2-line subtitle wrapper
  App.tsx
  index.css
  main.tsx
```
