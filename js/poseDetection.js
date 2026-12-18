import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

export class PoseController {
  constructor() {
    this.landmarker = null;
    this.baseline = null;
    this.lastStepSide = 0;
    this.lastStepTime = 0;
    this.stepTimes = [];
    this.lane = 0;
    this.lastLaneChange = 0;
    this.jumpUntil = 0;
  }

  async initialize() {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    this.landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55
    });
  }

  detect(video, timestamp) {
    return this.landmarker.detectForVideo(video, timestamp);
  }

  calibrate() {
    this.baseline = null;
    this.stepTimes = [];
    this.lastStepSide = 0;
    this.lane = 0;
  }

  getControls(lm, now) {
    const point = (i) => lm[i];
    const visible = [11,12,23,24,25,26,27,28].every(i => point(i).visibility > .4);
    if (!visible) return { run: 0, lane: this.lane, jump: false };

    const hipY = (point(23).y + point(24).y) / 2;
    const shoulderX = (point(11).x + point(12).x) / 2;
    const hipX = (point(23).x + point(24).x) / 2;
    const lean = shoulderX - hipX;

    const leftLift = hipY - point(27).y;
    const rightLift = hipY - point(28).y;
    const leftKneeLift = hipY - point(25).y;
    const rightKneeLift = hipY - point(26).y;

    if (!this.baseline) {
      this.baseline = { hipY, lean };
      return { run: 0, lane: this.lane, jump: false };
    }

    // A passada é contada quando um pé sobe em relação ao quadril.
    const threshold = 0.085;
    let side = 0;
    if (leftLift > threshold && leftKneeLift > 0.015) side = 1;
    if (rightLift > threshold && rightKneeLift > 0.015) side = -1;

    if (side && side !== this.lastStepSide && now - this.lastStepTime > 170) {
      this.stepTimes.push(now);
      this.stepTimes = this.stepTimes.filter(t => now - t < 1800);
      this.lastStepTime = now;
      this.lastStepSide = side;
    }
    const cadence = this.stepTimes.length > 1
      ? (this.stepTimes.length - 1) / ((this.stepTimes[this.stepTimes.length - 1] - this.stepTimes[0]) / 1000)
      : 0;
    const run = Math.max(0, Math.min(1, (cadence - 0.45) / 2.0));

    // Deslocamento do tronco em relação ao quadril, calibrado na posição neutra.
    const leanDelta = lean - this.baseline.lean;
    if (Math.abs(leanDelta) > 0.055 && now - this.lastLaneChange > 650) {
      // A imagem é espelhada para o jogador; inverter mantém a direção intuitiva.
      this.lane = Math.max(-1, Math.min(1, this.lane + (leanDelta > 0 ? -1 : 1)));
      this.lastLaneChange = now;
    }

    // Salto: ambos os pulsos acima dos ombros.
    const armsUp = point(15).y < point(11).y - 0.035 && point(16).y < point(12).y - 0.035;
    if (armsUp) this.jumpUntil = now + 650;

    return { run, lane: this.lane, jump: now < this.jumpUntil, cadence };
  }
}
