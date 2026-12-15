@echo off
chcp 65001 >nul
rem Libera caminhos de arquivo com mais de 260 caracteres no Windows (necessario para o PyTorch/Demucs).
rem Pede permissao de administrador uma unica vez.

reg query "HKLM\SYSTEM\CurrentControlSet\Control\FileSystem" /v LongPathsEnabled 2>nul | find "0x1" >nul
if not errorlevel 1 (
  echo Caminhos longos ja estao liberados.
  goto :eof
)

net session >nul 2>&1
if errorlevel 1 (
  echo Pedindo permissao de administrador para liberar caminhos longos...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -Wait"
  goto :eof
)

reg add "HKLM\SYSTEM\CurrentControlSet\Control\FileSystem" /v LongPathsEnabled /t REG_DWORD /d 1 /f >nul
if errorlevel 1 (
  echo Nao foi possivel liberar. Rode este arquivo com o botao direito ^> Executar como administrador.
) else (
  echo Caminhos longos liberados.
)
timeout /t 3 >nul
