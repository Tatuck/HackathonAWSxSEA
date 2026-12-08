# SEA Avisos

**No sustituimos WhatsApp, lo organizamos.** Un tablón único para los eventos de los 7 clubs universitarios de la SEA, con inscripción en segundos y avisos que llegan solo a quien está apuntado.

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/AWS-Lambda-FF9900?logo=awslambda&logoColor=white)
![DynamoDB](https://img.shields.io/badge/AWS-DynamoDB-4053D6?logo=amazondynamodb&logoColor=white)
![Amazon SES](https://img.shields.io/badge/AWS-SES-DD344C?logo=amazonaws&logoColor=white)
![CloudFront](https://img.shields.io/badge/AWS-CloudFront-8C4FFF?logo=amazonaws&logoColor=white)
![Vanilla JS](https://img.shields.io/badge/JavaScript-sin%20frameworks-F7DF1E?logo=javascript&logoColor=black)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-green)

Proyecto creado en el **Hackathon AWS x SEA** (módulo 6: comunicación entre clubs).
**Demo en vivo:** https://d3l6rspsiepg2y.cloudfront.net

> La demo pública funciona en **modo demo**: trae eventos, inscritos y avisos de ejemplo, y todo lo que hagas (inscribirte, entrar como organizador, crear o programar eventos, enviar avisos) se guarda solo en tu navegador. Nadie más lo ve y no se llama a ningún servicio de AWS. El botón «Reiniciar demo» lo deja como al principio. El backend real se despliega aparte con los scripts de `infra/`.

![Portada de SEA Avisos](docs/img/home.png)

---

## El problema

La SEA agrupa siete clubs universitarios de Madrid (UC3M, UPM, Comillas ICADE, UCJC, UCM, UEM y CUNEF). Sus eventos están abiertos a cualquier estudiante, pero:

- cada club anuncia sus actividades en su propio grupo de WhatsApp, así que un estudiante de la UPM casi nunca se entera de lo que organiza CUNEF;
- si cambia el aula o la hora, el aviso se pierde entre cientos de mensajes;
- los organizadores no saben de qué universidad viene su público ni pueden avisar solo a los inscritos.

## La solución

| | Funcionalidad |
|---|---|
| 🗂️ | **Tablón interuniversitario:** los eventos de los 7 clubs en un sitio, con filtro y desglose de inscritos por universidad en tiempo real. |
| ✍️ | **Inscripción en 15 segundos:** correo de confirmación con archivo `.ics` para el calendario y enlace directo al grupo de WhatsApp del evento. |
| 🎓 | **Verificación del correo universitario:** código de 6 dígitos por correo, con caducidad, límite de intentos y espera entre envíos. |
| 📣 | **Panel de organizador:** inscritos por universidad, avisos (`info`, `cambio`, `recordatorio`) por correo solo a los inscritos y un botón que abre el mismo aviso en WhatsApp (`wa.me`) listo para reenviar al grupo. |
| ✨ | **Redacción con IA (opcional):** de una nota breve a un correo formal y un mensaje de WhatsApp con Amazon Bedrock. |

![Detalle de un evento](docs/img/event.png)

---

## Arquitectura

100 % serverless, sin frameworks ni paso de build.

```mermaid
flowchart LR
    U([Navegador / móvil]) -->|HTTPS| CF[CloudFront]
    CF -->|cabecera secreta| S3[(S3<br/>web estática)]
    U -->|fetch JSON| L[Lambda Function URL<br/>Python 3.12]
    L --> D[(DynamoDB<br/>tabla única)]
    L --> SES[SES<br/>correos + .ics]
    L -.->|opcional| B[Bedrock<br/>redacción IA]
    U -.->|wa.me / enlace al grupo| W([WhatsApp])
```

| Servicio | Uso | Por qué |
|---|---|---|
| **CloudFront + S3** | Web estática por HTTPS. | Sin servidores; el bucket solo responde a CloudFront. |
| **Lambda + Function URL** | Una función (`sea-avisos-api`) con router interno. | Sin API Gateway: menos piezas y menos coste. `boto3` ya viene en el runtime. |
| **DynamoDB** | Diseño *single-table* (`PK`/`SK`) con TTL. | Milisegundos de latencia y capacidad dentro de la capa gratuita. |
| **SES** | Confirmaciones con `.ics`, avisos y códigos de verificación. | Integración directa desde Lambda, céntimos por miles de correos. |
| **Bedrock** *(opcional)* | Redacción de avisos con `converse`. | IA generativa con el mismo rol IAM, sin claves externas. |
| **IAM** | Rol con mínimos privilegios ([`infra/policy.json`](infra/policy.json)). | La Lambda solo toca su tabla, SES, Bedrock y sus logs. |

**Modelo de datos (tabla `sea-avisos`):**

| Elemento | PK | SK |
|---|---|---|
| Evento | `EVENT#<id>` | `META` |
| Inscripción | `EVENT#<id>` | `SIGNUP#<email>` |
| Aviso | `EVENT#<id>` | `ANN#<fecha ISO>` |
| Código de verificación | `USER#<email>` | `VERIFY` (caduca por TTL) |
| Perfil verificado | `USER#<email>` | `PROFILE` |
| Contador de peticiones | `RATE#ip#<ip>` | `<inicio de la ventana>` (caduca por TTL) |

---

## Seguridad y control de costes

La web es pública y la API no tiene login, así que el despliegue está pensado para que **nadie pueda disparar la factura ni usar la app para enviar spam**:

| Riesgo | Medida |
|---|---|
| Ráfagas de peticiones | Límite de **30 POST por IP y hora** (`429`), contado en DynamoDB con TTL. |
| Coste ilimitado de Lambda | **Concurrencia reservada** (5 ejecuciones a la vez por defecto). |
| Coste ilimitado de DynamoDB | **Capacidad aprovisionada** de 20 RCU / 10 WCU: gratis dentro de la capa gratuita permanente y techo fijo de gasto. |
| Gasto en IA | `/ai/draft` exige el código de organizador del evento; la nota se limita a 500 caracteres. Bedrock está **desactivado** si no se define `BEDROCK_MODEL_ID`. |
| Eventos basura en el tablón | Publicar eventos exige una **clave de organizador** (`EVENT_CREATE_KEY`). |
| Spam a terceros por correo | Validación de email, espera de 60 s entre códigos al mismo correo y límite por IP. En el *sandbox* de SES solo se envía a direcciones verificadas. |
| Peticiones enormes | Cuerpo máximo de 16 KB y longitud máxima por campo. |
| XSS con enlaces | El enlace de WhatsApp solo admite `https://chat.whatsapp.com/` o `https://wa.me/`, y el front escapa todo lo que pinta. |
| Descargas directas de S3 | El bucket solo sirve peticiones con la cabecera secreta que añade CloudFront. |
| Logs que crecen sin fin | Retención de CloudWatch de 7 días. |
| Llamadas desde otras webs | CORS limitado al dominio de CloudFront (y `localhost` para desarrollo). |
| Pestañas abiertas sondeando | El front refresca cada 10 s y deja de hacerlo si la pestaña no está visible. |

El `adminCode` de cada evento **nunca** sale en las respuestas públicas.

### Coste estimado

Con tráfico de portfolio (cientos de visitas al mes) todo cabe en la capa gratuita de AWS:

| Servicio | Capa gratuita | Coste esperado |
|---|---|---|
| Lambda | 1 M peticiones y 400 000 GB-s al mes, siempre | 0 € |
| DynamoDB | 25 GB y 25 RCU / 25 WCU aprovisionadas, siempre | 0 € |
| CloudFront | 1 TB y 10 M peticiones al mes, siempre | 0 € |
| S3 | — | < 0,01 € (la web pesa ~1 MB) |
| SES | — | 0,10 $ por 1 000 correos |
| Bedrock | — | 0 € si está desactivado |

> Las condiciones de la capa gratuita cambian según la antigüedad y el tipo de cuenta; revísalas en tu consola. Crea siempre un presupuesto con alerta (abajo).

---

## Probar en local (sin AWS)

El front funciona contra datos en memoria (`frontend/js/mock.js`):

```bash
python3 -m http.server -d frontend 8000
```

Abre http://localhost:8000 (tablón) y http://localhost:8000/admin.html (panel de organizador, entra como «Clara Vidal»).

Pruebas del backend sin tocar AWS:

```bash
cd backend/src && python3 app.py && python3 ai.py
```

---

## Despliegue en AWS (`eu-west-1`)

### Requisitos

- **AWS CLI v2** configurada (`aws configure`) o **AWS CloudShell**.
- **MFA en la cuenta root** y un **presupuesto con alerta**, por ejemplo de 1 $:

  ```bash
  aws budgets create-budget --account-id "$(aws sts get-caller-identity --query Account --output text)" \
    --budget '{"BudgetName":"sea-avisos","BudgetLimit":{"Amount":"1","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
    --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":50,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"tu@correo.com"}]}]'
  ```

- **SES:** verifica el correo remitente en *SES → Identities*. Para una demo pública, **quédate en el *sandbox***: SES solo enviará a direcciones verificadas, así que nadie puede usar la app para mandar correos a terceros. Si el correo no sale, la web muestra el código de verificación en pantalla y la demo sigue funcionando.

### 1. Backend

```bash
SENDER_EMAIL=tu-correo-verificado@ejemplo.com ./infra/deploy.sh
```

Crea (o actualiza) la tabla DynamoDB, el rol IAM, la Lambda y su Function URL, y al final imprime `API_URL` y `EVENT_CREATE_KEY` (la clave para publicar eventos; guárdala).

Variables opcionales:

| Variable | Por defecto | Para qué |
|---|---|---|
| `FRONTEND_URL` | vacío | URL de CloudFront: enlaces de los correos y CORS. |
| `EVENT_CREATE_KEY` | la actual o una aleatoria | Clave para publicar eventos. |
| `MAX_CONCURRENCY` | `5` | Lambdas a la vez. |
| `RATE_LIMIT_PER_HOUR` | `30` | POST por IP y hora. |
| `BEDROCK_MODEL_ID` | vacío (IA apagada) | Por ejemplo `eu.anthropic.claude-haiku-4-5-20251001-v1:0`, tras activar el modelo en Bedrock. |

### 2. Frontend

```bash
API_URL=https://xxxx.lambda-url.eu-west-1.on.aws ./infra/deploy-front.sh
```

Sube `frontend/` a S3, genera `js/config.js` con la URL de la API (el repositorio se queda en modo demo) y crea CloudFront. **Sin `API_URL`, la web se publica en modo demo:** datos de ejemplo en el navegador de cada visitante, sin backend, sin coste de API y sin nada de lo que abusar. Es como está publicada la demo pública.

En el primer despliegue, vuelve a lanzar el backend con la URL de CloudFront para fijar CORS y los enlaces de los correos:

```bash
SENDER_EMAIL=... FRONTEND_URL=https://xxxx.cloudfront.net ./infra/deploy.sh
```

### 3. Datos de ejemplo (opcional)

```bash
EVENT_CREATE_KEY=<clave> ./infra/seed.sh https://xxxx.lambda-url.eu-west-1.on.aws
```

Crea 5 eventos de distintos clubs con código de organizador `demo` y 14 inscripciones.

### Borrarlo todo

```bash
aws lambda delete-function --function-name sea-avisos-api
aws dynamodb delete-table --table-name sea-avisos
aws iam delete-role-policy --role-name sea-avisos-lambda-role --policy-name sea-avisos-lambda-policy
aws iam delete-role --role-name sea-avisos-lambda-role
aws logs delete-log-group --log-group-name /aws/lambda/sea-avisos-api
aws s3 rb "s3://sea-avisos-front-$(aws sts get-caller-identity --query Account --output text)" --force
```

La distribución de CloudFront se desactiva y se borra desde la consola (*CloudFront → Disable → Delete*).

### Problemas típicos

- **Error de CORS:** `FRONTEND_URL` no coincide con el dominio desde el que abres la web; vuelve a lanzar `deploy.sh`.
- **`429`:** has superado el límite por IP; espera una hora o sube `RATE_LIMIT_PER_HOUR`.
- **No llega el correo:** en el *sandbox* el destinatario también tiene que estar verificado; mira también el spam.
- **`403` en la web justo después de desplegar:** CloudFront tarda unos minutos en propagar la cabecera secreta.
- **`500`:** revisa los logs de `/aws/lambda/sea-avisos-api` en CloudWatch.

---

## API

Respuestas en JSON; los errores son `{"error": "texto"}` con `400`, `401`, `403`, `404`, `413` o `429`.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /events` | — | `{"events": [evento + signupCount]}` por fecha |
| `POST /events` | `{title, club, university, date, location, description, whatsappGroupUrl, adminCode, createKey}` | `{"event": evento}` |
| `GET /events/{id}` | — | `{"event", "signupCount", "byUniversity", "announcements"}` |
| `POST /events/{id}/signups` | `{name, email, university}` | `{"ok", "whatsappGroupUrl", "emailSent"}` |
| `GET /events/{id}/signups?code=…` | — | `{"signups": [...]}` (solo organizador) |
| `POST /events/{id}/announcements` | `{adminCode, type, message}` | `{"ok", "sentTo", "whatsappText"}` |
| `POST /events/{id}/remind` | `{adminCode}` | igual que `announcements` |
| `POST /verify/start` | `{email, university}` | `{"ok", "emailSent", "devCode"?}` |
| `POST /verify/confirm` | `{email, code}` | `{"verified": true}` |
| `POST /ai/draft` | `{eventId, note, adminCode}` | `{"email": {subject, body}, "whatsapp"}` (`501` si la IA está apagada) |

Universidades: `uc3m`, `upm`, `icade`, `ucjc`, `ucm`, `uem`, `cunef`.

---

## Estructura

```text
backend/src/
  app.py        Router de la Lambda, validación y límites (con pruebas locales en __main__)
  db.py         Acceso a DynamoDB
  notify.py     Correos HTML, adjunto .ics y texto para WhatsApp
  ai.py         Redacción con Bedrock (opcional)
frontend/
  index.html    Tablón de eventos
  event.html    Detalle e inscripción
  admin.html    Panel de organizador
  perfil.html   Perfil y verificación del correo universitario
  js/           api.js, mock.js, session.js, public.js, admin.js…
  css/
infra/
  deploy.sh        DynamoDB, IAM, Lambda, Function URL, límites de coste
  deploy-front.sh  S3 + CloudFront
  seed.sh          Datos de ejemplo
  policy.json      Política IAM de la Lambda
docs/demo.md       Guion de la demo del hackathon
PLAN.md            Plan y contrato con el que se construyó en el hackathon
```

## Siguientes pasos

- **Login real con Amazon Cognito** en lugar del código por evento y la clave de organizador.
- **API de WhatsApp Business** para enviar los avisos sin reenvío manual.
- **Recordatorios automáticos** con EventBridge Scheduler 24 h y 1 h antes.
- **Suscripción iCal** por club o universidad y resumen semanal por correo.
- **AWS WAF** delante de CloudFront si el tráfico crece.

## Licencia

[MIT](LICENSE)
