#!/usr/bin/env bash
# Despliega frontend/ en un bucket S3 con web estática pública y CloudFront
# delante para servirla por HTTPS (idempotente).
# Uso: API_URL=https://xxxx.lambda-url.eu-west-1.on.aws ./infra/deploy-front.sh
#      Sin API_URL se publica el front en modo demo (MOCK, sin backend y sin coste de API).
# El bucket solo responde a CloudFront: este añade una cabecera Referer secreta que exige
# la política del bucket, así nadie puede descargar directamente de S3 saltándose la caché.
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

# 4. Subir ficheros (sin ocultos)
echo ">> Sincronizando $FRONT_DIR"
aws s3 sync "$FRONT_DIR/" "s3://${BUCKET}/" --delete \
  --exclude ".*" --exclude "*/.*" \
  --cache-control "no-cache"

# 5. Forzar content-type correcto (módulos ES fallan con text/plain)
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

# config.js generado: la URL de la API no tiene que estar en el repo
API_URL="${API_URL:-}"
if [[ -n "$API_URL" ]]; then
  echo ">> config.js -> API real ($API_URL)"
  printf 'export const API_URL = "%s";\nexport const MOCK = false;\n' "${API_URL%/}" \
    | aws s3 cp - "s3://${BUCKET}/js/config.js" \
      --content-type "application/javascript; charset=utf-8" --cache-control "no-cache" >/dev/null
else
  echo ">> Sin API_URL: el front se publica en modo demo (MOCK = true)"
fi

# 6. CloudFront delante de la web estática: el endpoint de S3 website solo sirve
#    HTTP, CloudFront da HTTPS con su certificado *.cloudfront.net.
WEBSITE_HOST="${BUCKET}.s3-website-${REGION}.amazonaws.com"
DIST_ID="$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?Origins.Items[0].DomainName=='${WEBSITE_HOST}'].Id | [0]" \
  --output text)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
if [[ -z "$DIST_ID" || "$DIST_ID" == "None" ]]; then
  echo ">> Creando distribución CloudFront (HTTPS); tarda unos minutos en estar activa"
  ORIGIN_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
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
      "CustomHeaders": {"Quantity": 1, "Items": [{"HeaderName": "Referer", "HeaderValue": "${ORIGIN_SECRET}"}]},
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
  echo ">> La distribución CloudFront ya existe ($DIST_ID)"
  aws cloudfront get-distribution-config --id "$DIST_ID" --output json > "$TMP_DIR/dist.json"
  # Reutiliza la cabecera secreta si ya existe; si no (despliegues antiguos), la añade.
  ORIGIN_SECRET="$(python3 - "$TMP_DIR/dist.json" "$TMP_DIR/new.json" <<'PY2'
import json, secrets, sys
data = json.load(open(sys.argv[1]))
origin = data["DistributionConfig"]["Origins"]["Items"][0]
items = (origin.get("CustomHeaders") or {}).get("Items") or []
found = [h["HeaderValue"] for h in items if h["HeaderName"].lower() == "referer"]
if found:
    print(found[0])
else:
    secret = secrets.token_hex(16)
    items.append({"HeaderName": "Referer", "HeaderValue": secret})
    origin["CustomHeaders"] = {"Quantity": len(items), "Items": items}
    json.dump(data["DistributionConfig"], open(sys.argv[2], "w"))
    print(secret)
PY2
)"
  if [[ -s "$TMP_DIR/new.json" ]]; then
    echo ">> Añadiendo la cabecera secreta al origen de CloudFront"
    aws cloudfront update-distribution --id "$DIST_ID" \
      --if-match "$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["ETag"])' "$TMP_DIR/dist.json")" \
      --distribution-config "file://$TMP_DIR/new.json" >/dev/null
  fi
  echo ">> Invalidando caché"
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
fi
# Política del bucket: lectura solo con la cabecera secreta que pone CloudFront.
# (Reintenta por si el cambio de Block Public Access aún no ha propagado.)
echo ">> Aplicando política del bucket (solo CloudFront)"
POLICY=$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "ReadOnlyFromCloudFront",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::${BUCKET}/*",
    "Condition": {"StringEquals": {"aws:Referer": "${ORIGIN_SECRET}"}}
  }]
}
EOF
)
for i in 1 2 3 4 5; do
  if aws s3api put-bucket-policy --bucket "$BUCKET" --policy "$POLICY"; then
    break
  fi
  if [[ $i -eq 5 ]]; then
    echo "ERROR: no se pudo aplicar la política del bucket" >&2
    exit 1
  fi
  echo "   reintentando en 3 s..."
  sleep 3
done

CF_DOMAIN="$(aws cloudfront get-distribution --id "$DIST_ID" \
  --query 'Distribution.DomainName' --output text)"

FRONTEND_URL="https://${CF_DOMAIN}"
echo ">> Listo"
echo "FRONTEND_URL=${FRONTEND_URL}"
echo "Si es el primer despliegue, vuelve a lanzar deploy.sh con este FRONTEND_URL (enlaces de los"
echo "correos y CORS). CloudFront tarda unos minutos en propagar los cambios."
