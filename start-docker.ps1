# EduNest: start the full stack (MongoDB, API, web, WAHA, n8n, optional Chatwoot) with Docker.
#   .\start-docker.ps1               -> app + WAHA + n8n, loads demo data on the first run
#   .\start-docker.ps1 -Chatwoot     -> also Chatwoot
#   .\start-docker.ps1 -NoSeed       -> skip demo data
#   .\start-docker.ps1 -Stop         -> stop everything (data is kept)
param([switch]$Chatwoot, [switch]$NoSeed, [switch]$Stop)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function New-Secret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return (($b | ForEach-Object { $_.ToString('x2') }) -join '')
}

docker version *> $null
if ($LASTEXITCODE -ne 0) { Write-Host 'Docker is not running. Start Docker Desktop, wait until it says "running", then try again.' -ForegroundColor Red; exit 1 }

$profileArgs = @()
if ($Chatwoot) { $profileArgs = @('--profile', 'chatwoot') }

if ($Stop) { docker compose @profileArgs --profile chatwoot down; exit 0 }

$firstRun = -not (Test-Path '.env')
if ($firstRun) {
  $envText = Get-Content '.env.example' -Raw
  $envText = $envText -replace '(?m)^JWT_SECRET=.*$', "JWT_SECRET=$(New-Secret 32)"
  $envText = $envText -replace '(?m)^INTEGRATION_API_KEY=.*$', "INTEGRATION_API_KEY=$(New-Secret 24)"
  $envText = $envText -replace '(?m)^WAHA_API_KEY=.*$', "WAHA_API_KEY=$(New-Secret 16)"
  $envText = $envText -replace '(?m)^WAHA_DASHBOARD_PASSWORD=.*$', "WAHA_DASHBOARD_PASSWORD=$(New-Secret 8)"
  $envText = $envText -replace '(?m)^CHATWOOT_SECRET_KEY_BASE=.*$', "CHATWOOT_SECRET_KEY_BASE=$(New-Secret 64)"
  $envText = $envText -replace '(?m)^CHATWOOT_DB_PASSWORD=.*$', "CHATWOOT_DB_PASSWORD=$(New-Secret 12)"
  [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot '.env'), $envText)
  Write-Host 'Created .env with random secrets. Add ANTHROPIC_API_KEY there to turn on AI (then run this script again).' -ForegroundColor Yellow
}

Write-Host 'Building and starting containers (the first run downloads images and can take 5-10 minutes)...' -ForegroundColor Cyan
docker compose @profileArgs up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host 'docker compose failed, see the messages above.' -ForegroundColor Red; exit 1 }

Write-Host 'Waiting for the API...' -NoNewline
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
  try { Invoke-WebRequest -UseBasicParsing 'http://localhost:8080/api/health' -TimeoutSec 3 | Out-Null; $ok = $true; break } catch { Start-Sleep 3; Write-Host '.' -NoNewline }
}
Write-Host ''
if (-not $ok) { Write-Host 'The API did not answer yet. Check: docker compose logs api' -ForegroundColor Red }

if ($firstRun -and -not $NoSeed) {
  Write-Host 'Loading demo school data...' -ForegroundColor Cyan
  docker compose exec -T api node src/seed.js
}

$vars = @{}
Get-Content '.env' | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { $vars[$Matches[1]] = $Matches[2] } }

Write-Host ''
Write-Host 'EduNest is running:' -ForegroundColor Green
Write-Host '  App         http://localhost:8080   (owner@demo.school / demo12345)'
Write-Host "  WAHA        http://localhost:3000/dashboard   (user admin, password $($vars['WAHA_DASHBOARD_PASSWORD']), API key $($vars['WAHA_API_KEY']))"
Write-Host '  n8n         http://localhost:5678   (create the owner account on first visit)'
if ($Chatwoot) { Write-Host '  Chatwoot    http://localhost:3001' }
Write-Host ''
Write-Host 'Next steps (once):' -ForegroundColor Yellow
Write-Host '  1. WAHA dashboard: start session "default" and scan the QR with the school WhatsApp number.'
Write-Host '  2. n8n: Workflows > Import from File, pick each file in integrations\n8n, then switch it Active.'
Write-Host "  3. Integration key for n8n / Chatwoot: $($vars['INTEGRATION_API_KEY'])"
