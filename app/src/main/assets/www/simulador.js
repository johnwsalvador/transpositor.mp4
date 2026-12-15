// Simulador do lado nativo, usado só para testar a interface num navegador de computador.
// Dentro do app Android, window.Nativo já existe e este arquivo não faz nada.
if (!window.Nativo) (function () {
  const bib = [
    { id: "a1", titulo: "Dízimos e Ofertas - Adhemar de Campos (Ao Vivo)", canal: "Adhemar de Campos", duracao: 245, momentos: ["Apelo", "Oração"], semitons: -2, tomOriginal: "G", capa: "", video: true, tamanhoMb: 18.4, inicio: 0, fim: 0, arquivo: "midia.m4a" },
    { id: "a2", titulo: "Celebração de Abertura (exemplo)", canal: "Banda Exemplo", duracao: 212, momentos: ["Abertura"], semitons: 0, tomOriginal: "", capa: "", video: false, tamanhoMb: 3.2, inicio: 0, fim: 0 },
  ];
  const est = { id: "", pos: 0, inicio: 0, fim: 0, tocando: false, loopA: -1, loopB: -1, loop: false, volume: 1 };
  let ultimo = Date.now();
  setInterval(() => {
    const agora = Date.now();
    if (est.tocando) {
      est.pos += agora - ultimo;
      if (est.loop && est.pos >= est.loopB) est.pos = est.loopA;
      if (est.pos >= est.fim) { est.pos = est.fim; est.tocando = false; }
    }
    ultimo = agora;
  }, 50);
  const enviar = (e, d) => setTimeout(() => window.aoNativo(e, d), 400);
  window.Nativo = {
    pronto: () => true, versao: () => "simulador", linkCompartilhado: () => "",
    biblioteca: () => JSON.stringify(bib),
    atualizarInfo: (id, j) => { const m = bib.find(x => x.id === id); Object.assign(m, JSON.parse(j)); return JSON.stringify(m); },
    apagar: id => bib.splice(bib.findIndex(x => x.id === id), 1),
    compartilhar: () => {}, salvarEmDownloads: () => "Salvo em Downloads/Altar FX", importarArquivo: () => {},
    procurar: termo => { const t = "s" + Date.now(); enviar("resultados", { tarefa: t, itens: [1, 2, 3].map(i => ({ id: "v" + i, titulo: `${termo} – resultado ${i}`, canal: "Canal " + i, duracao: 200 + i * 31, capa: "icone.svg", url: "https://youtu.be/v" + i })) }); return t; },
    baixar: () => { const t = "d" + Date.now(); enviar("progresso", { tarefa: t, progresso: 45 }); return t; },
    buscarPagina: url => { const t = "p" + Date.now(); enviar("pagina", { tarefa: t, ok: true, url, html: "<html><head><meta charset=\"utf-8\"><meta property=\"og:title\" content=\"Teu Santo Nome - Gabriela Rocha - Cifra Club\"><title>TEU SANTO NOME - Gabriela Rocha (Cifra) | Cifra Club</title></head><body>\n<div class=\"cifra\"><h1 class=\"t1\">Teu Santo Nome</h1><h2 class=\"t3\"><a href=\"/gabriela-rocha/\">Gabriela Rocha</a></h2>\n<span id=\"cifra_tom\">tom: <a href=\"#\">G</a></span>\n<div class=\"cifra_cnt\"><pre>[Intro] <b>G</b>  <b>D/F#</b>  <b>Em7</b>  <b>C9</b>\n\n[Primeira Parte]\n\n<b>G</b>                 <b>D/F#</b>\n  Teu santo nome \u00e9 tudo pra mim\n<b>Em7</b>              <b>C9</b>\n  Teu amor me alcan\u00e7ou\n\n[Refr\u00e3o]\n\n     <b>G</b>      <b>D</b>\nSanto, santo\n</pre></div></div></body></html>" }); return t; },
    ouvirPrevia: (url, ini) => { const t = "pv" + Date.now(); window._pv = { id: url, pos: ini * 1000, dur: 240000, tocando: true, t0: Date.now() }; enviar("previa", { tarefa: t, ok: true, url }); return t; },
    pararPrevia: () => { window._pv = null; },
    pularPrevia: s => { if (window._pv) window._pv.pos += s * 1000; },
    estadoPrevia: () => { const p = window._pv; if (!p) return "{}"; const pos = p.pos + (Date.now() - p.t0); return JSON.stringify({ id: p.id, pos: Math.min(pos, p.dur), dur: p.dur, tocando: pos < p.dur, carregando: false, terminou: pos >= p.dur }); },
    sugestoes: t => enviar("sugestoes", { termo: t, itens: [t + " aline barros", t + " playback", t + " ao vivo", t + " cifra"] }),
    arquivoParte: (nome, b64, ini, fim, mime) => { window._enviado = (window._enviado || 0) + b64.length; if (fim) window._enviadoNome = nome; },
    saidaAudio: () => "bluetooth",
    vozRecebida: () => "", lerAreaTransferencia: () => window._copiado || "", cifraCompartilhada: () => "", escolherVozDueto: () => { window._pediuVoz = true; }, compartilharTexto: t => { window._convite = t; },
    arquivoTemp: (n, b, p, u) => u ? "file:///cache/temp/" + n : "",
    tocarArquivoTeste: () => { window._pv = { id: "teste", pos: 0, dur: 11000, tocando: true, t0: Date.now() }; window._calStart = performance.now(); },
    cancelar: () => {}, atualizarMotorYoutube: () => {},
    importarPacoteCifras: () => enviar("pacote-cifras", { ok: true }),
    baixarPacoteCifras: () => { window.aoNativo("pacote-progresso", { progresso: 50, mb: 6.5 }); enviar("pacote-cifras", { ok: true }); },
    verificarAtualizacao: () => enviar("atualizacao", { disponivel: true, nova: "1.0.3", atual: "1.0.2", tamanhoMb: 56 }),
    instalarAtualizacao: () => { [20, 60, 100].forEach((p, i) => setTimeout(() => window.aoNativo("atualizacao-progresso", { progresso: p }), 300 * (i + 1))); },
    tocar: (id) => { const m = bib.find(x => x.id === id); Object.assign(est, { id, pos: (m.inicio || 0) * 1000, inicio: (m.inicio || 0) * 1000, fim: (m.fim || m.duracao) * 1000, tocando: true, loop: false, loopA: -1, loopB: -1 }); return true; },
    alternar: () => { if (est.id) est.tocando = !est.tocando; },
    parar: () => { est.tocando = false; },
    posicao: s => { est.pos = s * 1000; },
    volume: v => { est.volume = v; }, tom: () => {},
    marcarA: () => { est.loopA = est.pos; return est.pos / 1000; },
    marcarB: () => { if (est.loopA < 0 || est.pos - est.loopA < 2000) return -1; est.loopB = est.pos; return est.pos / 1000; },
    loop: on => { if (on && (est.loopA < 0 || est.loopB < 0)) return false; est.loop = on; return true; },
    estado: () => JSON.stringify(est),
  };
})();
