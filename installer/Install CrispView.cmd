@echo off
rem Runs the CrispView installer (install, update, repair or uninstall). No admin rights needed.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1" %*
