#!/usr/bin/env bash
# Carga datos de ejemplo en SEA Avisos: 4 eventos y ~10 inscripciones.
# Uso: EVENT_CREATE_KEY=<clave que imprime deploy.sh> infra/seed.sh <API_URL>
set -euo pipefail

if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
  echo "Uso: $0 <API_URL>" >&2
  echo "Ejemplo: $0 https://xxxx.lambda-url.eu-west-1.on.aws" >&2
  exit 1
fi

API_URL="${1%/}"

# Fecha ISO dentro de N días a las 18:00 (GNU date, con fallback para macOS).
future_date() {
  local n="$1"
  date -d "+${n} days" +%Y-%m-%dT18:00:00 2>/dev/null || date -v+"${n}"d +%Y-%m-%dT18:00:00
}

post() {
  local path="$1" body="$2"
  curl -sS -f -X POST -H 'content-type: application/json' -d "$body" "${API_URL}${path}"
}

event_id() {
  python3 -c 'import sys,json;print(json.load(sys.stdin)["event"]["id"])'
}

create_event() {
  # create_event <title> <club> <university> <days> <location> <description> <wa>
  local body
  body=$(KEY="${EVENT_CREATE_KEY:-}" TITLE="$1" CLUB="$2" UNI="$3" DATE="$(future_date "$4")" LOC="$5" DESC="$6" WA="$7" python3 -c '
import json, os
print(json.dumps({
    "title": os.environ["TITLE"],
    "club": os.environ["CLUB"],
    "university": os.environ["UNI"],
    "date": os.environ["DATE"],
    "location": os.environ["LOC"],
    "description": os.environ["DESC"],
    "whatsappGroupUrl": os.environ["WA"],
    "adminCode": "demo",
    "createKey": os.environ["KEY"],
}, ensure_ascii=False))')
  post /events "$body" | event_id
}

signup() {
  # signup <event_id> <name> <email> <university>
  local body
  body=$(NAME="$2" EMAIL="$3" UNI="$4" python3 -c '
import json, os
print(json.dumps({
    "name": os.environ["NAME"],
    "email": os.environ["EMAIL"],
    "university": os.environ["UNI"],
    "channels": ["whatsapp"],
}, ensure_ascii=False))')
  post "/events/$1/signups" "$body" >/dev/null
  echo "  + $2 <$3> ($4) -> $1"
}

echo "Creando eventos en ${API_URL} ..."

E1=$(create_event \
  "Taller de AWS: despliega tu primera app serverless" \
  "UC3M Cloud Club" "uc3m" 2 \
  "Campus de Leganés, aula 1.2.C04" \
  "Sesión práctica en la que montaremos una API con Lambda y DynamoDB desde cero. Trae portátil con la cuenta de AWS creada." \
  "https://chat.whatsapp.com/EjemploSEA1")
echo "Evento UC3M:  $E1"

E2=$(create_event \
  "Finanzas y tecnología: mesa redonda fintech" \
  "CUNEF Finance & Tech Club" "cunef" 3 \
  "CUNEF Universidad, salón de actos (C/ Pirineos 55)" \
  "Charla con fundadores de startups fintech madrileñas sobre cómo la nube cambia la banca. Networking con picoteo al final." \
  "https://chat.whatsapp.com/EjemploSEA2")
echo "Evento CUNEF: $E2"

E3=$(create_event \
  "Hackathon exprés de IA generativa" \
  "UPM Robotics & AI Club" "upm" 5 \
  "ETSI Informáticos (UPM), Campus de Montegancedo, bloque 3" \
  "Cuatro horas para construir un prototipo con IA generativa en equipos mixtos. Premios para los tres mejores proyectos." \
  "https://chat.whatsapp.com/EjemploSEA3")
echo "Evento UPM:   $E3"

E4=$(create_event \
  "Data & Law: privacidad y datos en la nube" \
  "ICADE Legal Tech" "icade" 6 \
  "Comillas ICADE, Alberto Aguilera 23, aula 103" \
  "Debate sobre RGPD, soberanía del dato y servicios cloud con abogados especializados y estudiantes de ingeniería." \
  "https://chat.whatsapp.com/EjemploSEA4")
echo "Evento ICADE: $E4"

E5=$(create_event \
  "Taller de robótica: tu primer robot con ROS 2" \
  "Club de Robótica ICAI" "icade" 4 \
  "ICAI, Alberto Aguilera 25, laboratorio de robótica" \
  "Montamos y programamos un robot móvil con ROS 2 y una Raspberry Pi. Plazas limitadas por kits; abierto a todas las universidades." \
  "https://chat.whatsapp.com/EjemploSEA5")
echo "Evento ICAI:  $E5"

echo "Creando inscripciones ..."
signup "$E1" "Lucía Martín"     "lucia.martin@example.com"     "uc3m"
signup "$E1" "Pablo García"     "pablo.garcia@example.com"     "upm"
signup "$E1" "Sara López"       "sara.lopez@example.com"       "ucm"
signup "$E2" "Diego Fernández"  "diego.fernandez@example.com"  "cunef"
signup "$E2" "Marta Sánchez"    "marta.sanchez@example.com"    "icade"
signup "$E2" "Javier Romero"    "javier.romero@example.com"    "uem"
signup "$E3" "Carmen Ruiz"      "carmen.ruiz@example.com"      "upm"
signup "$E3" "Alejandro Díaz"   "alejandro.diaz@example.com"   "ucjc"
signup "$E3" "Elena Moreno"     "elena.moreno@example.com"     "uc3m"
signup "$E4" "Andrés Navarro"   "andres.navarro@example.com"   "icade"
signup "$E4" "Irene Gil"        "irene.gil@example.com"        "cunef"
signup "$E5" "Hugo Prieto"      "hugo.prieto@example.com"      "upm"
signup "$E5" "Nerea Castillo"   "nerea.castillo@example.com"   "uc3m"
signup "$E5" "Iván Ramos"       "ivan.ramos@example.com"       "icade"

cat <<EOF

Resumen
-------
API:            ${API_URL}
Evento UC3M:    ${E1}  (3 inscripciones)
Evento CUNEF:   ${E2}  (3 inscripciones)
Evento UPM:     ${E3}  (3 inscripciones)
Evento ICADE:   ${E4}  (2 inscripciones)
Evento ICAI:    ${E5}  (3 inscripciones)
Código admin:   demo
EOF
