Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$startScript = Join-Path $PSScriptRoot 'start-monitor.ps1'
$startupDirectory = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startupDirectory 'Codex Usage Monitor.lnk'
$powershellPath = Join-Path $PSHOME 'powershell.exe'
$expectedArguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -NoBrowser -Quiet"

try {
    if (-not (Test-Path -LiteralPath $startScript -PathType Leaf)) {
        throw "Inicializador nao encontrado: $startScript"
    }

    $shell = New-Object -ComObject WScript.Shell

    if (Test-Path -LiteralPath $shortcutPath -PathType Leaf) {
        $existing = $shell.CreateShortcut($shortcutPath)
        $sameTarget = $existing.TargetPath -ieq $powershellPath
        $sameArguments = $existing.Arguments.IndexOf($startScript, [System.StringComparison]::OrdinalIgnoreCase) -ge 0

        if (-not ($sameTarget -and $sameArguments)) {
            throw "Ja existe um atalho diferente em $shortcutPath. Ele nao foi alterado."
        }
    }

    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $powershellPath
    $shortcut.Arguments = $expectedArguments
    $shortcut.WorkingDirectory = $projectRoot
    $shortcut.Description = 'Inicia o Codex Usage Monitor sem abrir o navegador.'
    $shortcut.Save()

    Write-Host "Inicializacao automatica instalada para o usuario atual: $shortcutPath"
    exit 0
}
catch {
    Write-Error "Falha ao instalar no Startup: $($_.Exception.Message)"
    exit 1
}
