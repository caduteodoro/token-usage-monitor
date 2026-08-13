param(
    [switch]$Quiet
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'monitor-common.ps1')

$projectRoot = Get-MonitorProjectRoot
$serverPath = Join-Path $projectRoot 'server.js'
$runtimePath = Join-Path $projectRoot '.runtime'
$pidPath = Join-Path $runtimePath 'monitor.pid'
$url = 'http://127.0.0.1:3210/'

try {
    if (-not (Test-Path -LiteralPath $pidPath -PathType Leaf)) {
        if (Test-MonitorHttpIdentity -Url $url) {
            throw 'O monitor esta ativo, mas nao foi iniciado por este inicializador. Ele nao sera encerrado automaticamente.'
        }

        Write-MonitorMessage 'O monitor ja esta parado.' -Quiet:$Quiet
        exit 0
    }

    $savedPidText = (Get-Content -LiteralPath $pidPath -Raw).Trim()
    $savedPid = 0

    if (-not [int]::TryParse($savedPidText, [ref]$savedPid)) {
        Remove-Item -LiteralPath $pidPath -Force
        throw 'O arquivo PID era invalido e foi removido. Nenhum processo foi encerrado.'
    }

    $process = Get-MonitorProcess -ProcessId $savedPid

    if ($null -eq $process) {
        Remove-Item -LiteralPath $pidPath -Force
        Write-MonitorMessage 'O monitor ja estava parado; o PID obsoleto foi removido.' -Quiet:$Quiet
        exit 0
    }

    if (-not (Test-ManagedMonitorProcess -ProcessId $savedPid -ServerPath $serverPath)) {
        Remove-Item -LiteralPath $pidPath -Force
        throw "O PID $savedPid nao pertence ao server.js deste projeto. Nenhum processo foi encerrado."
    }

    Stop-Process -Id $savedPid -ErrorAction Stop

    try {
        Wait-Process -Id $savedPid -Timeout 8 -ErrorAction Stop
    }
    catch {
        if ($null -ne (Get-MonitorProcess -ProcessId $savedPid)) {
            throw "O processo $savedPid nao encerrou no tempo esperado."
        }
    }

    Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
    Write-MonitorMessage "Monitor encerrado com seguranca (PID $savedPid)." -Quiet:$Quiet
    exit 0
}
catch {
    Write-Error "Falha ao parar o monitor: $($_.Exception.Message)"
    exit 1
}
