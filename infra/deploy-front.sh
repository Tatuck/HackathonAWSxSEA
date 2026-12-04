#!/usr/bin/env bash
# Despliega frontend/ en un bucket S3 con web estática pública y CloudFront
# delante para servirla por HTTPS (idempotente).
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

# 7. CloudFront delante de la web estática: el endpoint de S3 website solo sirve
#    HTTP, CloudFront da HTTPS con su certificado *.cloudfront.net.
WEBSITE_HOST="${BUCKET}.s3-website-${REGION}.amazonaws.com"
DIST_ID="$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?Origins.Items[0].DomainName=='${WEBSITE_HOST}'].Id | [0]" \
  --output text)"
if [[ -z "$DIST_ID" || "$DIST_ID" == "None" ]]; then
  echo ">> Creando distribución CloudFront (HTTPS); tarda unos minutos en estar activa"
  DIST_CONFIG=$(cat <<EOF
{
  "CallerReference": "sea-avisos-front-$(date +%s)",
  "Comment": "sea-avisos-front",
  "Enabled": true,
  "DefaultRootObject": "index.html",
  "PriceClass": "PriceClass_100",
  "HttpVersion": "http2and3",
  "IsIPV6Enabled": true,
  "Origins": {
    "Quantity": 1,
    "Items": [{
      "Id": "s3-website",
      "DomainName": "${WEBSITE_HOST}",
      "CustomOriginConfig": {
        "HTTPPort": 80,
        "HTTPSPort": 443,
        "OriginProtocolPolicy": "http-only",
        "OriginSslProtocols": {"Quantity": 1, "Items": ["TLSv1.2"]}
      }
    }]
  },
  "DefaultCacheBehavior": {
    "TargetOriginId": "s3-website",
    "ViewerProtocolPolicy": "redirect-to-https",
    "AllowedMethods": {
      "Quantity": 2,
      "Items": ["GET", "HEAD"],
      "CachedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"]}
    },
    "Compress": true,
    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }
}
EOF
)
  DIST_ID="$(aws cloudfront create-distribution --distribution-config "$DIST_CONFIG" \
    --query 'Distribution.Id' --output text)"
else
  echo ">> La distribución CloudFront ya existe ($DIST_ID); invalidando caché"
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
fi
CF_DOMAIN="$(aws cloudfront get-distribution --id "$DIST_ID" \
  --query 'Distribution.DomainName' --output text)"

FRONTEND_URL="https://${CF_DOMAIN}"
echo ">> Listo"
echo "S3 (solo HTTP): http://${WEBSITE_HOST}"
echo "FRONTEND_URL=${FRONTEND_URL}"
