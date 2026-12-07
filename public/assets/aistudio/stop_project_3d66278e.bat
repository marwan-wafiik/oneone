@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

for %%N in (backend frontend) do (
    if exist ".run\%%N.pid" (
        set /p PID=<".run\%%N.pid"
        taskkill /PID !PID! /F >nul 2>&1
        del /f /q ".run\%%N.pid" >nul 2>&1
        echo Stopped %%N (PID !PID!).
    ) else (
        echo No %%N process recorded.
    )
)
