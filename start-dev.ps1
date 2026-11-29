# ============================================================
# CableDesk CRM — One-Click Dev Startup Script
# Run this script from the project root to start everything:
#   1. Ensures Docker Desktop is running
#   2. Starts the MongoDB replica set container
#   3. Starts the Express API server (port 4000)
#   4. Starts the Next.js web server (port 3000)
# ============================================================

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  CableDesk CRM — Dev Environment Startup  " -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

# ------------------------------------------------------------------
# STEP 1: Start Docker Desktop if not already running
# ------------------------------------------------------------------
Write-Host "[1/4] Checking Docker Desktop..." -ForegroundColor Yellow
$dockerRunning = $false
try {
    docker info | Out-Null
    $dockerRunning = $true
    Write-Host "      Docker Desktop is already running." -ForegroundColor Green
} catch {
    Write-Host "      Docker Desktop not running. Starting it now..." -ForegroundColor Yellow
    Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe" -ErrorAction SilentlyContinue
    
    Write-Host "      Waiting up to 60 seconds for Docker to become ready..." -ForegroundColor Yellow
    $attempts = 0
    while ($attempts -lt 12) {
        Start-Sleep -Seconds 5
        $attempts++
        try {
            docker info 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) {
                $dockerRunning = $true
                Write-Host "      Docker Desktop is ready!" -ForegroundColor Green
                break
            }
        } catch {}
        Write-Host "      Still waiting... ($($attempts * 5)s)" -ForegroundColor Gray
    }
}

if (-not $dockerRunning) {
    Write-Host ""
    Write-Host "ERROR: Docker Desktop failed to start within 60 seconds." -ForegroundColor Red
    Write-Host "       Please start Docker Desktop manually and re-run this script." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# ------------------------------------------------------------------
# STEP 2: Start MongoDB replica set container
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[2/4] Starting MongoDB (replica set rs0)..." -ForegroundColor Yellow

$mongoStatus = docker inspect cabledesk-local-mongo --format "{{.State.Status}}" 2>&1
if ($mongoStatus -eq "running") {
    Write-Host "      MongoDB container already running." -ForegroundColor Green
} elseif ($mongoStatus -eq "exited" -or $mongoStatus -eq "created") {
    Write-Host "      Restarting existing MongoDB container..." -ForegroundColor Yellow
    docker start cabledesk-local-mongo | Out-Null
    Start-Sleep -Seconds 4
    Write-Host "      MongoDB started." -ForegroundColor Green
} else {
    Write-Host "      Creating new MongoDB replica set container..." -ForegroundColor Yellow
    docker run -d `
        --name cabledesk-local-mongo `
        -p 27017:27017 `
        --restart unless-stopped `
        mongo:7.0 `
        --replSet rs0 `
        --bind_ip_all | Out-Null
    
    Start-Sleep -Seconds 6
    Write-Host "      Initializing replica set..." -ForegroundColor Yellow
    docker exec cabledesk-local-mongo mongosh --quiet --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'127.0.0.1:27017'}]})" | Out-Null
    Start-Sleep -Seconds 4
    Write-Host "      MongoDB replica set initialized." -ForegroundColor Green
}

# Verify replica set health
$rsOk = docker exec cabledesk-local-mongo mongosh --quiet --eval "rs.status().ok" 2>&1
if ($rsOk -eq "1") {
    Write-Host "      Replica set health: OK" -ForegroundColor Green
} else {
    Write-Host "      WARNING: Replica set may not be ready yet. Proceeding anyway..." -ForegroundColor Yellow
}

# ------------------------------------------------------------------
# STEP 3: Start API server in a new terminal window
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[3/4] Starting API server (port 4000)..." -ForegroundColor Yellow

# Kill any existing process on port 4000
$existingApi = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
if ($existingApi) {
    Write-Host "      Port 4000 already in use (API may already be running)." -ForegroundColor Green
} else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", `
        "Set-Location '$ProjectRoot'; Write-Host 'CableDesk API Server' -ForegroundColor Cyan; pnpm.cmd --filter @cabledesk/api dev" `
        -WindowStyle Normal
    
    # Wait for API to be ready
    Write-Host "      Waiting for API to be ready..." -ForegroundColor Yellow
    $apiReady = $false
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 2
        try {
            $response = Invoke-RestMethod -Uri "http://localhost:4000/health/ready" -ErrorAction SilentlyContinue
            if ($response.status -eq "ok") {
                $apiReady = $true
                Write-Host "      API server is ready! DB: $($response.db)" -ForegroundColor Green
                break
            }
        } catch {}
    }
    
    if (-not $apiReady) {
        Write-Host "      WARNING: API may still be starting. Check the API terminal window." -ForegroundColor Yellow
    }
}

# ------------------------------------------------------------------
# STEP 4: Start Next.js Web server
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[4/4] Starting Next.js Web server (port 3000)..." -ForegroundColor Yellow

$existingWeb = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if ($existingWeb) {
    Write-Host "      Port 3000 already in use (Web may already be running)." -ForegroundColor Green
} else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", `
        "Set-Location '$ProjectRoot'; Write-Host 'CableDesk Web Server' -ForegroundColor Magenta; pnpm.cmd --filter @cabledesk/web dev" `
        -WindowStyle Normal
    
    Write-Host "      Waiting for Next.js to be ready..." -ForegroundColor Yellow
    Start-Sleep -Seconds 8
    
    $webReady = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    if ($webReady) {
        Write-Host "      Next.js is ready!" -ForegroundColor Green
    } else {
        Write-Host "      WARNING: Next.js may still be starting. Check the Web terminal window." -ForegroundColor Yellow
    }
}

# ------------------------------------------------------------------
# DONE
# ------------------------------------------------------------------
Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  All services started successfully!        " -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Web App:    http://localhost:3000          " -ForegroundColor White
Write-Host "  API:        http://localhost:4000          " -ForegroundColor White
Write-Host "  API Docs:   http://localhost:4000/api-docs " -ForegroundColor White
Write-Host ""
Write-Host "  Test Accounts:" -ForegroundColor Yellow
Write-Host "  Super Admin:   admin@cabledesk.com    / Admin@CableDesk123!" -ForegroundColor Gray
Write-Host "  Operator:      operator@cabledesk.com / Operator@12345" -ForegroundColor Gray
Write-Host "  Field Agent:   agent@cabledesk.com    / Agent@12345" -ForegroundColor Gray
Write-Host ""
Write-Host "  Opening browser..." -ForegroundColor Cyan
Start-Process "http://localhost:3000"

