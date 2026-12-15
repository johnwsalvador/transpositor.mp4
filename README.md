# Transpositor (Android)

App Android para **ensaio** e para **tocar no culto** (abertura, louvor, oração, apelo, ofertas, ceia), funcionando **só no celular**, sem PC e sem internet na hora de tocar.

## Recursos

- **Buscar no YouTube** pelo nome ou colar o link; também recebe links pelo botão *Compartilhar* do app do YouTube.
- **Importar** em MP4 (vídeo até 720p) ou só áudio (arquivo menor). Também importa arquivos do celular (ex.: playback separado no PC).
- **Tom em tempo real**: −12 a +12 semitons sem mudar a velocidade; o tom fica salvo em cada música e mostra a tonalidade nova (G → A).
- **Trecho**: define início e fim que a música vai tocar.
- **Modo Culto**: repertório por momento, entrada e saída suaves, *Parar suave*, *Próxima* com transição (crossfade), **loop A-B** contínuo para oração e apelo, volume geral; a tela fica acesa enquanto toca.
- **Enviar** (WhatsApp, Drive…) ou **salvar em Downloads/Transpositor**.
- Interface futurista (neon, painéis de vidro), fontes embutidas.

## Instalar no celular

1. No celular, abra **github.com/johnwsalvador/transpositor.mp4/releases/latest**.
2. Baixe o APK **celulares-modernos-arm64** (se não instalar, use o **celulares-antigos-armv7**).
3. Abra o arquivo baixado e permita *instalar apps desta fonte* quando o Android pedir.
4. Para atualizar, baixe e instale a versão nova por cima: as músicas continuam.

O app não está na Play Store porque baixa vídeos do YouTube.

## Como o APK é gerado

A cada envio para a branch `main`, o GitHub Actions (`.github/workflows/apk.yml`) compila o app e publica uma nova versão em *Releases*. Não precisa de Android Studio nem de PC.

## Estrutura

```
app/src/main/java/br/com/transpositor/
  MainActivity.kt   WebView, yt-dlp/FFmpeg, compartilhar, importar arquivo
  Ponte.kt          funções chamadas pela interface (busca, download, tocador)
  Motor.kt          dois tocadores ExoPlayer: tom em tempo real, fades, crossfade, loop A-B
  Biblioteca.kt     músicas salvas no celular (uma pasta por música + info.json)
app/src/main/assets/www/
  index.html, app.js, estilo.css, fontes/   interface
  simulador.js      simula o lado nativo para testar a interface no navegador
```

## Dependências

- [youtubedl-android](https://github.com/yausername/youtubedl-android) 0.18.1 (yt-dlp + FFmpeg embutidos; o yt-dlp se atualiza sozinho ao abrir o app)
- AndroidX Media3 ExoPlayer 1.5.1, AndroidX WebKit, AndroidX Core
- Android 8.0 ou superior

## Limitações

- Separar voz e instrumental não roda no celular (exige processamento pesado). Use a versão *playback* do próprio YouTube ou importe o arquivo separado no PC.
- A chave de assinatura (`app/transpositor.jks`) está no repositório para o APK poder ser atualizado por cima; com o repositório público, qualquer pessoa poderia assinar um app com ela. Para mais segurança, deixe o repositório privado.

## Uso responsável

Use com conteúdo do seu canal, com licença livre ou para estudo e ensaio. Os termos do YouTube restringem downloads; para execução pública, confira o licenciamento das músicas com a liderança da igreja.
