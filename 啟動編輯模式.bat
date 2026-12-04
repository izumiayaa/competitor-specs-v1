@echo off
rem 開啟編輯模式：背景沒在跑就啟動，然後打開網頁（不會留黑色視窗）
cd /d %~dp0
start "" "C:\Users\sakochen\AppData\Local\Python\pythoncore-3.14-64\pythonw.exe" server.py
