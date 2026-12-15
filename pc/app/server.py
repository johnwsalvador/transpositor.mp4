"""Servidor do Altar FX: API + interface web (PC e Android na mesma rede)."""
from __future__ import annotations

import json
import re
import shutil
import socket
import threading
import time
import traceback
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import processamento as proc

RAIZ = Path(__file__).resolve().parent.parent
BIBLIOTECA = RAIZ / "biblioteca"
WEB = RAIZ / "web"
BIBLIOTECA.mkdir(exist_ok=True)

RUBBERBAND = proc.ffmpeg_tem_rubberband()
app = FastAPI(title="Altar FX")
TAREFAS: dict[str, dict] = {}
TRAVA_PESADA = threading.Lock()  # um processamento pesado por vez (CPU)


# ------------------------------------------------------------ utilidades
def _nova_tarefa(tipo: str) -> dict:
    t = {"id": uuid.uuid4().hex[:10], "tipo": tipo, "status": "na fila", "progresso": 0,
         "erro": None, "resultado": None, "criada": time.time()}
    TAREFAS[t["id"]] = t
    return t


def _rodar_em_segundo_plano(tarefa: dict, funcao, *args):
    def alvo():
        try:
            tarefa["resultado"] = funcao(tarefa, *args)
            tarefa["status"], tarefa["progresso"] = "concluída", 100
        except Exception as e:  # noqa: BLE001
            tarefa["status"], tarefa["erro"] = "erro", str(e)
            traceback.print_exc()
    threading.Thread(target=alvo, daemon=True).start()


def _nome_seguro(texto: str) -> str:
    texto = re.sub(r"[^\w\s.-]", "", texto, flags=re.UNICODE).strip()
    return re.sub(r"\s+", " ", texto)[:60] or "musica"


def _ler_info(pasta: Path) -> dict:
    info = json.loads((pasta / "info.json").read_text(encoding="utf-8"))
    info["id"] = pasta.name
    info["video"] = f"/arquivos/{pasta.name}/original.mp4"
    info["versoes"] = sorted(
        ({"nome": p.name, "url": f"/arquivos/{pasta.name}/versoes/{p.name}",
          "tamanho_mb": round(p.stat().st_size / 1e6, 1)}
         for p in (pasta / "versoes").glob("*") if p.is_file()),
        key=lambda v: v["nome"])
    info.setdefault("momentos", [])
    nomes = {v["nome"] for v in info["versoes"]}
    if info.get("versao_culto") not in nomes:
        info["versao_culto"] = ""  # vazio = usa o original
    return info


def _fmt_tempo(s: float | None) -> str:
    if s is None:
        return "fim"
    return f"{int(s // 60)}m{int(s % 60):02d}s"


# ------------------------------------------------------------ modelos
class PedidoDownload(BaseModel):
    url: str


class PedidoProcesso(BaseModel):
    id: str
    semitons: float = Field(0, ge=-12, le=12)
    inicio: float | None = Field(None, ge=0)
    fim: float | None = Field(None, gt=0)
    modo: str = Field("completo", pattern="^(completo|voz|instrumental|ambos)$")
    formato: str = Field("mp4", pattern="^(mp4|mp3)$")


MOMENTOS = ["Abertura", "Louvor", "Adoração", "Oração", "Palavra", "Apelo", "Ofertas", "Ceia", "Encerramento", "Playback"]


class PedidoCulto(BaseModel):
    momentos: list[str] = []
    versao: str = ""  # nome do arquivo em versoes/; vazio = original


# ------------------------------------------------------------ tarefas
def _tarefa_download(tarefa: dict, url: str):
    tarefa["status"] = "baixando"
    pasta = BIBLIOTECA / uuid.uuid4().hex[:8]
    try:
        meta = proc.baixar_youtube(url, pasta, lambda p: tarefa.update(progresso=p))
    except Exception:
        shutil.rmtree(pasta, ignore_errors=True)
        raise
    (pasta / "versoes").mkdir(exist_ok=True)
    # título com "playback", "instrumental" ou "karaokê" já entra marcado como Playback
    if re.search(r"playback|play back|instrumental|karaok", meta.get("titulo", ""), re.I):
        arq = pasta / "info.json"
        info = json.loads(arq.read_text(encoding="utf-8"))
        info["momentos"] = ["Playback"]
        arq.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"id": pasta.name, **meta}


def _tarefa_processo(tarefa: dict, p: PedidoProcesso):
    pasta = BIBLIOTECA / p.id
    original = pasta / "original.mp4"
    if not original.exists():
        raise RuntimeError("Música não encontrada na biblioteca.")
    info = json.loads((pasta / "info.json").read_text(encoding="utf-8"))
    if p.fim and p.inicio and p.fim <= p.inicio:
        raise RuntimeError("O fim do recorte precisa ser depois do início.")

    tarefa["status"] = "aguardando a vez"
    with TRAVA_PESADA:
        trab = pasta / "trabalho"
        trab.mkdir(exist_ok=True)
        chave = f"corte_{p.inicio or 0:.2f}_{p.fim or 0:.2f}".replace(".", "-")
        wav = trab / f"{chave}.wav"

        tarefa.update(status="recortando", progresso=10)
        if not wav.exists():
            proc.recortar_audio(original, wav, p.inicio, p.fim)

        faixas: list[tuple[str, Path]] = [("completo", wav)]
        if p.modo != "completo":
            tarefa.update(status="separando voz e instrumental (pode levar alguns minutos)", progresso=25)
            voz, instr = trab / "htdemucs" / wav.stem / "vocals.wav", trab / "htdemucs" / wav.stem / "no_vocals.wav"
            if not voz.exists():  # reaproveita separação já feita do mesmo trecho
                voz, instr = proc.separar(wav, trab)
            faixas = {"voz": [("voz", voz)], "instrumental": [("instrumental", instr)],
                      "ambos": [("voz", voz), ("instrumental", instr)]}[p.modo]

        saidas = []
        base = _nome_seguro(info["titulo"])
        tom = f"{'+' if p.semitons > 0 else ''}{p.semitons:g}st" if p.semitons else "tom original"
        trecho = "" if not (p.inicio or p.fim) else f" [{_fmt_tempo(p.inicio or 0)}-{_fmt_tempo(p.fim)}]"
        for i, (rotulo, faixa) in enumerate(faixas):
            tarefa.update(status=f"aplicando tom e exportando ({rotulo})", progresso=70 + i * 15)
            nome = f"{base} - {rotulo} - {tom}{trecho}.{p.formato}"
            destino = pasta / "versoes" / nome
            proc.exportar(faixa, destino, p.semitons, p.formato, original, p.inicio, p.fim, RUBBERBAND)
            saidas.append({"nome": nome, "url": f"/arquivos/{p.id}/versoes/{nome}"})
        return {"arquivos": saidas}


# ------------------------------------------------------------ rotas
@app.get("/api/status")
def status():
    return {"rubberband": RUBBERBAND, "demucs": proc.demucs_disponivel()}


@app.get("/api/biblioteca")
def biblioteca():
    pastas = [p for p in BIBLIOTECA.iterdir() if (p / "info.json").exists()]
    pastas.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return [_ler_info(p) for p in pastas]


@app.get("/api/procurar")
def procurar(q: str):
    termo = q.strip()
    if len(termo) < 2:
        raise HTTPException(400, "Digite o nome da música.")
    try:
        return proc.procurar_youtube(termo)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Não foi possível buscar no YouTube agora: {e}") from e


@app.get("/api/sugestoes")
def sugestoes(q: str):
    """Sugestões de pesquisa do YouTube enquanto digita."""
    import urllib.parse
    import urllib.request
    termo = q.strip()
    if len(termo) < 2:
        return []
    url = ("https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=pt-BR&gl=BR&q="
           + urllib.parse.quote(termo))
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 Firefox/133.0"})
        with urllib.request.urlopen(req, timeout=5) as r:
            cs = r.headers.get_content_charset() or "utf-8"
            return json.loads(r.read().decode(cs, errors="replace"))[1][:8]
    except Exception:  # noqa: BLE001
        return []


@app.get("/api/previa")
def previa(url: str):
    if not re.search(r"(youtube\.com|youtu\.be)/", url):
        raise HTTPException(400, "Link inválido.")
    try:
        return {"audio": proc.link_previa(url)}
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Não consegui tocar a prévia: {e}") from e


@app.post("/api/baixar")
def baixar(pedido: PedidoDownload):
    if not re.search(r"(youtube\.com|youtu\.be)/", pedido.url):
        raise HTTPException(400, "Cole um link do YouTube.")
    t = _nova_tarefa("download")
    _rodar_em_segundo_plano(t, _tarefa_download, pedido.url.strip())
    return t


@app.post("/api/processar")
def processar(pedido: PedidoProcesso):
    t = _nova_tarefa("processo")
    _rodar_em_segundo_plano(t, _tarefa_processo, pedido)
    return t


@app.get("/api/tarefas/{tid}")
def tarefa(tid: str):
    if tid not in TAREFAS:
        raise HTTPException(404, "Tarefa não encontrada.")
    return TAREFAS[tid]


@app.put("/api/biblioteca/{mid}/culto")
def configurar_culto(mid: str, pedido: PedidoCulto):
    pasta = (BIBLIOTECA / mid).resolve()
    arq = pasta / "info.json"
    if pasta.parent != BIBLIOTECA.resolve() or not arq.exists():
        raise HTTPException(404, "Música não encontrada.")
    invalidos = set(pedido.momentos) - set(MOMENTOS)
    if invalidos:
        raise HTTPException(400, f"Momento desconhecido: {', '.join(invalidos)}")
    existentes = {p.name for p in (pasta / "versoes").glob("*") if p.is_file()}
    if pedido.versao and pedido.versao not in existentes:
        raise HTTPException(400, "Versão não encontrada.")
    info = json.loads(arq.read_text(encoding="utf-8"))
    info["momentos"] = [m for m in MOMENTOS if m in pedido.momentos]
    info["versao_culto"] = pedido.versao
    arq.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return _ler_info(pasta)


@app.get("/api/momentos")
def momentos():
    return MOMENTOS


@app.delete("/api/biblioteca/{mid}")
def apagar_musica(mid: str):
    pasta = (BIBLIOTECA / mid).resolve()
    if pasta.parent != BIBLIOTECA.resolve() or not pasta.exists():
        raise HTTPException(404)
    shutil.rmtree(pasta)
    return {"ok": True}


@app.delete("/api/biblioteca/{mid}/versoes/{nome}")
def apagar_versao(mid: str, nome: str):
    arq = (BIBLIOTECA / mid / "versoes" / nome).resolve()
    if arq.parent != (BIBLIOTECA / mid / "versoes").resolve() or not arq.exists():
        raise HTTPException(404)
    arq.unlink()
    return {"ok": True}


app.mount("/arquivos", StaticFiles(directory=BIBLIOTECA), name="arquivos")


@app.get("/")
def inicio():
    return FileResponse(WEB / "index.html")


app.mount("/", StaticFiles(directory=WEB), name="web")


def ip_local() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()
