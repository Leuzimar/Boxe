export const GESTURE_CLASSES = ["idle", "run", "left", "right", "jump", "crouch"];

export const GESTURE_LABELS = {
  idle: "Parado",
  run: "Correndo",
  left: "Esquerda",
  right: "Direita",
  jump: "Pular",
  crouch: "Agachar",
};

const KEY_IDS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26]; // 10 pontos -> 20 coordenadas
const CORE_IDS = [11, 12, 23, 24, 25, 26];
const WINDOW_SIZE = 8;
export const FEATURE_SIZE = KEY_IDS.length * 2 + 5 + 4; // 29 features

const MODEL_KEY = "indexeddb://bodyrun-gesture-model-v1";
const META_KEY = "bodyRun3d_gesture_meta_v1";

const clamp = (v, lim = 4) => Math.max(-lim, Math.min(lim, Number.isFinite(v) ? v : 0));

function stdDev(arr) {
  if (arr.length < 2) return 0;
  const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
  const variance = arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export class GestureClassifier {
  constructor() {
    this.samples = []; // [{ label: number, features: number[29] }]
    this.history = [];
    this.model = null;
    this.norm = null; // { mean: number[], std: number[] }
    this.meta = null;
    this.tfReady = false;
  }

  async ensureTF() {
    const tf = window.tf;
    if (!tf) {
      throw new Error("TensorFlow.js não foi carregado. Verifique a tag <script> no index.html.");
    }
    if (!this.tfReady) {
      // CPU evita conflito de contexto WebGL com Three.js + MediaPipe GPU.
      // Para uma MLP de ~1,5 mil parâmetros, a inferência leva menos de 1 ms.
      await tf.setBackend("cpu");
      await tf.ready();
      this.tfReady = true;
    }
    return tf;
  }

  resetHistory() {
    this.history = [];
  }

  extractFeatures(lm) {
    if (!lm) {
      this.resetHistory();
      return null;
    }
    const pt = (i) => lm[i];
    const vis = (i) => pt(i)?.visibility ?? 1;
    if (!CORE_IDS.every((i) => pt(i) && vis(i) > 0.35)) {
      this.resetHistory();
      return null;
    }

    const shoulderX = (pt(11).x + pt(12).x) / 2;
    const shoulderY = (pt(11).y + pt(12).y) / 2;
    const hipX = (pt(23).x + pt(24).x) / 2;
    const hipY = (pt(23).y + pt(24).y) / 2;
    const torsoLen = Math.max(0.08, Math.hypot(shoulderX - hipX, hipY - shoulderY));

    // 20 coordenadas relativas ao quadril e normalizadas pelo tamanho do tronco.
    const features = [];
    for (const id of KEY_IDS) {
      const p = pt(id);
      features.push(clamp((p.x - hipX) / torsoLen));
      features.push(clamp((p.y - hipY) / torsoLen));
    }

    // 5 razões geométricas (estáveis mesmo em distâncias diferentes da câmera).
    const torsoLean = clamp((shoulderX - hipX) / torsoLen);
    const kneeDiffY = clamp((pt(25).y - pt(26).y) / torsoLen);
    const leftWristLift = clamp((pt(11).y - pt(15).y) / torsoLen);
    const rightWristLift = clamp((pt(12).y - pt(16).y) / torsoLen);
    const thighRatio = clamp(((pt(25).y + pt(26).y) / 2 - hipY) / torsoLen);
    features.push(torsoLean, kneeDiffY, leftWristLift, rightWristLift, thighRatio);

    // 4 métricas de energia em janela curta (~8 frames) para separar corrida de parado.
    this.history.push({ kneeDiffY, hipY, leftWristLift, rightWristLift });
    if (this.history.length > WINDOW_SIZE) this.history.shift();

    const kneeDiffStd = clamp(stdDev(this.history.map((h) => h.kneeDiffY)), 2);
    const hipBounceStd = clamp(stdDev(this.history.map((h) => h.hipY)) / torsoLen, 2);
    const leftWristStd = clamp(stdDev(this.history.map((h) => h.leftWristLift)), 2);
    const rightWristStd = clamp(stdDev(this.history.map((h) => h.rightWristLift)), 2);
    features.push(kneeDiffStd, hipBounceStd, leftWristStd, rightWristStd);

    return features;
  }

  addSample(label, features) {
    const idx = GESTURE_CLASSES.indexOf(label);
    if (idx === -1 || !features || features.length !== FEATURE_SIZE) return false;
    this.samples.push({ label: idx, features: [...features] });
    return true;
  }

  getCounts() {
    const counts = Object.fromEntries(GESTURE_CLASSES.map((k) => [k, 0]));
    for (const s of this.samples) counts[GESTURE_CLASSES[s.label]] += 1;
    return counts;
  }

  clearSamples() {
    this.samples = [];
  }

  computeNorm(items) {
    const n = items.length;
    const mean = new Array(FEATURE_SIZE).fill(0);
    const std = new Array(FEATURE_SIZE).fill(0);

    for (const item of items) {
      for (let i = 0; i < FEATURE_SIZE; i++) mean[i] += item.features[i];
    }
    for (let i = 0; i < FEATURE_SIZE; i++) mean[i] /= n;

    for (const item of items) {
      for (let i = 0; i < FEATURE_SIZE; i++) {
        const d = item.features[i] - mean[i];
        std[i] += d * d;
      }
    }
    for (let i = 0; i < FEATURE_SIZE; i++) {
      std[i] = Math.max(1e-4, Math.sqrt(std[i] / n));
    }
    return { mean, std };
  }

  normalize(features) {
    return features.map((v, i) => clamp((v - this.norm.mean[i]) / this.norm.std[i], 6));
  }

  async train(onProgress = () => {}) {
    const tf = await this.ensureTF();
    const counts = this.getCounts();
    const missing = GESTURE_CLASSES.filter((c) => counts[c] < 8);
    if (missing.length > 0) {
      const names = missing.map((m) => GESTURE_LABELS[m]).join(", ");
      throw new Error(`Grave pelo menos 8 amostras em: ${names}.`);
    }

    const shuffled = [...this.samples];
    shuffleInPlace(shuffled); // Evita que validationSplit pegue só a última classe.

    const norm = this.computeNorm(shuffled);
    const xData = shuffled.map((s) =>
      s.features.map((v, i) => clamp((v - norm.mean[i]) / norm.std[i], 6))
    );
    const yLabels = shuffled.map((s) => s.label);

    const model = tf.sequential();
    model.add(tf.layers.dense({ inputShape: [FEATURE_SIZE], units: 32, activation: "relu" }));
    model.add(tf.layers.dropout({ rate: 0.2 }));
    model.add(tf.layers.dense({ units: 16, activation: "relu" }));
    model.add(tf.layers.dense({ units: GESTURE_CLASSES.length, activation: "softmax" }));

    model.compile({
      optimizer: tf.train.adam(0.01),
      loss: "categoricalCrossentropy",
      metrics: ["accuracy"],
    });

    const xs = tf.tensor2d(xData, [xData.length, FEATURE_SIZE]);
    const yIdx = tf.tensor1d(yLabels, "int32");
    const ys = tf.oneHot(yIdx, GESTURE_CLASSES.length);

    const epochs = 35;
    const batchSize = Math.min(32, Math.max(8, Math.floor((xData.length * 0.85) / 4)));
    let lastAcc = 0;
    let lastValAcc = 0;

    try {
      await model.fit(xs, ys, {
        epochs,
        batchSize,
        validationSplit: 0.15,
        shuffle: true,
        callbacks: {
          onEpochEnd: (epoch, logs = {}) => {
            lastAcc = logs.acc ?? logs.accuracy ?? lastAcc;
            lastValAcc = logs.val_acc ?? logs.val_accuracy ?? lastAcc;
            onProgress({
              epoch: epoch + 1,
              epochs,
              acc: lastAcc,
              valAcc: lastValAcc,
              loss: logs.loss ?? 0,
            });
          },
        },
      });
    } finally {
      xs.dispose();
      yIdx.dispose();
      ys.dispose();
    }

    if (this.model) this.model.dispose();
    this.model = model;
    this.norm = norm;
    this.meta = {
      norm,
      counts,
      acc: lastAcc,
      valAcc: lastValAcc,
      trainedAt: new Date().toISOString(),
    };

    try {
      await this.model.save(MODEL_KEY);
      localStorage.setItem(META_KEY, JSON.stringify(this.meta));
    } catch {
      // Se o navegador bloquear armazenamento local, o modelo continua funcionando na sessão.
    }

    return { acc: lastAcc, valAcc: lastValAcc, samples: shuffled.length };
  }

  async loadSaved() {
    try {
      const raw = localStorage.getItem(META_KEY);
      if (!raw) return false;
      const meta = JSON.parse(raw);
      if (!meta?.norm?.mean || meta.norm.mean.length !== FEATURE_SIZE) return false;

      const tf = await this.ensureTF();
      const loaded = await tf.loadLayersModel(MODEL_KEY);
      if (this.model) this.model.dispose();
      this.model = loaded;
      this.norm = meta.norm;
      this.meta = meta;
      return true;
    } catch {
      return false;
    }
  }

  async clearAll() {
    this.samples = [];
    if (this.model) {
      this.model.dispose();
      this.model = null;
    }
    this.norm = null;
    this.meta = null;
    localStorage.removeItem(META_KEY);
    try {
      const tf = await this.ensureTF();
      await tf.io.removeModel(MODEL_KEY);
    } catch {
      // Ignora se ainda não existia modelo salvo.
    }
  }

  exportDataset() {
    return JSON.stringify(
      {
        version: 1,
        featureSize: FEATURE_SIZE,
        classes: GESTURE_CLASSES,
        samples: this.samples.map((s) => ({
          label: GESTURE_CLASSES[s.label],
          features: s.features,
        })),
      },
      null,
      0
    );
  }

  importDataset(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed?.samples)) {
      throw new Error("Arquivo inválido: campo 'samples' não encontrado.");
    }
    let added = 0;
    for (const item of parsed.samples) {
      if (this.addSample(item?.label, item?.features)) added += 1;
    }
    if (added === 0) {
      throw new Error("Nenhuma amostra compatível encontrada nesse JSON.");
    }
    return added;
  }

  isReady() {
    return Boolean(this.model && this.norm && window.tf);
  }

  predict(features) {
    if (!this.isReady() || !features || features.length !== FEATURE_SIZE) return null;
    const tf = window.tf;
    const probs = tf.tidy(() => {
      const input = tf.tensor2d([this.normalize(features)], [1, FEATURE_SIZE]);
      const out = this.model.predict(input);
      return Array.from(out.dataSync());
    });
    return Object.fromEntries(GESTURE_CLASSES.map((name, i) => [name, probs[i] ?? 0]));
  }
}