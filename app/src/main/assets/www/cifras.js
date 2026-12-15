"use strict";
/* Altar FX — aba Cifras: o app de cifras (afinador, transpor, listas) embutido + tocar junto com a música. */

const CF = () => { try { return $("#cifrasApp").contentWindow.AltarCifras || null; } catch (e) { return null; } };
const urlPacote = "/cifras-dados/cifras.pacote";
let cifrasIniciado = false, rolagemAuto = false, ultimaRolagem = -1, barraEscondida = false;

function carregarCifras(recarregar) {
  if (cifrasIniciado && !recarregar) return;
  cifrasIniciado = true;
  $("#cifrasApp").src = "cifras/index.html?pacote=" + encodeURIComponent(urlPacote) + (recarregar ? "&t=" + Date.now() : "");
}

function atualizarStatusCifras() {
  const C = CF();
  if (!C) { $("#cifraStatus").textContent = "Carregando cifras…"; return; }
  if (C.temPacote()) {
    $("#cifraStatus").textContent = `${C.total().toLocaleString("pt-BR")} cifras neste aparelho`;
    $("#btnPacote").textContent = "📥 Atualizar pacote";
  } else {
    $("#cifraStatus").textContent = "Importe o pacote de cifras (cifras.pacote) gerado no PC.";
    $("#btnPacote").textContent = "📥 Importar pacote de cifras";
  }
}

// ---------------------------------------------------------------- música ↔ cifra
function salvarMusica(id, campos) {
  try {
    const r = JSON.parse(N.atualizarInfo(id, JSON.stringify(campos)));
    if (r.erro) { aviso(r.erro); return null; }
    const i = biblioteca.findIndex(m => m.id === id);
    if (i >= 0) biblioteca[i] = Object.assign(biblioteca[i], r);
    if (atual && atual.id === id) Object.assign(atual, r);
    return r;
  } catch (e) { return null; }
}

/** Cifra da música: a vinculada, ou a encontrada pelo título e canal do vídeo. */
function cifraDaMusica(m) {
  const C = CF();
  if (!m || !C || !C.temPacote()) return null;
  if (m.cifra) { const i = C.info(m.cifra); if (i) return Object.assign({ auto: false }, i); }
  const r = C.buscar(m.titulo, m.canal);
  if (r.length && r[0].pontos >= 100) return { k: r[0].k, titulo: r[0].titulo, artista: r[0].artista, auto: true };
  return null;
}
const tomDaCifra = m => (m.ajusteCifra || 0) + (m.semitons || 0);
const musicaTocando = () => biblioteca.find(m => m.id === estado.id) || null;

function tocarComCifra(m, tocar) {
  irPara("cifras");
  const C = CF();
  if (!C || !C.temPacote()) { aviso("Importe o pacote de cifras primeiro."); return; }
  const c = cifraDaMusica(m);
  if (tocar && estado.id !== m.id) N.tocar(m.id, 300, !!estado.tocando);
  if (!c) { aviso("Não achei a cifra desta música. Abra a cifra certa e toque em 🔗 Vincular."); return; }
  C.abrir(c.k, tomDaCifra(m));
  ultimaRolagem = -1;
}

window.atualizarInfoCifra = m => {
  const C = CF();
  if (!C || !C.temPacote()) { $("#infoCifra").textContent = "Importe o pacote de cifras na aba Cifras."; return; }
  const c = cifraDaMusica(m);
  $("#infoCifra").textContent = c
    ? `${c.auto ? "Encontrada" : "Vinculada"}: ${c.titulo} — ${c.artista}`
    : "Não encontrei automaticamente. Abra a cifra na aba Cifras e toque em 🔗 Vincular.";
};

$("#eCifra").onclick = () => { if (atual) tocarComCifra(atual, true); };
$("#cCifra").onclick = () => {
  const m = musicaTocando();
  if (!m) { aviso("Toque uma música primeiro."); return; }
  tocarComCifra(m, false);
};

// ---------------------------------------------------------------- barra de reprodução da aba Cifras
$("#bcPlay").onclick = () => { if (estado.id) N.alternar(); else $("#bcTocarEsta").click(); };
$("#bcPos").addEventListener("change", e => {
  if (estado.id) N.posicao(estado.inicio / 1000 + e.target.value / 1000 * (estado.fim - estado.inicio) / 1000);
  ultimaRolagem = -1;
});

function mudarTom(delta) {
  const m = musicaTocando();
  if (!m) { aviso("Toque uma música para mudar o tom junto com a cifra."); return; }
  const s = Math.max(-12, Math.min(12, (m.semitons || 0) + delta));
  N.tom(s);
  salvarMusica(m.id, { semitons: s });
  const C = CF(), a = C && C.aberta(), c = cifraDaMusica(m);
  if (a && c && a.k === c.k) C.transpor(tomDaCifra(m));
}
$("#bcMenos").onclick = () => mudarTom(-1);
$("#bcMais").onclick = () => mudarTom(+1);

$("#bcRolar").onclick = () => {
  rolagemAuto = !rolagemAuto; ultimaRolagem = -1;
  $("#bcRolar").classList.toggle("ligado", rolagemAuto);
  $("#bcRolar").textContent = rolagemAuto ? "⇣ Rolando" : "⇣ Rolar";
};

$("#bcVincular").onclick = () => {
  const C = CF(), a = C && C.aberta(), m = musicaTocando();
  if (!a) { aviso("Abra a cifra primeiro."); return; }
  if (!m) { aviso("Toque a música que vai ficar ligada a esta cifra."); return; }
  // guarda a diferença entre o tom da cifra e o do áudio (acertada com o Transpor da própria cifra)
  salvarMusica(m.id, { cifra: a.k, ajusteCifra: a.desloc - (m.semitons || 0) });
  aviso(`Cifra "${a.titulo}" ligada a esta música.`);
};

$("#bcTocarEsta").onclick = () => {
  const C = CF(), a = C && C.aberta();
  if (!a) { aviso("Abra uma cifra primeiro."); return; }
  const m = biblioteca.find(x => x.cifra === a.k) || biblioteca.find(x => { const c = cifraDaMusica(x); return c && c.k === a.k; });
  if (m) {
    N.tocar(m.id, 300, !!estado.tocando);
    C.transpor(tomDaCifra(m));
    ultimaRolagem = -1;
    return;
  }
  if (!a.videos.length) { aviso("Esta música ainda não está na biblioteca. Procure na aba Buscar."); return; }
  if (!confirm(`"${a.titulo}" ainda não está na biblioteca.\nBaixar o vídeo indicado na cifra e tocar junto?`)) return;
  const id = N.baixar("https://www.youtube.com/watch?v=" + a.videos[0], formato());
  tarefas[id] = { tipo: "baixar", vincular: a.k, ajuste: a.desloc };
  $("#bcSub").textContent = "Baixando a música da cifra…";
  aviso("Baixando… ela começa a tocar quando terminar.");
};

window.aoBaixarComCifra = (t, musica) => {
  salvarMusica(musica.id, { cifra: t.vincular, ajusteCifra: t.ajuste || 0 });
  N.tocar(musica.id, 300, false);
  aviso("Pronto! Tocando junto com a cifra.");
};

$("#bcFechar").onclick = () => { barraEscondida = true; mostrarBarra(); };
$("#bcAbrir").onclick = () => { barraEscondida = false; mostrarBarra(); };
function mostrarBarra() {
  const naCifra = !$("#abaCifras").classList.contains("oculto");
  $("#barraCifra").classList.toggle("oculto", !naCifra || barraEscondida);
  $("#bcAbrir").classList.toggle("oculto", !naCifra || !barraEscondida);
  document.body.classList.toggle("com-barra", naCifra && !barraEscondida);
  ajustarAltura();
}
/* a cifra ocupa todo o espaço entre as abas e a barra do tocador */
function ajustarAltura() {
  const f = $("#cifrasApp");
  if (!f.offsetParent) return;
  const barra = $("#barraCifra").classList.contains("oculto") ? 0 : $("#barraCifra").offsetHeight;
  const topo = f.getBoundingClientRect().top + window.scrollY;
  f.style.height = Math.max(260, window.innerHeight - topo - barra - 10) + "px";
}
window.addEventListener("resize", ajustarAltura);

// ---------------------------------------------------------------- pacote de cifras
$("#btnPacote").onclick = () => N.importarPacoteCifras();
window.aoPacoteCifras = d => {
  if (!d.ok) { aviso(d.mensagem || "Não foi possível importar o pacote."); return; }
  aviso("Pacote copiado. Digite a senha das cifras para abrir.");
  const f = $("#cifrasApp");
  f.addEventListener("load", function uma() {
    f.removeEventListener("load", uma);
    setTimeout(() => { const C = CF(); if (C) C.carregarPacote(); }, 600);
  });
  carregarCifras(true);
};

window.aoEntrarAba = aba => {
  if (aba === "cifras") { carregarCifras(false); atualizarStatusCifras(); }
  mostrarBarra();
  setTimeout(ajustarAltura, 50);
};

// ---------------------------------------------------------------- atualização contínua
setInterval(() => {
  if ($("#abaCifras").classList.contains("oculto")) return;
  atualizarStatusCifras();
  const m = musicaTocando(), C = CF(), a = C && C.aberta();
  $("#bcPlay").textContent = estado.tocando ? "❚❚" : "▶";
  $("#bcPlay").classList.toggle("ativo", !!estado.tocando);
  $("#bcTitulo").textContent = m ? m.titulo : (a ? a.titulo : "Nada tocando");
  const c = m && cifraDaMusica(m), mesma = !!(a && c && a.k === c.k);
  $("#bcSub").textContent = m
    ? (mesma ? `Cifra: ${a.titulo} · tom da cifra ${a.desloc > 0 ? "+" : ""}${a.desloc}` : c ? `Cifra: ${c.titulo} (toque em 🎼 no Ensaio para abrir)` : "Sem cifra ligada — abra a cifra e toque em 🔗 Vincular")
    : (a ? "Toque em ▶ Tocar esta para ouvir junto" : "Abra uma cifra e toque em ▶ Tocar esta");
  $("#bcTom").textContent = m ? ((m.semitons > 0 ? "+" : "") + (m.semitons || 0)) : "0";
  const dur = Math.max(1, (estado.fim || 0) - (estado.inicio || 0)), frac = Math.max(0, Math.min(1, ((estado.pos || 0) - (estado.inicio || 0)) / dur));
  if (!arrastando) $("#bcPos").value = estado.id ? frac * 1000 : 0;
  // rolagem acompanhando a música
  if (rolagemAuto && estado.tocando && mesma && Math.abs(frac - ultimaRolagem) > 0.004) {
    ultimaRolagem = frac;
    C.rolar(frac);
  }
}, 300);

// carrega as cifras em segundo plano para achar as cifras das músicas no Ensaio
setTimeout(() => carregarCifras(false), 1500);
