/**
 * main.js
 * Ponto de entrada. Na Etapa 1 conecta a interface à webcam.
 * Nas próximas etapas, será o orquestrador entre camera, pose, controles e jogo.
 */
import { Camera } from "./camera.js";

const $ = (id) => document.getElementById(id);

const ui = {
  video: $("webcam"),
  wrap: $("videoWrap"),
  placeholder: $("placeholder"),
  btnAtivar: $("btnAtivar"),
  btnParar: $("btnParar"),
  selDispositivo: $("selDispositivo"),
  selResolucao: $("selResolucao"),
  chkEspelho: $("chkEspelho"),
  chipStatus: $("chipStatus"),
  chipFps: $("chipFps"),
  chipRes: $("chipRes"),
  log: $("log"),
};

const camera = new Camera(ui.video);

/* ---------- utilidades de interface ---------- */

function log(msg, tipo = "") {
  const li = document.createElement("li");
  if (tipo) li.className = tipo;
  const hora = new Date().toLocaleTimeString("pt-BR");
  li.textContent = `[${hora}] ${msg}`;
  ui.log.appendChild(li);
  ui.log.scrollTop = ui.log.scrollHeight;
}

function setStatus(estado, texto) {
  const classe = estado === "on" ? "on" : estado === "err" ? "err" : "off";
  ui.chipStatus.innerHTML = `<i class="dot ${classe}"></i> ${texto}`;
}

function setBotoes(ativa) {
  ui.btnAtivar.disabled = ativa;
  ui.btnParar.disabled = !ativa;
}

function mostrarPlaceholder(titulo, detalhe, erro = false) {
  ui.placeholder.classList.remove("hidden");
  ui.placeholder.classList.toggle("error", erro);
  ui.placeholder.innerHTML = `<p>${titulo}</p><small>${detalhe}</small>`;
}

function aplicarEspelho() {
  ui.wrap.classList.toggle("mirror", ui.chkEspelho.checked);
}

/* ---------- contador de FPS do vídeo ---------- */

let fpsLoopId = null;
function iniciarContadorFps() {
  let quadros = 0;
  let ultimo = performance.now();

  const contar = (agora) => {
    quadros++;
    if (agora - ultimo >= 1000) {
      ui.chipFps.textContent = `${Math.round((quadros * 1000) / (agora - ultimo))} FPS`;
      quadros = 0;
      ultimo = agora;
    }
    fpsLoopId = requestAnimationFrame(contar);
  };
  fpsLoopId = requestAnimationFrame(contar);
}
function pararContadorFps() {
  if (fpsLoopId) cancelAnimationFrame(fpsLoopId);
  fpsLoopId = null;
  ui.chipFps.textContent = "-- FPS";
}

/* ---------- dispositivos ---------- */

async function preencherDispositivos() {
  try {
    const cams = await camera.listarDispositivos();
    ui.selDispositivo.innerHTML = "";
    if (!cams.length) {
      ui.selDispositivo.innerHTML = "<option>Nenhuma câmera encontrada</option>";
      ui.selDispositivo.disabled = true;
      return;
    }
    cams.forEach((c, i) => {
      const opt = document.createElement("option");
      opt.value = c.deviceId;
      opt.textContent = c.label || `Câmera ${i + 1}`;
      if (c.deviceId === camera.deviceId) opt.selected = true;
      ui.selDispositivo.appendChild(opt);
    });
    ui.selDispositivo.disabled = cams.length < 2;
  } catch (e) {
    log("Não foi possível listar as câmeras.", "warn");
  }
}

/* ---------- ações ---------- */

async function ativarCamera() {
  const [w, h] = ui.selResolucao.value.split("x").map(Number);
  ui.btnAtivar.disabled = true;
  setStatus("off", "Iniciando…");
  log("Solicitando acesso à webcam…");

  try {
    const deviceId =
      !ui.selDispositivo.disabled && ui.selDispositivo.value ? ui.selDispositivo.value : null;
    const info = await camera.iniciar({ width: w, height: h, deviceId });

    ui.placeholder.classList.add("hidden");
    ui.chipRes.textContent = `${info.width}×${info.height}`;
    setStatus("on", "Câmera ativa");
    setBotoes(true);
    iniciarContadorFps();
    aplicarEspelho();
    await preencherDispositivos(); // agora os nomes das câmeras estão disponíveis
    log(`Webcam ativa: ${info.label || "câmera"} (${info.width}×${info.height})`, "ok");
  } catch (err) {
    const msg = Camera.traduzirErro(err);
    log(msg, "err");
    setStatus("err", "Erro");
    mostrarPlaceholder("Não foi possível ativar a câmera", msg, true);
    setBotoes(false);
  }
}

function pararCamera() {
  camera.parar();
  pararContadorFps();
  setBotoes(false);
  setStatus("off", "Desligada");
  ui.chipRes.textContent = "----×----";
  mostrarPlaceholder("Câmera desligada", "Clique em “Ativar webcam” para começar.");
  log("Webcam desligada.");
}

camera.onEncerrada = () => {
  pararContadorFps();
  setBotoes(false);
  setStatus("err", "Desconectada");
  mostrarPlaceholder("A câmera foi desconectada", "Reconecte a webcam e ative novamente.", true);
  log("A webcam foi desconectada ou ocupada por outro programa.", "err");
};

/* ---------- eventos ---------- */

ui.btnAtivar.addEventListener("click", ativarCamera);
ui.btnParar.addEventListener("click", pararCamera);
ui.chkEspelho.addEventListener("change", aplicarEspelho);

// Trocar câmera ou resolução com a webcam ligada reinicia a captura.
ui.selDispositivo.addEventListener("change", () => camera.ativa && ativarCamera());
ui.selResolucao.addEventListener("change", () => camera.ativa && ativarCamera());

navigator.mediaDevices?.addEventListener?.("devicechange", preencherDispositivos);

/* ---------- inicialização ---------- */

aplicarEspelho();
if (!window.isSecureContext) {
  log("Contexto não seguro: abra por http://localhost ou HTTPS para usar a câmera.", "warn");
}
log("Pronto. Clique em “Ativar webcam”.");
