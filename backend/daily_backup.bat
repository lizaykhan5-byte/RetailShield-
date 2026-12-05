@echo off
REM RetailShield AI: automatic daily backup (Windows Task Scheduler runs this file)
cd /d "%~dp0"
if not exist ..\backups mkdir ..\backups
if exist venv\Scripts\python.exe (
  venv\Scripts\python.exe manage.py daily_backup >> ..\backups\daily_backup_log.txt 2>&1
) else (
  .venv\Scripts\python.exe manage.py daily_backup >> ..\backups\daily_backup_log.txt 2>&1
)
