$ErrorActionPreference = "Stop"
$deskPath = Split-Path -Parent $MyInvocation.MyCommand.Path
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    throw "Python 3 is required to run the local Research Desk server."
}
$port = $null
$candidates = @(8766, 8765) + @(8767..8795)
foreach ($candidate in $candidates) {
    $listener = Get-NetTCPConnection -LocalPort $candidate -State Listen -ErrorAction SilentlyContinue
    if ($listener) {
        try {
            $scriptText = (Invoke-WebRequest -Uri "http://127.0.0.1:$candidate/integrations.js" -TimeoutSec 1).Content
            if ($scriptText.Contains("本地文件索引") -and $scriptText.Contains("打开所在目录")) {
                $port = $candidate
                break
            }
        } catch { }
        continue
    }
    $port = $candidate
    break
}
if ($null -eq $port) {
    throw "No available Research Desk port found between 8765 and 8795."
}

$existing = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $existing) {
    $env:RESEARCH_DESK_PORT = "$port"
    Start-Process -FilePath $pythonCmd.Source -ArgumentList @("`"$deskPath\server.py`"") -WorkingDirectory $deskPath -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/status" -TimeoutSec 1
            if ($response.StatusCode -eq 200) { break }
        } catch { Start-Sleep -Milliseconds 300 }
    }
}
Start-Process "http://127.0.0.1:$port/"
Write-Host "Research Desk: http://127.0.0.1:$port/"
