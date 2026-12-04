#!/usr/bin/env bash
# Despliega frontend/ en un bucket S3 con web estática pública (idempotente).
# Uso: ./infra/deploy-front.sh   (desde cualquier directorio)
set -euo pipefail

export AWS_REGION="${AWS_REGION:-eu-west-1}"
export AWS_DEFAULT_REGION="$AWS_REGION"
export AWS_PAGER=""
REGION="$AWS_REGION"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FRONT_DIR="$REPO_ROOT/frontend"

if [[ ! -d "$FRONT_DIR" ]]; then
  echo "ERROR: no existe $FRONT_DIR" >&2
  exit 1
fi

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
BUCKET="sea-avisos-front-${ACCOUNT_ID}"
echo ">> Cuenta $ACCOUNT_ID, región $REGION, bucket $BUCKET"

# 1. Bucket
if aws s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1; then
  echo ">> El bucket ya existe"
else
  echo ">> Creando bucket"
  if [[ "$REGION" == "us-east-1" ]]; then
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" >/dev/null
  else
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
      --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
  fi
  aws s3api wait bucket-exists --bucket "$BUCKET"
fi

# 2. Desactivar Block Public Access
echo ">> Desactivando Block Public Access"
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration \
  "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"

# 3. Web estática
echo ">> Activando web estática"
aws s3api put-bucket-website --bucket "$BUCKET" \
  --website-configuration '{"IndexDocument":{"Suffix":"index.html"},"ErrorDocument":{"Key":"index.html"}}'

# 4. Política de lectura pública (reintenta por si el cambio de BPA aún no ha propagado)
echo ">> Aplicando política de lectura pública"
POLICY=$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "PublicReadGetObject",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::${BUCKET}/*"
  }]
}
EOF
)
for i in 1 2 3 4 5; do
  if aws s3api put-bucket-policy --bucket "$BUCKET" --policy "$POLICY"; then
    break
  fi
  if [[ $i -eq 5 ]]; then
    echo "ERROR: no se pudo aplicar la política pública" >&2
    exit 1
  fi
  echo "   reintentando en 3 s..."
  sleep 3
done

# 5. Subir ficheros (sin ocultos)
echo ">> Sincronizando $FRONT_DIR"
aws s3 sync "$FRONT_DIR/" "s3://${BUCKET}/" --delete \
  --exclude ".*" --exclude "*/.*" \
  --cache-control "no-cache"

# 6. Forzar content-type correcto (módulos ES fallan con text/plain)
echo ">> Forzando content-type de .js, .css y .html"
aws s3 cp "$FRONT_DIR/" "s3://${BUCKET}/" --recursive \
  --exclude "*" --include "*.js" --exclude ".*" --exclude "*/.*" \
  --content-type "application/javascript; charset=utf-8" --cache-control "no-cache" >/dev/null
aws s3 cp "$FRONT_DIR/" "s3://${BUCKET}/" --recursive \
  --exclude "*" --include "*.css" --exclude ".*" --exclude "*/.*" \
  --content-type "text/css; charset=utf-8" --cache-control "no-cache" >/dev/null
aws s3 cp "$FRONT_DIR/" "s3://${BUCKET}/" --recursive \
  --exclude "*" --include "*.html" --exclude ".*" --exclude "*/.*" \
  --content-type "text/html; charset=utf-8" --cache-control "no-cache" >/dev/null

FRONTEND_URL="http://${BUCKET}.s3-website-${REGION}.amazonaws.com"
echo ">> Listo"
echo "FRONTEND_URL=${FRONTEND_URL}"
