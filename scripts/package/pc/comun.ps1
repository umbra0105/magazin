# Funcții comune ale scripturilor de pe PC ({{NUME}}). Nu conțin parole: conectarea se face cu cheia ta SSH.
$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$script:Sufix = "{{SUFIX}}"
$script:FisierConfig = Join-Path $PSScriptRoot "server.txt"

function Opreste-CuEroare([string]$Mesaj) {
    Write-Host ""
    Write-Host "EROARE: $Mesaj" -ForegroundColor Red
    exit 1
}

# Folderele de pe PC: copiile într-unul, cheia APP_KEY în ALTUL (ECOM_DOSAR schimbă locul, pentru cine vrea alt disc).
function Get-Dosare {
    $baza = $env:ECOM_DOSAR
    if (-not $baza) { $baza = [Environment]::GetFolderPath("MyDocuments") }
    $copii = Join-Path $baza "copii-$script:Sufix"
    $chei = Join-Path $baza "chei-$script:Sufix"
    New-Item -ItemType Directory -Force -Path $copii, $chei | Out-Null
    return @{ Copii = $copii; Chei = $chei }
}

function Get-Config {
    if (-not (Test-Path $script:FisierConfig)) { Opreste-CuEroare "lipsește fișierul $script:FisierConfig" }
    $config = @{ gazda = ""; utilizator = "magazin"; port = "22"; folder = "magazin"; cheie = "" }
    foreach ($linie in (Get-Content -LiteralPath $script:FisierConfig -Encoding UTF8)) {
        if ($linie -match "^\s*([a-z]+)\s*=\s*(.*?)\s*$") { $config[$Matches[1]] = $Matches[2] }
    }
    if (-not $config.gazda) {
        $raspuns = Read-Host "Adresa serverului (IP sau domeniu); o rețin în server.txt"
        $config.gazda = $raspuns.Trim()
        if (-not $config.gazda) { Opreste-CuEroare "fără adresa serverului nu pot continua." }
        $text = [System.IO.File]::ReadAllText($script:FisierConfig) -replace "(?m)^gazda=[^\r\n]*", "gazda=$($config.gazda)"
        [System.IO.File]::WriteAllText($script:FisierConfig, $text, (New-Object System.Text.UTF8Encoding $true))
    }
    if ($config.gazda -notmatch "^[A-Za-z0-9][A-Za-z0-9.:-]*$") { Opreste-CuEroare "adresa serverului din server.txt nu e validă." }
    if ($config.utilizator -notmatch "^[a-z_][a-z0-9_-]*$") { Opreste-CuEroare "utilizatorul din server.txt nu e valid." }
    if ($config.port -notmatch "^[0-9]{1,5}$") { Opreste-CuEroare "portul din server.txt nu e valid." }
    if ($config.folder -notmatch "^[A-Za-z0-9_][A-Za-z0-9._/-]*$") { Opreste-CuEroare "folderul din server.txt nu e valid." }
    if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
        Opreste-CuEroare "lipsește «ssh». În Windows: Setări > Sistem > Caracteristici opționale > adaugă «OpenSSH Client»."
    }
    return $config
}

# Opțiunile comune pentru ssh și scp (fără port, care se scrie diferit la cele două)
function Get-OptiuniSsh($Config) {
    $optiuni = @()
    if ($env:ECOM_SSH_CONFIG) { $optiuni += @("-F", $env:ECOM_SSH_CONFIG) }
    if ($Config.cheie) { $optiuni += @("-i", $Config.cheie) }
    return , $optiuni
}

# Rulează o comandă pe server, în folderul magazinului; textul apare pe ecran și e întors apelantului.
function Invoke-PeServer($Config, [string]$Comanda) {
    $optiuni = Get-OptiuniSsh $Config
    $tinta = "$($Config.utilizator)@$($Config.gazda)"
    $linii = & ssh @optiuni -p $Config.port $tinta $Comanda | ForEach-Object { Write-Host $_; $_ }
    if ($LASTEXITCODE -ne 0) { throw "comanda de pe server s-a oprit cu eroare (cod $LASTEXITCODE)." }
    return , @($linii)
}

function Copy-DeLaServer($Config, [string]$CaleRelativa, [string]$Dosar) {
    $optiuni = Get-OptiuniSsh $Config
    Push-Location -LiteralPath $Dosar
    try {
        & scp @optiuni -P $Config.port "$($Config.utilizator)@$($Config.gazda):$($Config.folder)/$CaleRelativa" "."
        if ($LASTEXITCODE -ne 0) { throw "nu am putut copia $CaleRelativa de pe server." }
    }
    finally { Pop-Location }
}

function Copy-PeServer($Config, [string]$Fisier, [string]$DosarRelativ) {
    $optiuni = Get-OptiuniSsh $Config
    Push-Location -LiteralPath (Split-Path -Parent $Fisier)
    try {
        & scp @optiuni -P $Config.port (Split-Path -Leaf $Fisier) "$($Config.utilizator)@$($Config.gazda):$($Config.folder)/$DosarRelativ/"
        if ($LASTEXITCODE -ne 0) { throw "nu am putut trimite $(Split-Path -Leaf $Fisier) pe server." }
    }
    finally { Pop-Location }
}

# Direct cu .NET: comanda PowerShell pentru sume lipsește când Windows PowerShell 5.1 moștenește modulele lui PowerShell 7.
function Get-Sha256([string]$Cale) {
    $algoritm = [System.Security.Cryptography.SHA256]::Create()
    $flux = [System.IO.File]::OpenRead($Cale)
    try {
        return ([System.BitConverter]::ToString($algoritm.ComputeHash($flux)) -replace "-", "").ToLowerInvariant()
    }
    finally {
        $flux.Dispose()
        $algoritm.Dispose()
    }
}

function Test-SumaDeControl([string]$Arhiva) {
    $fisierSuma = "$Arhiva.sha256"
    if (-not (Test-Path -LiteralPath $fisierSuma)) { throw "lipsește $fisierSuma" }
    $asteptat = ((Get-Content -LiteralPath $fisierSuma -TotalCount 1) -split "\s+")[0].ToLowerInvariant()
    $gasit = Get-Sha256 $Arhiva
    if ($asteptat -ne $gasit) { throw "copia $Arhiva este alterată sau incompletă (suma de control nu se potrivește)." }
}

# Face o copie NOUĂ pe server și o aduce pe PC: arhiva și suma ei în folderul de copii, cheia în folderul de chei.
function Save-CopiaServerului($Config) {
    $dosare = Get-Dosare
    Write-Host "Fac o copie nouă pe server (baza de date și fișierele)..."
    $iesire = Invoke-PeServer $Config "cd '$($Config.folder)' && bash scripts/backup-daily.sh --out backups/pc --keep 3"
    $linie = @($iesire | Where-Object { $_ -match "^ARHIVA=backups/pc/ecom-backup-[0-9]{8}-[0-9]{6}\.tar\.gz$" }) | Select-Object -Last 1
    if (-not $linie) { throw "serverul nu a spus unde a scris copia." }
    $arhiva = $linie.Substring(7)
    $nume = Split-Path -Leaf $arhiva
    $marca = $nume -replace "^ecom-backup-", "" -replace "\.tar\.gz$", ""
    Write-Host ""
    Write-Host "Aduc copia pe PC..."
    Copy-DeLaServer $Config $arhiva $dosare.Copii
    Copy-DeLaServer $Config "$arhiva.sha256" $dosare.Copii
    Copy-DeLaServer $Config "backups/pc/chei/app-key-$marca.txt" $dosare.Chei
    $local = Join-Path $dosare.Copii $nume
    Test-SumaDeControl $local
    return @{ Arhiva = $local; Cheie = (Join-Path $dosare.Chei "app-key-$marca.txt") }
}

function Show-AvertismentCheie([string]$Cheie) {
    Write-Host ""
    Write-Host "IMPORTANT - cheia APP_KEY este în ALT folder decât copia:" -ForegroundColor Yellow
    Write-Host "  $Cheie" -ForegroundColor Yellow
    Write-Host "Fără ea, datele criptate din copie (plăți, curieri, facturare, email) nu mai pot fi citite." -ForegroundColor Yellow
    Write-Host "Păstrează-o ȘI în altă parte: un manager de parole sau un stick USB pus deoparte." -ForegroundColor Yellow
}
