param(
    [switch]$NoBrowser,
    [switch]$Quiet
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'monitor-common.ps1')

$projectRoot = Get-MonitorProjectRoot
$serverPath = Join-Path $projectRoot 'server.js'
$publicIndexPath = Join-Path $projectRoot 'public\index.html'
$publicAppPath = Join-Path $projectRoot 'public\app.js'
$runtimePath = Join-Path $projectRoot '.runtime'
$pidPath = Join-Path $runtimePath 'monitor.pid'
$stdoutPath = Join-Path $runtimePath 'monitor.stdout.log'
$stderrPath = Join-Path $runtimePath 'monitor.stderr.log'
$url = 'http://127.0.0.1:3210/'
$startedProcess = $null

$normalizedRoot = [System.IO.Path]::GetFullPath($projectRoot).TrimEnd('\').ToLowerInvariant()
$sha256 = [System.Security.Cryptography.SHA256]::Create()

try {
    $hashBytes = $sha256.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($normalizedRoot))
    $mutexSuffix = ([System.BitConverter]::ToString($hashBytes)).Replace('-', '').Substring(0, 16)
}
finally {
    $sha256.Dispose()
}

$mutex = New-Object System.Threading.Mutex($false, "Local\CodexUsageMonitor-$mutexSuffix")
$mutexHeld = $false

try {
    $mutexHeld = $mutex.WaitOne(10000)

    if (-not $mutexHeld) {
        throw 'Outro inicializador do monitor ainda esta em execucao.'
    }

    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    if ($null -eq $nodeCommand) {
        throw 'Node.js nao foi encontrado no PATH.'
    }

    $codexCommand = Get-Command codex -ErrorAction SilentlyContinue
    if ($null -eq $codexCommand) {
        throw 'Codex CLI nao foi encontrado no PATH.'
    }

    foreach ($requiredPath in @($serverPath, $publicIndexPath, $publicAppPath)) {
        if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
            throw "Arquivo obrigatorio nao encontrado: $requiredPath"
        }
    }

    New-Item -ItemType Directory -Path $runtimePath -Force | Out-Null

    if (Test-Path -LiteralPath $pidPath -PathType Leaf) {
        $savedPidText = (Get-Content -LiteralPath $pidPath -Raw).Trim()
        $savedPid = 0

        if (
            [int]::TryParse($savedPidText, [ref]$savedPid) -and
            (Test-ManagedMonitorProcess -ProcessId $savedPid -ServerPath $serverPath)
        ) {
            if (Test-MonitorHttpIdentity -Url $url) {
                Write-MonitorMessage 'O monitor ja esta em execucao.' -Quiet:$Quiet

                if (-not $NoBrowser) {
                    Open-MonitorBrowser -Url $url
                }

                exit 0
            }

            throw "O processo registrado (PID $savedPid) ainda existe, mas o monitor nao responde. Use Parar Monitor.bat antes de tentar novamente."
        }

        Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
    }

    $listeners = @(Get-MonitorListeners -Port 3210)

    if ($listeners.Count -gt 0) {
        $monitorOwnerFound = $false

        if (Test-MonitorHttpIdentity -Url $url) {
            foreach ($listener in $listeners) {
                if (Test-MonitorLikeProcess -ProcessId ([int]$listener.OwningProcess)) {
                    $monitorOwnerFound = $true
                    break
                }
            }
        }

        if ($monitorOwnerFound) {
            Write-MonitorMessage 'O monitor ja esta em execucao (instancia existente).' -Quiet:$Quiet

            if (-not $NoBrowser) {
                Open-MonitorBrowser -Url $url
            }

            exit 0
        }

        $ownerIds = ($listeners | ForEach-Object { [string]$_.OwningProcess } | Sort-Object -Unique) -join ', '
        throw "A porta 3210 esta ocupada por outro programa (PID: $ownerIds). Nenhum processo foi encerrado."
    }

    $nodePath = $nodeCommand.Source
    $serverArgument = '"' + $serverPath + '"'

    $startedProcess = Start-Process `
        -FilePath $nodePath `
        -ArgumentList $serverArgument `
        -WorkingDirectory $projectRoot `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath `
        -RedirectStandardError $stderrPath `
        -PassThru

    Set-Content -LiteralPath $pidPath -Value $startedProcess.Id -Encoding ASCII

    $ready = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(15)

    while ([DateTime]::UtcNow -lt $deadline) {
        $startedProcess.Refresh()

        if ($startedProcess.HasExited) {
            break
        }

        if (Test-MonitorHttpIdentity -Url $url) {
            $ready = $true
            break
        }

        Start-Sleep -Milliseconds 350
    }

    if (-not $ready) {
        $details = ''

        if (Test-Path -LiteralPath $stderrPath -PathType Leaf) {
            $details = (Get-Content -LiteralPath $stderrPath -Tail 8 -ErrorAction SilentlyContinue) -join [Environment]::NewLine
        }

        if ($null -ne $startedProcess) {
            $startedProcess.Refresh()
            if (-not $startedProcess.HasExited) {
                Stop-Process -Id $startedProcess.Id -ErrorAction SilentlyContinue
            }
        }

        Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue

        if ([string]::IsNullOrWhiteSpace($details)) {
            throw "O servidor nao respondeu em $url. Consulte os logs em $runtimePath."
        }

        throw "O servidor nao iniciou corretamente. Log recente:`n$details"
    }

    Write-MonitorMessage "Monitor iniciado em $url (PID $($startedProcess.Id))." -Quiet:$Quiet

    if (-not $NoBrowser) {
        Open-MonitorBrowser -Url $url
    }

    exit 0
}
catch {
    Write-Error "Falha ao iniciar o monitor: $($_.Exception.Message)"
    exit 1
}
finally {
    if ($mutexHeld) {
        $mutex.ReleaseMutex()
    }

    $mutex.Dispose()
}
