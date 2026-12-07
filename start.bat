@echo off

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env"
    )
)

if not exist "node_modules" (
    call npm install
)

if not exist ".venv" (
    python -m venv .venv
)

call .venv\Scripts\activate.bat
pip install -r requirements.txt -r requirements-cv.txt

call npm run dev
