# Body Run 3D — protótipo

Jogo de corrida 3D controlado pela webcam, feito com HTML, CSS, JavaScript, Three.js e MediaPipe Pose Landmarker.

## Testar pelo GitHub Pages

1. Crie um repositório no GitHub.
2. Envie todos os arquivos e pastas deste projeto, mantendo a estrutura.
3. Abra **Settings → Pages**.
4. Em **Build and deployment**, selecione **Deploy from a branch**.
5. Selecione a branch `main` e a pasta `/ (root)`, depois salve.
6. Aguarde a publicação e abra o endereço HTTPS gerado.
7. Clique em **Ativar câmera e jogar** e permita o acesso à webcam.

## Testar localmente

A câmera do navegador normalmente exige HTTPS ou `localhost`. Não abra o `index.html` diretamente por `file://`.

Com Python instalado, dentro da pasta do projeto execute:

```bash
python -m http.server 8000
```

Depois acesse `http://localhost:8000`.

## Controles do protótipo

- Pernas alternadas: aceleração.
- Inclinação lateral do tronco em relação ao quadril: troca de faixa.
- Os dois pulsos acima dos ombros: salto.
- Use **Calibrar postura** em pé, olhando para a câmera.

## Observações

- O navegador precisa de internet para carregar Three.js, MediaPipe e o modelo de pose via CDN.
- Para melhor leitura, posicione a webcam de modo que o corpo inteiro fique visível e bem iluminado.
- Este é um protótipo inicial. A detecção de corrida e os gestos precisarão ser ajustados conforme a câmera, distância e iluminação reais.
- Se a inicialização do MediaPipe falhar por incompatibilidade de GPU, o próximo ajuste é trocar `delegate: "GPU"` por `delegate: "CPU"` em `js/poseDetection.js`.
- O vídeo é processado localmente pelo navegador; o projeto não contém envio de vídeo para servidor.
