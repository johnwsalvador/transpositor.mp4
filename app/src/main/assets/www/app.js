"use strict";
const $ = s => document.querySelector(s);
const N = window.Nativo;
const NOTAS = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const NOMES = {"C":"Dó","C#":"Dó#","D":"Ré","D#":"Ré#","E":"Mi","F":"Fá","F#":"Fá#","G":"Sol","G#":"Sol#","A":"Lá","A#":"Lá#","B":"Si"};
const MOMENTOS = ["Abertura","Louvor","Adoração","Oração","Palavra","Apelo","Ofertas","Ceia","Encerramento","Playback"];

let biblioteca = [], atual = null, filtroMomento = "Todos", estado = {};
const tarefas = {}; // tarefa -> { tipo, botao }

// ---------------------------------------------------------------- utilidades
function txt(s) {
  s = Math.max(0, s || 0);
  const m = Math.floor(s / 60), r = Math.floor(s - m * 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}
function txtFino(s) {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, "0")}`;
}
function paraSeg(t) {
  t = (t || "").trim().replace(",", ".");
  if (!t) return null;
  const p = t.split(":").map(Number);
  if (p.some(isNaN)) return NaN;
  return p.reduce((a, v) => a * 60 + v, 0);
}
let tempoToast;
function aviso(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("ver");
  clearTimeout(tempoToast); tempoToast = setTimeout(() => t.classList.remove("ver"), 3200);
}
const fadeMs = () => +document.querySelector("input[name=fade]:checked").value * 1000;
const ehLink = t => /(youtube\.com|youtu\.be)\//i.test(t);

// ---------------------------------------------------------------- abas
let abaAtual = "buscar";
function irPara(aba) {
  if (aba !== "buscar" && typeof pararPrevia === "function") pararPrevia();
  abaAtual = aba;
  document.querySelectorAll(".aba").forEach(b => b.classList.toggle("ativa", b.dataset.aba === aba));
  $("#abaBuscar").classList.toggle("oculto", aba !== "buscar");
  $("#abaEnsaio").classList.toggle("oculto", aba !== "ensaio");
  $("#abaCulto").classList.toggle("oculto", aba !== "culto");
  $("#abaCifras").classList.toggle("oculto", aba !== "cifras");
  $("#abaCantar").classList.toggle("oculto", aba !== "cantar");
  document.body.classList.toggle("modo-cifras", aba === "cifras");
  if (aba === "culto") desenharListaCulto();
  if (window.aoEntrarAba) window.aoEntrarAba(aba);
  window.scrollTo({ top: 0 });
}
document.querySelectorAll(".aba").forEach(b => b.onclick = () => irPara(b.dataset.aba));

// botão voltar do Android
window.voltar = () => {
  if (abaAtual === "cantar" && window.KAR && KAR.voltar()) return true;
  if (abaAtual === "cifras" && window.REP && REP.voltar()) return true;
  if (abaAtual === "ensaio" && atual) { fecharEditor(); return true; }
  if (abaAtual !== "buscar") { irPara("buscar"); return true; }
  return false;
};

// ---------------------------------------------------------------- eventos do lado nativo
window.aoNativo = (evento, d) => {
  const t = tarefas[d && d.tarefa];
  if (evento === "motor") {
    $("#statusMotor").textContent = d.pronto ? "PRONTO" : "ERRO";
    if (!d.pronto) aviso("Falha ao iniciar o motor do YouTube: " + (d.mensagem || ""));
  } else if (evento === "resultados") {
    mostrarResultados(d.itens);
  } else if (evento === "progresso" && t) {
    $("#barraDown").style.display = "block";
    $("#barraDown").firstElementChild.style.width = Math.max(2, d.progresso) + "%";
    if (t.botao) t.botao.textContent = Math.round(d.progresso) + "%";
  } else if (evento === "baixado") {
    $("#barraDown").style.display = "none";
    if (t && t.botao) { t.botao.textContent = "✓"; t.botao.disabled = true; }
    if (t && t.vincular && window.aoBaixarComCifra) window.aoBaixarComCifra(t, d.musica);
    $("#msgBusca").className = "msg";
    $("#msgBusca").textContent = "Importada: " + d.musica.titulo;
    aviso("Música salva na biblioteca");
    carregarBiblioteca();
  } else if (evento === "erro") {
    $("#barraDown").style.display = "none";
    if (t && t.botao) { t.botao.textContent = "Importar"; t.botao.disabled = false; }
    $("#btnBuscar").disabled = false;
    $("#msgBusca").className = "msg erro"; $("#msgBusca").textContent = d.mensagem;
  } else if (evento === "sugestoes") {
    window.mostrarSugestoes(d);
  } else if (evento === "previa") {
    window.aoPrevia(d);
  } else if (evento === "aviso") {
    aviso(d.mensagem);
  } else if (evento === "link") {
    receberLink(d.url);
  } else if (evento === "link-cifra") {
    irPara("cifras"); if (window.REP && REP.importarLink) REP.importarLink(d.url);
  } else if (evento === "pagina") {
    if (window.REP && REP.aoPagina) REP.aoPagina(d);
  } else if (evento === "pacote-progresso") {
    if (window.REP && REP.progressoDownload) REP.progressoDownload(d);
  } else if (evento === "pacote-cifras") {
    if (window.aoPacoteCifras) window.aoPacoteCifras(d);
  } else if (evento === "atualizacao") {
    mostrarAtualizacao(d);
  } else if (evento === "atualizacao-progresso") {
    $("#barraAtualizacao").style.display = "block";
    $("#barraAtualizacao").firstElementChild.style.width = Math.max(2, d.progresso) + "%";
    $("#infoAtualizacao").textContent = `Baixando atualização… ${d.progresso}%`;
    if (d.progresso >= 100) { $("#infoAtualizacao").textContent = "Abrindo o instalador… toque em Atualizar."; $("#btnInstalar").disabled = false; }
  }
  if (t && (evento === "baixado" || evento === "erro" || evento === "resultados")) delete tarefas[d.tarefa];
};

// ---------------------------------------------------------------- buscar / importar
function formato() { return document.querySelector("input[name=formato]:checked").value; }

function importar(url, botao) {
  if (botao) { botao.disabled = true; botao.innerHTML = '<span class="carregando"></span>'; }
  $("#msgBusca").className = "msg"; $("#msgBusca").textContent = "Baixando…";
  const id = N.baixar(url, formato());
  tarefas[id] = { tipo: "baixar", botao };
}

function procurar(termo) {
  pararPrevia();
  if (typeof esconderSugestoes === "function") esconderSugestoes();
  $("#btnBuscar").disabled = true;
  $("#resultados").innerHTML = "";
  $("#msgBusca").className = "msg";
  $("#msgBusca").innerHTML = '<span class="carregando"></span>Procurando…';
  const id = N.procurar(termo);
  tarefas[id] = { tipo: "procurar" };
}

function mostrarResultados(itens) {
  $("#btnBuscar").disabled = false;
  $("#msgBusca").className = "msg";
  $("#msgBusca").textContent = itens.length ? `${itens.length} resultados` : "Nada encontrado.";
  const box = $("#resultados"); box.innerHTML = "";
  itens.forEach(v => {
    const el = document.createElement("div");
    el.className = "item resultado";
    el.innerHTML = `<div class="res-topo"><img alt="" loading="lazy"><div style="flex:1;min-width:0"><b></b><span class="sub"></span></div></div>
      <div class="res-acoes"><button class="sec pv-ouvir">▶ Ouvir</button><button class="sec pv-pular oculto">⏩ +30s</button>
      <span class="pv-tempo sub"></span><button class="res-importar">Importar</button></div>`;
    el.querySelector("img").src = v.capa;
    el.querySelector("b").textContent = v.titulo;
    el.querySelector(".sub").textContent = [v.canal, v.duracao ? txt(v.duracao) : ""].filter(Boolean).join(" · ");
    el.querySelector(".pv-ouvir").onclick = () => ouvirPrevia(v, el);
    el.querySelector(".pv-pular").onclick = () => N.pularPrevia(30);
    el.querySelector(".res-importar").onclick = ev => { pararPrevia(); importar(v.url, ev.currentTarget); };
    box.appendChild(el);
  });
}

// ---------------------------------------------------------------- prévia: ouvir um trecho antes de importar
let previa = { url: null, el: null, tarefa: null };
function marcarPrevia(el, st) {
  if (!el) return;
  const b = el.querySelector(".pv-ouvir");
  b.innerHTML = st === "carregando" ? '<span class="carregando"></span>Abrindo' : st === "tocando" ? "■ Parar" : "▶ Ouvir";
  el.classList.toggle("ouvindo", st !== "parado");
  el.querySelector(".pv-pular").classList.toggle("oculto", st !== "tocando");
  if (st === "parado") el.querySelector(".pv-tempo").textContent = "";
}
function pararPrevia() {
  if (previa.url && N.pararPrevia) N.pararPrevia();
  marcarPrevia(previa.el, "parado");
  previa = { url: null, el: null, tarefa: null };
}
function ouvirPrevia(v, el) {
  if (previa.url === v.url) { pararPrevia(); return; }
  pararPrevia();
  previa = { url: v.url, el, tarefa: null };
  marcarPrevia(el, "carregando");
  // começa depois da introdução quando a música é longa
  previa.tarefa = N.ouvirPrevia(v.url, v.duracao > 90 ? 30 : 0);
}
window.aoPrevia = d => {
  if (!d.ok) {
    if (!d.tarefa || d.tarefa === previa.tarefa) { aviso(d.mensagem || "Não consegui tocar a prévia."); pararPrevia(); }
    return;
  }
  if (d.tarefa === previa.tarefa) marcarPrevia(previa.el, "tocando");
};
setInterval(() => {
  if (!previa.url || !N.estadoPrevia) return;
  let s; try { s = JSON.parse(N.estadoPrevia()); } catch (e) { return; }
  if (s.id !== previa.url) return;
  if (s.terminou) { pararPrevia(); return; }
  if (s.dur) previa.el.querySelector(".pv-tempo").textContent = `${txt(s.pos / 1000)} / ${txt(s.dur / 1000)}` + (s.carregando ? " …" : "");
}, 500);

function receberLink(url) {
  irPara("buscar");
  $("#busca").value = url;
  $("#btnBuscar").textContent = "Importar";
  aviso("Link recebido do YouTube. Toque em Importar.");
}

$("#btnBuscar").onclick = () => {
  const t = $("#busca").value.trim();
  if (!t) return;
  if (ehLink(t)) { importar(t); $("#busca").value = ""; $("#btnBuscar").textContent = "Buscar"; }
  else procurar(t);
};
$("#busca").addEventListener("keydown", e => { if (e.key === "Enter") { e.target.blur(); $("#btnBuscar").click(); } });
$("#busca").addEventListener("input", e => $("#btnBuscar").textContent = ehLink(e.target.value) ? "Importar" : "Buscar");

// ---------------------------------------------------------------- sugestões de pesquisa do YouTube enquanto digita
let tSugest, ultimoPedido = "";
function esconderSugestoes() { $("#sugestoes").classList.add("oculto"); $("#sugestoes").innerHTML = ""; }
$("#busca").addEventListener("input", e => {
  clearTimeout(tSugest);
  const t = e.target.value.trim();
  if (t.length < 2 || ehLink(t) || !N.sugestoes) { esconderSugestoes(); return; }
  tSugest = setTimeout(() => { ultimoPedido = t; N.sugestoes(t); }, 250);
});
window.mostrarSugestoes = d => {
  const atual = $("#busca").value.trim();
  if (d.termo !== ultimoPedido || d.termo !== atual || document.activeElement !== $("#busca")) return;
  const box = $("#sugestoes"); box.innerHTML = "";
  (d.itens || []).slice(0, 8).forEach(s => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "sugestao";
    const i = s.toLowerCase().indexOf(atual.toLowerCase());
    b.innerHTML = "<span>⌕</span>";
    const txtEl = document.createElement("em");
    if (i === 0) { txtEl.textContent = s.slice(0, atual.length); const r = document.createElement("b"); r.textContent = s.slice(atual.length); txtEl.appendChild(r); }
    else txtEl.textContent = s;
    b.appendChild(txtEl);
    const usar = document.createElement("i"); usar.textContent = "↖"; usar.title = "Completar";
    usar.onmousedown = ev => { ev.preventDefault(); ev.stopPropagation(); };
    usar.onclick = ev => { ev.stopPropagation(); $("#busca").value = s + " "; $("#busca").focus(); $("#busca").dispatchEvent(new Event("input")); };
    b.appendChild(usar);
    b.onmousedown = ev => ev.preventDefault();
    b.onclick = () => { $("#busca").value = s; esconderSugestoes(); $("#busca").blur(); procurar(s); };
    box.appendChild(b);
  });
  box.classList.toggle("oculto", !box.children.length);
};
$("#busca").addEventListener("blur", () => setTimeout(esconderSugestoes, 150));
$("#btnArquivo").onclick = () => N.importarArquivo();

// ---------------------------------------------------------------- biblioteca
function carregarBiblioteca() {
  try { biblioteca = JSON.parse(N.biblioteca()); } catch (e) { biblioteca = []; }
  if (atual) atual = biblioteca.find(m => m.id === atual.id) || null;
  desenharBiblioteca();
  desenharListaCulto();
  if (!atual) fecharEditor();
}

function itemMusica(m, extra) {
  const el = document.createElement("div");
  el.className = "item";
  el.innerHTML = `<img alt=""><div style="flex:1"><b></b><span class="sub"></span></div>${extra || ""}`;
  el.querySelector("img").src = m.capa || "icone.svg";
  el.querySelector("b").textContent = m.titulo;
  if (m.semitons) el.querySelector("b").insertAdjacentHTML("beforeend", `<span class="tag">${m.semitons > 0 ? "+" : ""}${m.semitons} TOM</span>`);
  return el;
}

function desenharBiblioteca() {
  const box = $("#lista"); box.innerHTML = "";
  if (!biblioteca.length) { box.innerHTML = '<span class="sub">Nenhuma música ainda. Use a aba Buscar.</span>'; return; }
  biblioteca.forEach(m => {
    const el = itemMusica(m, '<button class="perigo excluir" title="Excluir música" aria-label="Excluir música">🗑</button>');
    el.querySelector(".excluir").onclick = ev => { ev.stopPropagation(); excluirMusica(m); };
    el.querySelector(".sub").textContent = [m.canal, m.duracao ? txt(m.duracao) : "", m.momentos.join(", ")].filter(Boolean).join(" · ");
    el.onclick = () => abrir(m.id);
    box.appendChild(el);
  });
}

// ---------------------------------------------------------------- editor (ensaio)
NOTAS.forEach(n => {
  $("#tomOriginal").insertAdjacentHTML("beforeend", `<option value="${n}">${n} (${NOMES[n]})</option><option value="${n}m">${n}m (${NOMES[n]} menor)</option>`);
});

function abrir(id) {
  atual = biblioteca.find(m => m.id === id);
  if (!atual) return;
  $("#cardBiblioteca").classList.add("oculto");
  $("#editor").classList.remove("oculto");
  $("#tituloMusica").textContent = atual.titulo;
  $("#capa").src = atual.capa || "icone.svg";
  $("#tomOriginal").value = atual.tomOriginal || "";
  $("#inicio").value = atual.inicio ? txtFino(atual.inicio) : "";
  $("#fim").value = atual.fim ? txtFino(atual.fim) : "";
  $("#infoArquivo").textContent = `${atual.video ? "Vídeo MP4" : "Áudio"} · ${atual.tamanhoMb} MB`;
  mostrarTom(atual.semitons || 0);
  desenharMomentos();
  if (window.atualizarInfoCifra) window.atualizarInfoCifra(atual);
  window.scrollTo({ top: 0 });
}
function fecharEditor() {
  atual = null;
  $("#editor").classList.add("oculto");
  $("#cardBiblioteca").classList.remove("oculto");
}
$("#fecharEditor").onclick = fecharEditor;

function salvar(campos) {
  const r = JSON.parse(N.atualizarInfo(atual.id, JSON.stringify(campos)));
  if (r.erro) { aviso(r.erro); return; }
  Object.assign(atual, r);
  const i = biblioteca.findIndex(m => m.id === r.id);
  if (i >= 0) biblioteca[i] = atual;
  desenharBiblioteca(); desenharListaCulto();
}

const tocandoEsta = () => atual && estado.id === atual.id;
$("#ePlay").onclick = () => {
  if (tocandoEsta()) N.alternar();
  else N.tocar(atual.id, 300, false);
};
$("#ePosicao").addEventListener("change", e => {
  if (!tocandoEsta()) return;
  N.posicao(estado.inicio / 1000 + e.target.value / 1000 * (estado.fim - estado.inicio) / 1000);
});

// tom
function mostrarTom(s) {
  $("#slider").value = s;
  $("#valorTom").textContent = (s > 0 ? "+" : "") + s;
  const orig = $("#tomOriginal").value;
  let rotulo;
  if (!s) rotulo = orig ? `fica em ${orig}` : "tom original";
  else if (orig) {
    const menor = orig.endsWith("m"), base = orig.replace(/m$/, "");
    rotulo = `${orig} → ${NOTAS[(NOTAS.indexOf(base) + s + 120) % 12]}${menor ? "m" : ""}`;
  } else rotulo = `${s > 0 ? "sobe" : "desce"} ${Math.abs(s) === 1 ? "meio tom" : Math.abs(s) / 2 + " tom(ns)"}`;
  $("#nomeTom").textContent = rotulo;
}
function definirTom(s) {
  s = Math.max(-12, Math.min(12, s));
  mostrarTom(s);
  if (tocandoEsta()) N.tom(s);
  salvar({ semitons: s });
}
$("#menos").onclick = () => definirTom((atual.semitons || 0) - 1);
$("#mais").onclick = () => definirTom((atual.semitons || 0) + 1);
$("#slider").oninput = e => mostrarTom(+e.target.value);
$("#slider").onchange = e => definirTom(+e.target.value);
$("#tomOriginal").onchange = () => { salvar({ tomOriginal: $("#tomOriginal").value }); mostrarTom(atual.semitons || 0); };

// trecho
$("#marcarInicio").onclick = () => { if (tocandoEsta()) $("#inicio").value = txtFino(estado.pos / 1000); else aviso("Toque a música primeiro."); };
$("#marcarFim").onclick = () => { if (tocandoEsta()) $("#fim").value = txtFino(estado.pos / 1000); else aviso("Toque a música primeiro."); };
$("#aplicarTrecho").onclick = () => {
  const i = paraSeg($("#inicio").value), f = paraSeg($("#fim").value);
  if (Number.isNaN(i) || Number.isNaN(f)) { aviso("Use minutos:segundos, ex.: 1:25"); return; }
  if (i != null && f != null && f <= i) { aviso("O fim precisa ser depois do início."); return; }
  salvar({ inicio: i || 0, fim: f || 0 });
  N.tocar(atual.id, 300, false);
  aviso("Trecho salvo. Tocando do início do trecho.");
};
$("#limparTrecho").onclick = () => {
  $("#inicio").value = ""; $("#fim").value = "";
  salvar({ inicio: 0, fim: 0 });
  aviso("Vai tocar a música inteira.");
};

// momentos
function desenharMomentos() {
  const box = $("#momentosMusica"); box.innerHTML = "";
  MOMENTOS.forEach(mo => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="checkbox"><span>${mo}</span>`;
    const c = l.querySelector("input");
    c.checked = atual.momentos.includes(mo);
    c.onchange = () => salvar({ foraCulto: false, momentos: [...box.querySelectorAll("input")].map((x, k) => x.checked ? MOMENTOS[k] : null).filter(Boolean) });
    box.appendChild(l);
  });
}

// arquivo
$("#compartilhar").onclick = () => N.compartilhar(atual.id);
$("#salvarDownloads").onclick = () => aviso(N.salvarEmDownloads(atual.id));
function excluirMusica(m) {
  if (!confirm(`Excluir "${m.titulo}" da biblioteca? O arquivo sai do app e isso não pode ser desfeito.`)) return;
  N.apagar(m.id);
  if (atual && atual.id === m.id) atual = null;
  carregarBiblioteca(); aviso("Música excluída.");
}
$("#apagarMusica").onclick = () => excluirMusica(atual);

// ---------------------------------------------------------------- culto
const noCulto = () => biblioteca.filter(m => !m.foraCulto);
function filaCulto() {
  return filtroMomento === "Todos" ? noCulto() : noCulto().filter(m => m.momentos.includes(filtroMomento));
}
function desenharListaCulto() {
  if (filtroMomento !== "Todos" && !noCulto().some(m => m.momentos.includes(filtroMomento))) filtroMomento = "Todos";
  const filtro = $("#filtroMomentos"); filtro.innerHTML = "";
  ["Todos", ...MOMENTOS].forEach(mo => {
    const qtd = mo === "Todos" ? noCulto().length : noCulto().filter(m => m.momentos.includes(mo)).length;
    if (mo !== "Todos" && !qtd) return;
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="filtroMomento"><span>${mo} <em>${qtd}</em></span>`;
    l.querySelector("input").checked = mo === filtroMomento;
    l.querySelector("input").onchange = () => { filtroMomento = mo; desenharListaCulto(); };
    filtro.appendChild(l);
  });
  const box = $("#listaCulto"); box.innerHTML = "";
  const fila = filaCulto();
  $("#limparCulto").classList.toggle("oculto", !fila.length);
  $("#desfazerLimpeza").classList.toggle("oculto", !!fila.length || !lerLimpeza().length);
  if (!fila.length) {
    box.innerHTML = biblioteca.length
      ? '<span class="sub">Repertório vazio. Para montar o próximo culto, abra cada música no Ensaio e marque os momentos em "Uso no culto".</span>'
      : '<span class="sub">Nenhuma música. Importe na aba Buscar e, no Ensaio, marque os momentos do culto de cada uma.</span>';
    return;
  }
  fila.forEach(m => {
    const el = itemMusica(m, '<button class="sec">▶</button>');
    if (estado.id === m.id) el.classList.add("ativo", "tocando");
    el.querySelector(".sub").textContent = m.momentos.join(", ") || "sem momento";
    el.onclick = () => tocarNoCulto(m);
    box.appendChild(el);
  });
}
// limpar: tira todas as músicas do Culto (elas continuam na Biblioteca); a última limpeza pode ser desfeita
function lerLimpeza() {
  try {
    const l = JSON.parse(localStorage.getItem("cultoLimpo")) || [];
    return l.filter(x => biblioteca.some(m => m.id === x.id));
  } catch (e) { return []; }
}
function gravarCulto(itens) {
  const falhas = itens.filter(x => JSON.parse(N.atualizarInfo(x.id, JSON.stringify({ momentos: x.momentos, foraCulto: x.foraCulto, manterOrdem: true }))).erro);
  ultimoId = undefined; // atualiza também os momentos em "Tocando agora"
  carregarBiblioteca();
  if (atual) desenharMomentos();
  return !falhas.length;
}
$("#limparCulto").onclick = () => {
  const itens = noCulto();
  if (!confirm(`Limpar o repertório do culto? ${itens.length === 1 ? "A música sai" : `As ${itens.length} músicas saem`} do Culto e os momentos marcados são desmarcados. Nada é apagado da Biblioteca.`)) return;
  localStorage.setItem("cultoLimpo", JSON.stringify(itens.map(m => ({ id: m.id, momentos: m.momentos }))));
  filtroMomento = "Todos";
  aviso(gravarCulto(itens.map(m => ({ id: m.id, momentos: [], foraCulto: true }))) ? "Repertório do culto limpo." : "Algumas músicas não puderam ser retiradas.");
};
$("#desfazerLimpeza").onclick = () => {
  aviso(gravarCulto(lerLimpeza().map(x => ({ ...x, foraCulto: false }))) ? "Repertório do culto de volta." : "Algumas músicas não puderam voltar.");
};
function tocarNoCulto(m) {
  N.tocar(m.id, fadeMs(), true);
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$("#cPlay").onclick = () => {
  if (estado.id) N.alternar();
  else { const f = filaCulto(); if (f.length) tocarNoCulto(f[0]); }
};
$("#cParar").onclick = () => N.parar(fadeMs());
$("#cProxima").onclick = () => {
  const f = filaCulto(); if (!f.length) return;
  const i = f.findIndex(m => m.id === estado.id);
  tocarNoCulto(f[(i + 1) % f.length]);
};
$("#cMarcarA").onclick = () => { if (estado.id) N.marcarA(); };
$("#cMarcarB").onclick = () => { if (estado.id && N.marcarB() < 0) aviso("Marque o A primeiro, e o B pelo menos 2 segundos depois."); };
$("#cLoop").onclick = () => { if (!N.loop(!estado.loop)) aviso("Marque o início (A) e o fim (B) do trecho que vai repetir."); };
$("#cVolume").oninput = e => N.volume(e.target.value / 100);
$("#posicao").addEventListener("change", e => {
  if (estado.id) N.posicao(estado.inicio / 1000 + e.target.value / 1000 * (estado.fim - estado.inicio) / 1000);
});

// ---------------------------------------------------------------- estado do tocador (atualiza a tela)
let ultimoId = null, arrastando = false;
["#posicao", "#ePosicao"].forEach(s => {
  $(s).addEventListener("input", () => arrastando = true);
  $(s).addEventListener("change", () => arrastando = false);
});
function atualizarTela() {
  try { estado = JSON.parse(N.estado()); } catch (e) { estado = {}; }
  const m = biblioteca.find(x => x.id === estado.id);
  const dur = Math.max(0, (estado.fim || 0) - (estado.inicio || 0));
  const rel = Math.max(0, (estado.pos || 0) - (estado.inicio || 0));
  const frac = dur ? rel / dur * 1000 : 0;
  // culto
  $("#cPlay").textContent = estado.tocando ? "❚❚" : "▶";
  $("#cPlay").classList.toggle("ativo", !!estado.tocando);
  if (!arrastando) $("#posicao").value = frac;
  $("#tAtual").textContent = txt((estado.pos || 0) / 1000);
  $("#tTotal").textContent = txt((estado.fim || 0) / 1000);
  $("#cMarcarA").textContent = "A: " + (estado.loopA >= 0 ? txtFino(estado.loopA / 1000) : "—");
  $("#cMarcarB").textContent = "B: " + (estado.loopB >= 0 ? txtFino(estado.loopB / 1000) : "—");
  $("#cLoop").textContent = estado.loop ? "🔁 Loop LIGADO" : "🔁 Loop desligado";
  $("#cLoop").classList.toggle("ligado", !!estado.loop);
  if (estado.id !== ultimoId) {
    ultimoId = estado.id;
    $("#agoraTitulo").textContent = m ? m.titulo : "Nada tocando";
    $("#agoraInfo").textContent = m ? [m.momentos.join(", "), m.semitons ? `${m.semitons > 0 ? "+" : ""}${m.semitons} semitons` : "tom original"].filter(Boolean).join(" · ") : "Escolha uma música no repertório abaixo.";
    desenharListaCulto();
  }
  // ensaio
  const esta = tocandoEsta();
  $("#ePlay").textContent = esta && estado.tocando ? "❚❚" : "▶";
  if (!arrastando) $("#ePosicao").value = esta ? frac : 0;
  $("#eAtual").textContent = esta ? txt(estado.pos / 1000) : "0:00";
  $("#eTotal").textContent = esta ? txt(estado.fim / 1000) : (atual && atual.duracao ? txt(atual.duracao) : "0:00");
}
setInterval(atualizarTela, 200);

// visualizador (animado conforme o tocador)
const nivel = new Array(56).fill(0);
function quadro(t) {
  const cv = $("#visualCulto");
  if (cv.offsetParent) {
    const ctx = cv.getContext("2d"), w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio;
    const n = nivel.length, larg = w / n;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, TEMA.cor(1)); grad.addColorStop(.55, TEMA.cor(3)); grad.addColorStop(1, TEMA.cor(2));
    ctx.fillStyle = grad; ctx.shadowColor = TEMA.cor(2); ctx.shadowBlur = 12 * devicePixelRatio;
    const vol = estado.tocando ? (estado.volume || 1) : 0;
    for (let i = 0; i < n; i++) {
      const alvo = vol ? (.25 + .55 * Math.abs(Math.sin(t / 260 + i * .7) * Math.sin(t / 410 + i * .23))) * (1 - i / n * .5) * vol
                       : .05 + .04 * Math.sin(t / 700 + i / 3);
      nivel[i] += (alvo - nivel[i]) * .25;
      const bh = Math.max(2, nivel[i] * h * .95);
      ctx.fillRect(i * larg + larg * .2, (h - bh) / 2, larg * .6, bh);
    }
  }
  requestAnimationFrame(quadro);
}
requestAnimationFrame(quadro);

// ---------------------------------------------------------------- atualização do app
function mostrarAtualizacao(d) {
  $("#btnVerificar").disabled = false;
  if (d.erro) { $("#infoAtualizacao").textContent = d.erro; $("#btnInstalar").disabled = false; $("#barraAtualizacao").style.display = "none"; return; }
  if (d.permissao) { $("#infoAtualizacao").textContent = "Ative \"Permitir desta fonte\" para o Altar FX e volte ao app: a instalação continua sozinha."; return; }
  if (d.disponivel) {
    $("#faixaAtualizacao").classList.remove("oculto");
    $("#infoAtualizacao").innerHTML = `<b style="color:var(--ciano)">Nova versão ${d.nova}</b> disponível (${d.tamanhoMb} MB).`;
    $("#btnInstalar").classList.remove("oculto");
    $("#btnInstalar").textContent = `Baixar e instalar a ${d.nova}`;
  } else {
    $("#faixaAtualizacao").classList.add("oculto");
    $("#btnInstalar").classList.add("oculto");
    $("#infoAtualizacao").textContent = `Você já está na versão mais nova (${d.atual}).`;
  }
}
$("#btnVerificar").onclick = () => {
  $("#btnVerificar").disabled = true;
  $("#infoAtualizacao").innerHTML = '<span class="carregando"></span>Verificando…';
  N.verificarAtualizacao(false);
};
$("#btnInstalar").onclick = () => {
  $("#btnInstalar").disabled = true;
  $("#infoAtualizacao").textContent = "Baixando atualização…";
  N.instalarAtualizacao();
};
$("#btnMotor").onclick = () => { N.atualizarMotorYoutube(); aviso("Atualizando o motor do YouTube…"); };
$("#faixaAtualizacao").onclick = () => {
  irPara("buscar");
  $("#cardApp").scrollIntoView({ behavior: "smooth" });
  if (!$("#btnInstalar").disabled) $("#btnInstalar").click();
};

// ---------------------------------------------------------------- início
(function iniciar() {
  try { const v = N.versao(); $("#versao").textContent = "versão " + v; $("#infoVersao").textContent = "Versão instalada: " + v; } catch (e) {}
  setTimeout(() => N.verificarAtualizacao(true), 2500); // confere sozinho ao abrir
  if (N.pronto()) $("#statusMotor").textContent = "PRONTO";
  carregarBiblioteca();
  if (biblioteca.length) irPara("ensaio");
  const link = N.linkCompartilhado();
  if (link) receberLink(link);
  setTimeout(() => { try { const c = N.cifraCompartilhada ? N.cifraCompartilhada() : ""; if (c) window.aoNativo("link-cifra", { url: c }); } catch (e) { } }, 800);
})();

/* ================= Configurações → Aparência ================= */
(function configuracoes() {
  const modal = $("#modalConfig"), box = $("#temas");
  const atual = () => TEMA.ler() || TEMA.padrao;
  function desenhar() {
    const t = atual(); box.innerHTML = "";
    TEMA.TEMAS.forEach(x => {
      const b = document.createElement("button");
      b.className = "tema" + (t.id === x.id ? " ativo" : "");
      b.innerHTML = `<i style="background:linear-gradient(90deg,${x.c1},${x.c3} 55%,${x.c2})"></i>`;
      b.appendChild(document.createTextNode(x.nome));
      b.onclick = () => { TEMA.escolher(x); desenhar(); };
      box.appendChild(b);
    });
    $("#corC1").value = t.c1; $("#corC2").value = t.c2; $("#corC3").value = t.c3;
  }
  ["#corC1", "#corC2", "#corC3"].forEach(id => {
    $(id).oninput = () => {
      TEMA.escolher({ id: "livre", nome: "Minha", c1: $("#corC1").value, c2: $("#corC2").value, c3: $("#corC3").value });
      box.querySelectorAll(".tema").forEach(b => b.classList.remove("ativo"));
    };
  });
  $("#btnConfig").onclick = () => { desenhar(); modal.classList.remove("oculto"); };
  $("#btnConfigFechar").onclick = () => modal.classList.add("oculto");
  $("#btnConfigApp").onclick = () => { modal.classList.add("oculto"); irPara("buscar"); setTimeout(() => $("#cardApp").scrollIntoView({ behavior: "smooth" }), 80); };
  modal.addEventListener("click", e => { if (e.target === modal) modal.classList.add("oculto"); });
})();
