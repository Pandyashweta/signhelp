import { FEATURE_LENGTH, unpackVectorToPoints } from './landmarks';

type Vec3 = [number, number, number];

export interface GeometricScore {
  label: string;
  score: number; // 0..1
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dist2D(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function dist3D(a: Vec3, b: Vec3): number {
  // Weight monocular z lightly (0.45) because MediaPipe 2D x/y is far more accurate than z.
  return Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 0.45);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Smoothly maps v in [lo, hi] -> [0, 1] */
function ramp(v: number, lo: number, hi: number): number {
  if (hi === lo) return v >= hi ? 1 : 0;
  return clamp01((v - lo) / (hi - lo));
}

/** Smoothly maps v in [lo, hi] -> [1, 0] */
function invRamp(v: number, lo: number, hi: number): number {
  return 1 - ramp(v, lo, hi);
}

/** Bell curve centered at `center` with half-width `spread` */
function bell(v: number, center: number, spread: number): number {
  const d = Math.abs(v - center) / spread;
  return clamp01(1 - d * d * 0.75);
}

/**
 * Angle in degrees at vertex `b` formed by points a -> b -> c (in 2D + lightly weighted z).
 * Returns 180 for a completely straight joint and ~20–70 for a sharply bent joint.
 */
function jointAngleDeg(a: Vec3, b: Vec3, c: Vec3): number {
  const v1 = sub(a, b);
  const v2 = sub(c, b);
  const zScale = 0.45;
  const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2] * zScale * zScale;
  const m1 = Math.hypot(v1[0], v1[1], v1[2] * zScale);
  const m2 = Math.hypot(v2[0], v2[1], v2[2] * zScale);
  if (m1 < 1e-5 || m2 < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, dot / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

interface FingerMetrics {
  /** 0 = tightly curled, 1 = fully straight extended */
  extended: number;
  /** 0 = not curled, 1 = tightly curled into palm */
  curled: number;
  /** 0..1: curved in a C/O/E arch (mid-bent, neither straight nor buried in palm) */
  curved: number;
  /** Ratio dist(wrist, tip) / dist(wrist, pip) */
  reachRatio: number;
  /** Ratio dist(wrist, pip) / dist(wrist, mcp) */
  pipOutRatio: number;
  /** Tip distance from wrist normalized by palm length */
  tipFromWrist: number;
  /** Direction unit 2D vector from MCP -> TIP */
  dir2D: [number, number];
}

function measureFinger(
  pts: Vec3[],
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
  palmLen: number
): FingerMetrics {
  const wrist = pts[0];
  const mcp = pts[mcpIdx];
  const pip = pts[pipIdx];
  const dip = pts[dipIdx];
  const tip = pts[tipIdx];

  const pipDeg = jointAngleDeg(mcp, pip, dip);
  const dipDeg = jointAngleDeg(pip, dip, tip);

  const dWristPip = dist3D(wrist, pip) + 1e-5;
  const dWristTip = dist3D(wrist, tip);
  const dWristMcp = dist3D(wrist, mcp) + 1e-5;
  const reachRatio = dWristTip / dWristPip;
  const tipVsMcp = dWristTip / dWristMcp;
  const pipOutRatio = dWristPip / dWristMcp;

  const boneSum =
    dist3D(mcp, pip) + dist3D(pip, dip) + dist3D(dip, tip) + 1e-5;
  const chordRatio = dist3D(mcp, tip) / boneSum;

  const extended = clamp01(
    0.4 * ramp(pipDeg, 130, 168) +
      0.25 * ramp(dipDeg, 125, 165) +
      0.2 * ramp(reachRatio, 1.08, 1.32) +
      0.15 * ramp(chordRatio, 0.78, 0.94)
  );

  const curled = clamp01(
    0.45 * invRamp(reachRatio, 0.82, 1.08) +
      0.3 * invRamp(tipVsMcp, 0.95, 1.38) +
      0.25 * invRamp(chordRatio, 0.48, 0.75)
  );

  const curved = clamp01(
    bell(pipDeg, 118, 44) * 0.45 +
      bell(chordRatio, 0.66, 0.28) * 0.35 +
      ramp(tipVsMcp, 0.92, 1.22) * 0.2
  );

  const vx = tip[0] - mcp[0];
  const vy = tip[1] - mcp[1];
  const vm = Math.hypot(vx, vy) + 1e-5;

  return {
    extended,
    curled,
    curved,
    reachRatio,
    pipOutRatio,
    tipFromWrist: dWristTip / palmLen,
    dir2D: [vx / vm, vy / vm],
  };
}

/**
 * Biomechanically calibrated static ASL recognizer operating directly on the 21 normalized
 * MediaPipe hand landmarks (63-float vector).
 *
 * Uses rotation-tolerant joint angles, palm-width-normalized pinch distances, finger spread,
 * finger crossing, and 2D hand orientation so all 24 static letters (A-I, K-Y) plus the
 * 5 starter word signs (HELLO, YES, NO, THANKS, I-LOVE-YOU) work reliably out of the box
 * on real human hands (left or right) before any custom training.
 */
export function classifyAslGeometry(vector: number[]): GeometricScore[] {
  if (vector.length !== FEATURE_LENGTH) return [];

  const pts = unpackVectorToPoints(vector);
  const wrist = pts[0];
  const thumbCmc = pts[1];
  const thumbMcp = pts[2];
  const thumbIp = pts[3];
  const thumbTip = pts[4];

  const indexMcp = pts[5];
  const indexDip = pts[7];
  const indexTip = pts[8];

  const middleMcp = pts[9];
  const middleDip = pts[11];
  const middleTip = pts[12];

  const ringMcp = pts[13];
  const ringTip = pts[16];

  const pinkyMcp = pts[17];
  const pinkyTip = pts[20];

  // Local hand scale references (invariant to distance from camera & aspect ratio)
  const palmWidth = Math.max(dist2D(indexMcp, pinkyMcp), 0.14);
  const palmLen = Math.max(dist2D(wrist, middleMcp), 0.22);

  // Measure the 4 main fingers
  const idx = measureFinger(pts, 5, 6, 7, 8, palmLen);
  const mid = measureFinger(pts, 9, 10, 11, 12, palmLen);
  const rng = measureFinger(pts, 13, 14, 15, 16, palmLen);
  const pnk = measureFinger(pts, 17, 18, 19, 20, palmLen);

  // Local hand coordinate frame (works identically on left and right hands even if handedness flips!)
  // radialVec points from pinkyMCP -> indexMCP (thumb side is +)
  const rawRad = sub(indexMcp, pinkyMcp);
  const radLen = Math.hypot(rawRad[0], rawRad[1]) + 1e-5;
  const radX = rawRad[0] / radLen;
  const radY = rawRad[1] / radLen;

  // upVec points from wrist -> middleMCP (fingers-up direction)
  const rawUp = sub(middleMcp, wrist);
  const upLen = Math.hypot(rawUp[0], rawUp[1]) + 1e-5;
  const upX = rawUp[0] / upLen;
  const upY = rawUp[1] / upLen;

  const projectUp = (pt: Vec3, ref: Vec3) =>
    ((pt[0] - ref[0]) * upX + (pt[1] - ref[1]) * upY) / palmWidth;

  // Hand orientation in camera image space (note: UP is y < 0, DOWN is y > 0)
  const isUpright = ramp(-upY, 0.35, 0.78);
  const isSideways = ramp(Math.abs(upX), 0.52, 0.85) * invRamp(upY, 0.35, 0.7);
  const isDownward = ramp(upY, 0.25, 0.68);
  const isTiltedForwardOrSide = ramp(Math.abs(upX), 0.38, 0.78);

  // Thumb metrics
  const thumbIpDeg = jointAngleDeg(thumbMcp, thumbIp, thumbTip);
  const thumbMcpDeg = jointAngleDeg(thumbCmc, thumbMcp, thumbIp);
  const thumbStraight = clamp01(
    0.55 * ramp(thumbIpDeg, 132, 168) + 0.45 * ramp(thumbMcpDeg, 130, 165)
  );

  const dThumbIndexMcp = dist2D(thumbTip, indexMcp) / palmWidth;
  const dThumbPinkyMcp = dist2D(thumbTip, pinkyMcp) / palmWidth;
  const dThumbIndexTip = dist2D(thumbTip, indexTip) / palmWidth;
  const dThumbMiddleTip = dist2D(thumbTip, middleTip) / palmWidth;
  const dThumbRingTip = dist2D(thumbTip, ringTip) / palmWidth;

  // Project thumbTip along hand's local radial & up axes relative to indexMCP:
  // radial > 0 -> thumb outside index edge (A, L, Y, HELLO)
  // radial < 0 -> thumb tucked across palm toward middle/ring/pinky (T -> N/S -> M)
  const thumbFromIndexMcp = sub(thumbTip, indexMcp);
  const thumbRadial =
    (thumbFromIndexMcp[0] * radX + thumbFromIndexMcp[1] * radY) / palmWidth;
  const thumbUp = projectUp(thumbTip, indexMcp);

  // Palm-facing vs back-of-hand sign from 2D cross product of (wrist->indexMcp) x (wrist->pinkyMcp).
  // In canonical space, palm-facing gives cross > 0 and back-of-hand gives cross < 0,
  // so multiplying relative Z by palmFacingSign keeps S vs N accurate from both front and backhand views.
  const palmCross2D =
    (indexMcp[0] - wrist[0]) * (pinkyMcp[1] - wrist[1]) -
    (indexMcp[1] - wrist[1]) * (pinkyMcp[0] - wrist[0]);
  const palmFacingSign = palmCross2D >= 0 ? 1 : -1;

  // Thumb depth relative to front of curled index/middle DIPs (S wraps across the palm-side of fingers)
  const avgFrontFingerZ = (indexDip[2] + middleDip[2]) * 0.5;
  const thumbInFront = ramp((avgFrontFingerZ - thumbTip[2]) * palmFacingSign, -0.005, 0.025);

  // Wide-out thumb (L, Y, I-LOVE-YOU, HELLO)
  const thumbWideOut = clamp01(
    0.45 * ramp(dThumbIndexMcp, 0.55, 0.98) +
      0.35 * ramp(thumbRadial, 0.22, 0.72) +
      0.2 * ramp(dThumbPinkyMcp, 1.35, 1.85)
  );

  // Thumb tucked across palm (B, I, U, V, W, S, E, M, N)
  const thumbTuckedIn = clamp01(
    0.55 * invRamp(thumbRadial, -0.1, 0.35) +
      0.45 * invRamp(dThumbPinkyMcp, 0.85, 1.45)
  );

  // Inter-finger tip distances normalized by palmWidth
  const dIdxMid = dist2D(indexTip, middleTip) / palmWidth;
  const dMidRng = dist2D(middleTip, ringTip) / palmWidth;
  const dRngPnk = dist2D(ringTip, pinkyTip) / palmWidth;

  // Index vs Middle radial ordering:
  // Normally indexTip is on the +radial side of middleTip (> 0). If crossed (R), <= 0.08.
  const idxMinusMid = sub(indexTip, middleTip);
  const idxMidRadialOrder =
    (idxMinusMid[0] * radX + idxMinusMid[1] * radY) / palmWidth;
  const isIdxMidCrossed = invRamp(idxMidRadialOrder, -0.08, 0.1);
  const isIdxMidUncrossed = ramp(idxMidRadialOrder, 0.06, 0.26);

  // Finger pointing directions for sideways/downward letters (G, H, P, Q)
  const idxSideways =
    ramp(Math.abs(idx.dir2D[0]), 0.62, 0.9) * invRamp(idx.dir2D[1], 0.32, 0.65);
  const idxDownward = ramp(idx.dir2D[1], 0.38, 0.78);
  const idxUpright = ramp(-idx.dir2D[1], 0.45, 0.82);

  // Finger tip height along palm-up axis relative to their own MCPs:
  // > 0 means fingertip sits ABOVE knuckle (extended or hooked/clawed);
  // < -0.20 means fingertip is buried tightly BELOW knuckle inside the fist.
  const idxTipUp = projectUp(indexTip, indexMcp);
  const midTipUp = projectUp(middleTip, middleMcp);
  const rngTipUp = projectUp(ringTip, ringMcp);
  const pnkTipUp = projectUp(pinkyTip, pinkyMcp);
  const avgTipsUp = (idxTipUp + midTipUp + rngTipUp + pnkTipUp) / 4;
  const avgPipOut =
    (idx.pipOutRatio + mid.pipOutRatio + rng.pipOutRatio + pnk.pipOutRatio) / 4;

  // Helpers
  const avgFourCurled = (idx.curled + mid.curled + rng.curled + pnk.curled) / 4;
  const avgFourExtended = (idx.extended + mid.extended + rng.extended + pnk.extended) / 4;
  const avgFourCurved = (idx.curved + mid.curved + rng.curved + pnk.curved) / 4;

  const pinchThumbIdx = invRamp(dThumbIndexTip, 0.22, 0.55);
  const pinchThumbMid = invRamp(dThumbMiddleTip, 0.24, 0.62);
  const pinchThumbRng = invRamp(dThumbRingTip, 0.28, 0.68);

  // Distinct hooked-index detector for ASL X:
  // Index PIP stands out high (like an upright finger), index tip sits clearly higher than middle tip,
  // yet index is NOT straight extended, while middle/ring/pinky are tightly curled.
  const idxHookSignal = clamp01(
    0.4 * ramp(idx.pipOutRatio, 1.24, 1.36) +
      0.35 * ramp(idxTipUp - midTipUp, 0.28, 0.58) +
      0.25 * invRamp(idx.extended, 0.45, 0.78)
  );
  const isIndexHooked =
    idxHookSignal *
    invRamp(idx.extended, 0.52, 0.8) *
    mid.curled *
    rng.curled *
    pnk.curled;

  // Distinct claw-arch detector for ASL E:
  // All 4 fingertips hover near/above MCP level (NOT buried deep below MCP like tight fists A/S/M/N/T),
  // with arched PIPs and thumb tucked underneath.
  const isClawE = clamp01(
    0.45 * ramp(avgTipsUp, -0.22, -0.02) * invRamp(avgTipsUp, 0.35, 0.65) +
      0.35 * ramp(avgPipOut, 1.2, 1.28) +
      0.2 * avgFourCurved
  );

  const scores: Record<string, number> = {};

  // =========================================================================
  // 0-FINGER EXTENDED GROUP: A, E, M, N, S, T, YES (+ X hooked)
  // =========================================================================
  const allFourNotExtended =
    invRamp(idx.extended, 0.35, 0.72) *
    invRamp(mid.extended, 0.35, 0.72) *
    invRamp(rng.extended, 0.35, 0.72) *
    invRamp(pnk.extended, 0.35, 0.72);

  // Tight fist guard: fingertips curled down below MCP, index not hooked like X
  const isTightFist =
    allFourNotExtended *
    invRamp(avgTipsUp, -0.24, -0.06) *
    invRamp(isIndexHooked, 0.45, 0.75) *
    avgFourCurled;

  // E: Clawed/arched fingertips resting over tucked thumb
  scores.E =
    allFourNotExtended *
    isUpright *
    thumbTuckedIn *
    invRamp(isIndexHooked, 0.4, 0.7) *
    isClawE;

  // A: Tight upright fist, thumb upright alongside radial edge of index finger (thumbRadial > +0.08)
  const thumbPoseA =
    ramp(thumbRadial, 0.04, 0.24) *
    invRamp(thumbRadial, 0.5, 0.92) *
    ramp(thumbUp, 0.02, 0.28) *
    (0.5 + 0.5 * thumbStraight);
  scores.A = isTightFist * isUpright * (0.2 + 0.8 * thumbPoseA);

  // T: Tight upright fist, thumb tucked high between index & middle (radial ~ -0.12, high thumbUp)
  const thumbPoseT =
    bell(thumbRadial, -0.11, 0.22) *
    ramp(thumbUp, 0.08, 0.26);
  scores.T = isTightFist * isUpright * (0.18 + 0.82 * thumbPoseT);

  // N: Tight upright fist, thumb tucked under 2 fingers (radial ~ -0.45, not wrapped in front like S)
  const thumbPoseN =
    bell(thumbRadial, -0.43, 0.2) *
    bell(thumbUp, 0.02, 0.18) *
    (0.35 + 0.65 * invRamp(thumbInFront, 0.45, 0.85));
  scores.N = isTightFist * isUpright * (0.15 + 0.85 * thumbPoseN);

  // S: Tight upright fist, thumb wrapped across front of curled fingers
  const thumbPoseS =
    bell(thumbRadial, -0.52, 0.28) *
    invRamp(thumbUp, -0.02, 0.16) *
    (0.35 + 0.65 * thumbInFront);
  scores.S = isTightFist * isUpright * (0.18 + 0.82 * thumbPoseS);

  // M: Tight upright fist, thumb tucked deep under 3 fingers toward pinky (radial < -0.64)
  const thumbPoseM =
    invRamp(thumbRadial, -0.82, -0.6) *
    invRamp(thumbUp, -0.02, 0.2);
  scores.M = isTightFist * isUpright * (0.15 + 0.85 * thumbPoseM);

  // YES: Closed fist tilted forward/sideways/downward (nodding hold)
  const fistNodTilt = clamp01(1 - isUpright * 0.9) * ramp(upY, -0.35, 0.25);
  scores.YES = isTightFist * (0.65 * fistNodTilt + 0.35 * thumbTuckedIn) * fistNodTilt;

  // =========================================================================
  // 1-FINGER EXTENDED GROUP: D, G, I, L, Q, X, Y
  // =========================================================================
  const onlyIdxUp =
    idx.extended *
    invRamp(mid.extended, 0.35, 0.7) *
    invRamp(rng.extended, 0.35, 0.7) *
    invRamp(pnk.extended, 0.35, 0.7);

  // L: Index straight up + thumb wide out at ~90 deg
  scores.L = onlyIdxUp * idxUpright * (0.25 + 0.75 * thumbWideOut);

  // D: Index straight up + thumb pinched toward middle finger (not wide out)
  scores.D =
    onlyIdxUp *
    idxUpright *
    invRamp(thumbWideOut, 0.38, 0.75) *
    (0.45 + 0.55 * pinchThumbMid);

  // G: Index pointing horizontally sideways (+ thumb parallel), middle/ring/pinky curled
  scores.G =
    onlyIdxUp *
    idxSideways *
    (0.65 + 0.35 * invRamp(dThumbIndexTip, 0.35, 1.25));

  // Q: Index pointing downward (+ thumb beside), middle/ring/pinky curled
  scores.Q = onlyIdxUp * idxDownward * (0.65 + 0.35 * isDownward);

  // X: Index hooked, middle/ring/pinky tightly curled
  scores.X = isIndexHooked * isUpright * invRamp(thumbWideOut, 0.45, 0.82);

  // I: Only pinky extended straight up, thumb folded in
  const onlyPnkUp =
    pnk.extended *
    invRamp(idx.extended, 0.35, 0.7) *
    invRamp(mid.extended, 0.35, 0.7) *
    invRamp(rng.extended, 0.35, 0.7);

  scores.I = onlyPnkUp * isUpright * (0.25 + 0.75 * thumbTuckedIn);

  // Y: Pinky extended + thumb extended out wide
  scores.Y = onlyPnkUp * (0.25 + 0.75 * thumbWideOut);

  // =========================================================================
  // 2-FINGER EXTENDED GROUP: H, K, P, R, U, V, NO, I-LOVE-YOU
  // =========================================================================
  const idxMidUpOnly =
    idx.extended *
    mid.extended *
    invRamp(rng.extended, 0.35, 0.7) *
    invRamp(pnk.extended, 0.35, 0.7);

  // Thumb wedged high between index & middle (K) vs tucked low across palm (V/U/R)
  const thumbHighBetweenK =
    ramp(thumbUp, 0.05, 0.38) *
    bell(thumbRadial, -0.14, 0.38);

  // V: Index + middle up, uncrossed, spread apart, thumb folded down low
  const spreadV = ramp(dIdxMid, 0.42, 0.75);
  scores.V =
    idxMidUpOnly *
    idxUpright *
    isIdxMidUncrossed *
    spreadV *
    invRamp(thumbUp, 0.02, 0.32);

  // K: Index + middle up, uncrossed, thumb wedged high up between them
  scores.K =
    idxMidUpOnly *
    idxUpright *
    isIdxMidUncrossed *
    (0.2 + 0.8 * thumbHighBetweenK) *
    ramp(dIdxMid, 0.25, 0.5);

  // U: Index + middle up, uncrossed, pressed tightly together
  const togetherU = invRamp(dIdxMid, 0.3, 0.5);
  scores.U =
    idxMidUpOnly *
    idxUpright *
    isIdxMidUncrossed *
    togetherU *
    invRamp(thumbUp, 0.08, 0.38);

  // R: Index + middle up and crossed over each other (radial order flipped)
  scores.R = idxMidUpOnly * idxUpright * isIdxMidCrossed;

  // H: Index + middle together pointing horizontally sideways
  scores.H =
    idxMidUpOnly *
    idxSideways *
    (0.6 + 0.4 * invRamp(dIdxMid, 0.3, 0.65));

  // P: Index + middle pointing downward (inverted K)
  const midDownward = ramp(mid.dir2D[1], 0.35, 0.75);
  scores.P = idxMidUpOnly * (0.55 * idxDownward + 0.45 * midDownward);

  // I-LOVE-YOU: Thumb + Index + Pinky extended, middle & ring curled
  scores['I-LOVE-YOU'] =
    idx.extended *
    pnk.extended *
    invRamp(mid.extended, 0.35, 0.7) *
    invRamp(rng.extended, 0.35, 0.7) *
    (0.3 + 0.7 * thumbWideOut);

  // NO: Index + middle pinched down onto thumb tip, ring & pinky curled
  scores.NO =
    pinchThumbIdx *
    pinchThumbMid *
    rng.curled *
    pnk.curled *
    invRamp(idx.extended, 0.6, 0.92) *
    invRamp(mid.extended, 0.6, 0.92) *
    (0.45 + 0.55 * ramp(idx.tipFromWrist, 0.85, 1.35));

  // =========================================================================
  // 3-FINGER EXTENDED GROUP: W, F
  // =========================================================================
  // W: Index + Middle + Ring straight up, pinky curled
  scores.W =
    idx.extended *
    mid.extended *
    rng.extended *
    invRamp(pnk.extended, 0.35, 0.7) *
    isUpright;

  // F: Middle + Ring + Pinky straight up, Index + Thumb pinched in a circle
  scores.F =
    mid.extended *
    rng.extended *
    pnk.extended *
    invRamp(idx.extended, 0.42, 0.78) *
    (0.35 + 0.65 * pinchThumbIdx) *
    isUpright;

  // =========================================================================
  // 4-FINGER EXTENDED OR CURVED GROUP: B, C, O, HELLO, THANKS
  // =========================================================================
  const allFourUp = idx.extended * mid.extended * rng.extended * pnk.extended;
  const fingersTogether = clamp01(
    invRamp((dIdxMid + dMidRng + dRngPnk) / 3, 0.28, 0.52)
  );

  // B: 4 fingers straight UP and pressed together, thumb folded tightly across palm
  scores.B =
    allFourUp *
    isUpright *
    (0.55 * thumbTuckedIn + 0.45 * fingersTogether) *
    invRamp(thumbWideOut, 0.35, 0.7);

  // HELLO: Open 5-finger palm (4 fingers straight + thumb clearly extended out), upright/salute
  scores.HELLO =
    allFourUp *
    (0.55 * thumbWideOut + 0.45 * ramp(dThumbIndexMcp, 0.55, 0.92)) *
    ramp(-upY, 0.25, 0.75);

  // THANKS: Flat open hand angled sideways/forward (chin-to-outward gesture hold)
  const thanksAngle = clamp01(
    0.55 * isSideways + 0.45 * (isTiltedForwardOrSide * invRamp(-upY, 0.45, 0.82))
  );
  scores.THANKS =
    avgFourExtended *
    allFourUp *
    thanksAngle *
    (0.55 + 0.45 * fingersTogether);

  // O: All 4 fingers curved so fingertips touch/close near thumb tip
  const oClosure = (pinchThumbIdx + pinchThumbMid + pinchThumbRng) / 3;
  scores.O =
    invRamp(idx.extended, 0.45, 0.82) *
    invRamp(mid.extended, 0.45, 0.82) *
    invRamp(rng.extended, 0.45, 0.82) *
    invRamp(pnk.extended, 0.45, 0.82) *
    (0.55 * oClosure + 0.45 * avgFourCurved) *
    invRamp(avgFourCurled, 0.68, 0.92);

  // C: All 4 fingers curved in an open arc with clear gap between thumb and index tip
  const cOpenGap =
    ramp(dThumbIndexTip, 0.42, 0.78) * invRamp(dThumbIndexTip, 1.15, 1.65);
  const cMidGap =
    ramp(dThumbMiddleTip, 0.42, 0.78) * invRamp(dThumbMiddleTip, 1.25, 1.8);
  scores.C =
    invRamp(idx.extended, 0.52, 0.86) *
    invRamp(mid.extended, 0.52, 0.86) *
    invRamp(rng.extended, 0.52, 0.86) *
    invRamp(pnk.extended, 0.52, 0.86) *
    invRamp(avgFourCurled, 0.58, 0.88) *
    (0.45 * avgFourCurved + 0.35 * cOpenGap + 0.2 * cMidGap);

  return Object.entries(scores)
    .map(([label, score]) => ({ label, score: clamp01(score) }))
    .sort((a, b) => b.score - a.score);
}
