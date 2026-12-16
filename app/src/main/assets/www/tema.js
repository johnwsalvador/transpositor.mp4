/* Altar FX — cores do aplicativo (Configurações → Aparência).
   Roda no <head> para aplicar o tema antes de a tela aparecer, sem piscar. */
(function () {
  "use strict";
  const TEMAS = [
    { id: "neon", nome: "Neon", c1: "#00f0ff", c2: "#ff2bd6", c3: "#8a5cff" },
    { id: "brasa", nome: "Brasa", c1: "#ff9a1f", c2: "#ff3d3d", c3: "#ffcf3f" },
    { id: "ouro", nome: "Ouro", c1: "#ffd166", c2: "#f08a24", c3: "#fff1b8" },
    { id: "esmeralda", nome: "Esmeralda", c1: "#2dffb3", c2: "#00b3ff", c3: "#9bff5c" },
    { id: "ceu", nome: "Céu", c1: "#5cc8ff", c2: "#3b6bff", c3: "#c9ecff" },
    { id: "realeza", nome: "Realeza", c1: "#b07cff", c2: "#ff5ca8", c3: "#6f4bff" },
    { id: "rubi", nome: "Rubi", c1: "#ff5c7a", c2: "#c21bff", c3: "#ff9fb2" },
    { id: "gelo", nome: "Gelo", c1: "#e6f3ff", c2: "#8fb8ff", c3: "#b9c7de" },
  ];
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const claro = h => { const [r, g, b] = rgb(h); return `rgb(${Math.round(r + (255 - r) * .75)},${Math.round(g + (255 - g) * .75)},${Math.round(b + (255 - b) * .75)})`; };

  function ler() { try { return JSON.parse(localStorage.getItem("tema") || "null"); } catch (e) { return null; } }
  function aplicar(t) {
    const r = document.documentElement.style;
    r.setProperty("--c1", rgb(t.c1).join(","));
    r.setProperty("--c2", rgb(t.c2).join(","));
    r.setProperty("--c3", rgb(t.c3).join(","));
    r.setProperty("--mag-claro", claro(t.c2));
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = "#05060d";
    window.dispatchEvent(new CustomEvent("tema", { detail: t }));
  }
  function escolher(t) { try { localStorage.setItem("tema", JSON.stringify(t)); } catch (e) { } aplicar(t); }
  /* cor atual, para quem desenha em canvas */
  function cor(qual) { return getComputedStyle(document.documentElement).getPropertyValue(qual === 2 ? "--mag" : qual === 3 ? "--roxo" : "--ciano").trim() || "#00f0ff"; }

  const salvo = ler();
  if (salvo && salvo.c1) aplicar(salvo);

  window.TEMA = { TEMAS, ler, aplicar, escolher, cor, padrao: TEMAS[0] };
})();
