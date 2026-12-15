"""Inicia o Transpositor e mostra os endereços para PC e Android."""
import uvicorn

from app.processamento import demucs_disponivel, ffmpeg_tem_rubberband
from app.server import app, ip_local

PORTA = 8765

if __name__ == "__main__":
    ip = ip_local()
    print("\n=== TRANSPOSITOR ===")
    print(f"No PC:      http://localhost:{PORTA}")
    print(f"No Android: http://{ip}:{PORTA}  (mesmo Wi-Fi)")
    print(f"Transposição alta qualidade (rubberband): {'SIM' if ffmpeg_tem_rubberband() else 'NÃO - usando modo alternativo'}")
    print(f"Separação de voz (Demucs): {'SIM' if demucs_disponivel() else 'NÃO - rode: pip install demucs'}")
    print("Feche esta janela para desligar.\n")
    uvicorn.run(app, host="0.0.0.0", port=PORTA, log_level="warning")
