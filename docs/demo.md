# Guion de demo y pitch — SEA Avisos (2 minutos)

Objetivo: demostrar en **2 minutos exactos** un flujo real de extremo a extremo (web en portátil + correo con `.ics` + WhatsApp en móvil real) dejando clara la propuesta de valor y la arquitectura serverless en AWS.

---

## 1. Guion cronometrado (2:00 min)

### 1. El problema (0:00 – 0:20 · 20 s)
- **En pantalla:** portada de SEA Avisos (`index.html`) cargada con los eventos de los 7 clubs.
- **Qué decir:**
  > *"En la SEA tenemos siete clubs universitarios y siete grupos de WhatsApp distintos. Si el club de CUNEF organiza un evento abierto a toda la red, ¿cómo se entera un estudiante de la UPM? Y lo peor: si dos horas antes cambia el aula, ¿a quién avisas sin que el mensaje se pierda entre cientos de chats?"*

### 2. El feed interuniversitario (0:20 – 0:35 · 15 s)
- **En pantalla:** hacer scroll suave por las tarjetas de eventos, señalar los chips de color por universidad y hacer clic en un filtro de universidad (y volver a "Todas"). Abrir el evento de **CUNEF** (`event.html?id=...`).
- **Qué decir:**
  > *"Con SEA Avisos juntamos todos los eventos de los siete clubs en un solo sitio. Cada tarjeta muestra al instante cuántos inscritos hay y de qué universidad vienen. Vamos a entrar en este evento abierto de CUNEF."*

### 3. Inscripción en directo (0:35 – 1:05 · 30 s)
- **Acción en móvil (compañero):**
  1. Abre el enlace del evento de CUNEF en el móvil.
  2. Rellena su nombre, su **correo verificado en SES**, elige universidad **UPM** y deja marcados los canales **Email** y **WhatsApp**.
  3. Pulsa **Inscribirme**.
  4. En la pantalla de éxito (con confeti), enseña el botón verde **"Únete al grupo de WhatsApp del evento"** y abre su app de correo para enseñar el email de confirmación con el **adjunto `.ics`**.
- **En pantalla (portátil):** dejar abierto `event.html` del evento de CUNEF. En ≤ 5 segundos el refresco automático sube el contador total y la barra de la **UPM** en directo.
- **Qué decir:**
  > *"Ahora mismo mi compañero, que es de la UPM, se apunta desde su móvil a este evento de CUNEF. En cuanto se inscribe, le llega un correo vía Amazon SES con el archivo `.ics` listo para guardar en su calendario y un botón directo para unirse al grupo de WhatsApp del evento. Y si miráis la pantalla, el contador y la barra de la UPM acaban de subir solos en tiempo real."*

### 4. Aviso de cambio en directo (1:05 – 1:35 · 30 s)
- **En pantalla (portátil):** cambiar a la pestaña del panel de organizador (`admin.html`), que ya tiene seleccionado el evento de CUNEF con el código `demo`.
  1. Seleccionar tipo **Cambio** (`change`).
  2. *(Si Bedrock está activo ⭐)* Escribir una nota corta (`"cambiamos al aula 204 por aforo"`) y pulsar **"✨ Redactar con IA"** para generar el mensaje. *(Si no está activo, pegar o escribir directamente: `"Cambiamos el evento al Aula 204 por aforo. ¡Os esperamos!"`)*
  3. Pulsar **Enviar aviso**. Mostrar la confirmación *"Enviado a N personas por correo"*.
  4. Pulsar **"Reenviar al grupo de WhatsApp"** para enseñar cómo abre `wa.me` con el texto y emojis ya listos.
- **Acción en móvil (compañero):** mostrar la notificación del correo `"⚠️ Cambio en ..."` recién llegada al móvil.
- **Qué decir:**
  > *"Ahora imaginad que cambia el aula a última hora. Desde el panel de organizador elegimos el evento, lanzamos un aviso de cambio —que incluso podemos redactar automáticamente con Amazon Bedrock— y en un clic: primero, les llega el correo al instante solo a los inscritos, como acaba de sonar en su móvil; y segundo, el organizador tiene un botón listo para reenviar el mismo aviso al grupo de WhatsApp."*

### 5. Cierre (1:35 – 1:50 · 15 s + 10 s margen)
- **En pantalla:** volver a `index.html` o mostrar el esquema de arquitectura del `README.md`.
- **Qué decir:**
  > *"No sustituimos WhatsApp: lo organizamos. Todo corre 100 % serverless en AWS —S3, Lambda Function URL, DynamoDB y SES en Irlanda— sin frameworks ni servidores que mantener y con un coste de céntimos al mes. Muchas gracias."*

---

## 2. Lista de comprobación previa a la demo (5 minutos antes)

### Portátil de la demo
- [ ] **Pestaña 1:** `index.html` (URL pública de S3) cargada y verificada con los 4 eventos de `seed.sh`.
- [ ] **Pestaña 2:** `admin.html` abierta, evento de **CUNEF** seleccionado y `adminCode` **`demo`** introducido y probado (lista de inscritos visible).
- [ ] **Pestaña 3 (opcional):** Consola de AWS (Lambda / DynamoDB / SES) o `README.md` por si el jurado pregunta por la arquitectura.
- [ ] Zoom del navegador al 110–125 % para que se lea bien en el proyector.
- [ ] Notificaciones del sistema en modo "No molestar".

### Móvil del compañero
- [ ] URL directa del evento de CUNEF abierta en el navegador del móvil (o QR/enlace enviado por chat justo antes).
- [ ] Correo electrónico que usará en la demo **verificado en Amazon SES (`eu-west-1`)** y probado hace menos de 10 minutos (confirmar que no cae en spam).
- [ ] App de correo y WhatsApp abiertas en segundo plano para cambiar rápido.
- [ ] Datos móviles activos por si el Wi-Fi del recinto falla.

### Datos y backend
- [ ] `infra/seed.sh <API_URL>` ejecutado (eventos con fechas de la próxima semana y `adminCode` `demo`).
- [ ] Verificado que el correo de prueba **no** está ya inscrito en el evento de CUNEF (o usar un alias `+demo@` también verificado en SES si hace falta repetir).
- [ ] Comprobado si `POST /ai/draft` (Bedrock ⭐) responde bien; si no, tener el texto del aviso de cambio ya copiado en el portapapeles.

### Plan B (si falla la red o el backend en el último segundo)
1. Abrir `frontend/js/config.js` y poner `export const MOCK = true;`.
2. Ejecutar en terminal:
   ```bash
   python3 -m http.server -d frontend 8000
   ```
3. Hacer la demo sobre `http://localhost:8000` y `http://localhost:8000/admin.html` (el flujo completo funciona en memoria con los mismos 4 eventos y código `demo`), y mostrar el código de `backend/src/` + consola AWS para acreditar la arquitectura desplegada.

---

## 3. Respuestas rápidas a preguntas del jurado

**¿Cuánto cuesta mantener esto en AWS para los 7 clubs?**  
Céntimos al mes (y prácticamente \$0 en capa gratuita): S3 para archivos estáticos de unos pocos KB, DynamoDB en modo `PAY_PER_REQUEST`, Lambda facturada solo por petición (sin API Gateway) y SES a \$0,10 por cada 1.000 correos.

**¿Por qué usáis `adminCode` en vez de login con usuarios?**  
Para entregar un MVP completo y funcional en el tiempo del hackathon sin añadir fricción en la demo. El código nunca se expone en las respuestas públicas de la API y valida cada acción de organizador en backend (`403` si no coincide). El siguiente paso natural es sustituirlo por **Amazon Cognito** integrado con el Módulo 3 (gestión de usuarios y roles de club).

**¿Por qué `wa.me` en lugar de la API oficial de WhatsApp Business?**  
Integrar WhatsApp Business API requiere verificación de empresa en Meta, número dedicado y aprobación previa de plantillas, algo inviable en un hackathon y además innecesario para el MVP: los clubs ya tienen sus grupos activos. Con enlaces al grupo y `wa.me/?text=...` aportamos valor desde el día 1 a coste cero. Como evolución, se conecta la Cloud API de WhatsApp Business para envío automatizado.

**¿Qué pasa con el sandbox de Amazon SES?**  
En cuentas nuevas, SES está en sandbox y solo envía a direcciones verificadas. En producción basta con solicitar la salida del sandbox en AWS (proceso estándar) y configurar DKIM/SPF en el dominio de la SEA para enviar a cualquier estudiante.

**¿Por qué Lambda Function URL sin API Gateway y sin frameworks en el front?**  
Simplicidad y velocidad de iteración: una sola Lambda con Function URL y CORS nativo elimina una capa entera de configuración y coste; y en el frontend, HTML/CSS/JS vanilla con módulos ES carga al instante en móvil y se despliega con un simple `aws s3 sync` sin pipeline de build.

**¿Cómo escalaría si hay recordatorios automáticos o más módulos?**  
El modelo single-table en DynamoDB ya separa eventos, inscripciones y avisos por `EVENT#<id>`. Añadir **EventBridge Scheduler** para disparar `POST /events/{id}/remind` 24 h antes y conectar el calendario del Módulo 4 requiere cero cambios en el esquema actual.
