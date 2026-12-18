import { createRunnerGame } from "./game.js";
import { PoseController } from "./poseDetection.js";

const video = document.querySelector("#webcam");
const canvas = document.querySelector("#poseCanvas");
const ctx = canvas.getContext("2d");
const startBtn = document.querySelector("#startBtn");
const overlay = document.querySelector("#overlay");
const cameraStatus = document.querySelector("#cameraStatus");
const cameraDot = document.querySelector("#cameraDot");
const poseStatus = document.querySelector("#poseStatus");
const placeholder = document.querySelector("#cameraPlaceholder");
const calibrateBtn = document.querySelector("#calibrateBtn");
const pauseBtn = document.querySelector("#pauseBtn");
const message = document.querySelector("#message");

const game = createRunnerGame(document.querySelector("#gameView"));
let pose = null;
let running = false;
let lastFrame = 0;
let lastCommand = { run: 0, lane: 0, jump: false };

function showMessage(text) {
  message.textContent = text;
  message.classList.add("show");
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => message.classList.remove("show"), 1800);
}

function drawPose(landmarks) {
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;
  const links = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]];
  ctx.lineWidth = Math.max(3, w * .006);
  ctx.strokeStyle = "#42f5d7";
  for (const [a,b] of links) {
    const p=landmarks[a], q=landmarks[b];
    if (p.visibility < .35 || q.visibility < .35) continue;
    ctx.beginPath(); ctx.moveTo(p.x*w,p.y*h); ctx.lineTo(q.x*w,q.y*h); ctx.stroke();
  }
  ctx.fillStyle="#ffdf70";
  for (const i of [11,12,13,14,15,16,23,24,25,26,27,28]) {
    const p=landmarks[i]; if(p.visibility < .35) continue;
    ctx.beginPath(); ctx.arc(p.x*w,p.y*h,Math.max(3,w*.008),0,Math.PI*2); ctx.fill();
  }
}

function resizeCanvas() {
  if (!video.videoWidth) return;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
}
window.addEventListener("resize", resizeCanvas);

async function enableCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Seu navegador não liberou a câmera. Abra o GitHub Pages por HTTPS ou use localhost.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }
  });
  video.srcObject = stream;
  await video.play();
  resizeCanvas();
  placeholder.classList.add("hide");
  cameraStatus.textContent = "Câmera conectada";
  cameraDot.classList.add("on");
}

async function frame(now) {
  if (!running) return;
  if (video.readyState >= 2 && pose && now - lastFrame > 28) {
    lastFrame = now;
    const result = pose.detect(video, now);
    const landmarks = result?.landmarks?.[0] || null;
    drawPose(landmarks);
    if (landmarks) {
      poseStatus.textContent = "Corpo detectado";
      const command = pose.getControls(landmarks, now);
      lastCommand = command;
      game.setControls(command);
    } else {
      poseStatus.textContent = "Procurando corpo inteiro…";
      game.setControls({ run: 0, lane: 0, jump: false });
    }
  }
  game.update(Math.min((now - frame.previous) / 1000 || 0, .05));
  frame.previous = now;
  requestAnimationFrame(frame);
}

startBtn.addEventListener("click", async () => {
  startBtn.disabled = true;
  startBtn.textContent = "INICIANDO…";
  try {
    await enableCamera();
    pose = new PoseController();
    await pose.initialize();
    running = true;
    overlay.classList.add("hidden");
    calibrateBtn.disabled = false;
    pauseBtn.disabled = false;
    game.start();
    showMessage("Fique em posição neutra para calibrar");
    pose.calibrate();
    requestAnimationFrame(frame);
  } catch (err) {
    alert("Não foi possível iniciar: " + err.message);
    startBtn.disabled = false;
    startBtn.textContent = "TENTAR NOVAMENTE";
  }
});

calibrateBtn.addEventListener("click", () => {
  if (!pose) return;
  pose.calibrate();
  showMessage("Calibração reiniciada. Fique em pé, olhando para a câmera.");
});

pauseBtn.addEventListener("click", () => {
  const paused = game.togglePause();
  pauseBtn.textContent = paused ? "Continuar" : "Pausar";
  showMessage(paused ? "Jogo pausado" : "Vamos correr!");
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && running) game.pause();
});
