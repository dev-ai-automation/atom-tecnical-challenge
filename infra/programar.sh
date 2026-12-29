#!/usr/bin/env bash
# Programa cada 30 minutos el reintento de alertas y la copia al CRM. Se corre una vez, después de desplegar.sh; se puede repetir.
set -euo pipefail
export CLOUDSDK_ACTIVE_CONFIG_NAME=motortech CLOUDSDK_CORE_DISABLE_PROMPTS=1
PROYECTO=atom-tecnical-challenge
source "$(dirname "$0")/entorno.sh" # CUENTA; ver infra/entorno.ejemplo.sh
REGION=us-central1
[ "$(gcloud config get account 2>/dev/null)" = "$CUENTA" ] && [ "$(gcloud config get project 2>/dev/null)" = "$PROYECTO" ] || { echo "Cuenta o proyecto equivocado" >&2; exit 1; }
PROGRAMADOR=motor-programador@$PROYECTO.iam.gserviceaccount.com # solo puede iniciar esta tarea

gcloud iam service-accounts describe "$PROGRAMADOR" --project="$PROYECTO" >/dev/null 2>&1 || { gcloud iam service-accounts create motor-programador --project="$PROYECTO"; sleep 10; }
gcloud run jobs add-iam-policy-binding motor-alertas --project="$PROYECTO" --region="$REGION" --member="serviceAccount:$PROGRAMADOR" --role=roles/run.invoker >/dev/null
gcloud scheduler jobs describe motor-alertas --project="$PROYECTO" --location="$REGION" >/dev/null 2>&1 || gcloud scheduler jobs create http motor-alertas --project="$PROYECTO" --location="$REGION" \
  --schedule='*/30 * * * *' --time-zone=America/Mexico_City --http-method=POST --oauth-service-account-email="$PROGRAMADOR" \
  --uri="https://run.googleapis.com/v2/projects/$PROYECTO/locations/$REGION/jobs/motor-alertas:run"
echo "Programado"
