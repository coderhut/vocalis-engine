# Vocalis Engine — One-Click Startup
# =====================================
# Launches the FastAPI voice engine server and then opens the Tauri UI window.
#
# Usage:
#   .\start.ps1
#
# Prerequisites:
#   - Python virtual environment created at .\.venv\
#   - Dependencies installed via: pip install -r engine\requirements.txt
#   - Node.js 18+ installed
#   - Tauri CLI installed: npm install -g @tauri-apps/cli
#   - Assets downloaded into assets\ (hubert_base.pt, rmvpe.pt, voice models)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Vocalis Engine — Starting Up          " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ── Step 1: Start the FastAPI voice engine in a new terminal window ───────────
Write-Host "[1/2] Starting FastAPI voice engine on http://127.0.0.1:8000 ..." -ForegroundColor Yellow

$engineCmd = @"
cd '$PSScriptRoot'
& "$PSScriptRoot\.venv310\Scripts\Activate.ps1"
uvicorn engine.main:app --host 127.0.0.1 --port 8000
"@

Start-Process powershell -ArgumentList "-NoExit", "-Command", $engineCmd

# ── Step 2: Wait for the server to be ready ───────────────────────────────────
Write-Host "[  ] Waiting for engine to be ready..." -ForegroundColor Gray
$maxWait = 300
$waited  = 0

while ($waited -lt $maxWait) {
    Start-Sleep -Seconds 1
    $waited++
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:8000/health/" -UseBasicParsing -TimeoutSec 1
        if ($response.StatusCode -eq 200) {
            Write-Host "[  ] Engine is ready!" -ForegroundColor Green
            break
        }
    } catch {
        # Still starting — keep waiting
    }
}

if ($waited -ge $maxWait) {
    Write-Host "[!] Engine did not start within $maxWait seconds. Check the engine terminal for errors." -ForegroundColor Red
    exit 1
}

# ── Step 3: Launch Tauri desktop UI ───────────────────────────────────────────
Write-Host "[2/2] Launching Vocalis Engine UI..." -ForegroundColor Yellow

# Refresh PATH so newly installed Rust/Cargo is detected even in old terminals
$env:PATH = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')

Set-Location "$PSScriptRoot\ui\tauri-shell"
npm run tauri dev
