# Descarcă pe acest PC o copie de siguranță nouă a magazinului ({{NUME}}). Se pornește cu dublu-clic pe descarca-copia.cmd.
. (Join-Path $PSScriptRoot "comun.ps1")

$config = Get-Config
try {
    $copie = Save-CopiaServerului $config
}
catch {
    Opreste-CuEroare "$($_.Exception.Message)"
}
Write-Host ""
Write-Host "GATA. Copia verificată este aici:" -ForegroundColor Green
Write-Host "  $($copie.Arhiva)" -ForegroundColor Green
Show-AvertismentCheie $copie.Cheie
exit 0
