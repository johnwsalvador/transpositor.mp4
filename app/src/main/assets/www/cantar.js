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
  let ouvindo = false, lacoOuvir = null;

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
    mostrarTom(); carregarLetra();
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
  function cor(c) { const a = Math.abs(c); return a < 15 ? "#00f0ff" : a < 30 ? "#ffd166" : "#ff2bd6"; }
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
      g.strokeStyle = naEscala ? "rgba(0,240,255,.16)" : "rgba(127,147,181,.06)";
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
    el("kSync").value = g.sync || ler("kSyncPadrao", 0); atualizarSync();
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
      rolarLetra(fr);
      if (e.id === musica.id && !e.tocando) { if (!semSomDesde) semSomDesde = Date.now(); else if (Date.now() - semSomDesde > 1500) terminar(); }
      else semSomDesde = 0;
    }, 50);
  }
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
      };
      desenharGrafico(true);
      mostrarResultado();
    };
    try { recorder.stop(); } catch (e) { desligarMic(); }
  }
  el("kGravar").onclick = () => (gravando ? terminar() : comecar());

  // ============================================================ ouvir: voz por cima do playback
  function atualizarSync() {
    const v = +el("kSync").value;
    el("kSyncTxt").textContent = (v > 0 ? "+" : "") + v + " ms";
    if (K.atual) K.atual.sync = v;
  }
  el("kSync").oninput = () => { atualizarSync(); gravar("kSyncPadrao", +el("kSync").value); };
  el("kSyncM").onclick = () => { el("kSync").value = +el("kSync").value - 20; atualizarSync(); gravar("kSyncPadrao", +el("kSync").value); };
  el("kSyncP").onclick = () => { el("kSync").value = +el("kSync").value + 20; atualizarSync(); gravar("kSyncPadrao", +el("kSync").value); };
  el("kVolVoz").oninput = e => { vozAudio.volume = Math.min(1, e.target.value / 100); };

  function pararOuvir() {
    if (!ouvindo) return;
    ouvindo = false; clearInterval(lacoOuvir); vozAudio.pause(); N.parar(300);
    el("kOuvir").textContent = "▶"; el("kOuvirInfo").textContent = "sincronizado";
  }
  async function ouvir() {
    if (ouvindo) { pararOuvir(); return; }
    const g = K.atual; if (!g) return;
    if (!biblioteca.find(m => m.id === g.musicaId)) { aviso("A música desta gravação não está mais na biblioteca."); return; }
    ouvindo = true; el("kOuvir").textContent = "■"; el("kOuvirInfo").textContent = "preparando…";
    if (vozAudio.src) URL.revokeObjectURL(vozAudio.src);
    vozAudio.src = URL.createObjectURL(g.blob); vozAudio.volume = Math.min(1, el("kVolVoz").value / 100);
    N.tocar(g.musicaId, 50, false);
    let posicionou = false, comecou = false;
    lacoOuvir = setInterval(() => {
      const e = JSON.parse(N.estado());
      if (e.id !== g.musicaId) return;
      if (!posicionou && e.tocando) { N.posicao(g.posInicio / 1000); posicionou = true; return; }
      if (posicionou && !comecou && e.tocando && Math.abs(e.pos - g.posInicio) < 400) {
        vozAudio.currentTime = Math.max(0, (e.pos - g.posInicio - (g.sync || 0)) / 1000);
        vozAudio.play(); comecou = true; el("kOuvirInfo").textContent = "tocando: voz + playback";
      }
      if (comecou && (vozAudio.ended || !e.tocando)) pararOuvir();
    }, 30);
  }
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
      ab.onclick = () => { pararOuvir(); K.atual = Object.assign({}, g, { salvo: true }); amostras = g.amostras || []; desenharGrafico(true); mostrarResultado(); };
      en.onclick = () => enviar(Object.assign({}, g));
      ex.onclick = async () => { if (!confirm(`Excluir a gravação de "${g.titulo}"?`)) return; await tx("readwrite", s => s.delete(g.id)); listar(); };
      box.appendChild(d);
    });
  }
  el("kSalvar").onclick = async () => {
    const g = K.atual; if (!g) return;
    try {
      await tx("readwrite", s => s.put(Object.assign({}, g, { salvo: true })));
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

  // ============================================================ enviar (voz + playback mixados quando possível)
  function wav(amostras, sr) {
    const n = amostras.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, amostras[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([b], { type: "audio/wav" });
  }
  async function mixar(g) {
    const m = biblioteca.find(x => x.id === g.musicaId);
    if (!m || (g.semitons || 0) !== 0) return null; // com tom mudado o playback precisaria ser re-processado
    const sr = 22050, ctx0 = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const [bm, bv] = await Promise.all([
        fetch(`/biblioteca/${m.id}/${m.arquivo}`).then(r => r.arrayBuffer()).then(a => ctx0.decodeAudioData(a)),
        g.blob.arrayBuffer().then(a => ctx0.decodeAudioData(a)),
      ]);
      const dur = Math.min(bv.duration, bm.duration - g.posInicio / 1000);
      const off = new OfflineAudioContext(1, Math.ceil(dur * sr), sr);
      const fm = off.createBufferSource(); fm.buffer = bm;
      const gm = off.createGain(); gm.gain.value = 0.55; fm.connect(gm); gm.connect(off.destination);
      const fv = off.createBufferSource(); fv.buffer = bv;
      const gv = off.createGain(); gv.gain.value = Math.min(1.5, el("kVolVoz").value / 100) * 1.1; fv.connect(gv); gv.connect(off.destination);
      fm.start(0, g.posInicio / 1000);
      const sync = (g.sync || 0) / 1000;
      if (sync >= 0) fv.start(sync, 0); else fv.start(0, -sync);
      const r = await off.startRendering();
      return wav(r.getChannelData(0), sr);
    } catch (e) { return null; } finally { try { ctx0.close(); } catch (e) { } }
  }
  async function enviar(g) {
    aviso("Preparando o arquivo…");
    let blob = await mixar(g), ext = "wav", tipo = "audio/wav";
    if (!blob) {
      blob = g.blob; tipo = g.mime || "audio/webm"; ext = tipo.includes("mp4") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm";
      if ((g.semitons || 0) !== 0) aviso("Com o tom mudado, vai só a sua voz (sem o playback).");
    }
    const nome = (g.titulo || "gravacao").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 50) + " - minha voz." + ext;
    const bytes = new Uint8Array(await blob.arrayBuffer()), PEDACO = 512 * 1024;
    for (let i = 0; i < bytes.length; i += PEDACO) {
      const parte = bytes.subarray(i, i + PEDACO);
      let bin = ""; for (let j = 0; j < parte.length; j += 8192) bin += String.fromCharCode.apply(null, parte.subarray(j, j + 8192));
      N.arquivoParte(nome, btoa(bin), i === 0, i + PEDACO >= bytes.length, tipo);
    }
  }
  el("kEnviar").onclick = () => { if (K.atual) enviar(K.atual); };

  // ============================================================ ao entrar / sair da aba
  const entrarAnterior = window.aoEntrarAba;
  window.aoEntrarAba = aba => {
    if (entrarAnterior) entrarAnterior(aba);
    if (aba === "cantar") { preencherMusicas(); listar(); desenharGrafico(!gravando && !!K.atual); }
    else { if (gravando) terminar(); pararOuvir(); }
  };
  K.voltar = () => {
    if (gravando) { terminar(); return true; }
    if (!el("kResultado").classList.contains("oculto")) { el("kDescartar").click(); return true; }
    return false;
  };
})();
