/**
 * camera.js
 * Responsável apenas pela captura da webcam (getUserMedia).
 * É independente do jogo: futuros jogos (boxe, tênis) reutilizam este módulo.
 */

export class Camera {
  /**
   * @param {HTMLVideoElement} videoEl
   */
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.deviceId = null;
    this.width = 640;
    this.height = 480;
  }

  get ativa() {
    return !!this.stream && this.stream.active;
  }

  /** Lista as câmeras de vídeo disponíveis (os nomes só aparecem após a permissão). */
  async listarDispositivos() {
    const todos = await navigator.mediaDevices.enumerateDevices();
    return todos.filter((d) => d.kind === "videoinput");
  }

  /**
   * Inicia a webcam.
   * @param {{width?:number,height?:number,deviceId?:string|null}} opcoes
   */
  async iniciar({ width = 640, height = 480, deviceId = null } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        "Este navegador não permite acesso à câmera. Abra a página por http://localhost ou HTTPS."
      );
    }

    this.parar();

    const video = {
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: 30, max: 60 },
    };
    if (deviceId) video.deviceId = { exact: deviceId };
    else video.facingMode = "user";

    this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });

    const track = this.stream.getVideoTracks()[0];
    const settings = track.getSettings();
    this.deviceId = settings.deviceId || deviceId;

    this.video.srcObject = this.stream;
    await new Promise((resolve, reject) => {
      this.video.onloadedmetadata = () => resolve();
      this.video.onerror = () => reject(new Error("Falha ao carregar o vídeo da câmera."));
    });
    await this.video.play();

    this.width = this.video.videoWidth;
    this.height = this.video.videoHeight;

    // Se a câmera for desconectada ou ocupada por outro app.
    track.onended = () => {
      this.stream = null;
      if (this.onEncerrada) this.onEncerrada();
    };

    return { width: this.width, height: this.height, label: track.label };
  }

  parar() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
    }
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Traduz erros do navegador para mensagens em português. */
  static traduzirErro(err) {
    switch (err && err.name) {
      case "NotAllowedError":
      case "SecurityError":
        return "Permissão da câmera negada. Clique no ícone de câmera na barra de endereço do Chrome e permita o acesso.";
      case "NotFoundError":
      case "DevicesNotFoundError":
        return "Nenhuma webcam encontrada. Verifique se a câmera USB está conectada.";
      case "NotReadableError":
      case "TrackStartError":
        return "A câmera está em uso por outro programa (Zoom, Teams, etc.). Feche-o e tente novamente.";
      case "OverconstrainedError":
        return "A câmera não suporta a resolução escolhida. Tente 640 × 480.";
      default:
        return (err && err.message) || "Erro desconhecido ao acessar a câmera.";
    }
  }
}
