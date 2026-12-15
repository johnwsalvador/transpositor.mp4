"""Funções de processamento de áudio/vídeo: download, recorte, separação e transposição."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

FFMPEG = shutil.which("ffmpeg") or "ffmpeg"


def _rodar(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"Falha em {Path(cmd[0]).name}:\n{proc.stderr[-1500:]}")


def ffmpeg_tem_rubberband() -> bool:
    try:
        out = subprocess.run([FFMPEG, "-hide_banner", "-filters"], capture_output=True, text=True).stdout
        return " rubberband " in out
    except FileNotFoundError:
        return False


def demucs_disponivel() -> bool:
    try:
        import demucs  # noqa: F401
        return True
    except ImportError:
        return False


# ---------------------------------------------------------------- busca
def procurar_youtube(termo: str, quantidade: int = 12) -> list[dict]:
    """Busca vídeos no YouTube pelo nome (sem chave de API), sem baixar nada."""
    import yt_dlp

    opcoes = {"quiet": True, "no_warnings": True, "extract_flat": "in_playlist", "skip_download": True}
    with yt_dlp.YoutubeDL(opcoes) as ydl:
        info = ydl.extract_info(f"ytsearch{quantidade}:{termo}", download=False)
    resultados = []
    for e in info.get("entries") or []:
        vid = e.get("id")
        if not vid or e.get("ie_key") not in (None, "Youtube"):
            continue
        miniaturas = e.get("thumbnails") or []
        resultados.append({
            "id": vid,
            "titulo": e.get("title") or "Sem título",
            "canal": e.get("channel") or e.get("uploader") or "",
            "duracao": e.get("duration") or 0,
            "miniatura": (miniaturas[-1]["url"] if miniaturas else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"),
            "url": f"https://www.youtube.com/watch?v={vid}",
        })
    return resultados


# ---------------------------------------------------------------- prévia
_PREVIAS: dict[str, tuple[str, float]] = {}


def link_previa(url: str) -> str:
    """Endereço direto do áudio (para ouvir um trecho sem baixar). Guardado por 3 horas."""
    import time
    import yt_dlp

    agora = time.time()
    if url in _PREVIAS and agora - _PREVIAS[url][1] < 3 * 3600:
        return _PREVIAS[url][0]
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noplaylist": True,
                           "format": "ba[ext=m4a]/ba/b"}) as ydl:
        info = ydl.extract_info(url, download=False)
    link = info.get("url") or (info.get("requested_formats") or [{}])[0].get("url")
    if not link:
        raise RuntimeError("o YouTube não entregou o áudio")
    _PREVIAS[url] = (link, agora)
    return link


# ---------------------------------------------------------------- download
def baixar_youtube(url: str, pasta: Path, progresso=None) -> dict:
    """Baixa o vídeo em MP4 (H.264 + AAC quando disponível) para pasta/original.mp4."""
    import yt_dlp

    pasta.mkdir(parents=True, exist_ok=True)

    def hook(d):
        if progresso and d.get("status") == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            if total:
                progresso(min(99, int(d.get("downloaded_bytes", 0) * 100 / total)))

    opcoes = {
        "format": "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b",
        "merge_output_format": "mp4",
        "outtmpl": str(pasta / "original.%(ext)s"),
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "progress_hooks": [hook],
        "writethumbnail": False,
    }
    with yt_dlp.YoutubeDL(opcoes) as ydl:
        info = ydl.extract_info(url, download=True)

    arquivo = pasta / "original.mp4"
    if not arquivo.exists():  # caso o merge tenha gerado outra extensão
        candidatos = list(pasta.glob("original.*"))
        if not candidatos:
            raise RuntimeError("Download terminou sem arquivo de saída.")
        _rodar([FFMPEG, "-y", "-i", str(candidatos[0]), "-c:v", "libx264", "-preset", "veryfast",
                "-c:a", "aac", "-b:a", "192k", str(arquivo)])
        candidatos[0].unlink()

    meta = {
        "titulo": info.get("title") or "Sem título",
        "canal": info.get("uploader") or "",
        "duracao": info.get("duration") or 0,
        "miniatura": info.get("thumbnail") or "",
        "url": url,
    }
    (pasta / "info.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return meta


# ---------------------------------------------------------------- recorte
def recortar_audio(origem: Path, destino_wav: Path, inicio: float | None, fim: float | None) -> None:
    cmd = [FFMPEG, "-y"]
    if inicio:
        cmd += ["-ss", f"{inicio:.3f}"]
    cmd += ["-i", str(origem)]
    if fim:
        cmd += ["-t", f"{fim - (inicio or 0):.3f}"]
    cmd += ["-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", str(destino_wav)]
    _rodar(cmd)


# ---------------------------------------------------------------- separação
def separar(wav: Path, pasta_saida: Path) -> tuple[Path, Path]:
    """Separa voz e instrumental com Demucs (htdemucs). Retorna (voz, instrumental)."""
    if not demucs_disponivel():
        raise RuntimeError("Demucs não está instalado. Rode: pip install demucs")
    pasta_saida.mkdir(parents=True, exist_ok=True)
    _rodar([sys.executable, "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs",
            "-o", str(pasta_saida), str(wav)])
    base = pasta_saida / "htdemucs" / wav.stem
    voz, instr = base / "vocals.wav", base / "no_vocals.wav"
    if not voz.exists():
        raise RuntimeError("Demucs não gerou os arquivos esperados.")
    return voz, instr


# ---------------------------------------------------------------- transposição
def filtro_tom(semitons: float, rubberband: bool) -> str | None:
    if not semitons:
        return None
    fator = 2 ** (semitons / 12)
    if rubberband:
        # formant=preserved mantém o timbre natural da voz ao subir/descer o tom
        return f"rubberband=pitch={fator:.6f}:formant=preserved:pitchq=quality"
    # Alternativa sem rubberband: muda a taxa e compensa o andamento
    tempo = 1 / fator
    partes = []
    while tempo < 0.5:
        partes.append("atempo=0.5"); tempo /= 0.5
    while tempo > 2.0:
        partes.append("atempo=2.0"); tempo /= 2.0
    partes.append(f"atempo={tempo:.6f}")
    return f"asetrate=44100*{fator:.6f},aresample=44100," + ",".join(partes)


def exportar(audio_wav: Path, saida: Path, semitons: float, formato: str,
             video_origem: Path | None = None, inicio: float | None = None,
             fim: float | None = None, rubberband: bool = True) -> None:
    """Aplica o tom e exporta em MP3 ou MP4 (com o vídeo original recortado)."""
    filtro = filtro_tom(semitons, rubberband)
    if formato == "mp3":
        cmd = [FFMPEG, "-y", "-i", str(audio_wav)]
        if filtro:
            cmd += ["-af", filtro]
        cmd += ["-c:a", "libmp3lame", "-b:a", "192k", str(saida)]
        _rodar(cmd)
        return

    # MP4: vídeo original (recortado) + áudio processado
    cmd = [FFMPEG, "-y"]
    if inicio:
        cmd += ["-ss", f"{inicio:.3f}"]
    cmd += ["-i", str(video_origem)]
    cmd += ["-i", str(audio_wav)]
    if fim:
        cmd += ["-t", f"{fim - (inicio or 0):.3f}"]
    cmd += ["-map", "0:v:0", "-map", "1:a:0"]
    if filtro:
        cmd += ["-af", filtro]
    # Com recorte o vídeo é recodificado para o corte ficar exato
    if inicio or fim:
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21"]
    else:
        cmd += ["-c:v", "copy"]
    cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(saida)]
    _rodar(cmd)
