"use strict";
/* Altar FX — Repertório de cifras: pacote protegido, busca, leitor com transpor e acordes, listas salvas e afinador. */
(function () {
  const R = window.REP = { meta: null, todas: [], porChave: {}, idx: null, aberta: null, desloc: 0, tomOrig: "", ctx: null, artista: null };
  const el = id => document.getElementById(id);
  const semAc = t => (t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const ntx = t => semAc(t).replace(/\s+/g, " ").trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ler = (k, p) => { try { const v = localStorage.getItem(k); return v === null ? p : JSON.parse(v); } catch (e) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const avisar = m => (window.aviso ? window.aviso(m) : console.log(m));

  // ============================================================ banco no aparelho (IndexedDB)
  function abrirDB() {
    if (R._db) return R._db;
    R._db = new Promise((res, rej) => {
      const r = indexedDB.open("altarfx-repertorio", 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        ["kv", "musicas", "importadas"].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return R._db;
  }
  const dbGet = (s, k) => abrirDB().then(d => new Promise((res, rej) => {
    const q = d.transaction(s).objectStore(s).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  }));
  const dbPut = (s, k, v) => abrirDB().then(d => new Promise((res, rej) => {
    const t = d.transaction(s, "readwrite"); t.objectStore(s).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  }));
  /* banco do app de repertório antigo (versão 1.0.6), só para ler o que já estava no aparelho */
  function dbAntigoGet(s, k) {
    return new Promise(res => {
      let r;
      try { r = indexedDB.open("repertorio"); } catch (e) { res(null); return; }
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) { } };
      r.onsuccess = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains(s)) { d.close(); res(null); return; }
        const q = d.transaction(s).objectStore(s).get(k);
        q.onsuccess = () => { res(q.result || null); d.close(); };
        q.onerror = () => { res(null); d.close(); };
      };
      r.onerror = () => res(null);
    });
  }
  const dbTodos = s => abrirDB().then(d => new Promise((res, rej) => {
    const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error);
  }));
  const dbDel = (s, k) => abrirDB().then(d => new Promise((res, rej) => {
    const t = d.transaction(s, "readwrite"); t.objectStore(s).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  }));
  function htmlDaMusica(k) {
    if (k.startsWith("importadas/")) return dbGet("importadas", k).catch(() => null).then(r => r && r.html);
    const ik = k.normalize("NFC");
    return dbGet("musicas", ik).catch(() => null).then(h => h || (R.meta && R.meta.fonte === "antigo" ? dbAntigoGet("musicas", ik) : null));
  }

  // ============================================================ pacote protegido por senha
  function buscarBytes() {
    const get = u => fetch(u, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error("404"); return r.arrayBuffer(); });
    const base = "/cifras-dados/cifras.pacote";
    return get(base).then(b => new Uint8Array(b), () => {
      const partes = [];
      const prox = n => get(base + "." + n).then(b => { partes.push(new Uint8Array(b)); return prox(n + 1); }, () => {
        if (!partes.length) throw new Error("sem-pacote");
        const o = new Uint8Array(partes.reduce((t, p) => t + p.length, 0)); let x = 0;
        partes.forEach(p => { o.set(p, x); x += p.length; }); return o;
      });
      return prox(1);
    });
  }
  async function decifrar(b, senha) {
    if (b[0] !== 67 || b[1] !== 70 || b[2] !== 48 || b[3] !== 49) throw new Error("formato");
    const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
    const k = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b.slice(4, 20), iterations: 200000, hash: "SHA-256" },
      chave, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    let claro;
    try { claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(20, 32) }, k, b.slice(32)); }
    catch (e) { throw new Error("senha"); }
    const txt = await new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    return JSON.parse(txt);
  }
  function guardarPacote(p) {
    return abrirDB().then(d => new Promise((res, rej) => {
      const t = d.transaction(["kv", "musicas"], "readwrite"), m = t.objectStore("musicas");
      m.clear();
      Object.keys(p.musicas).forEach(k => m.put(p.musicas[k], k.normalize("NFC")));
      const meta = { criado: p.criado, dados: p.dados, indice: p.indice, notas: p.notas || {}, youtube: p.youtube || {}, videos: p.videos || {}, fonte: "altar" };
      t.objectStore("kv").put(meta, "meta");
      t.oncomplete = () => res(meta);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error("sem espaço no aparelho"));
    }));
  }
  function pedirSenha() {
    return new Promise(res => {
      const m = el("rpModalSenha"), s = el("rpSenha");
      s.value = ""; el("rpSenhaErro").textContent = ""; m.classList.remove("oculto");
      setTimeout(() => s.focus(), 60);
      const fim = v => { m.classList.add("oculto"); res(v); };
      el("rpSenhaOk").onclick = () => { if (s.value.length < 1) { el("rpSenhaErro").textContent = "Digite a senha."; return; } fim(s.value); };
      el("rpSenhaCancelar").onclick = () => fim(null);
      s.onkeydown = e => { if (e.key === "Enter") el("rpSenhaOk").click(); };
    });
  }
  async function importarPacote() {
    let bytes;
    try { status("Lendo o pacote…", true); bytes = await buscarBytes(); }
    catch (e) { status("Não encontrei o pacote. Toque em Importar pacote e escolha o arquivo cifras.pacote."); return; }
    for (;;) {
      const senha = await pedirSenha();
      if (!senha) { status(R.meta ? "" : "Importação cancelada."); return; }
      try {
        status("Abrindo as cifras… (pode levar alguns segundos)", true);
        const p = await decifrar(bytes, senha);
        status(`Guardando ${Object.keys(p.musicas).length.toLocaleString("pt-BR")} cifras no aparelho…`, true);
        const meta = await guardarPacote(p);
        usarMeta(meta);
        avisar("Pronto! As cifras estão no aparelho e funcionam sem internet.");
        return;
      } catch (e) {
        if (e.message === "senha") { avisar("Senha incorreta. Tente de novo."); continue; }
        status("Não foi possível abrir o pacote: " + e.message);
        return;
      }
    }
  }

  // ============================================================ carregar o repertório
  function usarMeta(m) {
    R.meta = m; R.todas = []; R.porChave = {}; R.idx = null;
    (m.dados || []).forEach(d => d.musicas.forEach(mu => {
      const k = d.pasta + "/" + mu.arquivo;
      if (R.porChave[k]) return;
      const it = { k, ik: k.normalize("NFC"), titulo: mu.titulo, artista: d.artista, tom: mu.tom || "", nt: ntx(mu.titulo), na: ntx(d.artista) };
      R.porChave[k] = it; R.todas.push(it);
    }));
    incluirImportadas(); montarSelect();
    const dt = new Date(m.criado || Date.now()).toLocaleDateString("pt-BR");
    status(`${R.todas.length.toLocaleString("pt-BR")} cifras · pacote de ${dt}`);
    el("rpBaixar").textContent = "☁ Atualizar cifras";
    setTimeout(montarIndice, 400);
    desenharLista(); desenharListaAtual(); desenharSalvas();
  }
  /* cifras importadas pelo link entram como um "artista" próprio */
  R.importadas = [];
  function itemImportada(x) {
    return { k: x.k, ik: x.k, titulo: x.titulo, artista: x.artista || "Importada", tom: x.tom || "", nt: ntx(x.titulo), na: ntx(x.artista), imp: true, url: x.url || "" };
  }
  function incluirImportadas() {
    R.todas = R.todas.filter(it => !it.imp);
    Object.keys(R.porChave).forEach(k => { if (k.startsWith("importadas/")) delete R.porChave[k]; });
    R.importadas.slice().sort((a, b) => a.titulo.localeCompare(b.titulo, "pt")).forEach(x => {
      const it = itemImportada(x); R.porChave[it.k] = it; R.todas.unshift(it);
      if (R.idx) R.idx[it.ik] = { ln: ntx(x.ln), cn: ntx(x.cn) };
    });
  }
  function montarSelect() {
    const sel = el("rpArtista"), ant = ler("rpArtista", ""), dados = R.meta ? R.meta.dados : [];
    sel.innerHTML = `<option value="">Todos os artistas (${R.todas.length.toLocaleString("pt-BR")})</option>` +
      (R.importadas.length ? `<option value="imp">⭐ Minhas cifras importadas (${R.importadas.length})</option>` : "") +
      dados.map((d, i) => `<option value="${i}">${esc(d.artista)} (${d.musicas.length})</option>`).join("");
    if (ant === "imp" && R.importadas.length) sel.value = "imp";
    else { const i = dados.findIndex(d => d.pasta === ant); sel.value = i >= 0 ? String(i) : ""; }
  }
  /* índice de letras e acordes para a busca por trecho (montado aos poucos) */
  function montarIndice() {
    if (R.idx) return;
    const ks = Object.keys((R.meta && R.meta.indice) || {}), idx = {};
    R.importadas.forEach(x => { idx[x.k] = { ln: ntx(x.ln), cn: ntx(x.cn) }; });
    let i = 0;
    (function passo() {
      const fim = Math.min(ks.length, i + 400);
      for (; i < fim; i++) { const x = R.meta.indice[ks[i]]; idx[ks[i].normalize("NFC")] = { ln: ntx(x[0]), cn: ntx(x[1]) }; }
      if (i < ks.length) setTimeout(passo, 0); else { R.idx = idx; if (el("rpBusca").value.trim()) desenharLista(); }
    })();
  }
  function status(t, carregando) {
    el("rpStatus").innerHTML = (carregando ? '<span class="carregando"></span>' : "") + esc(t);
  }
  async function iniciar() {
    migrarListas();
    R.importadas = await dbTodos("importadas").catch(() => []);
    let m = await dbGet("kv", "meta").catch(() => null);
    if (!m) {
      const a = await dbAntigoGet("kv", "pacote");
      if (a && a.dados) { m = Object.assign({}, a, { fonte: "antigo" }); dbPut("kv", "meta", m).catch(() => { }); }
    }
    if (m) usarMeta(m);
    else {
      incluirImportadas(); montarSelect(); setTimeout(montarIndice, 300); desenharLista();
      status(R.importadas.length ? `${R.importadas.length} cifra(s) importada(s) · baixe o repertório completo abaixo` : "Baixe o repertório de cifras para usar no celular.");
      desenharListaAtual(); desenharSalvas();
    }
  }

  // ============================================================ busca e lista de músicas
  function desenharLista() {
    const ul = el("rpMusicas");
    if (!R.todas.length) { ul.innerHTML = ""; el("rpContagem").textContent = ""; return; }
    const q = ntx(el("rpBusca").value);
    let res = [];
    if (q) {
      const nome = [], letra = [], cifra = [];
      R.todas.forEach(it => {
        if (it.nt.includes(q) || it.na.includes(q)) { nome.push({ it, tipo: "" }); return; }
        if (!R.idx || q.length < 3) return;
        const x = R.idx[it.ik]; if (!x) return;
        if (x.ln.includes(q)) letra.push({ it, tipo: "letra" }); else if (x.cn.includes(q)) cifra.push({ it, tipo: "acordes" });
      });
      res = nome.concat(letra, cifra);
      el("rpContagem").textContent = res.length ? `${res.length} encontrada(s)` + (!R.idx && q.length >= 3 ? " · preparando a busca por letra…" : "") : "Nada encontrado.";
    } else {
      const v = el("rpArtista").value, d = R.meta && v !== "imp" ? R.meta.dados[v] : null;
      if (v === "imp") {
        res = R.todas.filter(it => it.imp).map(it => ({ it, tipo: "" }));
        el("rpContagem").textContent = `Minhas cifras importadas: ${res.length}`;
      } else {
        res = (d ? d.musicas.map(mu => R.porChave[d.pasta + "/" + mu.arquivo]) : []).filter(Boolean).map(it => ({ it, tipo: "" }));
        el("rpContagem").textContent = d ? `${d.artista}: ${res.length} músicas` : "Escolha um artista ou digite o nome, um trecho da letra ou dos acordes.";
      }
    }
    ul.innerHTML = "";
    res.slice(0, 150).forEach(r => {
      const it = r.it, li = document.createElement("div");
      li.className = "item rp-item" + (R.aberta === it.k ? " ativo" : "");
      const naLista = R.lista.itens.some(x => x.k === it.k);
      li.innerHTML = `<div class="rp-txt"><b></b><span class="sub"></span></div><button class="sec rp-add${naLista ? " on" : ""}" title="Lista do dia">${naLista ? "✓" : "＋"}</button>`;
      li.querySelector("b").textContent = it.titulo;
      li.querySelector(".sub").textContent = [it.artista, it.tom ? "Tom " + it.tom : "", r.tipo ? "achada na " + r.tipo : ""].filter(Boolean).join(" · ");
      li.onclick = () => {
        const pos = R.lista.itens.findIndex(x => x.k === it.k);
        abrirMusica(it.k, pos >= 0 ? (R.lista.itens[pos].desloc || 0) : 0, pos >= 0 ? { pos } : null);
      };
      li.querySelector("button").onclick = ev => { ev.stopPropagation(); alternarNaLista(it); };
      ul.appendChild(li);
    });
    if (res.length > 150) ul.insertAdjacentHTML("beforeend", `<div class="sub" style="padding:8px">Mostrando 150 de ${res.length}. Refine a busca.</div>`);
  }
  let tBusca;
  el("rpBusca").addEventListener("input", () => { clearTimeout(tBusca); tBusca = setTimeout(desenharLista, 180); });
  el("rpArtista").onchange = () => {
    const v = el("rpArtista").value, d = R.meta && v !== "imp" ? R.meta.dados[v] : null;
    gravar("rpArtista", v === "imp" ? "imp" : d ? d.pasta : "");
    el("rpBusca").value = ""; desenharLista();
  };
  el("rpImportar").onclick = () => (window.Nativo && Nativo.importarPacoteCifras ? Nativo.importarPacoteCifras() : importarPacote());
  /* baixa o pacote guardado no GitHub e, em seguida, pede a senha e importa */
  el("rpBaixar").onclick = () => {
    if (!(window.Nativo && Nativo.baixarPacoteCifras)) { importarPacote(); return; }
    el("rpBaixar").disabled = true;
    status("Baixando as cifras do GitHub…", true);
    el("rpBarra").style.display = "block"; el("rpBarra").firstElementChild.style.width = "2%";
    Nativo.baixarPacoteCifras();
  };
  R.progressoDownload = d => {
    el("rpBarra").style.display = "block";
    if (d.progresso >= 0) el("rpBarra").firstElementChild.style.width = Math.max(2, d.progresso) + "%";
    status(`Baixando as cifras do GitHub… ${d.progresso >= 0 ? d.progresso + "%" : d.mb.toFixed(1) + " MB"}`, true);
  };
  R.fimDownload = ok => { el("rpBaixar").disabled = false; el("rpBarra").style.display = "none"; if (!ok) status(R.meta ? "" : "Não foi possível baixar. Confira a internet e tente de novo."); };

  // ============================================================ leitor de cifra
  const SUS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], BEM = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const IDXN = { C: 0, "B#": 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4, F: 5, "E#": 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11, Cb: 11 };
  const norm = x => { x = ((x % 12) + 12) % 12; return x > 6 ? x - 12 : x; };
  function bemol(d) {
    const m = R.tomOrig.match(/^([A-G][#b]?)(m?)/);
    if (!m || IDXN[m[1]] === undefined) return /b/.test(R.tomOrig);
    const i = ((IDXN[m[1]] + d) % 12 + 12) % 12;
    return m[2] ? [2, 7, 0, 5, 10, 3].includes(i) : [5, 10, 3, 8, 1, 6].includes(i);
  }
  const nota = (n, d, b) => { const i = IDXN[n]; return i === undefined ? n : (b ? BEM : SUS)[((i + d) % 12 + 12) % 12]; };
  const transp = (a, d, b) => a.replace(/^([A-G][#b]?)/, m => nota(m, d, b)).replace(/\/([A-G][#b]?)/, (m, n) => "/" + nota(n, d, b));

  function aplicarTom() {
    const b = bemol(R.desloc);
    el("rpCifra").querySelectorAll(".c").forEach(c => {
      const o = c.getAttribute("data-o") || c.textContent;
      c.textContent = R.desloc === 0 ? o : transp(o, R.desloc, b);
    });
    el("rpDesloc").textContent = (R.desloc > 0 ? "+" : "") + R.desloc;
    el("rpTomTxt").textContent = R.tomOrig ? (R.desloc ? `${R.tomOrig} → ${transp(R.tomOrig, R.desloc, b)}` : R.tomOrig) : (R.desloc ? "transposta" : "não informado");
    if (R.ctx && R.lista.itens[R.ctx.pos]) { R.lista.itens[R.ctx.pos].desloc = R.desloc; salvarListaAtual(false); }
  }
  function transpor(n) { R.desloc = norm(Math.round(n)); aplicarTom(); }

  function ajustarLargura() {
    const box = el("rpCifra"), base = 15 * (R.zoom || 1);
    box.style.fontSize = base + "px";
    for (let i = 0; i < 4 && box.scrollWidth > box.clientWidth + 1; i++) {
      const f = Math.max(8, parseFloat(box.style.fontSize) * box.clientWidth / box.scrollWidth * 0.98);
      box.style.fontSize = f + "px"; if (f <= 8) break;
    }
  }
  R.zoom = ler("rpZoom", 1);

  async function abrirMusica(k, desloc, ctx) {
    const it = R.porChave[k]; if (!it) return false;
    R.aberta = k; R.ctx = ctx; R.desloc = norm(desloc || 0);
    el("rpPainel").classList.add("oculto"); el("rpLeitor").classList.remove("oculto");
    if (typeof irPara === "function" && abaAtual !== "cifras") irPara("cifras");
    trocarSub("repertorio", true);
    el("rpTitulo").textContent = it.titulo; el("rpArtistaTxt").textContent = it.artista;
    el("rpCifra").innerHTML = '<div class="sub"><span class="carregando"></span>Abrindo…</div>';
    atualizarNav();
    const h = await htmlDaMusica(k);
    if (R.aberta !== k) return true;
    if (!h) { el("rpCifra").innerHTML = '<div class="sub">Esta cifra não veio no pacote. Gere um pacote novo no PC.</div>'; return true; }
    const doc = new DOMParser().parseFromString(h, "text/html");
    const main = doc.querySelector("main.cifra") || doc.querySelector(".cifra") || doc.body;
    main.querySelectorAll("script,style,button").forEach(x => x.remove());
    const tb = doc.querySelector(".tom b"), tt = tb ? tb.textContent.trim() : "";
    R.tomOrig = /^[A-G][#b]?m?/.test(tt) ? tt.match(/^[A-G][#b]?m?/)[0] : (it.tom || "");
    el("rpCifra").innerHTML = main.innerHTML;
    el("rpCifra").querySelectorAll(".c").forEach(c => { c.onclick = () => mostrarAcorde(c.textContent.trim()); });
    const obs = it.imp ? (it.url ? "Importada de " + it.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "Cifra importada") : (R.meta && R.meta.notas && R.meta.notas[it.ik]);
    el("rpExcluir").classList.toggle("oculto", !it.imp);
    el("rpNota").textContent = obs || ""; el("rpNota").classList.toggle("oculto", !obs);
    aplicarTom(); ajustarLargura();
    window.scrollTo({ top: 0 });
    desenharLista();
    return true;
  }
  function fecharLeitor() {
    R.aberta = null; R.ctx = null;
    el("rpLeitor").classList.add("oculto"); el("rpPainel").classList.remove("oculto");
    desenharLista();
  }
  function atualizarNav() {
    const c = R.ctx, n = R.lista.itens.length;
    el("rpNav").classList.toggle("oculto", !c);
    if (c) el("rpPosLista").textContent = `${c.pos + 1} de ${n}`;
    const naLista = R.lista.itens.some(x => x.k === R.aberta);
    el("rpAddLista").textContent = naLista ? "✓ Na lista" : "＋ Lista";
  }
  function irItem(i) {
    const it = R.lista.itens[i]; if (!it) return;
    abrirMusica(it.k, it.desloc || 0, { pos: i });
  }
  el("rpFechar").onclick = fecharLeitor;
  el("rpAnt").onclick = () => { if (R.ctx && R.ctx.pos > 0) irItem(R.ctx.pos - 1); };
  el("rpProx").onclick = () => { if (R.ctx && R.ctx.pos < R.lista.itens.length - 1) irItem(R.ctx.pos + 1); };
  el("rpDesce").onclick = () => transpor(R.desloc - 1);
  el("rpSobe").onclick = () => transpor(R.desloc + 1);
  el("rpZera").onclick = () => transpor(0);
  el("rpZm").onclick = () => { R.zoom = Math.max(0.7, Math.round((R.zoom - 0.1) * 10) / 10); gravar("rpZoom", R.zoom); ajustarLargura(); };
  el("rpZp").onclick = () => { R.zoom = Math.min(2.2, Math.round((R.zoom + 0.1) * 10) / 10); gravar("rpZoom", R.zoom); ajustarLargura(); };
  el("rpAddLista").onclick = () => {
    const it = R.porChave[R.aberta]; if (!it) return;
    alternarNaLista(it);
    const pos = R.lista.itens.findIndex(x => x.k === it.k);
    R.ctx = pos >= 0 ? { pos } : null; atualizarNav();
  };
  el("rpAcordes").onclick = gradeAcordes;
  el("rpTocar").onclick = () => el("bcTocarEsta").click();
  window.addEventListener("resize", () => { if (R.aberta) ajustarLargura(); });

  // ============================================================ listas (repertórios do culto)
  R.lista = ler("rpListaAtual", null) || { nome: "", itens: [], idSalva: null, sujo: false };
  R.salvas = ler("rpListas", []);
  function migrarListas() {
    if (ler("rpMigrado", false)) return;
    const antigas = ler("listasSalvas", []), atualAnt = ler("listaDoDia", null);
    const conv = it => ({ k: it.k, titulo: it.titulo, artista: it.artista, desloc: 0 });
    if (Array.isArray(antigas) && antigas.length && !R.salvas.length)
      R.salvas = antigas.map(s => ({ id: s.id || "L" + Date.now() + Math.random(), nome: s.nome, itens: (s.itens || []).map(conv), atualizada: s.atualizada || Date.now() }));
    if (atualAnt && atualAnt.itens && atualAnt.itens.length && !R.lista.itens.length)
      R.lista = { nome: atualAnt.nome || "", itens: atualAnt.itens.map(conv), idSalva: atualAnt.idSalva || null, sujo: !!atualAnt.sujo };
    gravar("rpListas", R.salvas); gravar("rpListaAtual", R.lista); gravar("rpMigrado", true);
  }
  function salvarListaAtual(marcarSujo) { if (marcarSujo !== false) R.lista.sujo = true; gravar("rpListaAtual", R.lista); }
  function proximoDomingo() {
    const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    return "Culto de domingo " + d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  }
  function alternarNaLista(it) {
    const i = R.lista.itens.findIndex(x => x.k === it.k);
    if (i >= 0) { R.lista.itens.splice(i, 1); avisar(`"${it.titulo}" saiu da lista`); }
    else { R.lista.itens.push({ k: it.k, titulo: it.titulo, artista: it.artista, desloc: R.aberta === it.k ? R.desloc : 0 }); avisar(`"${it.titulo}" entrou na lista (${R.lista.itens.length})`); }
    salvarListaAtual(); desenharLista(); desenharListaAtual();
  }
  function desenharListaAtual() {
    el("rpSubListas").textContent = `📋 Listas (${R.lista.itens.length})`;
    el("rpNomeLista").value = R.lista.nome || "";
    el("rpNomeLista").placeholder = proximoDomingo();
    const s = R.lista.idSalva && R.salvas.find(x => x.id === R.lista.idSalva);
    el("rpEstadoLista").textContent = !R.lista.itens.length ? "Lista vazia: toque em ＋ nas músicas do Repertório."
      : s ? (R.lista.sujo ? `Alterada — salve para atualizar "${s.nome}"` : `Salva como "${s.nome}"`) : "Ainda não salva";
    const box = el("rpItensLista"); box.innerHTML = "";
    R.lista.itens.forEach((x, i) => {
      const d = document.createElement("div");
      d.className = "item rp-item" + (R.ctx && R.ctx.pos === i && R.aberta === x.k ? " ativo" : "");
      d.innerHTML = `<span class="rp-num">${i + 1}</span><div class="rp-txt"><b></b><span class="sub"></span></div>
        <div class="rp-ord"><button class="sec" title="Subir">▲</button><button class="sec" title="Descer">▼</button><button class="perigo" title="Tirar">✕</button></div>`;
      d.querySelector("b").textContent = x.titulo;
      d.querySelector(".sub").textContent = x.artista + (x.desloc ? ` · tom ${x.desloc > 0 ? "+" : ""}${x.desloc}` : "");
      const [up, dn, rm] = d.querySelectorAll("button");
      up.onclick = ev => { ev.stopPropagation(); mover(i, i - 1); };
      dn.onclick = ev => { ev.stopPropagation(); mover(i, i + 1); };
      rm.onclick = ev => { ev.stopPropagation(); R.lista.itens.splice(i, 1); salvarListaAtual(); desenharListaAtual(); desenharLista(); };
      d.onclick = () => irItem(i);
      box.appendChild(d);
    });
  }
  function mover(de, para) {
    if (para < 0 || para >= R.lista.itens.length) return;
    const x = R.lista.itens.splice(de, 1)[0]; R.lista.itens.splice(para, 0, x);
    salvarListaAtual(); desenharListaAtual();
  }
  el("rpNomeLista").oninput = e => { R.lista.nome = e.target.value; salvarListaAtual(); el("rpEstadoLista").textContent = "Alterada"; };
  el("rpSalvar").onclick = () => {
    if (!R.lista.itens.length) { avisar("A lista está vazia."); return; }
    const nome = (R.lista.nome || "").trim() || proximoDomingo();
    R.lista.nome = nome;
    let s = R.lista.idSalva && R.salvas.find(x => x.id === R.lista.idSalva);
    if (!s) {
      const igual = R.salvas.find(x => x.nome.toLowerCase() === nome.toLowerCase());
      if (igual) { if (!confirm(`Já existe uma lista chamada "${igual.nome}". Substituir?`)) return; s = igual; }
    }
    const copia = JSON.parse(JSON.stringify(R.lista.itens));
    if (s) Object.assign(s, { nome, itens: copia, atualizada: Date.now() });
    else { s = { id: "L" + Date.now(), nome, itens: copia, atualizada: Date.now() }; R.salvas.push(s); }
    R.lista.idSalva = s.id; R.lista.sujo = false;
    const ok = gravar("rpListas", R.salvas); gravar("rpListaAtual", R.lista);
    desenharListaAtual(); desenharSalvas();
    avisar(ok ? `Repertório "${nome}" salvo` : "Não consegui salvar (memória cheia?)");
  };
  const podeTrocar = () => !(R.lista.sujo && R.lista.itens.length) || confirm("A lista atual tem alterações não salvas. Continuar mesmo assim?");
  el("rpNova").onclick = () => { if (!podeTrocar()) return; R.lista = { nome: "", itens: [], idSalva: null, sujo: false }; salvarListaAtual(false); desenharListaAtual(); desenharLista(); };
  el("rpApresentar").onclick = () => { if (!R.lista.itens.length) { avisar("Monte a lista primeiro."); return; } irItem(0); };
  el("rpCopiar").onclick = () => copiarLista(R.lista);

  function copiarLista(l) {
    const txt = `🎼 ${l.nome || "Repertório"}\n` + l.itens.map((x, i) => `${i + 1}. ${x.titulo} — ${x.artista}${x.desloc ? ` (tom ${x.desloc > 0 ? "+" : ""}${x.desloc})` : ""}`).join("\n");
    const ok = () => avisar("Lista copiada. Cole no WhatsApp ou onde quiser.");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, () => prompt("Copie a lista:", txt));
    else prompt("Copie a lista:", txt);
  }
  function desenharSalvas() {
    el("rpQtdSalvas").textContent = R.salvas.length;
    const box = el("rpSalvas"); box.innerHTML = "";
    if (!R.salvas.length) { box.innerHTML = '<span class="sub">Nenhum repertório salvo ainda. Monte a lista e toque em 💾 Salvar.</span>'; return; }
    R.salvas.slice().sort((a, b) => b.atualizada - a.atualizada).forEach(s => {
      const d = document.createElement("div");
      d.className = "rp-salva" + (R.lista.idSalva === s.id ? " ativa" : "");
      const dt = new Date(s.atualizada).toLocaleDateString("pt-BR");
      d.innerHTML = `<div class="rp-txt"><b></b><span class="sub">${s.itens.length} músicas · ${dt}</span></div>
        <div class="rp-acoes-salva"><button class="sec">Abrir</button><button class="sec" title="Renomear">✎</button><button class="sec" title="Duplicar">⧉</button><button class="sec" title="Copiar como texto">📋</button><button class="perigo" title="Excluir">✕</button></div>`;
      d.querySelector("b").textContent = s.nome;
      const [ab, rn, dp, cp, ex] = d.querySelectorAll("button");
      ab.onclick = () => {
        if (!podeTrocar()) return;
        R.lista = { nome: s.nome, itens: JSON.parse(JSON.stringify(s.itens)), idSalva: s.id, sujo: false };
        salvarListaAtual(false); desenharListaAtual(); desenharSalvas(); desenharLista();
        avisar(`Repertório "${s.nome}" aberto`);
        el("rpSecAtual").scrollIntoView({ behavior: "smooth" });
      };
      rn.onclick = () => {
        const n = prompt("Novo nome:", s.nome); if (!n || !n.trim()) return;
        s.nome = n.trim(); s.atualizada = Date.now(); if (R.lista.idSalva === s.id) { R.lista.nome = s.nome; salvarListaAtual(false); }
        gravar("rpListas", R.salvas); desenharSalvas(); desenharListaAtual();
      };
      dp.onclick = () => {
        R.salvas.push({ id: "L" + Date.now(), nome: s.nome + " (cópia)", itens: JSON.parse(JSON.stringify(s.itens)), atualizada: Date.now() });
        gravar("rpListas", R.salvas); desenharSalvas(); avisar("Repertório duplicado");
      };
      cp.onclick = () => copiarLista(s);
      ex.onclick = () => {
        if (!confirm(`Excluir o repertório "${s.nome}"? Isso não pode ser desfeito.`)) return;
        R.salvas = R.salvas.filter(x => x.id !== s.id);
        if (R.lista.idSalva === s.id) { R.lista.idSalva = null; R.lista.sujo = true; salvarListaAtual(false); }
        gravar("rpListas", R.salvas); desenharSalvas(); desenharListaAtual();
      };
      box.appendChild(d);
    });
  }

  // ============================================================ acordes (violão, viola, teclado)
  let INSTR = ler("rpInstr", "violao"), AFV = ler("rpAfinViola", "cebolao_mi"), AC = null;
  const posDe = (a, max) => INSTR === "viola" ? ACORDES.viola(a, max, AFV) : ACORDES.violao(a, max);
  const cordasDe = () => INSTR === "viola" ? ACORDES.VIOLA[AFV].cordas : null;
  function svgViolao(p, pequeno, cordas) {
    cordas = cordas || [40, 45, 50, 55, 59, 64]; const NC = cordas.length;
    const v = p.casas, fr = v.filter(x => x !== "x" && x > 0), mx = fr.length ? Math.max(...fr) : 0, mn = fr.length ? Math.min(...fr) : 0;
    const naMin = []; v.forEach((x, i) => { if (x === mn && mn > 0) naMin.push(i); });
    let pb = 0;
    if (naMin.length >= 2) {
      const b0 = naMin[0], b1 = naMin[naMin.length - 1]; let cobre = true;
      for (let q = b0; q <= b1; q++) if (v[q] !== "x" && v[q] < mn) cobre = false;
      if (cobre && (fr.length > 4 || b1 - b0 >= 3 || (NC < 6 && b1 - b0 >= 2 && fr.length >= 4))) pb = mn;
    }
    const base = mx <= 5 ? 1 : mn, W = 150, X0 = 25, DX = 100 / (NC - 1), Y0 = 34, DY = 26, n = 5, h = Y0 + DY * n + 30, o = [];
    o.push(`<svg viewBox="0 0 ${W} ${h}" width="${pequeno ? 110 : 190}" xmlns="http://www.w3.org/2000/svg">`);
    for (let i = 0; i < NC; i++) o.push(`<line class="dg-corda" x1="${X0 + i * DX}" y1="${Y0}" x2="${X0 + i * DX}" y2="${Y0 + DY * n}" stroke-width="${1.6 - i * (0.75 / NC)}"/>`);
    for (let j = 0; j <= n; j++) o.push(`<line class="dg-traste" x1="${X0}" y1="${Y0 + j * DY}" x2="${X0 + (NC - 1) * DX}" y2="${Y0 + j * DY}" stroke-width="${j === 0 && base === 1 ? 5 : 1.2}"/>`);
    if (base > 1) o.push(`<text class="dg-txt" x="${X0 - 6}" y="${Y0 + DY * 0.65}" text-anchor="end">${base}ª</text>`);
    if (pb) {
      const cs = []; v.forEach((x, i) => { if (x === pb) cs.push(i); });
      const a0 = cs[0], a1 = cs[cs.length - 1], yb = Y0 + (pb - base + 0.5) * DY;
      o.push(`<rect class="dg-pestana" x="${X0 + a0 * DX - 7}" y="${yb - 7}" width="${(a1 - a0) * DX + 14}" height="14" rx="7"/>`);
    }
    v.forEach((x, i) => {
      const cx = X0 + i * DX;
      if (x === "x") o.push(`<text class="dg-x" x="${cx}" y="${Y0 - 10}" text-anchor="middle">×</text>`);
      else if (x === 0) o.push(`<circle class="dg-solta" cx="${cx}" cy="${Y0 - 14}" r="5"/>`);
      else if (x !== pb) o.push(`<circle class="dg-dedo" cx="${cx}" cy="${Y0 + (x - base + 0.5) * DY}" r="8"/>`);
      if (x !== "x" && !pequeno) o.push(`<text class="dg-txt" x="${cx}" y="${Y0 + DY * n + 18}" text-anchor="middle">${(AC && AC.usaB ? ACORDES.NB : ACORDES.NS)[(cordas[i] + x) % 12]}</text>`);
    });
    o.push("</svg>"); return o.join("");
  }
  function svgTeclado(a, pequeno) {
    const brancas = [0, 2, 4, 5, 7, 9, 11], pretas = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 }, W = pequeno ? 11 : 20, H = pequeno ? 60 : 110, nB = 14, o = [], notas = {};
    a.int.forEach(i => { let m = 12 + a.raiz + i; while (m >= 24) m -= 12; notas[m] = 1; });
    const mb = a.baixo, nm = a.usaB ? ACORDES.NB : ACORDES.NS;
    o.push(`<svg viewBox="0 0 ${nB * W + 2} ${H + (pequeno ? 2 : 18)}" width="${pequeno ? 110 : Math.min(320, nB * W + 2)}" xmlns="http://www.w3.org/2000/svg">`);
    let k = 0;
    for (let m = 0; m < 24; m++) {
      if (!brancas.includes(m % 12)) continue;
      o.push(`<rect class="tb${m === mb ? " baixo" : notas[m] ? " on" : ""}" x="${1 + k * W}" y="1" width="${W}" height="${H}" rx="2"/>`);
      if (!pequeno && (notas[m] || m === mb)) o.push(`<text class="tk" x="${1 + k * W + W / 2}" y="${H - 8}" text-anchor="middle">${nm[m % 12]}</text>`);
      k++;
    }
    for (let m = 0; m < 24; m++) {
      const pc = m % 12; if (!(pc in pretas)) continue;
      const x = 1 + (Math.floor(m / 12) * 7 + pretas[pc]) * W - W * 0.32;
      o.push(`<rect class="tp${m === mb ? " baixo" : notas[m] ? " on" : ""}" x="${x}" y="1" width="${W * 0.64}" height="${H * 0.6}" rx="2"/>`);
      if (!pequeno && (notas[m] || m === mb)) o.push(`<text class="tk" x="${x + W * 0.32}" y="${H * 0.6 - 6}" text-anchor="middle">${nm[pc]}</text>`);
    }
    o.push("</svg>"); return o.join("");
  }
  function trocarInstr(i) {
    INSTR = i; gravar("rpInstr", i);
    el("rpAfinViola").classList.toggle("oculto", i !== "viola");
    document.querySelectorAll("#rpInstrs button").forEach(b => b.classList.toggle("on", b.dataset.i === i));
  }
  function desenharAcorde() {
    const A = AC; if (!A) return;
    el("rpGrade").innerHTML = "";
    el("rpAcNome").textContent = A.nome;
    el("rpAcNotas").textContent = A.a ? "Notas: " + A.a.nomes.join(" – ") + (A.a.baixo !== A.a.raiz ? " · baixo: " + A.a.nomeBaixo : "") : "Não reconheci este acorde.";
    if (!A.a) { el("rpAcDesenho").innerHTML = ""; el("rpAcNav").classList.add("oculto"); return; }
    if (INSTR === "teclado") { el("rpAcDesenho").innerHTML = svgTeclado(A.a); el("rpAcNav").classList.add("oculto"); return; }
    if (A.posInstr !== INSTR + AFV) { A.pos = posDe(A.a, 4); A.i = 0; A.posInstr = INSTR + AFV; }
    if (!A.pos.length) { el("rpAcDesenho").innerHTML = '<p class="sub">Sem posição encontrada.</p>'; el("rpAcNav").classList.add("oculto"); return; }
    el("rpAcDesenho").innerHTML = svgViolao(A.pos[A.i], false, cordasDe());
    el("rpAcNav").classList.toggle("oculto", A.pos.length < 2);
    el("rpAcPos").textContent = `posição ${A.i + 1} de ${A.pos.length}`;
  }
  function mostrarAcorde(txt) {
    const a = ACORDES.analisar(txt);
    AC = { nome: txt, a, pos: [], posInstr: "", i: 0, usaB: a && a.usaB };
    trocarInstr(INSTR); desenharAcorde(); el("rpModalAcorde").classList.remove("oculto");
  }
  function gradeAcordes() {
    const vis = {}, lista = [];
    el("rpCifra").querySelectorAll(".c").forEach(c => { const t = c.textContent.trim(); if (t && !vis[t]) { vis[t] = 1; lista.push(t); } });
    if (!lista.length) { avisar("Não encontrei acordes nesta cifra."); return; }
    AC = null; trocarInstr(INSTR);
    el("rpAcNome").textContent = "Acordes da música"; el("rpAcNotas").textContent = "Toque num acorde para ver maior e outras posições.";
    el("rpAcDesenho").innerHTML = ""; el("rpAcNav").classList.add("oculto");
    const g = el("rpGrade"); g.innerHTML = "";
    lista.forEach(t => {
      const a = ACORDES.analisar(t), b = document.createElement("button");
      let svg = "?";
      if (a) { if (INSTR === "teclado") svg = svgTeclado(a, true); else { const ps = posDe(a, 1); svg = ps.length ? svgViolao(ps[0], true, cordasDe()) : "?"; } }
      b.innerHTML = `<b>${esc(t)}</b>${svg}`; b.onclick = () => mostrarAcorde(t); g.appendChild(b);
    });
    el("rpModalAcorde").classList.remove("oculto");
  }
  document.querySelectorAll("#rpInstrs button").forEach(b => b.onclick = () => {
    trocarInstr(b.dataset.i);
    if (el("rpGrade").innerHTML) gradeAcordes(); else desenharAcorde();
  });
  (function () {
    const s = el("rpAfinViola");
    Object.keys(ACORDES.VIOLA).forEach(k => s.insertAdjacentHTML("beforeend", `<option value="${k}">${esc(ACORDES.VIOLA[k].nome)}</option>`));
    s.value = AFV;
    s.onchange = () => { AFV = s.value; gravar("rpAfinViola", AFV); if (el("rpGrade").innerHTML) gradeAcordes(); else desenharAcorde(); };
  })();
  el("rpAcAnt").onclick = () => { if (!AC || !AC.pos.length) return; AC.i = (AC.i - 1 + AC.pos.length) % AC.pos.length; desenharAcorde(); };
  el("rpAcProx").onclick = () => { if (!AC || !AC.pos.length) return; AC.i = (AC.i + 1) % AC.pos.length; desenharAcorde(); };
  el("rpAcFechar").onclick = () => el("rpModalAcorde").classList.add("oculto");

  // ============================================================ afinador
  const NOTAS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const NOMES = { C: "Dó", "C#": "Dó#", D: "Ré", "D#": "Ré#", E: "Mi", F: "Fá", "F#": "Fá#", G: "Sol", "G#": "Sol#", A: "Lá", "A#": "Lá#", B: "Si" };
  const AF = { a4: ler("rpA4", 440), instr: ler("rpAfInstr", "violao"), hist: [] };
  function autocorr(buf, sr) {
    let n = buf.length, rms = 0, i;
    for (i = 0; i < n; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / n); if (rms < 0.012) return -1;
    let r1 = 0, r2 = n - 1; const th = 0.2;
    for (i = 0; i < n / 2; i++) if (Math.abs(buf[i]) < th) { r1 = i; break; }
    for (i = 1; i < n / 2; i++) if (Math.abs(buf[n - i]) < th) { r2 = n - i; break; }
    buf = buf.slice(r1, r2); n = buf.length;
    const c = new Float32Array(n);
    for (i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n - i; j++) s += buf[j] * buf[j + i]; c[i] = s; }
    let d = 0; while (d < n - 1 && c[d] > c[d + 1]) d++;
    let mx = -1, mp = -1; for (i = d; i < n; i++) if (c[i] > mx) { mx = c[i]; mp = i; }
    if (mp < 1 || mp >= n - 1) return -1;
    const x1 = c[mp - 1], x2 = c[mp], x3 = c[mp + 1], a = (x1 + x3 - 2 * x2) / 2, b = (x3 - x1) / 2;
    return sr / (a ? mp - b / (2 * a) : mp);
  }
  function cordasAfinador() {
    const c = el("afCordas"); c.innerHTML = ""; el("afInstr").value = AF.instr;
    if (AF.instr === "violao") [[40, "E"], [45, "A"], [50, "D"], [55, "G"], [59, "B"], [64, "e"]].forEach(x => c.insertAdjacentHTML("beforeend", `<span data-m="${x[0]}">${x[1]}</span>`));
    else { const v = ACORDES.VIOLA[AF.instr]; v.cordas.forEach((m, i) => c.insertAdjacentHTML("beforeend", `<span data-m="${m}">${5 - i}ª<br>${v.rot[i]}</span>`)); }
  }
  function mostrarAf(f) {
    if (f < 30 || f > 1500) { el("afInfo").textContent = "Toque uma corda perto do celular"; return; }
    AF.hist.push(f); if (AF.hist.length > 5) AF.hist.shift();
    const h = AF.hist.slice().sort((a, b) => a - b); f = h[Math.floor(h.length / 2)];
    const m = 12 * Math.log2(f / AF.a4) + 69, mr = Math.round(m), c = Math.round((m - mr) * 100), nm = NOTAS[(mr % 12 + 12) % 12], ok = Math.abs(c) <= 5;
    el("afNota").innerHTML = esc(nm) + "<sub>" + (Math.floor(mr / 12) - 1) + "</sub>";
    el("afNota").classList.toggle("ok", ok); el("afAgulha").classList.toggle("ok", ok);
    el("afAgulha").style.transform = `rotate(${Math.max(-50, Math.min(50, c)) * 0.9}deg)`;
    el("afInfo").textContent = `${NOMES[nm]} · ${f.toFixed(1)} Hz · ` + (ok ? "afinado ✓" : c < 0 ? `baixo — aperte (${c})` : `alto — afrouxe (+${c})`);
    [...el("afCordas").children].forEach(s => {
      const on = AF.instr === "violao" ? +s.dataset.m === mr : (+s.dataset.m % 12) === ((mr % 12) + 12) % 12;
      s.classList.toggle("on", on && !ok); s.classList.toggle("ok", on && ok);
    });
  }
  function loopAf(an, buf) { an.getFloatTimeDomainData(buf); mostrarAf(autocorr(buf, AF.ctx.sampleRate)); AF.raf = requestAnimationFrame(() => loopAf(an, buf)); }
  function ligarAfinador() {
    if (AF.stream) return;
    cordasAfinador(); el("afA4").textContent = AF.a4; el("afNota").textContent = "—"; el("afInfo").textContent = "Pedindo acesso ao microfone…";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { el("afInfo").textContent = "O microfone não está disponível aqui."; return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(st => {
      if (R.sub !== "afinador" || abaAtual !== "cifras") { st.getTracks().forEach(t => t.stop()); return; }
      AF.stream = st; AF.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = AF.ctx.createAnalyser(); an.fftSize = 4096; AF.ctx.createMediaStreamSource(st).connect(an);
      AF.hist = []; el("afInfo").textContent = "Toque uma corda perto do celular";
      loopAf(an, new Float32Array(an.fftSize));
    }).catch(() => { el("afInfo").textContent = "Sem acesso ao microfone. Permita o microfone para o Altar FX."; });
  }
  function desligarAfinador() {
    cancelAnimationFrame(AF.raf);
    if (AF.stream) AF.stream.getTracks().forEach(t => t.stop());
    AF.stream = null; if (AF.ctx) { try { AF.ctx.close(); } catch (e) { } } AF.ctx = null;
  }
  (function () {
    const s = el("afInstr");
    Object.keys(ACORDES.VIOLA).forEach(k => s.insertAdjacentHTML("beforeend", `<option value="${k}">Viola · ${esc(ACORDES.VIOLA[k].nome)}</option>`));
    s.onchange = () => { AF.instr = s.value; gravar("rpAfInstr", AF.instr); cordasAfinador(); };
  })();
  el("afMenos").onclick = () => { AF.a4 = Math.max(415, AF.a4 - 1); gravar("rpA4", AF.a4); el("afA4").textContent = AF.a4; };
  el("afMais").onclick = () => { AF.a4 = Math.min(466, AF.a4 + 1); gravar("rpA4", AF.a4); el("afA4").textContent = AF.a4; };

  // ============================================================ sub-abas
  R.sub = "repertorio";
  function trocarSub(s, manterLeitor) {
    R.sub = s;
    document.querySelectorAll(".rp-sub").forEach(b => b.classList.toggle("ativa", b.dataset.sub === s));
    el("rpSecRepertorio").classList.toggle("oculto", s !== "repertorio");
    el("rpSecListas").classList.toggle("oculto", s !== "listas");
    el("rpSecAfinador").classList.toggle("oculto", s !== "afinador");
    if (s === "afinador") ligarAfinador(); else desligarAfinador();
    if (s === "listas") { desenharListaAtual(); desenharSalvas(); }
    if (s === "repertorio" && !manterLeitor && R.aberta) { /* continua lendo a cifra aberta */ }
  }
  document.querySelectorAll(".rp-sub").forEach(b => b.onclick = () => trocarSub(b.dataset.sub));
  R.aoSairDaAba = () => desligarAfinador();
  R.voltar = () => { if (!el("rpModalAcorde").classList.contains("oculto")) { el("rpModalAcorde").classList.add("oculto"); return true; }
    if (R.aberta) { fecharLeitor(); return true; } if (R.sub !== "repertorio") { trocarSub("repertorio"); return true; } return false; };

  // ============================================================ importar cifra pelo link (ou texto colado)
  const CHR = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|º|°|\+|-|\d|\(|\)|#|b|\/[A-G][#b]?)*$/;
  const SEC = /^\[[^\]]+\]$/;
  function ehLinhaAcordes(linha) {
    const t = linha.trim().split(/\s+/).filter(x => !/^[|/]+$/.test(x));
    if (!t.length || !t[0]) return false;
    const ac = t.filter(x => CHR.test(x)).length;
    return ac > 0 && t.every(x => CHR.test(x) || SEC.test(x) || /^\(?x\d\)?$/i.test(x) || /^\(.*\)$/.test(x) && CHR.test(x.slice(1, -1)));
  }
  /* converte o texto de uma cifra (acordes sobre a letra) no formato do repertório */
  function textoParaCifra(texto) {
    const out = [], letras = [], acordes = [];
    texto.replace(/\r/g, "").replace(/\t/g, "    ").split("\n").forEach(linha => {
      const lt = linha.replace(/\s+$/, "");
      if (!lt.trim()) { out.push('<div class="l"> </div>'); return; }
      if (SEC.test(lt.trim())) { out.push(`<div class="sec">${esc(lt.trim().slice(1, -1))}</div>`); return; }
      if (ehLinhaAcordes(lt)) {
        const spans = []; let m; const re = /\S+/g;
        while ((m = re.exec(lt))) {
          const tok = m[0], cls = CHR.test(tok) ? "c" : SEC.test(tok) ? "t s" : "t";
          spans.push(`<span class="${cls}"${cls === "c" ? ` data-o="${esc(tok)}"` : ""} style="left:${m.index}ch">${esc(tok)}</span>`);
          if (cls === "c") acordes.push(tok);
        }
        out.push(`<div class="ac" style="width:${lt.length}ch">${spans.join("")}</div>`);
        return;
      }
      out.push(`<div class="l">${esc(lt)}</div>`); letras.push(lt.trim());
    });
    return { html: out.join("\n"), ln: letras.join("\n"), cn: acordes.join(" ") };
  }
  /* lê a página do site de cifras: título, artista, tom e o texto da cifra */
  function lerPaginaCifra(html, url) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const pres = [...doc.querySelectorAll("pre")].sort((a, b) => b.textContent.length - a.textContent.length);
    let corpo = pres[0];
    if (!corpo || corpo.textContent.trim().length < 40) corpo = doc.querySelector(".cifra_cnt, .cifra, #cifra, [class*=cifra]");
    if (!corpo) return null;
    corpo.querySelectorAll("script,style,.tablatura .tab-nav").forEach(x => x.remove());
    const texto = corpo.innerText || corpo.textContent;
    const og = (doc.querySelector('meta[property="og:title"]') || {}).content || doc.title || "";
    const partes = og.split(/\s+[-–|]\s+/).map(s => s.trim()).filter(Boolean);
    const h1 = doc.querySelector("h1.t1, h1"), h2 = doc.querySelector("h2.t3, h2 a, .artist-name, h2");
    const titulo = ((h1 && h1.textContent.trim()) || partes[0] || "Sem título").replace(/\s+/g, " ").slice(0, 120);
    let artista = ((h2 && h2.textContent.trim()) || partes[1] || "").replace(/\s+/g, " ").slice(0, 80);
    if (/cifra|letra|acorde/i.test(artista)) artista = partes[1] && !/cifra/i.test(partes[1]) ? partes[1] : "";
    const tomEl = doc.querySelector("#cifra_tom a, #cifra_tom, .tom a, [data-tom]");
    let tom = tomEl ? (tomEl.getAttribute("data-tom") || tomEl.textContent) : "";
    tom = (tom.match(/[A-G][#b]?m?/) || [""])[0];
    return { titulo, artista, tom, texto, url };
  }
  function montarDocumento(d, conv) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.titulo)}</title></head><body>
<h1>${esc(d.titulo)}</h1><div class="artista">${esc(d.artista)}</div>
<div class="tom">Tom Original: <b>${esc(d.tom || "não informado")}</b></div>
<main class="cifra">${conv.html}</main></body></html>`;
  }
  async function salvarImportada(d) {
    const conv = textoParaCifra(d.texto);
    if (!conv.cn) throw new Error("não encontrei acordes nesse texto");
    const slug = ntx(d.titulo + " " + d.artista).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "cifra";
    const k = "importadas/" + slug + ".html";
    const reg = { k, titulo: d.titulo, artista: d.artista || "Importada", tom: d.tom || "", url: d.url || "", data: Date.now(), html: montarDocumento(d, conv), ln: conv.ln, cn: conv.cn };
    await dbPut("importadas", k, reg);
    R.importadas = R.importadas.filter(x => x.k !== k).concat([reg]);
    incluirImportadas(); montarSelect(); desenharLista();
    return k;
  }
  /* modal de importação */
  let importando = null;
  function abrirImportar() {
    el("imUrl").value = ""; el("imTexto").value = ""; el("imTitulo").value = ""; el("imArtista").value = ""; el("imTom").value = "";
    el("imMsg").className = "msg"; el("imMsg").textContent = ""; el("imCampos").classList.add("oculto");
    el("rpModalImportar").classList.remove("oculto"); setTimeout(() => el("imUrl").focus(), 60);
  }
  function mostrarCampos(d) {
    el("imTitulo").value = d.titulo || ""; el("imArtista").value = d.artista || ""; el("imTom").value = d.tom || "";
    el("imTexto").value = d.texto || el("imTexto").value;
    el("imCampos").classList.remove("oculto");
  }
  el("rpImportarLink").onclick = () => { abrirImportar(); colarLink(true); };
  /* lê o link copiado (área de transferência) e já importa */
  const ehLinkCifra = t => /^https?:\/\/\S+$/i.test(t) && !/youtu\.?be/i.test(t);
  async function lerCopiado() {
    try { if (window.Nativo && Nativo.lerAreaTransferencia) return (Nativo.lerAreaTransferencia() || "").trim(); } catch (e) { }
    try { return ((await navigator.clipboard.readText()) || "").trim(); } catch (e) { return ""; }
  }
  async function colarLink(silencioso) {
    const t = await lerCopiado(), m = t.match(/https?:\/\/\S+/i), url = m ? m[0] : "";
    if (!url || !ehLinkCifra(url)) {
      if (!silencioso) { el("imMsg").className = "msg erro"; el("imMsg").textContent = "Não achei um link copiado. No site da cifra, toque em Compartilhar → Copiar link e volte aqui."; }
      return;
    }
    el("imUrl").value = url; el("imLer").click();
  }
  el("imColarLink").onclick = () => colarLink(false);
  // colou o link no campo: lê sozinho
  el("imUrl").addEventListener("input", () => {
    const v = el("imUrl").value.trim();
    if (ehLinkCifra(v) && !importando) el("imLer").click();
  });
  /* link de cifra compartilhado de outro app (Chrome → Compartilhar → Altar FX) */
  R.importarLink = url => { abrirImportar(); el("imUrl").value = url; el("imLer").click(); };
  el("imCancelar").onclick = () => { importando = null; el("rpModalImportar").classList.add("oculto"); };
  el("imLer").onclick = () => {
    const url = el("imUrl").value.trim();
    if (!/^https?:\/\//i.test(url)) { el("imMsg").className = "msg erro"; el("imMsg").textContent = "Cole o link completo da página da cifra (começa com https://)."; return; }
    if (!(window.Nativo && Nativo.buscarPagina)) { el("imMsg").textContent = "Só funciona dentro do app no celular. Cole o texto da cifra abaixo."; mostrarCampos({}); return; }
    importando = Nativo.buscarPagina(url);
    el("imMsg").className = "msg"; el("imMsg").innerHTML = '<span class="carregando"></span>Lendo a página…';
  };
  R.aoPagina = d => {
    if (d.tarefa !== importando) return;
    importando = null;
    if (!d.ok) { el("imMsg").className = "msg erro"; el("imMsg").textContent = (d.mensagem || "Não consegui abrir a página.") + " Você pode colar o texto da cifra abaixo."; mostrarCampos({}); return; }
    const info = lerPaginaCifra(d.html, d.url);
    if (!info || !textoParaCifra(info.texto).cn) {
      el("imMsg").className = "msg erro"; el("imMsg").textContent = "Não encontrei a cifra nessa página. Copie o texto da cifra no site e cole abaixo.";
      mostrarCampos(info ? Object.assign(info, { texto: "" }) : {}); return;
    }
    el("imMsg").className = "msg"; el("imMsg").textContent = "Cifra encontrada. Confira o nome e toque em Salvar.";
    mostrarCampos(info);
  };
  el("imColar").onclick = () => { mostrarCampos({}); el("imTexto").focus(); };
  el("imSalvar").onclick = async () => {
    const d = { titulo: el("imTitulo").value.trim(), artista: el("imArtista").value.trim(), tom: el("imTom").value.trim(), texto: el("imTexto").value, url: el("imUrl").value.trim() };
    if (!d.titulo) { el("imMsg").className = "msg erro"; el("imMsg").textContent = "Dê um nome para a cifra."; return; }
    try {
      const k = await salvarImportada(d);
      el("rpModalImportar").classList.add("oculto");
      avisar(`"${d.titulo}" salva em Minhas cifras importadas`);
      abrirMusica(k, 0, null);
    } catch (e) { el("imMsg").className = "msg erro"; el("imMsg").textContent = "Não salvei: " + e.message + "."; }
  };
  el("rpExcluir").onclick = async () => {
    const it = R.porChave[R.aberta]; if (!it || !it.imp) return;
    if (!confirm(`Excluir a cifra importada "${it.titulo}"?`)) return;
    await dbDel("importadas", it.k).catch(() => { });
    R.importadas = R.importadas.filter(x => x.k !== it.k);
    incluirImportadas(); montarSelect(); fecharLeitor(); avisar("Cifra excluída");
  };

  // ============================================================ ponte com o tocador (usada pelo cifras.js)
  R.api = {
    /* cifra pronta para mostrar em outra tela (karaokê): { html, tom } */
    async cifraHtml(k) {
      const h = await htmlDaMusica(k); if (!h) return null;
      const doc = new DOMParser().parseFromString(h, "text/html");
      const main = doc.querySelector("main.cifra") || doc.querySelector(".cifra") || doc.body;
      main.querySelectorAll("script,style,button").forEach(x => x.remove());
      const tb = doc.querySelector(".tom b"), tt = tb ? tb.textContent.trim() : "";
      return { html: main.innerHTML, tom: (tt.match(/^[A-G][#b]?m?/) || [""])[0] };
    },
    transporNota: (acorde, d, tomRef) => { const b0 = R.tomOrig; R.tomOrig = tomRef || ""; const r = transp(acorde, d, bemol(d)); R.tomOrig = b0; return r; },
    temPacote: () => R.todas.length > 0,
    total: () => R.todas.length,
    carregarPacote: importarPacote,
    info: k => { const it = R.porChave[k]; return it ? { k: it.k, titulo: it.titulo, artista: it.artista } : null; },
    buscar(titulo, artista) {
      const limpa = t => ntx(t).replace(/\(.*?\)|\[.*?\]/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
      const q = " " + limpa(titulo) + " ", a = limpa(artista), res = [];
      R.todas.forEach(it => {
        const t = limpa(it.titulo); if (t.length < 3) return;
        let s;
        if (q.trim() === t) s = 100; else if (q.includes(" " + t + " ")) s = 40 + Math.min(t.length, 40); else return;
        const ar = limpa(it.artista);
        if (ar && (q.includes(" " + ar + " ") || (a && (a.includes(ar) || ar.includes(a))))) s += 60;
        res.push({ k: it.k, titulo: it.titulo, artista: it.artista, pontos: s });
      });
      return res.sort((x, y) => y.pontos - x.pontos).slice(0, 8);
    },
    abrir(k, semitons) {
      if (R.aberta === k) { transpor(semitons || 0); if (typeof irPara === "function" && abaAtual !== "cifras") irPara("cifras"); return true; }
      const pos = R.lista.itens.findIndex(x => x.k === k);
      abrirMusica(k, semitons || 0, pos >= 0 ? { pos } : null); return true;
    },
    aberta() {
      const it = R.aberta && R.porChave[R.aberta]; if (!it) return null;
      const m = R.meta || {}, vs = ((m.videos && m.videos[it.ik]) || []).map(o => o.id).filter(Boolean);
      const fx = /(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/.exec((m.youtube && m.youtube[it.ik]) || "");
      if (fx) vs.unshift(fx[1]);
      return { k: it.k, titulo: it.titulo, artista: it.artista, tom: R.tomOrig, videos: vs, desloc: R.desloc };
    },
    transpor,
    desloc: () => R.desloc,
    rolar(f) {
      const box = el("rpCifra"); if (!box.offsetParent) return;
      const barra = el("barraCifra").classList.contains("oculto") ? 0 : el("barraCifra").offsetHeight;
      const topo = box.getBoundingClientRect().top + window.scrollY, visivel = window.innerHeight - barra - 60;
      const max = box.offsetHeight - visivel * 0.6;
      if (max > 0) window.scrollTo({ top: Math.max(0, topo - 70 + Math.max(0, Math.min(1, f)) * max), behavior: "smooth" });
    },
  };

  iniciar();
})();
