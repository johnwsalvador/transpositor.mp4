@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Rode primeiro o instalar.bat & pause & exit /b 1)
call .venv\Scripts\activate
pip install -q -U yt-dlp
start "" http://localhost:8765
python iniciar.py
pause
