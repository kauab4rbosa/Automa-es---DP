# Instala o servidor num ambiente isolado e o registra no Claude Desktop e no Claude Code.
#   powershell -ExecutionPolicy Bypass -File .\instalar.ps1 [-PermitirScript]
param([switch]$PermitirScript)
$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot
$py = Join-Path $raiz ".venv\Scripts\python.exe"

if (-not (Test-Path $py)) {
    $criado = $false
    foreach ($cmd in @(@("py", "-3"), @("python"))) {
        if (-not (Get-Command $cmd[0] -ErrorAction SilentlyContinue)) { continue }
        $extra = @($cmd | Select-Object -Skip 1)
        & $cmd[0] @extra -c "import sys; sys.exit(sys.version_info < (3, 10))"
        if ($LASTEXITCODE -ne 0) { continue }
        & $cmd[0] @extra -m venv (Join-Path $raiz ".venv")
        if ($LASTEXITCODE -eq 0) { $criado = $true; break }
    }
    if (-not $criado) { throw "Python 3.10 ou mais novo nao encontrado. Instale com: winget install Python.Python.3.13" }
}
& $py -m pip install --quiet --disable-pip-version-check -e $raiz
if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar as dependencias." }

$envVars = @{}
if ($PermitirScript) { $envVars["INDESIGN_MCP_ALLOW_SCRIPT"] = "1" }
$servidor = [pscustomobject]@{ command = $py; args = @("-m", "indesign_mcp"); env = $envVars }

# O Claude Desktop pode estar instalado pelo instalador comum ou como pacote da Store (MSIX).
$pastas = @(Join-Path $env:APPDATA "Claude")
$pastas += @(Get-ChildItem (Join-Path $env:LOCALAPPDATA "Packages") -Directory -Filter "Claude_*" -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName "LocalCache\Roaming\Claude" })
$registrado = $false
foreach ($pasta in $pastas) {
    if (-not (Test-Path $pasta)) { continue }
    $arq = Join-Path $pasta "claude_desktop_config.json"
    $cfg = [pscustomobject]@{}
    if (Test-Path $arq) {
        $texto = [IO.File]::ReadAllText($arq)
        if ($texto.Trim()) { $cfg = $texto | ConvertFrom-Json }
        Copy-Item $arq "$arq.bak-$(Get-Date -Format yyyyMMddHHmmss)"
    }
    if (-not $cfg.PSObject.Properties["mcpServers"]) { $cfg | Add-Member mcpServers ([pscustomobject]@{}) }
    $cfg.mcpServers | Add-Member indesign $servidor -Force
    # Sem BOM: o PowerShell 5.1 gravaria um com Set-Content -Encoding UTF8.
    [IO.File]::WriteAllText($arq, ($cfg | ConvertTo-Json -Depth 32), (New-Object Text.UTF8Encoding $false))
    Write-Host "Registrado no Claude Desktop: $arq"
    $registrado = $true
}
if (-not $registrado) { Write-Host "Claude Desktop nao encontrado; veja o registro manual no README." }

if (Get-Command claude -ErrorAction SilentlyContinue) {
    # Remover um registro inexistente devolve erro esperado; nao pode interromper o script.
    $ErrorActionPreference = "Continue"
    & claude mcp remove --scope user indesign 2>$null | Out-Null
    $extra = @(); if ($PermitirScript) { $extra = @("-e", "INDESIGN_MCP_ALLOW_SCRIPT=1") }
    & claude mcp add --scope user indesign @extra '--' $py -m indesign_mcp
    if ($LASTEXITCODE -eq 0) { Write-Host "Registrado no Claude Code." } else { Write-Warning "Nao consegui registrar no Claude Code; veja o README." }
}
Write-Host ""
Write-Host "Proximo passo, com o InDesign aberto:"
Write-Host "  & '$py' -m indesign_mcp.autoteste"
Write-Host "Depois feche o Claude Desktop por completo (icone da bandeja > Sair) e abra de novo."
