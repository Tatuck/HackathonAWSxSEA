# SEA Avisos — Módulo 6: Comunicación entre clubs

> **No sustituimos WhatsApp, lo organizamos.**  
> SEA centraliza las inscripciones a los eventos de todos los clubs universitarios y avisa **solo a quien le importa**, por correo electrónico (Amazon SES con adjunto `.ics`) y por WhatsApp (enlace directo al grupo del evento y mensajes listos para reenviar con `wa.me`).

Proyecto desarrollado para el **Hackathon AWS x SEA** (Módulo 6: comunicación interuniversitaria).  
Región AWS: `eu-west-1` (Irlanda). Sin frameworks ni paso de build: HTML + CSS + JavaScript vanilla (módulos ES) en el frontend y Python 3.12 (solo biblioteca estándar + `boto3`) en el backend.

---

## El problema

La red SEA agrupa **7 clubs universitarios** (UC3M, UPM, Comillas ICADE, UCJC, UCM, UEM y CUNEF) que organizan eventos abiertos a estudiantes de cualquier universidad:

- Cada club comunica sus actividades en su propio grupo de WhatsApp.
- Si CUNEF organiza una charla abierta, un estudiante de la UPM difícilmente se entera a tiempo.
- Si cambia el aula o la hora a última hora, los avisos se pierden entre cientos de mensajes y no llegan a los asistentes de otras universidades.
- Los organizadores no saben cuánta gente viene de cada universidad ni tienen una forma rápida de avisar únicamente a los inscritos.

## La solución

**SEA Avisos** ofrece un punto único de descubrimiento, inscripción y comunicación sin obligar a los estudiantes a abandonar WhatsApp:

1. **Feed unificado interuniversitario:** todos los eventos de los 7 clubs en una sola web, filtrables por universidad, con el desglose en tiempo real de inscritos por universidad.
2. **Inscripción en 15 segundos:** al apuntarse, el asistente recibe al instante un **correo de confirmación con archivo `.ics`** para añadir el evento a su calendario y un botón directo para **unirse al grupo de WhatsApp del evento**.
3. **Panel de organizador con avisos multicanal:** protegido por `adminCode` por evento. Permite consultar inscritos por universidad, enviar avisos (`info`, `change`, `reminder`) por correo solo a los inscritos y abrir en un clic un mensaje preformateado en WhatsApp (`https://wa.me/?text=...`) listo para reenviar al grupo.
4. **Redacción asistida con IA (opcional ⭐):** genera a partir de una nota breve la versión formal para correo y la versión corta con emojis para WhatsApp usando Amazon Bedrock.

---

## Arquitectura

```text
Móvil / navegador
   │
   ▼
S3 (web estática)  frontend/  ── fetch ──►  Lambda Function URL (sin API Gateway)
                                              │  backend/src/app.py (router)
                                              ├─► DynamoDB  tabla "sea-avisos"
                                              ├─► SES       correos (confirmación, avisos, recordatorio, .ics)
                                              └─► Bedrock ⭐ redactar aviso en versión correo + WhatsApp

WhatsApp: sin API. Enlace al grupo del evento + botones https://wa.me/?text=...
```

---

## Servicios AWS usados y por qué

Todo el backend es **100 % serverless** en `eu-west-1`, diseñado para tener **coste de céntimos al mes** (o \$0 dentro de la capa gratuita) y desplegarse en minutos:

| Servicio AWS | Uso en SEA Avisos | Por qué se eligió |
|---|---|---|
| **Amazon S3** | Alojamiento de la web estática (`frontend/`). | Cero servidores que mantener, despliegue inmediato con `aws s3 sync` y coste despreciable. |
| **AWS Lambda + Function URL** | Única función `sea-avisos-api` (Python 3.12) con router interno, `AuthType NONE` y CORS `*`. | Evita configurar y pagar Amazon API Gateway; `boto3` ya viene incluido en el runtime, sin empaquetar dependencias externas. |
| **Amazon DynamoDB** | Tabla single-table `sea-avisos` (`PK`, `SK`, modo `PAY_PER_REQUEST`). | Escalado automático sin aprovisionar capacidad, latencia de milisegundos y facturación solo por lectura/escritura real. |
| **Amazon SES** | Envío de correos HTML de confirmación (con adjunto `.ics` vía `SendRawEmail`), avisos y recordatorios. | Servicio gestionado, fiable y mucho más económico que alternativas de terceros; integración directa desde Lambda con `boto3`. |
| **Amazon Bedrock** *(opcional ⭐)* | Redacción de avisos en dos formatos (correo formal + WhatsApp con emojis) vía `converse`. | Permite añadir IA generativa sin gestionar servidores ni claves externas, usando el mismo rol IAM de la Lambda. |
| **AWS IAM** | Rol `sea-avisos-lambda-role` con política de mínimos privilegios (`infra/policy.json`). | Concede a la Lambda acceso únicamente a la tabla `sea-avisos`, envío por SES, invocación de Bedrock y escritura de logs en CloudWatch. |

---

## Estructura del repositorio

```text
.
├── PLAN.md                     # Plan de ejecución, contrato y reparto de trabajo
├── README.md                   # Documentación del proyecto y guía de despliegue
├── docs/
│   └── demo.md                 # Guion de demo de 2 minutos, checklist y FAQ del jurado
├── infra/
│   ├── policy.json             # Política IAM para la Lambda
│   ├── deploy.sh               # Crea/actualiza DynamoDB, IAM, Lambda y Function URL
│   ├── deploy-front.sh         # Crea bucket S3 estático y sube frontend/
│   └── seed.sh                 # Carga 4 eventos de ejemplo e inscripciones vía API
├── backend/
│   └── src/
│       ├── app.py              # Handler de Lambda Function URL (payload 2.0) y router
│       ├── db.py               # Acceso a DynamoDB (tabla sea-avisos)
│       ├── notify.py           # Correos HTML + .ics con SES y formato de texto wa.me
│       └── ai.py               # (Opcional ⭐) Redacción de avisos con Bedrock
└── frontend/
    ├── index.html              # Feed de eventos con filtro y barra por universidad
    ├── event.html              # Detalle de evento, avisos e inscripción en directo
    ├── admin.html              # Panel de organizador (crear evento, avisos, recordatorios)
    ├── css/
    │   └── styles.css          # Diseño mobile-first (identidad visual SEA)
    └── js/
        ├── config.js           # API_URL y flag MOCK (true/false)
        ├── universities.js     # Catálogo fijo de las 7 universidades y sus colores
        ├── api.js              # Cliente HTTP (o delegación al mock si MOCK = true)
        ├── mock.js             # Datos de prueba en memoria para desarrollo y plan B
        ├── public.js           # Lógica de index.html y event.html (refresco cada 5 s)
        └── admin.js            # Lógica de admin.html
```

---

## Contrato resumido de la API

Todas las respuestas son JSON (`Content-Type: application/json`). Los errores devuelven `{"error": "texto"}` con código HTTP `400`, `403` o `404`. El campo `adminCode` **nunca** se devuelve en respuestas públicas.

| Método y ruta | Cuerpo (JSON) | Respuesta |
|---|---|---|
| `GET /events` | — | `{"events": [Evento público + "signupCount": n]}` ordenados por fecha |
| `POST /events` | `{title, club, university, date, location, description, whatsappGroupUrl, adminCode}` | `{"event": Evento público}` |
| `GET /events/{id}` | — | `{"event": Evento público, "signupCount": n, "byUniversity": {...}, "announcements": [Aviso]}` |
| `POST /events/{id}/signups` | `{name, email, university, channels}` | `{"ok": true, "whatsappGroupUrl": "...", "emailSent": true\|false}` |
| `GET /events/{id}/signups?code=<adminCode>` | — | `{"signups": [Inscripción]}` (`403` si el código no coincide) |
| `POST /events/{id}/announcements` | `{adminCode, type, message}` | `{"ok": true, "sentTo": n, "whatsappText": "..."}` |
| `POST /events/{id}/remind` | `{adminCode}` | Igual que `announcements` con `type = "reminder"` |
| ⭐ `POST /ai/draft` | `{eventId, note}` | `{"email": {"subject": "...", "body": "..."}, "whatsapp": "..."}` (`501` si no está activo) |

**IDs de universidades soportados:** `uc3m`, `upm`, `icade`, `ucjc`, `ucm`, `uem`, `cunef`.  
**Modelo single-table en DynamoDB (`sea-avisos`):**
- Evento: `PK = EVENT#<id>`, `SK = META`
- Inscripción: `PK = EVENT#<id>`, `SK = SIGNUP#<email>`
- Aviso: `PK = EVENT#<id>`, `SK = ANN#<timestamp ISO>`

---

## Cómo probar y desplegar

### 1. Prueba rápida en local (modo mock, sin AWS)

El frontend funciona desde el primer minuto contra datos en memoria (`frontend/js/mock.js`):

1. Comprueba que en `frontend/js/config.js` esté activo `export const MOCK = true;`.
2. Levanta un servidor estático local:
   ```bash
   python3 -m http.server -d frontend 8000
   ```
3. Abre `http://localhost:8000` (feed público) y `http://localhost:8000/admin.html` (panel organizador, código `demo`).

---

### 2. Despliegue en AWS (`eu-west-1`)

#### Requisitos previos
1. **Seguridad y costes (obligatorio):**
   - Activar **MFA en la cuenta root** de AWS.
   - Crear un **AWS Budget** (p. ej. 10 \$ con alerta por correo).
2. **AWS CLI v2** configurada en región `eu-west-1` (`aws configure` o `aws login`), o bien usar **AWS CloudShell** directamente desde la consola.
3. **Amazon SES en `eu-west-1`:**
   - Ir a *SES → Identities* y verificar el correo remitente (`SENDER_EMAIL`) y los correos de prueba que vayan a recibir notificaciones (mientras la cuenta esté en modo sandbox, SES solo envía a direcciones verificadas).
4. *(Opcional ⭐)* **Amazon Bedrock (`eu-west-1`):** habilitar acceso al modelo elegido en *Model access* y definir `BEDROCK_MODEL_ID`.

#### Paso 1: Desplegar el backend (`infra/deploy.sh`)

```bash
export TABLE_NAME=sea-avisos
export SENDER_EMAIL=tu-correo-verificado@ejemplo.com
export FRONTEND_URL=http://localhost:8000
# Opcional (Bedrock):
# export BEDROCK_MODEL_ID=eu.anthropic.claude-3-5-sonnet-20240620-v1:0

chmod +x infra/deploy.sh infra/deploy-front.sh infra/seed.sh
./infra/deploy.sh
```

El script crea (de forma idempotente) la tabla DynamoDB `sea-avisos`, el rol IAM `sea-avisos-lambda-role`, la función Lambda `sea-avisos-api` y su **Function URL**, que imprimirá al terminar.

#### Paso 2: Conectar el frontend y desplegar en S3 + CloudFront (`infra/deploy-front.sh`)

1. Edita `frontend/js/config.js`, pega la URL de la Lambda en `API_URL` y cambia `MOCK = false`.
2. Sube el frontend a S3 (el script crea también una distribución CloudFront delante para servirlo por HTTPS):
   ```bash
   ./infra/deploy-front.sh
   ```
3. Copia la URL `https://...cloudfront.net` que imprime el script y vuelve a ejecutar `./infra/deploy.sh` con `FRONTEND_URL=<url-https>` para que los enlaces incluidos en correos y mensajes de WhatsApp apunten a la web publicada.

#### Paso 3: Cargar datos de ejemplo (`infra/seed.sh`)

```bash
./infra/seed.sh <API_URL>
```

Crea 4 eventos de ejemplo de clubs distintos (UC3M, CUNEF, UPM e ICADE) con `adminCode` `demo` y unas 10 inscripciones repartidas entre universidades.

#### Solución rápida de problemas
- **Error CORS en el navegador:** revisa que la Lambda Function URL tenga `AllowOrigins: *`, métodos `GET`/`POST` y cabecera `content-type`.
- **No llega el correo:** verifica que tanto remitente como destinatario estén confirmados en SES (`eu-west-1`) y revisa la carpeta de spam.
- **`AccessDenied` en logs:** revisa que `infra/policy.json` incluya los permisos de DynamoDB, SES y Bedrock.
- **Error `502`:** consulta los logs de `/aws/lambda/sea-avisos-api` en Amazon CloudWatch.

---

## Siguientes pasos

- **API oficial de WhatsApp Business (Meta Cloud API):** envío automatizado de notificaciones y recordatorios directamente al WhatsApp de los inscritos sin depender del reenvío manual.
- **Autenticación con Amazon Cognito (integración con Módulo 3):** sustituir el `adminCode` por evento por cuentas reales de estudiantes y roles de organizador de club.
- **Integración con el calendario compartido (Módulo 4):** sincronización bidireccional de eventos y suscripción iCal/Webcal por universidad o club.
- **Recordatorios automáticos con Amazon EventBridge Scheduler:** disparar `remind` automáticamente 24 horas y 1 hora antes de cada evento.
- **Resumen semanal (digest):** correo semanal personalizado con los próximos eventos abiertos de los 7 clubs.

---

## Lista de verificación de entrega

- [ ] MFA en la cuenta root y AWS Budget activados
- [ ] Repositorio actualizado con `README.md` y push final
- [ ] URL de la web en S3 funcionando y abierta en el portátil de la demo
- [ ] Correos de prueba verificados en SES (`eu-west-1`) y móvil listo para la demo
- [ ] Entrega enviada en la plataforma del hackathon (repositorio + URL de demo)
