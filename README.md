# Altar FX (Android)

App Android para **ensaio** e para **tocar no culto** (abertura, louvor, oração, apelo, ofertas, ceia), funcionando **só no celular**, sem PC e sem internet na hora de tocar.

## Recursos

- **Buscar no YouTube** pelo nome ou colar o link; também recebe links pelo botão *Compartilhar* do app do YouTube.
- **Sugestões enquanto digita**: o campo de busca mostra as mesmas sugestões de pesquisa do YouTube (toque para buscar, ↖ para completar) e o teclado volta a corrigir e sugerir palavras.
- **Ouvir antes de importar**: cada resultado da busca tem **▶ Ouvir**, que toca um trecho direto da internet (começa depois da introdução) e **⏩ +30s** para avançar, sem baixar nada.
- **Importar** em MP4 (vídeo até 720p) ou só áudio (arquivo menor). Também importa arquivos do celular (ex.: playback separado no PC).
- **Tom em tempo real**: −12 a +12 semitons sem mudar a velocidade; o tom fica salvo em cada música e mostra a tonalidade nova (G → A).
- **Trecho**: define início e fim que a música vai tocar.
- **Excluir música**: o botão 🗑 ao lado de cada música na **Biblioteca** (aba Ensaio) apaga o arquivo do app, depois de confirmar.
- **Modo Culto**: repertório por momento (inclui **Playback**: títulos com *playback*, *instrumental* ou *karaokê* já entram marcados), entrada e saída suaves, *Parar suave*, *Próxima* com transição (crossfade), **loop A-B** contínuo para oração e apelo, volume geral; a tela fica acesa enquanto toca.
- **Limpar repertório do culto**: o botão 🧹 no fim da lista do **Culto** tira todas as músicas de lá e desmarca os momentos, depois de confirmar; elas continuam na **Biblioteca** e voltam ao Culto quando um momento é marcado no Ensaio. **↩ Desfazer limpeza** traz a lista anterior de volta.
- **Cifras** (nova aba, no mesmo visual futurista), dividida em três partes:
  - **Repertório**: busca por nome, artista, trecho da letra ou dos acordes; filtro por artista; leitor com **transpor**, zoom (A− A+), tom original → tom atual e **desenho dos acordes** (violão, viola em Cebolão Mi/Ré e Rio Abaixo, teclado).
  - **Listas**: monta a lista do culto, **salva repertórios** com nome, abre, renomeia, duplica, copia como texto (para WhatsApp) e exclui; cada música guarda o tom em que foi transposta; **Abrir em sequência** navega ◀ ▶ pela lista. As listas do app de repertório antigo são trazidas automaticamente.
  - **Afinador**: violão e viola (Cebolão em Mi, Cebolão em Ré, Rio Abaixo), com ponteiro e Lá de referência ajustável.
- **Tocar junto com a cifra**: a barra do tocador fica embaixo da cifra; mudar o tom (− +) muda o áudio **e** os acordes juntos; **Rolar** acompanha a música; **Vincular** liga a cifra aberta à música que está tocando; **Tocar esta** toca a música da cifra aberta (e, se ela ainda não estiver na biblioteca, baixa o vídeo indicado na própria cifra).
- **Enviar** (WhatsApp, Drive…) ou **salvar em Downloads/Altar FX**.
- Interface futurista (neon, painéis de vidro), fontes embutidas.

## Instalar no celular

1. No celular, abra **github.com/johnwsalvador/transpositor.mp4/releases/latest**.
2. Baixe o APK **celulares-modernos-arm64** (se não instalar, use o **celulares-antigos-armv7**).
3. Abra o arquivo baixado e permita *instalar apps desta fonte* quando o Android pedir.
4. Depois de instalado, as atualizações são feitas pelo próprio app (veja abaixo).

## Configurações (⚙)

O botão **⚙** no topo abre as **Configurações**. Em **Aparência** você escolhe a cor do aplicativo (Neon, Brasa, Ouro, Esmeralda, Céu, Realeza, Rubi, Gelo) ou monta a sua com três cores (principal, destaque e detalhe). A escolha fica guardada no celular.

## Rolagem da letra e da cifra

A letra (aba **Cantar**) e a cifra (tocador da aba **Cifras**) **não sobem sozinhas**: começam em **⏸ Parada**, para você rolar com o dedo. Com **−** e **+** escolhe a velocidade (1 a 10), e no fim da escala fica **♪ Com a música**, que acompanha o andamento da faixa. Tocar no nome liga/desliga. Cada tela guarda a sua escolha.

## Cantar (karaokê)

Aba **🎤 Cantar**, para treinar de verdade:

1. Escolha a música (de preferência a versão *playback*) e o tom (− +). Use **fone de ouvido**.
2. A **letra** da cifra ligada à música aparece na tela e rola junto (opção **Com acordes** mostra os acordes no tom escolhido).
3. Toque em **● GRAVAR**: contagem 3-2-1, o playback começa e o microfone grava a sua voz.
4. Enquanto canta: a **nota** que você está cantando, o **ponteiro de afinação** (ciano = afinado, amarelo = quase, rosa = fora) e o **desenho da sua voz** sobre as notas do tom.
5. No fim: **nota geral** com estrelas e os detalhes — **Afinação** (quantos cents fora da nota, em média), **Firmeza** das notas longas, **No tom** (notas dentro do tom da música; precisa do tom original informado no Ensaio) e **Voz presente** — com dicas do que melhorar (ex.: "você tende a cantar acima da nota").
6. **Atraso do celular**: a voz é adiantada automaticamente pelo atraso do fone/microfone (estimado por tipo de saída: Bluetooth, fio ou alto-falante). Para ficar exato, toque em **🎯 Calibrar**: o app toca 12 cliques e você diz "TÁ" junto; o atraso medido fica guardado para aquele tipo de fone.
7. **▶ Ouvir** monta um único áudio com a **voz tratada + playback** (no tom em que você cantou) e toca. **Efeito na voz**: *Natural*, *Estúdio* (limpeza dos graves, brilho, compressão e reverb leve) ou *Igreja* (reverb de templo). **Ajuste fino da sincronia** e **volume da voz** para acertar.
8. **💾 Salvar** guarda em **Minhas gravações** (no celular); **↗ Enviar** manda o mesmo áudio tratado (WAV) pelo WhatsApp etc.

### Dueto (dois celulares)

1. Na aba **Cantar**, escolha a música e toque em **🤝 Dueto → Convidar**. Escolha a parte do convidado (livre, 1ª voz, 2ª voz, terça acima/abaixo) e envie pelo WhatsApp.
2. O convidado abre o link no navegador do celular dele (página `https://johnwsalvador.github.io/transpositor.mp4/dueto/`, sem instalar nada), permite o microfone e vê a letra.
3. Os dois no mesmo lugar: a música toca **só no celular principal, no alto-falante** (sem fone). Você toca em **● GRAVAR**; no 3-2-1 o convidado toca em **Começar**. Não precisa ser exato.
4. No fim o convidado toca em **Enviar minha voz** e manda pelo WhatsApp. No celular principal: toque no áudio recebido → **Compartilhar → Altar FX** (ou **📥 Adicionar voz do convidado**).
5. O Altar FX acha sozinho onde a voz dele começa (compara o som da música que vazou no microfone dele com o arquivo da música), junta com a sua voz e o playback. Em **Vozes do dueto** dá para mudar o volume, silenciar ou ajustar o tempo de cada voz. Salvar e Enviar funcionam com o dueto completo.

A página do convidado fica no ramo `gh-pages` deste repositório (GitHub Pages precisa estar ligado em *Settings → Pages → Branch: gh-pages*).

A avaliação de **tempo/ritmo automática** precisa da melodia de referência da música (próximo passo, gerada no PC a partir da voz separada); por enquanto o tempo é conferido ouvindo a gravação com o playback.

## Cifras no celular

O repertório de cifras fica guardado neste repositório em `dados/cifras.pacote`, **protegido por senha** (AES-256 + PBKDF2). Sem a senha o arquivo não abre.

1. No Altar FX, aba **Cifras** → **☁ Baixar cifras**.
2. O app baixa o pacote do GitHub, pede a **senha** e importa tudo para o celular.
3. Depois disso as cifras funcionam **sem internet**. Para pegar uma versão nova do repertório, toque em **☁ Atualizar cifras**.

Também dá para importar um `cifras.pacote` que esteja no celular (**📁 Arquivo do celular**).

### Importar uma cifra pelo link

Na aba **Cifras → Repertório**, toque em **＋ Importar cifra pelo link**. Se você já copiou o link da cifra no site, o app cola e lê sozinho; senão, copie o link e toque em **📋 COLAR LINK** (colar no campo também já faz a leitura). O app preenche nome, artista, tom e a cifra; confira e toque em **💾 Salvar**. Também dá para, no Chrome, tocar em **Compartilhar → Altar FX** na página da cifra. Se o site não deixar ler a página, use **Prefiro colar o texto da cifra**.

As cifras importadas ficam em **⭐ Minhas cifras importadas**, entram na busca (inclusive por trecho da letra), no transpor, nos acordes e nas listas, e **não somem** quando o pacote do GitHub é atualizado. Dá para excluir uma importada pelo botão 🗑 no leitor.

**Para atualizar o repertório no GitHub:** gere o pacote novo no app de repertório do PC (*Gerar pacote para o celular*) com a mesma senha e substitua o arquivo `dados/cifras.pacote` (enviar este arquivo não gera APK novo).

### Tocar junto

- No **Ensaio**, abra uma música e toque em **🎼 Tocar com a cifra**. O app acha a cifra pelo título e pelo canal do vídeo; se não achar, abra a cifra certa na aba Cifras e toque em **🔗 Vincular**.
- Se a gravação estiver num tom diferente da cifra, acerte com o **Transpor ▲▼ da própria cifra** e toque em **🔗 Vincular**: a diferença fica guardada e, daí em diante, o − + da barra move áudio e cifra juntos.
- No **Culto**, o botão **🎼 Ver a cifra desta música** abre a cifra da música que está tocando.

## Atualizar o app

- Ao abrir, o app confere sozinho se há versão nova e mostra a faixa **Nova versão disponível** no topo.
- Ou, na aba **Buscar**, cartão **Aplicativo**: **Verificar atualização** → **Baixar e instalar**.
- O app baixa o APK certo para o processador do celular (arm64 ou armv7) direto das *Releases* do GitHub e abre o instalador do Android. Na primeira vez, o Android pede para **permitir instalar apps desta fonte** para o Altar FX; depois de permitir, volte ao app e a instalação continua.
- As músicas e configurações são mantidas.
- No mesmo cartão, **Atualizar motor do YouTube** baixa a versão mais nova do yt-dlp (útil quando a busca ou o download param de funcionar).

O app não está na Play Store porque baixa vídeos do YouTube.

## Como o APK é gerado

A cada envio para a branch `main`, o GitHub Actions (`.github/workflows/apk.yml`) compila o app e publica uma nova versão em *Releases*. Não precisa de Android Studio nem de PC.

## Assinatura e segurança

A chave de assinatura **não fica no repositório**. O GitHub Actions assina o APK com dois segredos, cadastrados em *Settings → Secrets and variables → Actions*:

| Segredo | Conteúdo |
|---|---|
| `ALTARFX_CHAVES` | chaves de assinatura e a linhagem que liga a chave antiga à nova, em base64 |
| `ALTARFX_SENHA` | senha da chave nova |

- Sem os dois segredos, nenhuma versão é publicada (o Actions mostra um aviso).
- Guarde uma cópia dos dois fora do GitHub. Sem eles não dá para atualizar o app por cima.
- A chave usada até a versão 1.0.16 esteve pública e foi **substituída**. No Android 9 ou superior, a atualização troca para a chave nova sem desinstalar o app, e depois disso a antiga não é mais aceita.
- A ligação entre as duas chaves fica em `.github/assinatura/linhagem.bin`. É um arquivo público, sem chave nem senha dentro. A chave antiga precisa manter as autorizações *installed data* e *permission*; sem elas o Android recusa a atualização (foi o que aconteceu na 1.0.18).
- Certificado novo (SHA-256): `49603ef6284e3611254bf07e5beb0b7ebfdcb03e90ac959aca05947b51ba99a1`

## Versão para PC (Windows)

A pasta [`pc/`](pc/) tem a versão para Windows, que inclui a **separação de voz e playback** (Demucs). Baixe o repositório em *Code → Download ZIP*, copie a pasta `pc` para `C:\AltarFX` e siga o [README da pasta](pc/README.md).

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
  repertorio.js     aba Cifras: pacote protegido, busca, leitor, listas salvas, acordes e afinador
  acordes.js        motor de acordes (posições no violão e na viola)
  cifras.js         barra do tocador na aba Cifras e a ligação música ↔ cifra
  cantar.js         aba Cantar: gravação, detecção de notas, nota final, ouvir e salvar gravações
  simulador.js      simula o lado nativo para testar a interface no navegador
```

## Dependências

- [youtubedl-android](https://github.com/yausername/youtubedl-android) 0.18.1 (yt-dlp + FFmpeg embutidos; o yt-dlp se atualiza sozinho ao abrir o app)
- AndroidX Media3 ExoPlayer 1.5.1, AndroidX WebKit, AndroidX Core
- Android 8.0 ou superior

## Versões guardadas

- **1.0.5 sem cifras**: ramo `versao-1.0.5-sem-cifras` e versão *v1.0.5* nas Releases (APKs prontos).
- **1.0.6** (cifras no visual antigo, embutidas): versão *v1.0.6* nas Releases.

## Limitações

- Separar voz e instrumental não roda no celular (exige processamento pesado). Use a versão *playback* do próprio YouTube ou importe o arquivo separado no PC.
- O botão de atualização consulta as *Releases* sem senha, então o repositório precisa continuar **público**. Se ficar privado, o botão deixa de encontrar versões novas.
- **Celulares com Android 8**: o sistema não aceita troca de chave, então eles continuam na chave antiga, que esteve pública. Nesses aparelhos, instale somente pelo app ou por esta página.

## Uso responsável

Use com conteúdo do seu canal, com licença livre ou para estudo e ensaio. Os termos do YouTube restringem downloads; para execução pública, confira o licenciamento das músicas com a liderança da igreja.
