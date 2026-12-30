@echo off
title Stop CUICAT WhatsApp AI Bot

echo Stopping CUICAT server on port 3000...

powershell -NoProfile -Command ^
  "$conns = Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue; " ^
  "if ($conns) { " ^
  "  $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique; " ^
  "  foreach ($p in $pids) { " ^
  "    try { Stop-Process -Id $p -Force -ErrorAction Stop; Write-Host ('Stopped PID ' + $p) } catch {} " ^
  "  } " ^
  "} else { " ^
  "  Write-Host 'No CUICAT server is currently running on port 3000.' " ^
  "}"

echo.
echo Done. Your saved WhatsApp session (auth_info_baileys\) and chat history (data\) are preserved.
timeout /t 3 >nul
