# Restaurează pe server o copie de siguranță păstrată pe acest PC ({{NUME}}). Se pornește cu dublu-clic pe
# restaureaza-copia.cmd. Cere confirmare scrisă și face ÎNTÂI o copie a stării de acum.
. (Join-Path $PSScriptRoot "comun.ps1")

$config = Get-Config
$dosare = Get-Dosare

$copii = @(Get-ChildItem -LiteralPath $dosare.Copii -Filter "ecom-backup-*.tar.gz" | Sort-Object Name -Descending)
if ($copii.Count -eq 0) { Opreste-CuEroare "nu există nicio copie în $($dosare.Copii). Descarcă întâi una cu descarca-copia.cmd." }
Write-Host "Copiile de pe acest PC (cea mai nouă prima; data și ora sunt în ora universală UTC):"
for ($i = 0; $i -lt $copii.Count; $i++) {
    Write-Host ("  {0}. {1}  ({2:N1} MB)" -f ($i + 1), $copii[$i].Name, ($copii[$i].Length / 1MB))
}
$alegere = Read-Host "Scrie numărul copiei pe care vrei să o restaurezi"
if ($alegere -notmatch "^[0-9]+$" -or [int]$alegere -lt 1 -or [int]$alegere -gt $copii.Count) {
    Opreste-CuEroare "număr greșit. Nu s-a schimbat nimic."
}
$arhiva = $copii[[int]$alegere - 1].FullName
$marca = (Split-Path -Leaf $arhiva) -replace "^ecom-backup-", "" -replace "\.tar\.gz$", ""

$cheie = Join-Path $dosare.Chei "app-key-$marca.txt"
if (-not (Test-Path -LiteralPath $cheie)) {
    Write-Host "Nu găsesc cheia acestei copii ($cheie)."
    $cheie = (Read-Host "Trage aici fișierul cu cheia (app-key-....txt) și apasă Enter").Trim().Trim('"')
    if (-not (Test-Path -LiteralPath $cheie)) { Opreste-CuEroare "fișierul cu cheia nu există. Nu s-a schimbat nimic." }
}
$cheie = (Resolve-Path -LiteralPath $cheie).Path

try { Test-SumaDeControl $arhiva } catch { Opreste-CuEroare "$($_.Exception.Message) Nu s-a schimbat nimic." }

Write-Host ""
Write-Host "ATENȚIE: baza de date și fișierele magazinului de pe $($config.gazda) vor fi ÎNLOCUITE cu copia aleasă." -ForegroundColor Yellow
Write-Host "Comenzile, clienții și modificările făcute după data copiei vor dispărea din magazin." -ForegroundColor Yellow
$confirmare = Read-Host "Ca să continui, scrie RESTAUREAZA (cu majuscule)"
if ($confirmare -cne "RESTAUREAZA") { Opreste-CuEroare "anulat. Nu s-a schimbat nimic." }

try {
    Write-Host ""
    Write-Host "Întâi copiez starea de acum, ca să te poți întoarce..."
    $inainte = Save-CopiaServerului $config
    Write-Host "Starea de acum e salvată în $($inainte.Arhiva)"
}
catch {
    Opreste-CuEroare "nu am putut copia starea de acum, așa că nu restaurez nimic. $($_.Exception.Message)"
}

$temporar = "restaurare-$marca"
$trimis = $false
try {
    Write-Host ""
    Write-Host "Trimit copia aleasă pe server..."
    Invoke-PeServer $config "cd '$($config.folder)' && rm -rf '$temporar' && mkdir -m 700 '$temporar'" | Out-Null
    $trimis = $true
    Copy-PeServer $config $arhiva $temporar
    Copy-PeServer $config "$arhiva.sha256" $temporar
    Copy-PeServer $config $cheie $temporar
    Write-Host ""
    Write-Host "Restaurez (magazinul nu răspunde câteva minute)..."
    $numeArhiva = Split-Path -Leaf $arhiva
    $numeCheie = Split-Path -Leaf $cheie
    Invoke-PeServer $config "cd '$($config.folder)' && bash scripts/restore.sh --archive '$temporar/$numeArhiva' --app-key-file '$temporar/$numeCheie' --yes" | Out-Null
}
catch {
    Write-Host ""
    Write-Host "Restaurarea NU s-a încheiat: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Copia stării de dinainte este pe PC (vezi mai sus). Citește în instrucțiuni «Ce fac dacă nu merge»." -ForegroundColor Red
    exit 1
}
finally {
    # cheia și copia trimise nu rămân pe server
    if ($trimis) {
        try { Invoke-PeServer $config "cd '$($config.folder)' && rm -rf '$temporar'" | Out-Null }
        catch { Write-Host "Atenție: șterge pe server folderul $($config.folder)/$temporar (conține cheia)." -ForegroundColor Yellow }
    }
}
Write-Host ""
Write-Host "GATA. Copia a fost restaurată. Intră în administrare și verifică produsele și comenzile." -ForegroundColor Green
exit 0
