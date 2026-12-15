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
4. Depois de instalado, as atualizações são feitas pelo próprio app (veja abaixo).

## Atualizar o app

- Ao abrir, o app confere sozinho se há versão nova e mostra a faixa **Nova versão disponível** no topo.
- Ou, na aba **Buscar**, cartão **Aplicativo**: **Verificar atualização** → **Baixar e instalar**.
- O app baixa o APK certo para o processador do celular (arm64 ou armv7) direto das *Releases* do GitHub e abre o instalador do Android. Na primeira vez, o Android pede para **permitir instalar apps desta fonte** para o Transpositor; depois de permitir, volte ao app e a instalação continua.
- As músicas e configurações são mantidas.
- No mesmo cartão, **Atualizar motor do YouTube** baixa a versão mais nova do yt-dlp (útil quando a busca ou o download param de funcionar).

O app não está na Play Store porque baixa vídeos do YouTube.

## Como o APK é gerado

A cada envio para a branch `main`, o GitHub Actions (`.github/workflows/apk.yml`) compila o app e publica uma nova versão em *Releases*. Não precisa de Android Studio nem de PC.

## Versão para PC (Windows)

A pasta [`pc/`](pc/) tem a versão para Windows, que inclui a **separação de voz e playback** (Demucs). Baixe o repositório em *Code → Download ZIP*, copie a pasta `pc` para `C:\Transpositor` e siga o [README da pasta](pc/README.md).

## Estrutura

```
app/src/main/java/br/com/transpositor/
  MainActivity.kt   WebView, yt-dlp/FFmpeg, compartilhar, importar arquivo
  Ponte.kt          funções chamadas pela interface (busca, download, tocador)
  Motor.kt          dois tocadores ExoPlayer: tom em tempo real, fades, crossfade, loop A-B
  Biblioteca.kt     músicas salvas no celular (uma pasta por música + info.json)
  Atualizador.kt    verifica, baixa e instala versões novas a partir das Releases do GitHub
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
- O botão de atualização consulta as *Releases* sem senha, então o repositório precisa continuar **público**. Se ficar privado, o botão deixa de encontrar versões novas.
- A chave de assinatura (`app/transpositor.jks`) está no repositório para o APK poder ser atualizado por cima; como o repositório é público, outra pessoa poderia assinar um app com ela. O risco é baixo para uso pessoal, desde que você só instale APKs baixados pelo próprio app ou desta página.

## Uso responsável

Use com conteúdo do seu canal, com licença livre ou para estudo e ensaio. Os termos do YouTube restringem downloads; para execução pública, confira o licenciamento das músicas com a liderança da igreja.
