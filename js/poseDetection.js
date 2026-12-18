import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { GESTURE_CLASSES } from "./gestureClassifier.js";

export class PoseController {
  constructor(classifier = null) {
    this.landmarker = null;
    this.classifier = classifier;
    this.useAI = false;
    this.emaProbs = Object.fromEntries(GESTURE_CLASSES.map((c) => [c, 0]));

    this.baseline = null;
    this.calibrating = false;
    this.calibSamples = [];
    this.calibStart = 0;

    this.lastStepSide = 0;
    this.lastStepTime = 0;
    this.stepTimes = [];
    this.smoothRun = 0;

    this.lane = 0;
    this.smoothLean = 0;

    this.wasJumpActive = false;
    this.lastJumpTrigger = 0;
    this.jumpBufferUntil = 0;
  }

  async initialize() {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    const make = (delegate) =>
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate,
        },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

    try {
      this.landmarker = await make("GPU");
    } catch {
      this.landmarker = await make("CPU");
    }
  }

  detect(video, timestamp) {
    return this.landmarker.detectForVideo(video, timestamp);
  }

  setUseAI(enabled) {
    this.useAI = Boolean(enabled);
    this.emaProbs = Object.fromEntries(GESTURE_CLASSES.map((c) => [c, 0]));
    this.wasJumpActive = false;
    this.lane = 0;
  }

  startCalibration(now = performance.now()) {
    this.baseline = null;
    this.calibrating = true;
    this.calibSamples = [];
    this.calibStart = now;
    this.stepTimes = [];
    this.lastStepSide = 0;
    this.smoothRun = 0;
    this.lane = 0;
    this.smoothLean = 0;
    this.wasJumpActive = false;
    this.emaProbs = Object.fromEntries(GESTURE_CLASSES.map((c) => [c, 0]));
    this.classifier?.resetHistory();
  }

  calibrate() {
    this.startCalibration(performance.now());
  }

  getControls(lm, now) {
    const pt = (i) => lm[i];
    const vis = (i) => pt(i)?.visibility ?? 1;
    const coreVisible = [11, 12, 23, 24, 25, 26].every((i) => vis(i) > 0.35);

    const features = this.classifier ? this.classifier.extractFeatures(lm) : null;
    const rawProbs =
      this.classifier?.isReady() && features ? this.classifier.predict(features) : null;

    if (rawProbs) {
      for (const c of GESTURE_CLASSES) {
        this.emaProbs[c] = this.emaProbs[c] * 0.55 + (rawProbs[c] ?? 0) * 0.45;
      }
    }

    if (!coreVisible) {
      this.smoothRun *= 0.85;
      return {
        run: this.smoothRun,
        lane: this.lane,
        jump: false,
        crouch: false,
        cadence: 0,
        leanDelta: 0,
        armsUp: false,
        calibrating: this.calibrating,
        calibrationProgress: this.calibrating ? Math.min(1, this.calibSamples.length / 18) : 1,
        tracking: false,
        features: null,
        probs: rawProbs ? { ...this.emaProbs } : null,
        usingAI: false,
      };
    }

    const shoulderX = (pt(11).x + pt(12).x) / 2;
    const shoulderY = (pt(11).y + pt(12).y) / 2;
    const hipX = (pt(23).x + pt(24).x) / 2;
    const hipY = (pt(23).y + pt(24).y) / 2;
    const torsoLen = Math.max(0.08, Math.hypot(shoulderX - hipX, hipY - shoulderY));
    const lean = (shoulderX - hipX) / torsoLen;
    const kneeDelta = (pt(25).y - pt(26).y) / torsoLen;

    // Quando o modo IA está ativo e o modelo foi treinado, ignora a necessidade de calibração fixa.
    if (this.useAI && rawProbs && !this.calibrating) {
      const p = this.emaProbs;
      const cadence = this._updateCadence(kneeDelta - (this.baseline?.kneeDelta ?? 0), now);
      const cadenceRun = Math.max(0, Math.min(1, (cadence - 0.35) / 2.3));

      if (p.run > 0.42) {
        const aiRun = Math.max(0.62, Math.min(1, 0.55 + p.run * 0.45));
        const target = Math.max(aiRun, cadenceRun);
        this.smoothRun = this.smoothRun * 0.72 + target * 0.28;
      } else if (p.idle > 0.55) {
        this.smoothRun *= 0.8;
      } else {
        // Durante esquerda/direita/pulo/agachamento, mantém o embalo com queda suave.
        this.smoothRun *= 0.985;
      }

      if (p.left > 0.52) this.lane = -1;
      else if (p.right > 0.52) this.lane = 1;
      else if (p.left < 0.35 && p.right < 0.35) this.lane = 0;

      const jumpActive = p.jump > 0.55;
      if (jumpActive && !this.wasJumpActive && now - this.lastJumpTrigger > 320) {
        this.jumpBufferUntil = now + 180;
        this.lastJumpTrigger = now;
      }
      this.wasJumpActive = jumpActive;

      return {
        run: this.smoothRun,
        lane: this.lane,
        jump: now < this.jumpBufferUntil,
        crouch: p.crouch > 0.55,
        cadence,
        leanDelta: lean - (this.baseline?.lean ?? 0),
        armsUp: jumpActive,
        calibrating: false,
        calibrationProgress: 1,
        tracking: true,
        features,
        probs: { ...p },
        usingAI: true,
      };
    }

    // Fallback heurístico (funciona antes mesmo de treinar a IA).
    if (this.calibrating || !this.baseline) {
      if (!this.calibrating) this.startCalibration(now);
      this.calibSamples.push({ hipY, torsoLen, lean, kneeDelta });

      const enough = this.calibSamples.length >= 18;
      const timedOut = now - this.calibStart > 1800 && this.calibSamples.length >= 5;
      if (enough || timedOut) {
        const avg = (k) =>
          this.calibSamples.reduce((s, item) => s + item[k], 0) / this.calibSamples.length;
        this.baseline = {
          hipY: avg("hipY"),
          torsoLen: avg("torsoLen"),
          lean: avg("lean"),
          kneeDelta: avg("kneeDelta"),
        };
        this.smoothLean = this.baseline.lean;
        this.calibrating = false;
      }

      return {
        run: 0,
        lane: 0,
        jump: false,
        crouch: false,
        cadence: 0,
        leanDelta: 0,
        armsUp: false,
        calibrating: this.calibrating,
        calibrationProgress: Math.min(1, this.calibSamples.length / 18),
        tracking: true,
        features,
        probs: rawProbs ? { ...this.emaProbs } : null,
        usingAI: false,
      };
    }

    const cadence = this._updateCadence(kneeDelta - this.baseline.kneeDelta, now);
    const targetRun = Math.max(0, Math.min(1, (cadence - 0.35) / 2.3));
    this.smoothRun = this.smoothRun * 0.72 + targetRun * 0.28;

    this.smoothLean = this.smoothLean * 0.65 + lean * 0.35;
    const leanDelta = this.smoothLean - this.baseline.lean;
    if (leanDelta > 0.14) this.lane = -1;
    else if (leanDelta < -0.14) this.lane = 1;
    else if (Math.abs(leanDelta) < 0.08) this.lane = 0;

    const wristsVisible = vis(15) > 0.35 && vis(16) > 0.35;
    const armsUp =
      wristsVisible &&
      (pt(11).y - pt(15).y) / torsoLen > 0.18 &&
      (pt(12).y - pt(16).y) / torsoLen > 0.18;

    if (armsUp && !this.wasJumpActive && now - this.lastJumpTrigger > 320) {
      this.jumpBufferUntil = now + 180;
      this.lastJumpTrigger = now;
    }
    this.wasJumpActive = armsUp;

    const hipDrop = (hipY - this.baseline.hipY) / this.baseline.torsoLen;
    return {
      run: this.smoothRun,
      lane: this.lane,
      jump: now < this.jumpBufferUntil,
      crouch: hipDrop > 0.22,
      cadence,
      leanDelta,
      armsUp,
      calibrating: false,
      calibrationProgress: 1,
      tracking: true,
      features,
      probs: rawProbs ? { ...this.emaProbs } : null,
      usingAI: false,
    };
  }

  _updateCadence(relKnee, now) {
    let side = 0;
    if (relKnee < -0.13) side = 1;
    else if (relKnee > 0.13) side = -1;

    if (side !== 0 && side !== this.lastStepSide && now - this.lastStepTime > 150) {
      this.stepTimes.push(now);
      this.lastStepTime = now;
      this.lastStepSide = side;
    }

    this.stepTimes = this.stepTimes.filter((t) => now - t < 1800);

    let rawCadence = 0;
    if (this.stepTimes.length >= 2) {
      const spanSec = Math.max(
        0.25,
        (this.stepTimes[this.stepTimes.length - 1] - this.stepTimes[0]) / 1000
      );
      rawCadence = (this.stepTimes.length - 1) / spanSec;
    } else if (this.stepTimes.length === 1) {
      rawCadence = 0.85;
    }

    const idleMs = now - this.lastStepTime;
    const decay = idleMs <= 650 ? 1 : Math.max(0, 1 - (idleMs - 650) / 850);
    return rawCadence * decay;
  }
}
