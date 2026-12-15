@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Instalando o Transpositor ===
echo Pasta: %CD%
echo.

rem --- avisa se a pasta estiver muito "funda" (caminhos longos quebram o PyTorch)
set "PASTA=%CD%"
if not "%PASTA:~45,1%"=="" (
  echo ATENCAO: esta pasta tem um caminho longo. O ideal e mover o Transpositor para C:\Transpositor
  echo.
)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo Instalando FFmpeg completo...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
)

rem --- ambiente proprio do Transpositor (nao usa o Python global)
if not exist .venv\Scripts\python.exe (
  py -3.12 -m venv .venv 2>nul || py -3 -m venv .venv 2>nul || python -m venv .venv
)
if not exist .venv\Scripts\python.exe (
  echo ERRO: nao consegui criar o ambiente Python. Instale o Python 3.12 em python.org e rode de novo.
  pause
  exit /b 1
)
set "PY=.venv\Scripts\python.exe"
%PY% -m pip install --upgrade pip
%PY% -m pip install -r requirements.txt

echo.
set /p SEP="Instalar a separacao de voz/playback (Demucs, ~1 GB)? [S/N] "
if /i "%SEP%"=="S" (
  call ativar-caminhos-longos.bat
  %PY% -m pip install -r requirements-separacao.txt
  if errorlevel 1 (
    echo.
    echo A separacao nao instalou. Confira se os caminhos longos foram liberados
    echo e se o Transpositor esta numa pasta curta, como C:\Transpositor. Depois rode instalar.bat de novo.
  ) else (
    %PY% -c "import demucs; print('Separacao de voz instalada com sucesso.')"
  )
)

echo.
echo Pronto! Agora de dois cliques em iniciar.bat
pause
