# Altar FX

Aplicativo para **ensaio** e para **tocar no culto** (abertura, louvor, oração, apelo, ofertas, ceia): importa um vídeo do YouTube em **MP4** a partir do link, **muda o tom** (semitons, sem alterar a velocidade), **recorta trechos** e **separa voz e playback**. Roda no PC com Windows e é usado pelo navegador do próprio PC ou do **celular Android** na mesma rede Wi-Fi.

## Recursos

- **Procurar no YouTube**: digite o nome da música ou do artista e escolha entre os resultados (sem precisar de chave de API).
- **Sugestões enquanto digita**: o campo de busca mostra as sugestões de pesquisa do YouTube.
- **Ouvir antes de importar**: **▶ Ouvir** em cada resultado toca um trecho sem baixar; **⏩ +30s** avança.
- **Importar por link**: ou cole o link direto do YouTube; o vídeo é salvo em MP4 (até 1080p) na biblioteca.
- **Transposição**: de −12 a +12 semitons, com preservação de formantes (a voz não fica "voz de esquilo" ao subir nem "robótica" ao descer). Mostra a tonalidade nova quando você informa o tom original (ex.: G → A).
- **Recorte**: início e fim por digitação (`1:25`) ou pelos botões "Marcar início/fim aqui" durante a reprodução; botão para ouvir só o trecho antes de gerar.
- **Separação** (Demucs `htdemucs`): exporta só a voz, só o playback (sem voz) ou os dois de uma vez, já no tom escolhido.
- **Exportação**: MP4 (vídeo original recortado + áudio processado) ou MP3 192 kbps.
- **Modo Culto**: veja a seção abaixo.
- **Biblioteca**: todas as músicas e versões geradas ficam salvas para ouvir, baixar ou apagar.

## Modo Culto

Músicas cujo título tem *playback*, *instrumental* ou *karaokê* já entram marcadas como **Playback**; no Culto, o filtro **Playback** mostra só elas.


Aba **✝ Culto**, pensada para operar a música durante o culto sem cortes secos:

- **Repertório por momento**: no modo Ensaio, abra a música e marque em *Uso no culto* os momentos (Abertura, Louvor, Adoração, Oração, Palavra, Apelo, Ofertas, Ceia, Encerramento, **Playback**) e qual arquivo tocar (original ou uma versão gerada, por exemplo o playback em outro tom). No Culto, filtre por momento.
- **Entrada e saída suaves**: tocar entra com fade-in; **Parar suave** abaixa o volume aos poucos (2, 4 ou 8 s).
- **Próxima com transição**: a música atual sai enquanto a próxima entra (crossfade), sem silêncio no meio.
- **Fundo contínuo (loop A-B)**: marque A e B num trecho instrumental e ligue o loop; ele repete sem parar enquanto o pastor ora ou faz o apelo, com emenda suavizada. Para sair, use *Parar suave*.
- **Volume** geral, barra de posição, visualizador de áudio e controles na tela de bloqueio do celular. A tela é mantida ligada enquanto toca (no PC; no celular depende do navegador permitir).
- Não avança sozinho para a próxima música: quem decide o momento é o operador.

### Montagem no dia do culto

- **Mais seguro**: notebook com o Altar FX ligado na mesa de som (P2 ou interface) e operado nele mesmo.
- **Celular como controle**: o celular abre o endereço do notebook. Sem Wi-Fi na igreja, ligue o roteador do celular (hotspot), conecte o notebook nele e use o IP mostrado no `iniciar.bat`.
- O áudio sai do aparelho onde a página está aberta: se a página estiver no celular, o celular é que precisa estar ligado ao som.
- Teste o repertório antes do culto, com o volume da mesa baixo.

## Visual

Interface futurista: tema escuro com neon ciano e magenta, painéis de vidro com cantos de HUD, grade animada ao fundo, controle de tom em formato de anel giratório e visualizador de áudio em barras que reage à música. Fontes Orbitron e Rajdhani (carregadas da internet; sem conexão, usa as fontes do sistema). Animações respeitam a opção "reduzir movimento" do sistema.

## Instalação (Windows)

Pré-requisito: [Python 3.12](https://www.python.org/downloads/) (marque *Add python.exe to PATH* na instalação).

1. Baixe ou clone esta pasta para um caminho curto, de preferência **`C:\AltarFX`**.
2. Dê dois cliques em **`instalar.bat`**. Ele instala o FFmpeg completo (via `winget`, já com o *rubberband* para transposição de alta qualidade), cria o ambiente Python e pergunta se você quer a separação de voz (~1 GB a mais).
3. Dê dois cliques em **`iniciar.bat`**. O navegador abre em `http://localhost:8765`.

Na primeira execução o Windows pede permissão no Firewall: marque **Redes privadas** para o celular conseguir acessar.

## Uso no Android

1. O celular precisa estar no **mesmo Wi-Fi** do PC, e o PC ligado com o `iniciar.bat` aberto.
2. A janela do `iniciar.bat` mostra o endereço, por exemplo `http://192.168.0.15:8765`. Abra no Chrome do celular.
3. No menu do Chrome, use **Adicionar à tela inicial** para ter o ícone como um app.

Os arquivos gerados podem ser baixados no celular pelo botão **⬇ Baixar** de cada versão.

## Tempo de processamento (referência)

- Mudar o tom / recortar: segundos.
- Separar voz e playback: em CPU comum, mais ou menos o tempo da música (uma música de 4 min leva alguns minutos). A separação de um trecho é guardada, então gerar outro tom do mesmo trecho é rápido.

## Estrutura

```
app/processamento.py   download (yt-dlp), recorte, separação (Demucs) e transposição (FFmpeg rubberband)
app/server.py          API FastAPI, fila de tarefas e biblioteca
web/                   interface (index.html + estilo-futurista.css), funciona no PC e no celular
iniciar.py             sobe o servidor na porta 8765 e mostra os endereços
biblioteca/            músicas importadas e versões geradas (não vai para o Git)
```

## Dependências

- Python 3.12, FastAPI, Uvicorn, yt-dlp
- FFmpeg (build completa da Gyan, com librubberband; sem ela o app usa um modo alternativo de menor qualidade)
- Opcional: Demucs 4.0.1 + PyTorch/torchaudio < 2.9 (separação de voz)

## Problemas comuns

- **Download falha de repente**: o YouTube muda com frequência; o `iniciar.bat` já atualiza o yt-dlp a cada abertura. Se persistir, rode `pip install -U yt-dlp` dentro do `.venv`.
- **Celular não abre o endereço**: confira se está no mesmo Wi-Fi e se o Firewall do Windows liberou o Python em redes privadas.
- **"Separação de voz desativada"**: rode o `instalar.bat` de novo e responda **S**. Não use `pip install demucs` solto no prompt: isso instala no Python global, e o Altar FX usa o ambiente próprio dele (`.venv`).
- **Erro `No such file or directory ... torch\include\...` / "Long Path support"**: o Windows está limitando caminhos a 260 caracteres. O `instalar.bat` chama o `ativar-caminhos-longos.bat`, que libera isso (pede permissão de administrador uma vez). Mantenha a pasta do Altar FX num caminho curto (`C:\AltarFX`).

## Uso responsável

Use com vídeos do seu canal, conteúdo com licença livre ou para estudo e ensaio. Os termos do YouTube restringem downloads e músicas protegidas não devem ser republicadas. Para execução pública, confira com a liderança da igreja a situação de licenciamento das músicas.
