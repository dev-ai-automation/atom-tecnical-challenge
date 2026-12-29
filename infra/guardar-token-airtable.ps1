# Guarda en Secret Manager el token de Airtable que usa la tarea motor-alertas. Lo corre una persona: pide el token sin mostrarlo.
$ErrorActionPreference = 'Continue'
$env:CLOUDSDK_ACTIVE_CONFIG_NAME = 'motortech'
$proyecto = 'atom-tecnical-challenge'
$cuenta = (Select-String -Path "$PSScriptRoot/entorno.sh" -Pattern '^CUENTA=(\S+)').Matches[0].Groups[1].Value # ver infra/entorno.ejemplo.sh
if ("$(gcloud.cmd config get account 2>$null)".Trim() -ne $cuenta) { Write-Host 'Cuenta equivocada: no se guardó nada'; exit 1 }
$seguro = Read-Host 'Pega el token de Airtable y presiona Enter' -AsSecureString
$token = [Net.NetworkCredential]::new('', $seguro).Password.Trim()
if ($token -notmatch '^pat[A-Za-z0-9]+\.[A-Za-z0-9]+$') { Write-Host 'Eso no parece un token de Airtable (empieza con pat): no se guardó nada'; exit 1 }
$base = [Environment]::GetEnvironmentVariable('AIRTABLE_BASE_ID', 'User')
try { Invoke-RestMethod "https://api.airtable.com/v0/$base/Citas?maxRecords=1" -Headers @{ Authorization = "Bearer $token" } | Out-Null }
catch { Write-Host 'El token no puede leer la tabla Citas: revisa sus permisos y la base. No se guardó nada'; exit 1 }
gcloud.cmd secrets describe airtable-token --project=$proyecto 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { gcloud.cmd secrets create airtable-token --replication-policy=automatic --project=$proyecto }
$token | gcloud.cmd secrets versions add airtable-token --data-file=- --project=$proyecto
$guardado = $LASTEXITCODE
Remove-Variable token, seguro
if ($guardado -ne 0) { Write-Host 'No se pudo guardar'; exit 1 }
gcloud.cmd secrets add-iam-policy-binding airtable-token --member="serviceAccount:motor-runtime@$proyecto.iam.gserviceaccount.com" --role=roles/secretmanager.secretAccessor --project=$proyecto | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host 'Se guardó, pero falta el permiso de lectura'; exit 1 }
Write-Host 'Listo: token guardado'
