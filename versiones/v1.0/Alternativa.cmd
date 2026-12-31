@echo off
rem Alternativa si el equipo bloquea ClaudePortable.exe. Sal con /exit, no con la X.
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\lanzador.ps1"
