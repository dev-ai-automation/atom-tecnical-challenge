#!/usr/bin/env bash
# Prepara el proyecto de GCP: APIs, identidades y Firestore. Se puede repetir: crea solo lo que falta.
# La llave del servicio NO se maneja aquí: la crea el dueño del proyecto.
# Uso: bash infra/preparar.sh
set -euo pipefail

export CLOUDSDK_ACTIVE_CONFIG_NAME=motortech CLOUDSDK_CORE_DISABLE_PROMPTS=1
source "$(dirname "$0")/entorno.sh" # CUENTA; ver infra/entorno.ejemplo.sh
PROYECTO=atom-tecnical-challenge
REGION=us-central1

# Se detiene si la sesión activa no es la cuenta y el proyecto correctos.
[ "$(gcloud config get account 2>/dev/null)" = "$CUENTA" ] && [ "$(gcloud config get project 2>/dev/null)" = "$PROYECTO" ] || { echo "Cuenta o proyecto equivocado" >&2; exit 1; }
g() { gcloud "$@" --project="$PROYECTO"; }
existe() { g "$@" >/dev/null 2>&1; }

echo "1/3 APIs"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com iam.googleapis.com

echo "2/3 Identidades"
for sa in motor-runtime motor-build; do
  existe iam service-accounts describe "$sa@$PROYECTO.iam.gserviceaccount.com" || g iam service-accounts create "$sa"
done
permiso() { # una identidad recién creada puede tardar unos segundos en ser visible
  for _ in 1 2 3 4 5 6; do
    gcloud projects add-iam-policy-binding "$PROYECTO" --member="serviceAccount:$1@$PROYECTO.iam.gserviceaccount.com" --role="$2" --condition=None >/dev/null 2>&1 && return
    sleep 5
  done
  echo "No se pudo dar $2 a $1" >&2; return 1
}
permiso motor-runtime roles/datastore.user
permiso motor-build roles/run.builder

echo "3/3 Firestore"
existe firestore databases describe --database='(default)' || g firestore databases create --location="$REGION" --type=firestore-native --delete-protection >/dev/null
for c in conversaciones decisiones casos oportunidades interesados; do
  g firestore fields ttls update expira --collection-group="$c" --enable-ttl --async >/dev/null || echo "  aviso: revisar la caducidad de $c"
done
echo "Listo"
