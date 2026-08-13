Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$startScript = Join-Path $PSScriptRoot 'start-monitor.ps1'
$startupDirectory = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startupDirectory 'Codex Usage Monitor.lnk'
$powershellPath = Join-Path $PSHOME 'powershell.exe'

try {
    if (-not (Test-Path -LiteralPath $shortcutPath -PathType Leaf)) {
        Write-Host 'A inicializacao automatica ja estava removida.'
        exit 0
    }

    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $sameTarget = $shortcut.TargetPath -ieq $powershellPath
    $sameArguments = $shortcut.Arguments.IndexOf($startScript, [System.StringComparison]::OrdinalIgnoreCase) -ge 0

    if (-not ($sameTarget -and $sameArguments)) {
        throw "O atalho existente nao pertence a este projeto e nao foi removido: $shortcutPath"
    }

    Remove-Item -LiteralPath $shortcutPath -Force
    Write-Host 'Inicializacao automatica removida para o usuario atual.'
    exit 0
}
catch {
    Write-Error "Falha ao remover do Startup: $($_.Exception.Message)"
    exit 1
}
