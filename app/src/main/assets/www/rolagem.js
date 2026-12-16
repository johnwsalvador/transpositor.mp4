/* Altar FX — controle de rolagem da letra/cifra: Parada (manual), velocidade 1–10, ou acompanhando a música. */
const ROLAGEM = (() => {
  "use strict";
  const MODOS = ["parada", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "musica"];
  const nome = m => m === "parada" ? "⏸ Parada" : m === "musica" ? "♪ Com a música" : "⇣ Velocidade " + m;

  /* desenha [−] rótulo [+] dentro de `onde`; guarda a escolha em localStorage[chave] */
  function criar(onde, chave) {
    let modo = "parada";
    try { const s = JSON.parse(localStorage.getItem(chave)); if (MODOS.includes(s)) modo = s; } catch (e) { }
    onde.classList.add("rolagem");
    onde.innerHTML = `<button class="sec" data-r="-" aria-label="Mais devagar">−</button><span class="rolagem-nome"></span><button class="sec" data-r="+" aria-label="Mais rápido">+</button>`;
    const rot = onde.querySelector(".rolagem-nome");
    const pintar = () => { rot.textContent = nome(modo); onde.classList.toggle("ligado", modo !== "parada"); };
    const mudar = d => {
      modo = MODOS[Math.max(0, Math.min(MODOS.length - 1, MODOS.indexOf(modo) + d))];
      try { localStorage.setItem(chave, JSON.stringify(modo)); } catch (e) { }
      pintar(); ctl.resto = 0;
    };
    onde.querySelector('[data-r="-"]').onclick = () => mudar(-1);
    onde.querySelector('[data-r="+"]').onclick = () => mudar(+1);
    // tocar no nome: liga/desliga (volta para Parada ou para a velocidade 3)
    rot.onclick = () => { modo = modo === "parada" ? 3 : "parada"; try { localStorage.setItem(chave, JSON.stringify(modo)); } catch (e) { } pintar(); };
    pintar();
    const ctl = {
      resto: 0, ultimo: 0,
      get modo() { return modo; },
      /* quantos pixels rolar agora (velocidade constante); chame em laço enquanto a música toca */
      passo() {
        const agora = performance.now(), dt = ctl.ultimo ? Math.min(0.25, (agora - ctl.ultimo) / 1000) : 0;
        ctl.ultimo = agora;
        if (typeof modo !== "number") return 0;
        ctl.resto += modo * 9 * dt;
        const px = Math.floor(ctl.resto); ctl.resto -= px;
        return px;
      },
      pausar() { ctl.ultimo = 0; },
    };
    return ctl;
  }
  return { criar };
})();
