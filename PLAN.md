# Plan de ejecución: SEA Avisos (módulo 6, comunicación entre clubs)

> **Idea:** no sustituimos WhatsApp, lo organizamos. SEA sabe quién está inscrito a qué evento de cualquier club y avisa solo a quien le importa, por correo (SES) y por WhatsApp (enlace al grupo del evento y mensajes listos para reenviar).

**Entrega:** repo + demo, desde la plataforma del hackathon, **antes de las 20:01** (nuestro límite: **19:55**).
**Región AWS:** `eu-west-1` (Irlanda). **Requisitos obligatorios:** MFA en la cuenta root y un presupuesto (budget).

---

## 0. Reglas para ir rápido

1. **Cada persona y cada agente es dueño de sus archivos** (ver tabla de la sección 4). Nadie toca archivos de otro. Así no hay conflictos de git.
2. **El contrato (sección 3) no se cambia.** Si hace falta un cambio, se avisa en voz alta y lo edita una sola persona.
3. **El front trabaja contra un mock** desde el minuto 1 (`MOCK = true` en `frontend/js/config.js`). Cuando el backend esté desplegado, se cambia a `false` y se pone la URL.
4. **Commits pequeños y frecuentes:** `git pull --rebase && git push` cada 10–15 minutos.
5. **Sin frameworks ni build:** HTML + JS vanilla + CSS en el front, Python 3.12 sin dependencias (boto3 viene incluido en Lambda) en el back.
6. **Lo opcional (⭐) solo se empieza si lo obligatorio ya funciona desplegado.**

---

## 1. Calendario (hora de Madrid)

| Hora | Fase | Ordenador A (backend + AWS) | Ordenador B (frontend + demo) |
|---|---|---|---|
| 18:45–18:55 | **0. Preparación** | MFA root, budget, instalar AWS CLI, credenciales, verificar correos en SES | Crear el esqueleto del repo (sección 5), push. Lanzar agentes B1–B3 |
| 18:55–19:30 | **1. Construir** | Lanzar agentes A1–A3 en paralelo. A los 25 min, primer despliegue | Agentes B1–B4 contra el mock |
| 19:30–19:40 | **2. Integrar** | Desplegar la versión final, pasar la URL de la API a B | `MOCK = false`, probar el flujo completo, subir el front a S3 |
| 19:40–19:48 | **3. Datos y ensayo** | Cargar eventos de ejemplo (`seed.sh`) | Ensayar el guion de demo dos veces con móvil real |
| 19:48–19:55 | **4. Entrega** | Revisar README y push final | Entregar repo + URL de demo en la plataforma |

Si a las **19:30** el backend no está desplegado: la demo se hace con el front en modo mock y se enseña el código y la consola de AWS. **Siempre se entrega algo.**

---

## 2. Arquitectura

```
Móvil / navegador
   │
   ▼
S3 (web estática)  frontend/  ── fetch ──►  Lambda Function URL (sin API Gateway)
                                              │  backend/src/app.py (router)
                                              ├─► DynamoDB  tabla "sea-avisos"
                                              ├─► SES        correos (confirmación, avisos, recordatorio, .ics)
                                              └─► Bedrock ⭐ redactar aviso en versión correo + WhatsApp
WhatsApp: sin API. Enlace al grupo del evento + botones https://wa.me/?text=...
```

- **Lambda Function URL** con `AuthType NONE` y CORS `*`: evita configurar API Gateway.
- **Una sola Lambda** (`sea-avisos-api`, Python 3.12) con un router por método y ruta.
- **SES en sandbox:** solo envía a direcciones verificadas. Verificad vuestros correos y los de quien vaya a probar la demo.
- **Sin login:** el panel de organizador se protege con un `adminCode` por evento (se elige al crear el evento). Suficiente para la demo; lo contamos como "siguiente paso: Cognito / módulo 3".

---

## 3. Contrato (no cambiar)

### 3.1 Universidades (ids fijos)

| id | Nombre | Color |
|---|---|---|
| `uc3m` | Universidad Carlos III | `#1F3A93` |
| `upm` | Universidad Politécnica de Madrid | `#0072CE` |
| `icade` | Comillas ICADE | `#8C1D40` |
| `ucjc` | Universidad Camilo José Cela | `#E35205` |
| `ucm` | Universidad Complutense | `#B4182D` |
| `uem` | Universidad Europea | `#00A19A` |
| `cunef` | CUNEF | `#111827` |

### 3.2 Modelo de datos (DynamoDB, tabla `sea-avisos`, claves `PK` y `SK`, ambas string)

| Elemento | PK | SK | Campos |
|---|---|---|---|
| Evento | `EVENT#<id>` | `META` | `id, title, club, university, date (ISO), location, description, whatsappGroupUrl, adminCode, createdAt` |
| Inscripción | `EVENT#<id>` | `SIGNUP#<email>` | `name, email, university, channels (["email","whatsapp"]), createdAt` |
| Aviso | `EVENT#<id>` | `ANN#<timestamp ISO>` | `type ("info"\|"change"\|"reminder"), message, sentTo (número), createdAt` |

Listar eventos: `Scan` con filtro `SK = "META"` (hay pocos datos, vale).

### 3.3 API (todas las respuestas en JSON; errores como `{"error": "texto"}` con 400/403/404)

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /events` | — | `{"events": [Evento público + "signupCount": n]}` ordenados por fecha |
| `POST /events` | `{title, club, university, date, location, description, whatsappGroupUrl, adminCode}` | `{"event": Evento público}` |
| `GET /events/{id}` | — | `{"event": Evento público, "signupCount": n, "byUniversity": {"uc3m": 3, ...}, "announcements": [Aviso]}` |
| `POST /events/{id}/signups` | `{name, email, university, channels}` | `{"ok": true, "whatsappGroupUrl": "...", "emailSent": true\|false}` |
| `GET /events/{id}/signups?code=<adminCode>` | — | `{"signups": [Inscripción]}` (403 si el código no coincide) |
| `POST /events/{id}/announcements` | `{adminCode, type, message}` | `{"ok": true, "sentTo": n, "whatsappText": "texto listo para wa.me"}` |
| `POST /events/{id}/remind` | `{adminCode}` | igual que announcements con `type = "reminder"` |
| ⭐ `POST /ai/draft` | `{eventId, note}` | `{"email": {"subject": "...", "body": "..."}, "whatsapp": "..."}` |

"Evento público" = el evento **sin** `adminCode`.

### 3.4 Interfaz entre archivos del backend (para que los agentes trabajen en paralelo)

```python
# backend/src/db.py        (dueño: A2)
def list_events() -> list[dict]
def get_event(event_id: str) -> dict | None          # incluye adminCode
def put_event(event: dict) -> dict
def list_signups(event_id: str) -> list[dict]
def put_signup(event_id: str, signup: dict) -> None
def list_announcements(event_id: str) -> list[dict]
def put_announcement(event_id: str, ann: dict) -> None

# backend/src/notify.py    (dueño: A3)
def send_signup_confirmation(event: dict, signup: dict) -> bool        # correo + adjunto .ics
def send_announcement(event: dict, signups: list[dict], ann_type: str, message: str) -> int  # devuelve nº de correos enviados
def whatsapp_text(event: dict, ann_type: str, message: str) -> str     # texto con emojis para wa.me

# backend/src/ai.py ⭐     (dueño: A4)
def draft(event: dict, note: str) -> dict   # {"email": {"subject","body"}, "whatsapp": str}
```

Variables de entorno de la Lambda: `TABLE_NAME=sea-avisos`, `SENDER_EMAIL=<correo verificado>`, `FRONTEND_URL=<url del S3>`, `BEDROCK_MODEL_ID` ⭐.

### 3.5 Front

- `frontend/js/config.js`: `export const API_URL = "..."; export const MOCK = true;`
- `frontend/js/api.js` exporta funciones con los mismos nombres que las rutas: `listEvents()`, `createEvent(data)`, `getEvent(id)`, `signup(id, data)`, `listSignups(id, code)`, `announce(id, data)`, `remind(id, code)`, `aiDraft(id, note)`. Con `MOCK = true` devuelven datos falsos de `frontend/js/mock.js` con la forma exacta de la sección 3.3.
- `frontend/js/universities.js`: exporta `UNIVERSITIES` (tabla 3.1).

---

## 4. Reparto de archivos (dueños)

| Archivo / carpeta | Dueño |
|---|---|
| `PLAN.md`, `README.md`, `docs/` | B4 |
| `infra/` (`deploy.sh`, `deploy-front.sh`, `seed.sh`, `policy.json`) | A1 |
| `backend/src/app.py`, `backend/src/db.py` | A2 |
| `backend/src/notify.py` | A3 |
| `backend/src/ai.py` ⭐ | A4 |
| `frontend/index.html`, `frontend/event.html`, `frontend/js/public.js` | B1 |
| `frontend/admin.html`, `frontend/js/admin.js` | B2 |
| `frontend/js/api.js`, `frontend/js/mock.js`, `frontend/js/config.js`, `frontend/js/universities.js`, `frontend/css/styles.css` | B3 |

---

## 5. Fase 0: preparación (18:45–18:55)

**Ordenador A (persona):**
1. Consola AWS → activar **MFA en root** y crear un **budget** (p. ej. 10 $ con alerta). Son requisitos de la entrega.
2. Instalar AWS CLI v2 (Linux):
   ```bash
   curl -s "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip && unzip -q /tmp/awscliv2.zip -d /tmp && sudo /tmp/aws/install
   ```
   Credenciales: `aws login` (usa la sesión de la consola) o un usuario IAM con claves en `aws configure`. Región `eu-west-1`.
   **Alternativa sin instalar nada:** AWS CloudShell en la consola ya trae la CLI; se clona el repo allí y se ejecutan los scripts.
3. SES (`eu-west-1`) → *Identities* → verificar el correo remitente y los correos de prueba (cada uno debe hacer clic en el enlace que llega).
4. ⭐ Bedrock → *Model access* → activar un modelo Claude (si tarda, se salta).

**Ordenador B (persona):**
1. Crear el esqueleto y subirlo para que todos partan de lo mismo:
   ```bash
   mkdir -p backend/src infra frontend/js frontend/css docs
   touch backend/src/{app,db,notify,ai}.py infra/{deploy,deploy-front,seed}.sh \
         frontend/{index,event,admin}.html frontend/js/{config,api,mock,universities,public,admin}.js \
         frontend/css/styles.css README.md
   git add -A && git commit -m "Esqueleto del proyecto" && git push -u origin main
   ```
2. El ordenador A hace `git pull`.

---

## 6. Fase 1: subtareas para agentes (copiar y pegar cada brief en Claude Code o Kiro)

Cada brief empieza igual: **"Lee PLAN.md, sobre todo las secciones 3 (contrato) y 4 (dueños). Solo puedes crear o editar los archivos que se te asignan. Haz commit y push al terminar (`git pull --rebase` antes)."**

### Ordenador A: backend y AWS

**A1 · Infraestructura y despliegue (~25 min)**
> Escribe scripts bash idempotentes con AWS CLI v2 para `eu-west-1`:
> - `infra/deploy.sh`: crea si no existen la tabla DynamoDB `sea-avisos` (PK/SK string, `PAY_PER_REQUEST`), el rol IAM `sea-avisos-lambda-role` (permisos en `infra/policy.json`: DynamoDB sobre la tabla, `ses:SendEmail`, `ses:SendRawEmail`, `bedrock:InvokeModel`, logs), empaqueta `backend/src/` en zip, crea o actualiza la Lambda `sea-avisos-api` (python3.12, handler `app.handler`, timeout 30 s, variables de entorno de la sección 3.4 leídas de variables del shell), crea la Function URL con `AuthType NONE` y CORS (`AllowOrigins *`, métodos GET y POST, cabecera content-type), añade el permiso `lambda:InvokeFunctionUrl` público e imprime la URL al final. Ten en cuenta que el rol IAM tarda ~10 s en propagarse.
> - `infra/deploy-front.sh`: crea el bucket `sea-avisos-front-<account-id>`, desactiva Block Public Access, activa web estática y política de lectura pública, hace `aws s3 sync frontend/` e imprime la URL del sitio web.
> - `infra/seed.sh <API_URL>`: crea con `curl` 4 eventos de ejemplo de clubs distintos (UC3M, CUNEF, UPM, ICADE) con fechas de la próxima semana, `adminCode` `demo` y un `whatsappGroupUrl` de ejemplo, más unas 10 inscripciones repartidas entre universidades.

**A2 · API y base de datos (~25 min)**
> Implementa `backend/src/db.py` (funciones de la sección 3.4 con boto3, tabla en `TABLE_NAME`) y `backend/src/app.py`: `handler(event, context)` para el formato de payload 2.0 de Lambda Function URL (`requestContext.http.method`, `rawPath`, `body` posiblemente en base64), router para todas las rutas de la sección 3.3, validación mínima (email con `@`, universidad en la lista de ids, `channels` ⊆ `["email","whatsapp"]`), ids con `uuid4().hex[:8]`, nunca devolver `adminCode`, comprobar `adminCode` donde toca (403). Convierte `Decimal` a número al serializar. Importa `notify` y `ai` con las firmas de la sección 3.4; si `ai` falla o no está, `/ai/draft` devuelve 501. Las respuestas incluyen `Content-Type: application/json`. Añade un bloque `if __name__ == "__main__"` con una prueba local mínima que no llame a AWS.

**A3 · Notificaciones (~25 min)**
> Implementa `backend/src/notify.py` (firmas de la sección 3.4) con boto3 SES v1 (`ses`, `eu-west-1`) y remitente `SENDER_EMAIL`:
> - `send_signup_confirmation`: correo HTML bonito ("Estás dentro: <evento>") con fecha, lugar, club organizador, botón "Únete al grupo de WhatsApp del evento" (si hay `whatsappGroupUrl`) y adjunto `.ics` del evento (usa `send_raw_email` con MIME multipart). Solo si `"email"` está en `channels`. Atrapa excepciones (sandbox de SES) y devuelve `False`.
> - `send_announcement`: un correo por inscrito con canal email; asunto según tipo (`change` → "⚠️ Cambio en <evento>", `reminder` → "⏰ Mañana: <evento>", `info` → "📣 <evento>"); devuelve cuántos se enviaron.
> - `whatsapp_text`: texto corto con emojis, fecha, lugar y el `FRONTEND_URL/event.html?id=<id>`.
> Incluye una función `_html_layout(title, body_html)` con estilo simple y la marca SEA (naranja `#FF9900`, tinta `#161D26`).

**A4 ⭐ · IA con Bedrock (~15 min, solo si A1–A3 van bien)**
> Implementa `backend/src/ai.py` con `draft(event, note)`: llama a Bedrock Runtime `converse` con el modelo de `BEDROCK_MODEL_ID` en `eu-west-1`, pidiendo JSON con `email.subject`, `email.body` (tono formal, español) y `whatsapp` (corto, con emojis). Parsea el JSON de la respuesta con tolerancia (busca el primer `{` y el último `}`).

### Ordenador B: frontend y demo

**B3 · Base del front: API, mock y estilos (~15 min, lanzar primero)**
> Implementa `frontend/js/config.js`, `frontend/js/universities.js`, `frontend/js/mock.js` y `frontend/js/api.js` como en la sección 3.5 (módulos ES, `fetch` con JSON; el mock guarda los cambios en memoria y simula 300 ms de latencia). El mock trae 4 eventos de clubs de UC3M, CUNEF, UPM e ICADE con inscripciones de varias universidades. Escribe `frontend/css/styles.css`: estilo limpio y móvil primero, inspirado en la web del hackathon (fuente "Noto Sans Mono" para titulares y "Noto Sans" para texto, naranja `#FF9900`, tinta `#161D26`, fondo blanco con rejilla suave), tarjetas, botones, chips por universidad usando una variable CSS `--uni`, botón verde de WhatsApp `#25D366`, toasts.

**B1 · Páginas públicas (~25 min)**
> Implementa `frontend/index.html` (feed de eventos de todos los clubs: tarjeta con chip de la universidad, fecha, lugar, número de inscritos y barra apilada de inscritos por universidad; filtro por universidad) y `frontend/event.html` (`?id=`: detalle del evento, barra de inscritos por universidad, avisos publicados en orden cronológico, formulario de inscripción con nombre, email, universidad y canales email/WhatsApp). Tras inscribirse muestra una pantalla de éxito con confeti en CSS, "Te hemos enviado la confirmación a tu correo" y un botón grande "Únete al grupo de WhatsApp del evento". Lógica en `frontend/js/public.js`; usa solo `api.js`, `universities.js` y `styles.css`. Refresca el detalle cada 5 s para que los contadores se muevan en directo durante la demo.

**B2 · Panel de organizador (~25 min)**
> Implementa `frontend/admin.html` y `frontend/js/admin.js`: (1) formulario "Crear evento" (incluye enlace al grupo de WhatsApp y `adminCode`); (2) "Gestionar evento": elegir evento + código → lista de inscritos y gráfico de barras por universidad (CSS, sin librerías); (3) "Enviar aviso": tipo (info / cambio / recordatorio) y mensaje → llama a `announce`, muestra "Enviado a N personas por correo" y un botón **"Reenviar al grupo de WhatsApp"** que abre `https://wa.me/?text=<encodeURIComponent(whatsappText)>`; botón "Enviar recordatorio ahora" (`remind`). ⭐ Botón "✨ Redactar con IA" que llama a `aiDraft` con una nota corta y rellena el mensaje; si devuelve error, se oculta.

**B4 · README, guion de demo y pitch (~20 min)**
> Escribe `README.md`: problema (siete clubs, eventos abiertos a todas las universidades, avisos perdidos en grupos de WhatsApp), solución ("no sustituimos WhatsApp, lo organizamos"), diagrama de arquitectura en texto (sección 2), servicios AWS usados y por qué, cómo desplegar (`infra/deploy.sh`, `deploy-front.sh`, `seed.sh`), siguientes pasos (API oficial de WhatsApp Business, login con Cognito enlazado al módulo 3, calendario del módulo 4, recordatorios automáticos con EventBridge Scheduler, resumen semanal). Escribe `docs/demo.md` con el guion de 2 minutos de la sección 8 y una lista de comprobación previa.

---

## 7. Fase 2: integración (19:30–19:40)

1. **A:** `TABLE_NAME=sea-avisos SENDER_EMAIL=... FRONTEND_URL=... ./infra/deploy.sh` → copiar la URL de la API al chat del equipo.
2. **B:** en `config.js`, `API_URL = "<url>"` y `MOCK = false`; probar en local (`python3 -m http.server -d frontend 8000`).
3. Probar el flujo: crear evento → inscribirse → llega el correo con `.ics` → enviar aviso de cambio → llega el correo → el botón de WhatsApp abre el texto.
4. **A:** `./infra/deploy-front.sh` y volver a desplegar la Lambda con el `FRONTEND_URL` real.
5. **A:** `./infra/seed.sh <API_URL>`.

**Fallos típicos:** CORS (revisar la configuración de la Function URL), correo no llega (dirección no verificada en SES o en spam), `AccessDenied` (falta un permiso en `policy.json`), 502 (mirar CloudWatch Logs de la Lambda).

---

## 8. Guion de demo (2 minutos)

1. **El problema (20 s):** "Siete clubs, siete grupos de WhatsApp. Si CUNEF hace un evento abierto, ¿cómo se entera alguien de la UPM? Y si cambia el aula, ¿a quién avisas?"
2. **Feed (15 s):** eventos de todos los clubs en un sitio, con los inscritos por universidad.
3. **Inscripción en directo (30 s):** un compañero se inscribe desde su móvil al evento de CUNEF siendo de la UPM → le llega el correo con el `.ics` → pulsa "Únete al grupo de WhatsApp del evento". En la pantalla, el contador y la barra de la UPM suben solos.
4. **Aviso de cambio (30 s):** desde el panel, "Cambio de aula" (⭐ redactado con IA) → llega al momento al móvil → "Reenviar al grupo de WhatsApp" en un clic.
5. **Cierre (15 s):** "No sustituimos WhatsApp, lo organizamos. Serverless en AWS: Lambda, DynamoDB, SES y S3, con un coste de céntimos al mes."

---

## 9. Lista de entrega (19:55)

- [ ] MFA en root y budget activados
- [ ] Repo con README actualizado y push final
- [ ] URL de la web funcionando y abierta en el portátil de la demo
- [ ] Correos de prueba verificados en SES y móvil a mano
- [ ] Entrega hecha en la plataforma (repo + demo)

---

## 10. Ampliación: usuario con sesión simulada y verificación (19:20)

Decisiones: selector de perfiles demo (sin contraseña), verificación del correo universitario con código real por SES (si falla el envío o estamos en mock, el código se muestra en pantalla), avisos **siempre por correo** (se quita la casilla de canales), WhatsApp solo como grupo del evento visible **tras inscribirse**, teléfono guardado como "listo para WhatsApp Business API".

### 10.1 Backend (nuevas rutas)

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /verify/start` | `{email, university}` | `{"ok": true, "emailSent": true\|false, "devCode": "123456"}` (`devCode` solo si `emailSent` es false) |
| `POST /verify/confirm` | `{email, code}` | `{"verified": true}` o 400 `{"error": "Código incorrecto o caducado"}` |

DynamoDB: `PK = USER#<email>`, `SK = VERIFY`, campos `code, expiresAt (epoch s, +10 min), attempts`. Al confirmar: `SK = PROFILE` con `email, university, verifiedAt`.
`POST /events/{id}/signups`: `channels` deja de ser obligatorio; el servidor guarda siempre `["email"]`.
`notify.py`: nueva `send_verification_code(email: str, code: str, university: str) -> bool`.

### 10.2 Front: `frontend/js/session.js`

```js
export const DEMO_PROFILES   // [{id, name, university, role: "student"|"organizer", club?, uniEmail, phone}]
export function getUser()    // usuario actual o null: {id, name, university, role, club, uniEmail, uniEmailVerified, phone, signedUpEvents: [eventId]}
export function login(id)    // carga el perfil (con los cambios guardados) y lo marca como actual
export function logout()
export function updateUser(patch)   // guarda en localStorage y avisa a los oyentes
export function onUserChange(cb)    // cb(user) cada vez que cambia
export const UNI_DOMAINS     // {uc3m: ["alumnos.uc3m.es","uc3m.es"], upm: ["alumnos.upm.es","upm.es"], icade: ["alu.comillas.edu","comillas.edu"], ucjc: ["ucjc.edu"], ucm: ["ucm.es"], uem: ["universidadeuropea.es"], cunef: ["cunef.edu"]}
export function isUniEmail(email, university) // true si el dominio encaja
```
Al importarse, `session.js` pinta en la barra superior (`.nav-links`) un enlace "Mi perfil" y el avatar / "Entrar como…" con un desplegable de perfiles. Perfiles demo: Lucía Martín (UPM), Javier Ortega (CUNEF), Marta Ruiz (ICADE), y Clara Vidal (organizadora, CUNEF Entrepreneurship Club).
`api.js` añade `verifyStart(email, university)` y `verifyConfirm(email, code)`.

### 10.3 Dueños

| Archivos | Dueño |
|---|---|
| `backend/src/app.py`, `db.py`, `notify.py` | Agente 1 |
| `frontend/js/session.js`, `frontend/perfil.html`, `frontend/js/perfil.js`, `frontend/js/api.js`, `frontend/js/mock.js`, `frontend/css/styles.css`, y solo la etiqueta `<script>` de `session.js` en `index.html` y `admin.html` | Agente 2 |
| `frontend/event.html`, `frontend/js/public.js`, `frontend/js/admin.js`, `frontend/css/event-extra.css` (nuevo) | Agente 3 |
