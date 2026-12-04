@echo off
rem 停止背景執行的編輯模式（只停佔用 8790 埠的那一個）
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
echo 已停止編輯模式。
timeout /t 2 >nul
