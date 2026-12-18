# Corrida Corporal — Etapa 1 (Webcam)

Jogo de corrida 3D controlado pelo corpo, feito só com HTML, CSS e JavaScript.
Esta é a **Etapa 1**: página + ativação da webcam.

## Como rodar (Windows 10/11 + Chrome)

A câmera só funciona em `localhost` ou HTTPS, então é preciso um servidor local.
Escolha uma das opções:

**Opção A — Python (se já tiver instalado)**
1. Abra o Prompt de Comando dentro desta pasta.
2. Rode: `python -m http.server 8000`
3. Abra no Chrome: http://localhost:8000

**Opção B — Node.js**
1. Na pasta do projeto: `npx serve .`
2. Abra o endereço mostrado (normalmente http://localhost:3000)

**Opção C — VS Code**
Instale a extensão "Live Server" e clique em "Go Live".

> Observação: o servidor local é só para o desenvolvimento. O jogador final
> poderá usar o jogo publicado em HTTPS, sem instalar nada.

## O que testar nesta etapa

- [ ] Clicar em "Ativar webcam" e aceitar a permissão do Chrome
- [ ] A imagem aparece, com status "Câmera ativa", FPS e resolução
- [ ] "Espelhar imagem" inverte a imagem
- [ ] Trocar resolução com a câmera ligada reinicia a captura
- [ ] "Parar webcam" desliga a câmera (a luz da webcam apaga)
- [ ] Negar a permissão mostra uma mensagem de erro clara

## Estrutura

```
index.html
style.css
js/
  main.js      -> orquestra interface e módulos
  camera.js    -> captura da webcam (reutilizável por outros jogos)
```

Os demais módulos (`poseDetection.js`, `movementController.js`, `game.js`,
`character.js`, `obstacles.js`) entram nas próximas etapas.
