@echo off
title Painel de uso
node "%~dp0skills\painel\app\painel.mjs" abrir
if errorlevel 1 pause
