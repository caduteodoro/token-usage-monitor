Set-StrictMode -Version 2.0

function Get-MonitorProjectRoot {
    return (Split-Path -Parent $PSScriptRoot)
}

function Get-MonitorListeners {
    param(
        [int]$Port = 3210
    )

    $command = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue

    if ($null -ne $command) {
        return @(
            Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
                Select-Object -Property LocalAddress, LocalPort, OwningProcess
        )
    }

    $listeners = @()

    foreach ($line in (& netstat.exe -ano -p tcp 2>$null)) {
        if ($line -notmatch '^\s*TCP\s+\S+:' + $Port + '\s+\S+\s+LISTENING\s+(\d+)\s*$') {
            continue
        }

        $listeners += [pscustomobject]@{
            LocalAddress  = 'unknown'
            LocalPort     = $Port
            OwningProcess = [int]$Matches[1]
        }
    }

    return $listeners
}

function Get-MonitorProcess {
    param(
        [int]$ProcessId
    )

    return Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction SilentlyContinue
}

function Test-MonitorHttpIdentity {
    param(
        [string]$Url = 'http://127.0.0.1:3210/'
    )

    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3 -ErrorAction Stop

        return (
            $response.StatusCode -eq 200 -and
            $response.Content -match '<title>Monitor de Tokens' -and
            $response.Content -match 'Monitor local de consumo do Codex'
        )
    }
    catch {
        return $false
    }
}

function Test-MonitorLikeProcess {
    param(
        [int]$ProcessId
    )

    $process = Get-MonitorProcess -ProcessId $ProcessId

    if ($null -eq $process -or $process.Name -ine 'node.exe') {
        return $false
    }

    return (
        -not [string]::IsNullOrWhiteSpace($process.CommandLine) -and
        $process.CommandLine -match '(?i)(^|[\\/\s\"])(\.\\|[^\s\"]*[\\/])?server\.js(?=\s|\"|$)'
    )
}

function Test-ManagedMonitorProcess {
    param(
        [int]$ProcessId,
        [string]$ServerPath
    )

    $process = Get-MonitorProcess -ProcessId $ProcessId

    if ($null -eq $process -or $process.Name -ine 'node.exe') {
        return $false
    }

    if ([string]::IsNullOrWhiteSpace($process.CommandLine)) {
        return $false
    }

    return $process.CommandLine.IndexOf(
        $ServerPath,
        [System.StringComparison]::OrdinalIgnoreCase
    ) -ge 0
}

function Open-MonitorBrowser {
    param(
        [string]$Url = 'http://127.0.0.1:3210/'
    )

    Start-Process -FilePath $Url | Out-Null
}

function Write-MonitorMessage {
    param(
        [string]$Message,
        [switch]$Quiet
    )

    if (-not $Quiet) {
        Write-Host $Message
    }
}
