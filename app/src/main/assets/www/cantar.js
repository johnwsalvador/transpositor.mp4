"use strict";
/* Altar FX — aba Cantar (karaokê): canta junto com o playback, grava a voz, mostra a afinação em tempo real, dá nota e salva. */
(function () {
  const K = window.KAR = {};
  const el = id => document.getElementById(id);
  const NOTAS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const NOMES = { C: "Dó", "C#": "Dó#", D: "Ré", "D#": "Ré#", E: "Mi", F: "Fá", "F#": "Fá#", G: "Sol", "G#": "Sol#", A: "Lá", "A#": "Lá#", B: "Si" };
  const ler = (k, p) => { try { const v = localStorage.getItem(k); return v === null ? p : JSON.parse(v); } catch (e) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const tempo = s => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };

  let musica = null, stream = null, ctxA = null, analisador = null, recorder = null, partes = [];
  let gravando = false, laco = null, tInicio = 0, amostras = [], semSomDesde = 0;
  K.atual = null; // gravação aberta no resultado
  const vozAudio = new Audio();
  let ouvindo = false;

  // ============================================================ escolha da música, tom e letra
  function preencherMusicas() {
    const sel = el("kMusica"), ant = musica ? musica.id : ler("kMusica", "");
    sel.innerHTML = biblioteca.length ? "" : '<option value="">Importe uma música na aba Buscar</option>';
    biblioteca.forEach(m => {
      const o = document.createElement("option"); o.value = m.id; o.textContent = m.titulo; sel.appendChild(o);
    });
    const alvo = biblioteca.find(m => m.id === ant) || biblioteca.find(m => m.id === estado.id) || biblioteca[0];
    if (alvo) { sel.value = alvo.id; escolher(alvo.id); }
  }
  function escolher(id) {
    musica = biblioteca.find(m => m.id === id) || null;
    gravar("kMusica", id);
    if (!musica) return;
    const trecho = musica.inicio || musica.fim ? ` · trecho ${tempo(musica.inicio || 0)}–${musica.fim ? tempo(musica.fim) : "fim"}` : "";
    el("kInfoMusica").textContent = (musica.canal || "") + trecho;
    mostrarTom(); carregarLetra(); mostrarDueto();
  }
  el("kMusica").onchange = e => escolher(e.target.value);

  function nomeTom(m) {
    const orig = m.tomOriginal || "";
    if (!orig) return "";
    const menor = orig.endsWith("m"), base = orig.replace(/m$/, ""), i = NOTAS.indexOf(base);
    if (i < 0) return "";
    return NOTAS[(i + (m.semitons || 0) + 120) % 12] + (menor ? "m" : "");
  }
  function mostrarTom() {
    const s = musica.semitons || 0;
    el("kTom").textContent = (s > 0 ? "+" : "") + s;
    const n = nomeTom(musica);
    el("kTomNome").textContent = n ? `tom: ${n}` : "informe o tom original no Ensaio para avaliar \"no tom\"";
  }
  function mudarTom(d) {
    if (!musica) return;
    const s = Math.max(-12, Math.min(12, (musica.semitons || 0) + d));
    salvarMusica(musica.id, { semitons: s });
    musica = biblioteca.find(m => m.id === musica.id);
    if (estado.id === musica.id) N.tom(s);
    mostrarTom(); carregarLetra();
  }
  el("kMenos").onclick = () => mudarTom(-1);
  el("kMais").onclick = () => mudarTom(+1);

  async function carregarLetra() {
    const box = el("kLetraBox");
    box.classList.toggle("oculto", !el("kLetra").checked);
    box.classList.toggle("so-letra", !el("kAcordes").checked);
    if (!el("kLetra").checked || !musica) return;
    const c = typeof cifraDaMusica === "function" ? cifraDaMusica(musica) : null;
    if (!c) { box.innerHTML = '<div class="sub">Sem letra: na aba Cifras, abra a cifra desta música e toque em 🔗 Vincular.</div>'; return; }
    const r = await REP.api.cifraHtml(c.k);
    if (!r) { box.innerHTML = '<div class="sub">Não consegui abrir a cifra.</div>'; return; }
    box.innerHTML = r.html;
    const d = tomDaCifra(musica);
    if (d) box.querySelectorAll(".c").forEach(x => { x.textContent = REP.api.transporNota(x.getAttribute("data-o") || x.textContent, d, r.tom); });
    box.scrollTop = 0;
  }
  el("kLetra").onchange = carregarLetra;
  el("kAcordes").onchange = carregarLetra;

  // ============================================================ detecção da nota cantada (YIN simplificado)
  const W = 1024;
  const dif = new Float32Array(700);
  function detectar(buf, sr) {
    let rms = 0;
    for (let i = 0; i < W; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / W);
    if (rms < 0.012) return -1;
    const min = Math.floor(sr / 1000), max = Math.min(dif.length - 1, Math.floor(sr / 70));
    let soma = 0; dif[0] = 1;
    for (let tau = 1; tau <= max; tau++) {
      let d = 0;
      for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; d += x * x; }
      soma += d; dif[tau] = soma ? d * tau / soma : 1;
    }
    let tau = -1;
    for (let t = min; t < max; t++) {
      if (dif[t] < 0.15) { while (t + 1 < max && dif[t + 1] < dif[t]) t++; tau = t; break; }
    }
    if (tau < 0) { let m = 1; for (let t = min; t < max; t++) if (dif[t] < m) { m = dif[t]; tau = t; } if (m > 0.3) return -1; }
    const a = dif[tau - 1], b = dif[tau], c = dif[tau + 1], den = a + c - 2 * b;
    const t2 = den ? tau + (a - c) / (2 * den) : tau;
    return sr / t2;
  }

  // ============================================================ gráfico da voz (linha de afinação)
  function cor(c) { const a = Math.abs(c); return a < 15 ? TEMA.cor(1) : a < 30 ? "#ffd166" : TEMA.cor(2); }
  function escalaDoTom() {
    const n = musica && nomeTom(musica); if (!n) return null;
    const raiz = NOTAS.indexOf(n.replace(/m$/, "")), menor = n.endsWith("m");
    return (menor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map(x => (raiz + x) % 12);
  }
  function desenharGrafico(tudo) {
    const cv = el("kGrafico"), g = cv.getContext("2d");
    const w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio;
    g.clearRect(0, 0, w, h);
    const vozes = amostras.filter(a => a.midi);
    const ord = vozes.map(a => a.midi).sort((x, y) => x - y);
    const centro = ord.length ? Math.round(ord[Math.floor(ord.length / 2)]) : 60;
    const lo = centro - 9, hi = centro + 9, y = m => h - (m - lo) / (hi - lo) * h;
    const esc = escalaDoTom();
    g.font = `${10 * devicePixelRatio}px Rajdhani, sans-serif`;
    for (let m = lo; m <= hi; m++) {
      const pc = ((m % 12) + 12) % 12, naEscala = !esc || esc.includes(pc);
      g.strokeStyle = naEscala ? `rgba(${getComputedStyle(document.documentElement).getPropertyValue("--c1").trim()},.16)` : "rgba(127,147,181,.06)";
      g.beginPath(); g.moveTo(26 * devicePixelRatio, y(m)); g.lineTo(w, y(m)); g.stroke();
      if (naEscala) { g.fillStyle = "rgba(127,147,181,.8)"; g.fillText(NOTAS[pc], 4 * devicePixelRatio, y(m) + 4 * devicePixelRatio); }
    }
    const fimT = amostras.length ? amostras[amostras.length - 1].t : 0;
    const janela = tudo ? Math.max(fimT, 1000) : 8000, ini = tudo ? 0 : Math.max(0, fimT - janela);
    const x = t => 28 * devicePixelRatio + (t - ini) / janela * (w - 30 * devicePixelRatio);
    let ant = null;
    g.lineWidth = 3 * devicePixelRatio; g.lineCap = "round";
    amostras.forEach(a => {
      if (a.t < ini) return;
      if (!a.midi) { ant = null; return; }
      g.strokeStyle = cor(a.cents); g.shadowColor = cor(a.cents); g.shadowBlur = 8 * devicePixelRatio;
      if (ant && a.t - ant.t < 200 && Math.abs(a.midi - ant.midi) < 2) {
        g.beginPath(); g.moveTo(x(ant.t), y(ant.midi)); g.lineTo(x(a.t), y(a.midi)); g.stroke();
      } else { g.beginPath(); g.arc(x(a.t), y(a.midi), 1.5 * devicePixelRatio, 0, 7); g.stroke(); }
      ant = a;
    });
    g.shadowBlur = 0;
  }

  // ============================================================ avaliação
  function avaliar() {
    const total = amostras.length, vozes = amostras.filter(a => a.midi);
    if (vozes.length < 20) return null;
    const estaveis = [];
    for (let i = 1; i < amostras.length; i++) {
      const a = amostras[i], b = amostras[i - 1];
      if (a.midi && b.midi && Math.abs(a.midi - b.midi) < 0.3) estaveis.push(a);
    }
    const base = estaveis.length > 10 ? estaveis : vozes;
    const afin = base.reduce((s, a) => s + Math.max(0, 1 - Math.max(0, Math.abs(a.cents) - 8) / 42), 0) / base.length * 100;
    const mediaCents = base.reduce((s, a) => s + a.cents, 0) / base.length;
    const desvio = base.reduce((s, a) => s + Math.abs(a.cents), 0) / base.length;
    // notas longas: mesma nota por pelo menos 250 ms
    const notas = []; let atual = [];
    base.forEach((a, i) => {
      const p = base[i - 1];
      if (p && Math.round(p.midi) === Math.round(a.midi) && a.t - p.t < 120) atual.push(a);
      else { if (atual.length >= 5) notas.push(atual); atual = [a]; }
    });
    if (atual.length >= 5) notas.push(atual);
    let estab = null;
    if (notas.length) estab = notas.reduce((s, n) => {
      const m = n.reduce((q, a) => q + a.cents, 0) / n.length;
      const dp = Math.sqrt(n.reduce((q, a) => q + (a.cents - m) ** 2, 0) / n.length);
      return s + Math.max(0, 1 - dp / 30);
    }, 0) / notas.length * 100;
    const esc = escalaDoTom();
    const noTom = esc ? base.filter(a => esc.includes(((Math.round(a.midi) % 12) + 12) % 12)).length / base.length * 100 : null;
    const presenca = vozes.length / total * 100;
    const final = afin * 0.6 + (estab == null ? afin : estab) * 0.25 + (noTom == null ? afin : noTom) * 0.15;
    return { final, afin, estab, noTom, presenca, mediaCents, desvio, notasLongas: notas.length };
  }
  function comentario(r) {
    const c = [];
    if (r.afin >= 85) c.push("Afinação muito boa!");
    else if (r.afin >= 70) c.push("Boa afinação, com alguns pontos para ajustar.");
    else c.push("A afinação precisa de treino: cante devagar, ouvindo bem o playback antes de entrar.");
    if (r.mediaCents > 12) c.push("Você tende a cantar um pouco acima da nota (agudo demais).");
    else if (r.mediaCents < -12) c.push("Você tende a cantar um pouco abaixo da nota (grave demais / \"calando\").");
    if (r.estab != null && r.estab < 65) c.push("As notas longas estão balançando: apoie a respiração e segure firme.");
    if (r.noTom != null && r.noTom < 75) c.push("Algumas notas saíram fora do tom da música: confira se o tom está confortável para a sua voz.");
    if (r.presenca < 30) c.push("Ouvi pouco a sua voz: aproxime o celular ou cante mais forte.");
    c.push("Para conferir o tempo, ouça a gravação com o playback.");
    return c.join(" ");
  }
  function mostrarResultado() {
    const g = K.atual, r = g.metricas;
    el("kResultado").classList.remove("oculto");
    if (!r) {
      el("kNotaFinal").textContent = "—"; el("kEstrelas").textContent = "☆☆☆☆☆";
      el("kMetricas").innerHTML = ""; el("kComentario").textContent = "Não ouvi sua voz o suficiente para avaliar. Confira se o microfone está liberado e cante mais perto do celular.";
    } else {
      el("kNotaFinal").textContent = Math.round(r.final);
      const est = Math.round(r.final / 20);
      el("kEstrelas").textContent = "★".repeat(est) + "☆".repeat(5 - est);
      const linha = (n, v, dica) => `<div class="k-met"><span>${n}</span><div class="k-barra"><i style="width:${v == null ? 0 : Math.round(v)}%"></i></div><b>${v == null ? "—" : Math.round(v) + "%"}</b><em>${dica}</em></div>`;
      el("kMetricas").innerHTML =
        linha("Afinação", r.afin, `em média ${Math.round(r.desvio)} cents fora da nota`) +
        linha("Firmeza", r.estab, `${r.notasLongas} notas longas`) +
        linha("No tom", r.noTom, r.noTom == null ? "informe o tom original no Ensaio" : "notas dentro do tom da música") +
        linha("Voz presente", r.presenca, "tempo em que você cantou");
      el("kComentario").textContent = comentario(r);
    }
    el("kSync").value = g.sync || 0; atualizarSync(); invalidarMix(); desenharEfeitos(); mostrarLatencia(); desenharVozes();
    el("kSalvar").classList.toggle("oculto", !!g.salvo);
    el("kDescartar").textContent = g.salvo ? "Fechar" : "Descartar";
    el("kResultado").scrollIntoView({ behavior: "smooth" });
  }

  // ============================================================ gravar
  function mimeGravacao() {
    for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"])
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
    return "";
  }
  async function ligarMic() {
    const semFone = el("kSemFone").checked;
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: semFone, noiseSuppression: false, autoGainControl: true } });
    ctxA = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctxA.createMediaStreamSource(stream);
    analisador = ctxA.createAnalyser(); analisador.fftSize = 2048;
    src.connect(analisador);
  }
  function desligarMic() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (ctxA) { try { ctxA.close(); } catch (e) { } }
    stream = null; ctxA = null; analisador = null;
  }
  async function comecar() {
    if (!musica) { aviso("Escolha uma música (importe na aba Buscar)."); return; }
    pararOuvir();
    el("kResultado").classList.add("oculto");
    try { await ligarMic(); }
    catch (e) { aviso("Sem acesso ao microfone. Permita o microfone para o Altar FX."); return; }
    const mime = mimeGravacao();
    try { recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
    catch (e) { desligarMic(); aviso("Este celular não consegue gravar áudio aqui."); return; }
    partes = []; recorder.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
    el("kGravar").disabled = true;
    // contagem 3, 2, 1 e a música começa
    const cont = el("kContagem"); cont.classList.remove("oculto");
    for (const n of [3, 2, 1]) { cont.textContent = n; await new Promise(r => setTimeout(r, 800)); }
    cont.textContent = "♪"; setTimeout(() => cont.classList.add("oculto"), 500);
    N.tocar(musica.id, 120, false);
    // espera a música realmente começar para gravar junto
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      const e = JSON.parse(N.estado());
      if (e.id === musica.id && e.tocando) { K.posInicio = e.pos; break; }
      await new Promise(r => setTimeout(r, 30));
    }
    recorder.start(1000);
    tInicio = performance.now(); amostras = []; gravando = true; semSomDesde = 0;
    el("kGravar").disabled = false; el("kGravar").textContent = "■ PARAR"; el("kGravar").classList.add("gravando");
    el("kEstado").textContent = "● gravando";
    const buf = new Float32Array(2048);
    laco = setInterval(() => {
      if (!gravando || !analisador) return;
      analisador.getFloatTimeDomainData(buf);
      const f = detectar(buf, ctxA.sampleRate), t = performance.now() - tInicio;
      if (f > 60 && f < 1100) {
        const midi = 69 + 12 * Math.log2(f / 440), n = Math.round(midi), cents = (midi - n) * 100;
        amostras.push({ t, midi, cents });
        const nome = NOTAS[((n % 12) + 12) % 12];
        el("kNota").innerHTML = `${nome}<sub>${Math.floor(n / 12) - 1}</sub>`;
        el("kCents").textContent = `${NOMES[nome]} · ${Math.abs(cents) < 10 ? "afinado ✓" : cents > 0 ? `alto +${Math.round(cents)}` : `baixo ${Math.round(cents)}`}`;
        el("kPonteiro").style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
        el("kPonteiro").style.background = cor(cents);
      } else { amostras.push({ t, midi: null }); el("kCents").textContent = "…"; }
      if (amostras.length % 10 === 0) { const r = avaliar(); el("kAfin").textContent = r ? Math.round(r.afin) + "%" : "—"; }
      desenharGrafico(false);
      // acompanha a música e a letra
      const e = estado, dur = Math.max(1, (e.fim || 0) - (e.inicio || 0)), fr = Math.max(0, Math.min(1, ((e.pos || 0) - (e.inicio || 0)) / dur));
      el("kPos").value = fr * 1000; el("kTAtual").textContent = tempo((e.pos || 0) / 1000); el("kTTotal").textContent = tempo((e.fim || 0) / 1000);
      if (rolK.modo === "musica") rolarLetra(fr);
      else { const px = rolK.passo(); if (px) el("kLetraBox").scrollTop += px; }
      if (e.id === musica.id && !e.tocando) { if (!semSomDesde) semSomDesde = Date.now(); else if (Date.now() - semSomDesde > 1500) terminar(); }
      else semSomDesde = 0;
    }, 50);
  }
  /* letra: começa Parada (você rola com o dedo); − + escolhe a velocidade, ou "Com a música" */
  const rolK = ROLAGEM.criar(el("kRolagem"), "rolagemLetra");
  function rolarLetra(fr) {
    const box = el("kLetraBox"); if (box.classList.contains("oculto")) return;
    const max = box.scrollHeight - box.clientHeight;
    if (max > 0) box.scrollTop = Math.max(0, fr * max * 1.04 - box.clientHeight * 0.1);
  }
  function terminar() {
    if (!gravando) return;
    gravando = false; clearInterval(laco);
    N.parar(800);
    el("kGravar").textContent = "● GRAVAR"; el("kGravar").classList.remove("gravando"); el("kEstado").textContent = "pronto";
    const dur = performance.now() - tInicio;
    recorder.onstop = () => {
      const blob = new Blob(partes, { type: recorder.mimeType || "audio/webm" });
      desligarMic();
      K.atual = {
        id: "G" + Date.now(), musicaId: musica.id, titulo: musica.titulo, data: Date.now(), posInicio: K.posInicio || 0,
        dur, semitons: musica.semitons || 0, metricas: avaliar(), blob, mime: blob.type, amostras: amostras.slice(), salvo: false,
        latencia: latencia(), rota: rota(), sync: 0,
        duetoId: K.dueto && K.dueto.musicaId === musica.id ? K.dueto.id : null, vozes: [],
      };
      desenharGrafico(true);
      mostrarResultado();
    };
    try { recorder.stop(); } catch (e) { desligarMic(); }
  }
  el("kGravar").onclick = () => (gravando ? terminar() : comecar());

  // ============================================================ atraso do celular (latência) e calibração
  const PADRAO = { bluetooth: 260, fio: 140, "alto-falante": 160 };
  const NOME_ROTA = { bluetooth: "fone Bluetooth", fio: "fone com fio", "alto-falante": "alto-falante" };
  function rota() { try { return N.saidaAudio ? N.saidaAudio() : "fio"; } catch (e) { return "fio"; } }
  function latencia(r) { r = r || rota(); return ler("kLat_" + r, PADRAO[r] || 150); }
  function mostrarLatencia() {
    const r = rota(), cal = ler("kLat_" + r, null) != null;
    el("kLatInfo").textContent = `Atraso compensado: ${latencia(r)} ms · ${NOME_ROTA[r] || r} (${cal ? "calibrado" : "estimado — calibre para ficar exato"})`;
  }
  function wav(amostras, sr) {
    const n = amostras.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, amostras[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([b], { type: "audio/wav" });
  }
  async function enviarPedacos(blob, nome, fn) {
    const bytes = new Uint8Array(await blob.arrayBuffer()), PEDACO = 512 * 1024; let r = "";
    for (let i = 0; i < bytes.length; i += PEDACO) {
      const parte = bytes.subarray(i, i + PEDACO);
      let bin = ""; for (let j = 0; j < parte.length; j += 8192) bin += String.fromCharCode.apply(null, parte.subarray(j, j + 8192));
      r = fn(nome, btoa(bin), i === 0, i + PEDACO >= bytes.length);
    }
    return r;
  }
  const CLIQUES = Array.from({ length: 12 }, (_, i) => 1000 + i * 750);
  function trilhaCliques() {
    const sr = 22050, x = new Float32Array(Math.ceil(sr * 11));
    CLIQUES.forEach((ms, k) => {
      const ini = Math.round(ms / 1000 * sr), f = k % 4 === 0 ? 1500 : 1000;
      for (let i = 0; i < sr * 0.04; i++) x[ini + i] = Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-i / (sr * 0.012)) * 0.8;
    });
    return wav(x, sr);
  }
  async function calibrar() {
    const r = rota(), m = el("kModalCal");
    m.classList.remove("oculto");
    el("kCalTxt").innerHTML = `Saída: <b>${NOME_ROTA[r] || r}</b>. Com o fone no ouvido, toque em Começar e diga <b>"TÁ"</b> curto e forte junto com cada clique (12 cliques).`;
    el("kCalBarra").firstElementChild.style.width = "0%"; el("kCalOk").disabled = false; el("kCalOk").textContent = "Começar";
    el("kCalOk").onclick = () => medir(r);
  }
  async function medir(r) {
    el("kCalOk").disabled = true; el("kCalTxt").textContent = "Preparando…";
    let st, ctx;
    try {
      st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { el("kCalTxt").textContent = "Sem acesso ao microfone."; el("kCalOk").disabled = false; return; }
    const uri = await enviarPedacos(trilhaCliques(), "cliques.wav", (n, b, p, u) => N.arquivoTemp(n, b, p, u));
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(st), proc = ctx.createScriptProcessor(256, 1, 1), energias = [], pares = [];
    proc.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0); let s = 0;
      for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      energias.push({ t: performance.now() - d.length / ctx.sampleRate * 1000, e: Math.sqrt(s / d.length) });
      e.outputBuffer.getChannelData(0).fill(0);
    };
    src.connect(proc); proc.connect(ctx.destination);
    el("kCalTxt").innerHTML = 'Diga <b>"TÁ"</b> junto com cada clique…';
    N.tocarArquivoTeste(uri);
    const t0 = performance.now();
    await new Promise(fim => {
      const laco = setInterval(() => {
        let s; try { s = JSON.parse(N.estadoPrevia()); } catch (e) { return; }
        if (s.id === "teste") {
          pares.push({ t: performance.now(), pos: s.pos, tocando: s.tocando });
          el("kCalBarra").firstElementChild.style.width = Math.min(100, s.pos / 10500 * 100) + "%";
        }
        if ((s.id === "teste" && (s.terminou || s.pos > 10400)) || performance.now() - t0 > 16000) { clearInterval(laco); fim(); }
      }, 10);
    });
    N.pararPrevia(); st.getTracks().forEach(t => t.stop()); try { ctx.close(); } catch (e) { }
    // relógio da música: pos = t + deslocamento (usa as leituras recém-atualizadas)
    const mud = pares.filter((p, i) => i && p.tocando && p.pos !== pares[i - 1].pos && p.pos > 300);
    if (mud.length < 10) { el("kCalTxt").textContent = "Não consegui acompanhar os cliques. Tente de novo."; el("kCalOk").disabled = false; el("kCalOk").textContent = "Tentar de novo"; return; }
    const desl = mud.map(p => p.pos - p.t).sort((a, b) => b - a), d0 = desl[Math.floor(desl.length * 0.2)];
    // início das falas ("TÁ")
    const ruido = energias.filter(x => x.t < pares[0].t + 600).map(x => x.e).sort((a, b) => a - b);
    const piso = ruido.length ? ruido[Math.floor(ruido.length / 2)] : 0.005, lim = Math.max(0.02, piso * 5);
    const falas = []; let ult = -1e9;
    energias.forEach((x, i) => {
      if (x.e > lim && i > 3 && energias[i - 1].e < lim && energias[i - 2].e < lim * 0.8 && x.t - ult > 350) { falas.push(x.t); ult = x.t; }
    });
    const difs = [];
    falas.forEach(t => {
      const p = t + d0;
      let k = 0, melhor = 1e9; CLIQUES.forEach((c, i) => { if (Math.abs(p - c) < Math.abs(melhor)) { melhor = p - c; k = i; } });
      if (k >= 2 && Math.abs(melhor) < 375) difs.push(melhor);
    });
    if (difs.length < 4) { el("kCalTxt").textContent = `Ouvi ${falas.length} fala(s), poucas para medir. Fale "TÁ" mais forte, bem junto com o clique, e tente de novo.`; el("kCalOk").disabled = false; el("kCalOk").textContent = "Tentar de novo"; return; }
    difs.sort((a, b) => a - b);
    const lat = Math.round(Math.max(0, Math.min(700, difs[Math.floor(difs.length / 2)])) / 10) * 10;
    gravar("kLat_" + r, lat);
    el("kCalBarra").firstElementChild.style.width = "100%";
    el("kCalTxt").innerHTML = `Pronto! Atraso medido: <b>${lat} ms</b> (${NOME_ROTA[r] || r}). As próximas gravações já saem no tempo certo.`;
    el("kCalOk").disabled = false; el("kCalOk").textContent = "Medir de novo";
    mostrarLatencia();
    if (K.atual && !K.atual.salvo) { K.atual.latencia = lat; invalidarMix(); }
  }
  el("kCalibrar").onclick = calibrar;
  el("kCalibrar2").onclick = calibrar;
  el("kCalFechar").onclick = () => el("kModalCal").classList.add("oculto");

  // ============================================================ mix final: voz tratada + playback (para ouvir e para enviar)
  const SR = 32000;
  function mono(buf, ini, n) {
    const out = new Float32Array(Math.max(0, n));
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += (d[ini + i] || 0) / buf.numberOfChannels; }
    return out;
  }
  /* muda o tom sem mudar a velocidade: estica no tempo (WSOLA) e reamostra */
  function mudarTom(x, semitons) {
    const r = Math.pow(2, semitons / 12), N0 = 1024, Hs = N0 / 2, Ha = Hs / r, tol = 160, L = 256;
    const outLen = Math.floor(x.length * r) + N0, y = new Float32Array(outLen), nrm = new Float32Array(outLen), w = new Float32Array(N0);
    for (let i = 0; i < N0; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N0);
    let posIn = 0, posOut = 0, delta = 0;
    while (posOut + N0 < outLen) {
      const ini = Math.round(posIn) + delta;
      if (ini < 0 || ini + N0 + Hs + L >= x.length) break;
      for (let i = 0; i < N0; i++) { y[posOut + i] += x[ini + i] * w[i]; nrm[posOut + i] += w[i]; }
      const nat = ini + Hs, prox = Math.round(posIn + Ha);
      let melhor = 0, mc = -Infinity;
      for (let d = -tol; d <= tol; d += 4) {
        const p = prox + d; if (p < 0 || p + L >= x.length) continue;
        let c = 0; for (let k = 0; k < L; k += 2) c += x[nat + k] * x[p + k];
        if (c > mc) { mc = c; melhor = d; }
      }
      delta = melhor; posIn += Ha; posOut += Hs;
    }
    for (let i = 0; i < outLen; i++) if (nrm[i] > 1e-3) y[i] /= nrm[i];
    const out = new Float32Array(x.length);
    for (let i = 0; i < out.length; i++) { const p = i * r, i0 = Math.floor(p), f = p - i0; out[i] = (y[i0] || 0) * (1 - f) + (y[i0 + 1] || 0) * f; }
    return out;
  }
  function rmsAtivo(d) {
    let s = 0, n = 0; const B = 1024;
    for (let i = 0; i + B < d.length; i += B) { let e = 0; for (let k = 0; k < B; k++) e += d[i + k] * d[i + k]; e /= B; if (e > 1e-5) { s += e; n++; } }
    return n ? Math.sqrt(s / n) : 0;
  }
  function impulso(ctx, seg, brilho) {
    const n = Math.floor(ctx.sampleRate * seg), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < n; i++) { const r = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); lp += (r - lp) * brilho; d[i] = lp; }
    return b;
  }
  const EFEITOS = {
    natural: { nome: "Natural", hp: 80, grave: -1, presenca: 2, ar: 1, thr: -18, ratio: 2, rev: 0, wet: 0 },
    estudio: { nome: "Estúdio", hp: 90, grave: -3, presenca: 4, ar: 3, thr: -24, ratio: 3.5, rev: 1.5, wet: 0.2 },
    igreja: { nome: "Igreja", hp: 100, grave: -2, presenca: 3, ar: 2, thr: -22, ratio: 3, rev: 2.8, wet: 0.34 },
  };
  let efeito = ler("kEfeito", "estudio"), mixCache = null;
  function invalidarMix() { mixCache = null; }
  async function renderMix(g) {
    const vozes = g.vozes || [];
    const chave = [g.id, efeito, g.latencia, g.sync, el("kVolVoz").value, vozes.map(v => [v.id, v.lag, v.ajuste, v.vol, v.mudo].join(":")).join(",")].join("|");
    if (mixCache && mixCache.chave === chave) return mixCache.blob;
    const fx = EFEITOS[efeito] || EFEITOS.estudio;
    const dec = new OfflineAudioContext(1, 1, SR);
    const voz = await g.blob.arrayBuffer().then(a => dec.decodeAudioData(a));
    const m = biblioteca.find(x => x.id === g.musicaId);
    let mus = null;
    if (m) { try { mus = await fetch(`/biblioteca/${m.id}/${m.arquivo}`).then(r => r.arrayBuffer()).then(a => dec.decodeAudioData(a)); } catch (e) { mus = null; } }
    const comp = ((g.latencia || 0) + (g.sync || 0)) / 1000; // a voz é adiantada por isso
    const dur = Math.max(1, voz.duration - Math.max(0, comp)), len = Math.floor(dur * SR);
    const off = new OfflineAudioContext(1, len, SR);
    const mestre = off.createDynamicsCompressor();
    mestre.threshold.value = -6; mestre.knee.value = 6; mestre.ratio.value = 12; mestre.attack.value = 0.003; mestre.release.value = 0.12;
    mestre.connect(off.destination);
    // playback (com o mesmo tom em que foi cantado)
    let rmsM = 0;
    if (mus) {
      const ini = Math.floor((g.posInicio || 0) / 1000 * SR);
      let seg = mono(mus, ini, Math.min(len, mus.length - ini));
      if (g.semitons) seg = mudarTom(seg, g.semitons);
      rmsM = rmsAtivo(seg);
      const b = off.createBuffer(1, seg.length, SR); b.copyToChannel(seg, 0);
      const fm = off.createBufferSource(); fm.buffer = b;
      const gm = off.createGain(); gm.gain.value = 0.85; fm.connect(gm); gm.connect(mestre); fm.start(0);
    }
    // voz: limpeza, presença, compressão e ambiência (a mesma cadeia para cada voz do dueto)
    let reverb = null;
    if (fx.rev) {
      const cv = off.createConvolver(); cv.buffer = impulso(off, fx.rev, 0.35);
      const pre = off.createDelay(0.1); pre.delayTime.value = 0.02;
      const wet = off.createGain(); wet.gain.value = fx.wet;
      pre.connect(cv); cv.connect(wet); wet.connect(mestre); reverb = pre;
    }
    const nVozes = 1 + vozes.filter(v => !v.mudo).length, porVoz = nVozes > 1 ? 1.25 / Math.sqrt(nVozes) : 1;
    function cadeia(buf, volume, atraso, hpExtra) {
      const fv = off.createBufferSource(); fv.buffer = buf;
      const hp = off.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = fx.hp + (hpExtra || 0); hp.Q.value = 0.7;
      const gr = off.createBiquadFilter(); gr.type = "peaking"; gr.frequency.value = 300; gr.Q.value = 1; gr.gain.value = fx.grave;
      const pr = off.createBiquadFilter(); pr.type = "peaking"; pr.frequency.value = 3000; pr.Q.value = 0.9; pr.gain.value = fx.presenca;
      const ar = off.createBiquadFilter(); ar.type = "highshelf"; ar.frequency.value = 9000; ar.gain.value = fx.ar;
      const cp = off.createDynamicsCompressor(); cp.threshold.value = fx.thr; cp.knee.value = 12; cp.ratio.value = fx.ratio; cp.attack.value = 0.005; cp.release.value = 0.18;
      const rmsV = rmsAtivo(buf.getChannelData(0));
      const nivel = rmsV ? (rmsM ? Math.min(14, Math.max(0.3, rmsM * 1.5 / rmsV)) : 0.2 / rmsV) : 1;
      const gv = off.createGain(); gv.gain.value = nivel * volume * porVoz;
      fv.connect(hp); hp.connect(gr); gr.connect(pr); pr.connect(ar); ar.connect(cp); cp.connect(gv); gv.connect(mestre);
      if (reverb) gv.connect(reverb);
      // atraso > 0: a voz começa adiantada (pula esse trecho do arquivo)
      if (atraso >= 0) fv.start(0, atraso); else fv.start(-atraso, 0);
    }
    cadeia(voz, el("kVolVoz").value / 100, comp, 0);
    for (const v of vozes) {
      if (v.mudo) continue;
      try {
        const b = await v.blob.arrayBuffer().then(a => dec.decodeAudioData(a));
        // a voz do convidado já está no tempo da música (alinhada pelo som da música que vazou no microfone dele)
        cadeia(b, (v.vol || 100) / 100, (v.lag || 0) / 100 + (v.ajuste || 0) / 1000, 40);
      } catch (e) { }
    }
    const r = await off.startRendering(), d = r.getChannelData(0);
    let pico = 0; for (let i = 0; i < d.length; i++) pico = Math.max(pico, Math.abs(d[i]));
    if (pico > 0) { const k = 0.95 / pico; for (let i = 0; i < d.length; i++) d[i] *= k; }
    const blob = wav(d, SR);
    mixCache = { chave, blob };
    return blob;
  }

  // ============================================================ ouvir (o mix pronto, voz e playback juntos)
  function desenharEfeitos() {
    const box = el("kEfeitos"); box.innerHTML = "";
    Object.keys(EFEITOS).forEach(k => {
      const l = document.createElement("label");
      l.innerHTML = `<input type="radio" name="kEfeito"><span>${EFEITOS[k].nome}</span>`;
      l.querySelector("input").checked = k === efeito;
      l.querySelector("input").onchange = () => { efeito = k; gravar("kEfeito", k); invalidarMix(); if (ouvindo) { pararOuvir(); ouvir(); } };
      box.appendChild(l);
    });
  }
  function atualizarSync() {
    const v = +el("kSync").value;
    el("kSyncTxt").textContent = (v > 0 ? "+" : "") + v + " ms";
    if (K.atual) K.atual.sync = v;
  }
  function trocarSync(v) { el("kSync").value = v; atualizarSync(); invalidarMix(); if (ouvindo) { pararOuvir(); ouvir(); } }
  el("kSync").oninput = atualizarSync;
  el("kSync").onchange = () => trocarSync(+el("kSync").value);
  el("kSyncM").onclick = () => trocarSync(+el("kSync").value - 20);
  el("kSyncP").onclick = () => trocarSync(+el("kSync").value + 20);
  el("kVolVoz").onchange = () => { invalidarMix(); if (ouvindo) { pararOuvir(); ouvir(); } };

  function pararOuvir() {
    if (!ouvindo) return;
    ouvindo = false; vozAudio.pause();
    el("kOuvir").textContent = "▶"; el("kOuvirInfo").textContent = "voz tratada + playback";
  }
  async function ouvir() {
    if (ouvindo) { pararOuvir(); return; }
    const g = K.atual; if (!g) return;
    ouvindo = true; el("kOuvir").innerHTML = '<span class="carregando"></span>'; el("kOuvirInfo").textContent = g.semitons ? "preparando o áudio (com o tom mudado leva alguns segundos)…" : "preparando o áudio…";
    if (estado.tocando) N.parar(300);
    try {
      const blob = await renderMix(g);
      if (!ouvindo) return;
      if (vozAudio.src) URL.revokeObjectURL(vozAudio.src);
      vozAudio.src = URL.createObjectURL(blob); vozAudio.volume = 1;
      await vozAudio.play();
      el("kOuvir").textContent = "■"; el("kOuvirInfo").textContent = `tocando · efeito ${EFEITOS[efeito].nome}`;
    } catch (e) { ouvindo = false; el("kOuvir").textContent = "▶"; el("kOuvirInfo").textContent = "não consegui preparar o áudio"; }
  }
  vozAudio.addEventListener("ended", pararOuvir);
  el("kOuvir").onclick = ouvir;

  // ============================================================ salvar no aparelho (IndexedDB)
  let dbG = null;
  const db = () => dbG || (dbG = new Promise((res, rej) => {
    const r = indexedDB.open("altarfx-gravacoes", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("g", { keyPath: "id" });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = (modo, fn) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction("g", modo), s = t.objectStore("g"), q = fn(s);
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
  }));
  async function listar() {
    const todas = (await tx("readonly", s => s.getAll()).catch(() => [])) || [];
    todas.sort((a, b) => b.data - a.data);
    el("kQtd").textContent = todas.length;
    const box = el("kGravacoes"); box.innerHTML = todas.length ? "" : '<span class="sub">Nenhuma gravação salva.</span>';
    todas.forEach(g => {
      const d = document.createElement("div"); d.className = "rp-salva";
      const nota = g.metricas ? Math.round(g.metricas.final) : "—";
      d.innerHTML = `<div class="rp-txt"><b></b><span class="sub">${new Date(g.data).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · nota ${nota} · ${tempo(g.dur / 1000)}</span></div>
        <div class="rp-acoes-salva"><button class="sec">▶ Abrir</button><button class="sec" title="Enviar">↗</button><button class="perigo" title="Excluir">✕</button></div>`;
      d.querySelector("b").textContent = g.titulo;
      const [ab, en, ex] = d.querySelectorAll("button");
      ab.onclick = () => { pararOuvir(); K.atual = Object.assign({ latencia: latencia(), sync: 0 }, g, { salvo: true }); amostras = g.amostras || []; desenharGrafico(true); mostrarResultado(); };
      en.onclick = () => enviar(Object.assign({}, g));
      ex.onclick = async () => { if (!confirm(`Excluir a gravação de "${g.titulo}"?`)) return; await tx("readwrite", s => s.delete(g.id)); listar(); };
      box.appendChild(d);
    });
  }
  el("kSalvar").onclick = async () => {
    const g = K.atual; if (!g) return;
    try {
      await tx("readwrite", s => s.put(Object.assign({}, g, { salvo: true })));
      // guarda também o ajuste de sincronia escolhido
      g.salvo = true; el("kSalvar").classList.add("oculto"); el("kDescartar").textContent = "Fechar";
      aviso("Gravação salva no celular"); listar();
    } catch (e) { aviso("Não consegui salvar (memória cheia?)"); }
  };
  el("kDescartar").onclick = () => {
    pararOuvir();
    if (K.atual && !K.atual.salvo && !confirm("Descartar esta gravação?")) return;
    K.atual = null; el("kResultado").classList.add("oculto");
  };
  el("kDenovo").onclick = () => { pararOuvir(); el("kResultado").classList.add("oculto"); window.scrollTo({ top: 0, behavior: "smooth" }); comecar(); };

  // ============================================================ enviar (mix pronto em WAV)
  async function enviar(g) {
    aviso("Preparando o arquivo…");
    let blob;
    try { blob = await renderMix(g); }
    catch (e) { aviso("Não consegui preparar o arquivo."); return; }
    const nome = (g.titulo || "gravacao").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 50) + ((g.vozes || []).length ? ` - dueto (${EFEITOS[efeito].nome}).wav` : ` - minha voz (${EFEITOS[efeito].nome}).wav`);
    await enviarPedacos(blob, nome, (n, b, p, u) => N.arquivoParte(n, b, p, u, "audio/wav"));
  }
  el("kEnviar").onclick = () => { if (K.atual) enviar(K.atual); };

  // ============================================================ dueto: convite pelo WhatsApp e vozes que voltam do convidado
  const PAGINA_DUETO = "https://johnwsalvador.github.io/transpositor.mp4/dueto/";
  const PARTES = ["Livre", "1ª voz", "2ª voz", "Terça acima", "Terça abaixo"];
  K.dueto = ler("kDueto", null);
  let parteEscolhida = ler("kDuetoParte", "Livre");

  function mostrarDueto() {
    const d = K.dueto, ativo = !!(d && musica && d.musicaId === musica.id);
    el("kDueto").classList.toggle("ativo", ativo);
    el("kDuetoAtivo").classList.toggle("oculto", !ativo);
    el("kDuetoBtn").classList.toggle("oculto", ativo);
    el("kDuetoInfo").textContent = ativo
      ? `Dueto ligado · convidado: ${d.parte}. Toque a música no alto-falante (sem fone) e grave; o convidado grava junto no celular dele.`
      : "Convide alguém pelo WhatsApp: o outro celular só grava a voz.";
    if (ativo) el("kSemFone").checked = true;
  }
  async function letraParaConvite() {
    const c = musica && typeof cifraDaMusica === "function" ? cifraDaMusica(musica) : null;
    if (!c) return "";
    const r = await REP.api.cifraHtml(c.k).catch(() => null);
    if (!r) return "";
    const doc = new DOMParser().parseFromString(`<div>${r.html}</div>`, "text/html");
    const linhas = [];
    doc.querySelectorAll(".sec, .l").forEach(x => {
      const t = x.textContent.replace(/\s+/g, " ").trim();
      if (!t) return;
      if (x.classList.contains("sec")) linhas.push(`[${t.replace(/[\[\]]/g, "")}]`); else linhas.push(t);
    });
    return linhas.join("\n").slice(0, 6000);
  }
  async function comprimir(obj) {
    const dados = new TextEncoder().encode(JSON.stringify(obj));
    const buf = await new Response(new Blob([dados]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
    let bin = ""; const b = new Uint8Array(buf);
    for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function enviarConvite(d) {
    const m = biblioteca.find(x => x.id === d.musicaId);
    const dur = m ? ((m.fim || m.duracao || 0) - (m.inicio || 0)) : 0;
    const dados = { i: d.id, t: d.titulo, d: Math.round(dur), p: d.parte, q: d.quem, l: await letraParaConvite() };
    let link;
    try { link = PAGINA_DUETO + "#d=" + await comprimir(dados); }
    catch (e) { delete dados.l; link = PAGINA_DUETO + "#d=" + await comprimir(dados).catch(() => ""); }
    const texto = `🎤 Bora fazer um dueto no Altar FX?\n“${d.titulo}”${d.parte !== "Livre" ? ` · sua parte: ${d.parte}` : ""}\n\nAbra o link no celular, permita o microfone e aperte Começar quando eu der o 3, 2, 1. No fim, me mande a sua voz por aqui.\n${link}`;
    if (N.compartilharTexto) N.compartilharTexto(texto);
    else if (navigator.share) navigator.share({ text: texto }).catch(() => { });
  }
  el("kDuetoBtn").onclick = () => {
    if (!musica) { aviso("Escolha uma música primeiro."); return; }
    el("kDuetoMusica").textContent = musica.titulo;
    el("kDuetoNome").value = ler("kDuetoQuem", "");
    const box = el("kDuetoPartes"); box.innerHTML = "";
    PARTES.forEach(p => {
      const l = document.createElement("label");
      l.innerHTML = `<input type="radio" name="kParte"><span></span>`;
      l.querySelector("span").textContent = p;
      l.querySelector("input").checked = p === parteEscolhida;
      l.querySelector("input").onchange = () => { parteEscolhida = p; gravar("kDuetoParte", p); };
      box.appendChild(l);
    });
    el("kModalDueto").classList.remove("oculto");
  };
  el("kDuetoFechar").onclick = () => el("kModalDueto").classList.add("oculto");
  el("kDuetoEnviar").onclick = async () => {
    const quem = el("kDuetoNome").value.trim(); gravar("kDuetoQuem", quem);
    K.dueto = { id: Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 4), musicaId: musica.id, titulo: musica.titulo, parte: parteEscolhida, quem, criado: Date.now() };
    gravar("kDueto", K.dueto);
    el("kModalDueto").classList.add("oculto");
    mostrarDueto();
    try { await enviarConvite(K.dueto); } catch (e) { aviso("Não consegui montar o convite."); }
  };
  el("kDuetoReenviar").onclick = () => { if (K.dueto) enviarConvite(K.dueto).catch(() => aviso("Não consegui montar o convite.")); };
  el("kDuetoSair").onclick = () => { K.dueto = null; gravar("kDueto", null); el("kSemFone").checked = false; mostrarDueto(); };

  // ---------- alinhamento: acha em que ponto da música o convidado começou a gravar
  // O microfone do convidado escuta a música que sai do celular principal. Comparando o "ritmo de volume"
  // dessa gravação com o arquivo da música, descobrimos o deslocamento exato, sem depender de quando ele apertou o botão.
  const SR_AL = 8000, QUADRO = 80, JAN = 256; // quadros de 10 ms, janela de 32 ms
  const FAIXAS = [0, 2, 4, 7, 12, 20, 32, 52, 80, 129]; // faixas de frequência (bins de 31 Hz)
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  /* "impressão digital" do som: energia em 9 faixas a cada 10 ms, sem a tendência lenta (o que importa é o desenho) */
  function assinatura(d) {
    const n = Math.max(0, Math.floor((d.length - JAN) / QUADRO)), nb = FAIXAS.length - 1, B = new Float32Array(n * nb);
    const w = new Float32Array(JAN); for (let i = 0; i < JAN; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / JAN);
    const re = new Float32Array(JAN), im = new Float32Array(JAN);
    for (let q = 0; q < n; q++) {
      for (let i = 0; i < JAN; i++) { re[i] = d[q * QUADRO + i] * w[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < nb; k++) { let e = 0; for (let j = FAIXAS[k]; j < FAIXAS[k + 1]; j++) e += re[j] * re[j] + im[j] * im[j]; B[q * nb + k] = Math.log(1e-8 + e); }
    }
    const R = 25, tmp = new Float32Array(n);
    for (let k = 0; k < nb; k++) {
      let soma = 0; const pre = new Float64Array(n + 1);
      for (let q = 0; q < n; q++) pre[q + 1] = pre[q] + B[q * nb + k];
      for (let q = 0; q < n; q++) { const a = Math.max(0, q - R), b = Math.min(n, q + R); tmp[q] = B[q * nb + k] - (pre[b] - pre[a]) / (2 * R); soma += tmp[q]; }
      const m = soma / (n || 1); let s2 = 0; for (let q = 0; q < n; q++) s2 += (tmp[q] - m) ** 2;
      const dp = Math.sqrt(s2 / (n || 1)) || 1; for (let q = 0; q < n; q++) B[q * nb + k] = (tmp[q] - m) / dp;
    }
    return { B, n, nb };
  }
  function correlacao(M, V, L, passo) {
    const nb = M.nb, m0 = Math.max(0, -L), m1 = Math.min(M.n, V.n - L);
    if (m1 - m0 < Math.min(3000, 0.7 * V.n)) return null; // só vale se boa parte da gravação estiver sobreposta
    let c = 0, cnt = 0;
    for (let q = m0; q < m1; q += passo) { const a = q * nb, b = (q + L) * nb; for (let k = 0; k < nb; k++) c += M.B[a + k] * V.B[b + k]; cnt++; }
    return c / (cnt * nb);
  }
  async function alinhar(vozBlob, g) {
    const m = biblioteca.find(x => x.id === g.musicaId);
    if (!m) throw new Error("música não encontrada");
    const dec = new OfflineAudioContext(1, 1, SR_AL);
    const [mus, voz] = await Promise.all([
      fetch(`/biblioteca/${m.id}/${m.arquivo}`).then(r => r.arrayBuffer()).then(a => dec.decodeAudioData(a)),
      vozBlob.arrayBuffer().then(a => dec.decodeAudioData(a)),
    ]);
    const ANTES = 1500, DEPOIS = 4000; // convidado pode ter começado até 15 s depois ou 40 s antes
    const ini = Math.floor((g.posInicio || 0) / 1000 * SR_AL);
    const segV = mono(voz, 0, Math.min(voz.length, 90 * SR_AL));
    const segM = mono(mus, ini, Math.min(mus.length - ini, segV.length + (ANTES + 100) * QUADRO));
    const M = assinatura(segM), V = assinatura(segV);
    // busca em todos os deslocamentos (amostrando 1 a cada 3 quadros), depois fina em volta do melhor
    const corr = [], lags = [];
    for (let L = -ANTES; L <= DEPOIS; L++) { const c = correlacao(M, V, L, 3); if (c != null) { corr.push(c); lags.push(L); } }
    if (!corr.length) throw new Error("gravação curta demais");
    let iMax = 0; for (let i = 1; i < corr.length; i++) if (corr[i] > corr[iMax]) iMax = i;
    let soma = 0, s2 = 0; for (const c of corr) { soma += c; s2 += c * c; }
    const media = soma / corr.length, dp = Math.sqrt(Math.max(1e-12, s2 / corr.length - media * media));
    let seg = -Infinity; for (let i = 0; i < corr.length; i++) if (Math.abs(lags[i] - lags[iMax]) > 30) seg = Math.max(seg, corr[i]);
    let melhor = lags[iMax], mc = -Infinity;
    for (let L = lags[iMax] - 4; L <= lags[iMax] + 4; L++) { const c = correlacao(M, V, L, 1); if (c != null && c > mc) { mc = c; melhor = L; } }
    const z = (corr[iMax] - media) / dp, folga = (corr[iMax] - seg) / dp;
    return { lag: melhor, confianca: z > 5 && folga > 1 ? "alta" : z > 3.5 ? "média" : "baixa" };
  }

  // ---------- receber a voz (vem do WhatsApp ou do seletor de arquivos)
  async function abrirGravacaoDoDueto(duetoId) {
    if (K.atual && (!duetoId || K.atual.duetoId === duetoId)) return K.atual;
    const todas = ((await tx("readonly", s => s.getAll()).catch(() => [])) || []).sort((a, b) => b.data - a.data);
    const g = (duetoId && todas.find(x => x.duetoId === duetoId)) || (duetoId ? null : todas.find(x => x.duetoId)) || (K.atual || todas[0]);
    if (!g) return null;
    if (K.atual && K.atual.id === g.id) return K.atual;
    K.atual = Object.assign({ latencia: latencia(), sync: 0, vozes: [] }, g, { salvo: true });
    amostras = g.amostras || [];
    return K.atual;
  }
  async function receberVoz(d) {
    if (!d || !d.url) return;
    if (typeof irPara === "function") irPara("cantar");
    const nomeArq = d.nome || "";
    const m = nomeArq.match(/dueto-([a-z0-9]+)-(.+?)\.[a-z0-9]+$/i);
    const duetoId = m ? m[1] : null, quem = m ? m[2].trim() : nomeArq.replace(/\.[^.]+$/, "").slice(0, 30) || "Convidado";
    const g = await abrirGravacaoDoDueto(duetoId);
    if (!g) { aviso("Chegou uma voz de dueto, mas ainda não há gravação sua para juntar. Grave a sua parte primeiro."); return; }
    aviso(`Voz de ${quem} recebida. Acertando o tempo…`);
    let blob;
    try { blob = await fetch(d.url).then(r => { if (!r.ok) throw new Error(); return r.blob(); }); }
    catch (e) { aviso("Não consegui abrir o arquivo recebido."); return; }
    await new Promise(r => setTimeout(r, 60));
    let al;
    try { al = await alinhar(blob, g); }
    catch (e) { aviso("Não consegui ler esse áudio: " + (e.message || "formato?")); return; }
    g.vozes = (g.vozes || []).filter(v => v.arquivo !== d.arquivo);
    g.vozes.push({ id: "V" + Date.now(), nome: quem, blob, lag: al.lag, ajuste: 0, vol: 100, mudo: false, confianca: al.confianca, arquivo: d.arquivo || "" });
    if (g.salvo) await tx("readwrite", s => s.put(Object.assign({}, g))).catch(() => { });
    invalidarMix(); desenharGrafico(true); mostrarResultado(); listar();
    aviso(al.confianca === "baixa"
      ? `Voz de ${quem} adicionada, mas não tive certeza do tempo: ouça e ajuste em "Vozes do dueto".`
      : `Voz de ${quem} adicionada e sincronizada ✓`);
  }
  K.receberVoz = receberVoz;
  el("kAddVoz").onclick = () => { if (N.escolherVozDueto) N.escolherVozDueto(); else aviso("Atualize o Altar FX para usar o dueto."); };

  function desenharVozes() {
    const g = K.atual, box = el("kVozes"); box.innerHTML = "";
    const vozes = (g && g.vozes) || [];
    el("kVozesDica").classList.toggle("oculto", vozes.length > 0);
    vozes.forEach(v => {
      const d = document.createElement("div"); d.className = "k-voz";
      d.innerHTML = `<div class="k-linha"><b style="flex:1"></b><span class="sub">tempo: ${v.confianca}</span><button class="sec" data-a="mudo"></button><button class="perigo" data-a="tirar">✕</button></div>
        <div class="k-linha"><span class="sub">Vol.</span><input type="range" min="0" max="200" value="${v.vol}"><span class="sub" data-t="vol">${v.vol}%</span></div>
        <div class="k-linha"><span class="sub">Tempo</span><button class="sec" data-a="-">−</button><span class="sub" data-t="aj" style="flex:1;text-align:center"></span><button class="sec" data-a="+">+</button></div>`;
      d.querySelector("b").textContent = "🎤 " + v.nome;
      const mudo = d.querySelector('[data-a="mudo"]'), aj = d.querySelector('[data-t="aj"]');
      const pintar = () => { mudo.textContent = v.mudo ? "🔇" : "🔊"; aj.textContent = (v.ajuste > 0 ? "+" : "") + v.ajuste + " ms"; };
      const mudou = () => { pintar(); invalidarMix(); if (g.salvo) tx("readwrite", s => s.put(Object.assign({}, g))).catch(() => { }); if (ouvindo) { pararOuvir(); ouvir(); } };
      pintar();
      mudo.onclick = () => { v.mudo = !v.mudo; mudou(); };
      d.querySelector('[data-a="-"]').onclick = () => { v.ajuste -= 20; mudou(); };
      d.querySelector('[data-a="+"]').onclick = () => { v.ajuste += 20; mudou(); };
      const r = d.querySelector("input");
      r.oninput = () => { d.querySelector('[data-t="vol"]').textContent = r.value + "%"; };
      r.onchange = () => { v.vol = +r.value; mudou(); };
      d.querySelector('[data-a="tirar"]').onclick = () => { if (!confirm(`Tirar a voz de ${v.nome}?`)) return; g.vozes = g.vozes.filter(x => x !== v); desenharVozes(); mudou(); };
      box.appendChild(d);
    });
  }

  // voz que chegou enquanto o app estava fechado
  setTimeout(() => { try { const p = N.vozRecebida ? N.vozRecebida() : ""; if (p) receberVoz(JSON.parse(p)); } catch (e) { } }, 1500);
  const aoNativoAnterior = window.aoNativo;
  window.aoNativo = (evento, d) => {
    if (evento === "voz-recebida") { try { if (N.vozRecebida) N.vozRecebida(); } catch (e) { } receberVoz(d); return; }
    return aoNativoAnterior(evento, d);
  };

  // ============================================================ ao entrar / sair da aba
  const entrarAnterior = window.aoEntrarAba;
  window.aoEntrarAba = aba => {
    if (entrarAnterior) entrarAnterior(aba);
    if (aba === "cantar") { preencherMusicas(); listar(); mostrarLatencia(); mostrarDueto(); desenharGrafico(!gravando && !!K.atual); }
    else { if (gravando) terminar(); pararOuvir(); }
  };
  K.voltar = () => {
    if (gravando) { terminar(); return true; }
    if (!el("kResultado").classList.contains("oculto")) { el("kDescartar").click(); return true; }
    return false;
  };
})();
