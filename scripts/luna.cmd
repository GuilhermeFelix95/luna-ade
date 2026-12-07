@echo off
rem Atalho: abre o Luna ADE (desktop) em dev sem depender da politica de execucao do PowerShell.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0luna.ps1" %*
