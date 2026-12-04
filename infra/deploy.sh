#!/usr/bin/env bash
# Despliega el backend de SEA Avisos: DynamoDB + rol IAM + Lambda + Function URL.
# Idempotente. Uso:
#   SENDER_EMAIL=tu@correo FRONTEND_URL=http://... BEDROCK_MODEL_ID=... ./infra/deploy.sh
set -euo pipefail

export AWS_REGION="eu-west-1"
export AWS_DEFAULT_REGION="eu-west-1"
export AWS_PAGER=""

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

TABLE="sea-avisos"
ROLE_NAME="sea-avisos-lambda-role"
POLICY_NAME="sea-avisos-lambda-policy"
FUNCTION="sea-avisos-api"

TABLE_NAME="${TABLE_NAME:-sea-avisos}"
SENDER_EMAIL="${SENDER_EMAIL:-}"
FRONTEND_URL="${FRONTEND_URL:-}"
BEDROCK_MODEL_ID="${BEDROCK_MODEL_ID:-}"

log() { echo "==> $*" >&2; }

# ---------- 1. DynamoDB ----------
if aws dynamodb describe-table --table-name "$TABLE" >/dev/null 2>&1; then
  log "Tabla $TABLE ya existe"
else
  log "Creando tabla $TABLE"
  aws dynamodb create-table \
    --table-name "$TABLE" \
    --attribute-definitions AttributeName=PK,AttributeType=S AttributeName=SK,AttributeType=S \
    --key-schema AttributeName=PK,KeyType=HASH AttributeName=SK,KeyType=RANGE \
    --billing-mode PAY_PER_REQUEST >/dev/null
fi
aws dynamodb wait table-exists --table-name "$TABLE"
log "Tabla $TABLE lista"

# ---------- 2. Rol IAM ----------
ROLE_CREATED=0
if ROLE_ARN="$(aws iam get-role --role-name "$ROLE_NAME" --query 'Role.Arn' --output text 2>/dev/null)"; then
  log "Rol $ROLE_NAME ya existe"
else
  log "Creando rol $ROLE_NAME"
  TRUST='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
  ROLE_ARN="$(aws iam create-role --role-name "$ROLE_NAME" \
    --assume-role-policy-document "$TRUST" \
    --query 'Role.Arn' --output text)"
  ROLE_CREATED=1
fi
aws iam put-role-policy --role-name "$ROLE_NAME" \
  --policy-name "$POLICY_NAME" \
  --policy-document "file://$SCRIPT_DIR/policy.json"
log "Política inline aplicada a $ROLE_NAME"
if [ "$ROLE_CREATED" = "1" ]; then
  log "Esperando 10 s a que el rol se propague"
  sleep 10
fi

# ---------- 3. Empaquetar ----------
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
ZIP="$TMP_DIR/lambda.zip"
shopt -s nullglob
PY_FILES=("$REPO_ROOT"/backend/src/*.py)
shopt -u nullglob
if [ "${#PY_FILES[@]}" -eq 0 ]; then
  echo "ERROR: no hay archivos .py en $REPO_ROOT/backend/src" >&2
  exit 1
fi
log "Empaquetando ${#PY_FILES[@]} archivos de backend/src"
if command -v zip >/dev/null 2>&1; then
  zip -q -j "$ZIP" "${PY_FILES[@]}"
else
  python3 - "$ZIP" "${PY_FILES[@]}" <<'PY'
import os, sys, zipfile
out, files = sys.argv[1], sys.argv[2:]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f, os.path.basename(f))
PY
fi

# ---------- 4. Lambda ----------
ENV_JSON="$(python3 -c 'import json,sys; print(json.dumps({"Variables": dict(zip(["TABLE_NAME","SENDER_EMAIL","FRONTEND_URL","BEDROCK_MODEL_ID"], sys.argv[1:]))}))' \
  "$TABLE_NAME" "$SENDER_EMAIL" "$FRONTEND_URL" "$BEDROCK_MODEL_ID")"

if aws lambda get-function --function-name "$FUNCTION" >/dev/null 2>&1; then
  log "Actualizando código de $FUNCTION"
  aws lambda update-function-code --function-name "$FUNCTION" \
    --zip-file "fileb://$ZIP" >/dev/null
  aws lambda wait function-updated --function-name "$FUNCTION"
  log "Actualizando configuración de $FUNCTION"
  aws lambda update-function-configuration --function-name "$FUNCTION" \
    --runtime python3.12 --handler app.handler --timeout 30 --memory-size 256 \
    --role "$ROLE_ARN" --environment "$ENV_JSON" >/dev/null
  aws lambda wait function-updated --function-name "$FUNCTION"
else
  log "Creando Lambda $FUNCTION"
  created=0
  for i in 1 2 3 4 5 6; do
    if aws lambda create-function --function-name "$FUNCTION" \
        --runtime python3.12 --handler app.handler --timeout 30 --memory-size 256 \
        --role "$ROLE_ARN" --zip-file "fileb://$ZIP" \
        --environment "$ENV_JSON" >/dev/null; then
      created=1
      break
    fi
    log "create-function falló (intento $i, probablemente el rol aún no es asumible); reintento en 5 s"
    sleep 5
  done
  if [ "$created" != "1" ]; then
    echo "ERROR: no se pudo crear la Lambda $FUNCTION" >&2
    exit 1
  fi
  aws lambda wait function-active-v2 --function-name "$FUNCTION" 2>/dev/null \
    || aws lambda wait function-active --function-name "$FUNCTION"
fi
log "Lambda $FUNCTION lista"

# ---------- 5. Function URL ----------
CORS='{"AllowOrigins":["*"],"AllowMethods":["GET","POST"],"AllowHeaders":["content-type"]}'
if API_URL="$(aws lambda get-function-url-config --function-name "$FUNCTION" \
    --query 'FunctionUrl' --output text 2>/dev/null)"; then
  log "Function URL ya existe; actualizando CORS"
  aws lambda update-function-url-config --function-name "$FUNCTION" \
    --auth-type NONE --cors "$CORS" >/dev/null
else
  log "Creando Function URL"
  API_URL="$(aws lambda create-function-url-config --function-name "$FUNCTION" \
    --auth-type NONE --cors "$CORS" --query 'FunctionUrl' --output text)"
fi

if aws lambda add-permission --function-name "$FUNCTION" \
    --statement-id public-url \
    --action lambda:InvokeFunctionUrl \
    --principal '*' \
    --function-url-auth-type NONE >/dev/null 2>&1; then
  log "Permiso público añadido"
else
  log "Permiso público ya existía (o no se pudo añadir; revisa si la URL da 403)"
fi

# Desde finales de 2025 la Function URL pública también necesita lambda:InvokeFunction
if aws lambda add-permission \
    --function-name "$FUNCTION" \
    --statement-id public-invoke \
    --action lambda:InvokeFunction \
    --principal '*' \
    --invoked-via-function-url >/dev/null 2>&1; then
  log "Permiso lambda:InvokeFunction añadido"
else
  log "Permiso lambda:InvokeFunction ya existía (o no se pudo añadir)"
fi

# Quita la barra final para que el front concatene rutas sin '//'
API_URL="${API_URL%/}"

echo
echo "============================================================"
echo "API_URL=$API_URL"
echo "============================================================"
echo "Pon esta URL en frontend/js/config.js (API_URL) y MOCK = false."
