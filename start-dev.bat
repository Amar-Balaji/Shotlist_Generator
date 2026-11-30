@echo off
setlocal
cd /d "%~dp0"

rem Start the inRiver fetcher (Python) in a visible window
start "PIM Fetcher" cmd /k "cd /d "%~dp0scraper" && .venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000 --env-file .env"

rem Start frontend (Next.js serves the API routes too) in a visible window
start "Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

rem Wait briefly, then open the app in the browser
ping 127.0.0.1 -n 8 > nul
start "" http://localhost:3000

echo Frontend started on http://localhost:3000
echo PIM fetcher started on http://localhost:8000
exit
