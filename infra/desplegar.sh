#!/usr/bin/env bash
# Publica una versión nueva del motor en Cloud Run. Conserva la configuración y la llave del servicio existente.
# Uso: bash infra/desplegar.sh
# Volver a la versión anterior: gcloud run services update-traffic motor-marca --to-revisions=REVISION=100 --region=us-central1
set -euo pipefail
cd "$(dirname "$0")/.."

export CLOUDSDK_ACTIVE_CONFIG_NAME=motortech CLOUDSDK_CORE_DISABLE_PROMPTS=1
PROYECTO=atom-tecnical-challenge
EJECUTOR=motor-runtime@$PROYECTO.iam.gserviceaccount.com
source infra/entorno.sh # CUENTA, CALENDARIO y PRUEBAS; ver infra/entorno.ejemplo.sh
GMAIL="GMAIL_REMITENTE=$CUENTA,GMAIL_CUENTA_SERVICIO=$EJECUTOR,CALENDARIO_CITAS=$CALENDARIO,CALENDARIO_PRUEBAS=$PRUEBAS"
# Se detiene si la sesión activa no es la cuenta y el proyecto correctos.
[ "$(gcloud config get account 2>/dev/null)" = "$CUENTA" ] && [ "$(gcloud config get project 2>/dev/null)" = "$PROYECTO" ] || { echo "Cuenta o proyecto equivocado" >&2; exit 1; }

node --test motor/*.test.mjs >/dev/null || { echo "Fallan las pruebas: node --test motor/*.test.mjs" >&2; exit 1; }
node motor/validar.mjs >/dev/null || { echo "Regla refutada: node motor/validar.mjs" >&2; exit 1; }
node motor/probar-clientes.mjs >/dev/null || { echo "Falla un cliente sintético: node motor/probar-clientes.mjs" >&2; exit 1; }
node motor/probar-firestore.mjs
node infra/probar-taller.mjs
node infra/probar-ventas.mjs

# Todo archivo que importa el servicio debe estar permitido en motor/.gcloudignore; si falta uno, la versión nueva no arranca.
SUBEN=$(gcloud meta list-files-for-upload motor | tr -d '\r')
for f in $SUBEN; do case "$f" in *.mjs)
  for i in $(grep -oE "(from |import\()'\./[a-z-]+\.mjs'" "motor/$f" | grep -oE "[a-z-]+\.mjs"); do
    grep -qx "$i" <<<"$SUBEN" || { echo "Falta $i en motor/.gcloudignore (lo usa $f)" >&2; exit 1; }
  done;; esac; done

gcloud run deploy motor-marca --source=motor --project="$PROYECTO" --region=us-central1 \
  --build-service-account="projects/$PROYECTO/serviceAccounts/motor-build@$PROYECTO.iam.gserviceaccount.com" \
  --update-env-vars="$GMAIL"

# Con el token guardado (infra/guardar-token-airtable.ps1), la tarea también copia lo nuevo a Airtable.
BASE_AIRTABLE=${AIRTABLE_BASE_ID:-$(powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('AIRTABLE_BASE_ID','User')" | tr -d '\r\n')}
CRM=(); VARIABLES="GOOGLE_CLOUD_PROJECT=$PROYECTO,$GMAIL"
if gcloud secrets describe airtable-token --project="$PROYECTO" >/dev/null 2>&1; then
  CRM=(--set-secrets=AIRTABLE_PAT=airtable-token:latest); VARIABLES="$VARIABLES,AIRTABLE_BASE_ID=$BASE_AIRTABLE"
else echo "Sin token de Airtable: la copia automática queda apagada" >&2; fi

# Reintenta cada 30 minutos las alertas que no salieron. Usa la misma imagen que el servicio.
IMAGEN=$(gcloud run services describe motor-marca --project="$PROYECTO" --region=us-central1 --format='value(spec.template.spec.containers[0].image)')
gcloud run jobs deploy motor-alertas --image="$IMAGEN" --project="$PROYECTO" --region=us-central1 --service-account="$EJECUTOR" \
  --command= --args= --set-env-vars="$VARIABLES" "${CRM[@]}" --max-retries=0 --task-timeout=120
curl -fsS https://motor-marca-560384540371.us-central1.run.app/salud
