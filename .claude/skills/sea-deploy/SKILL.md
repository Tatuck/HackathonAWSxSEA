---
name: sea-deploy
description: Despliega SEA Avisos en AWS (Lambda + DynamoDB + SES + S3) con los scripts de infra/, conecta el front con la API y carga datos de ejemplo. Usar cuando pidan desplegar, integrar, subir la web, "pasar a real" o arreglar un fallo de despliegue.
---

# Desplegar e integrar

Requisitos: AWS CLI v2 con credenciales en `eu-west-1` (`aws sts get-caller-identity` debe responder). Si no hay CLI, usar AWS CloudShell.

1. **Backend:**
   ```bash
   export TABLE_NAME=sea-avisos SENDER_EMAIL=<correo verificado en SES> FRONTEND_URL=<url del S3 o vacío>
   ./infra/deploy.sh
   ```
   Apunta la URL de la Function URL que imprime.
2. **Prueba rápida:** `curl -s <API_URL>/events` debe devolver `{"events": [...]}`.
3. **Front:** en `frontend/js/config.js` pon `API_URL = "<url sin barra final>"` y `MOCK = false`. Después `./infra/deploy-front.sh` y apunta la URL del sitio.
4. **Redespliega la Lambda** con el `FRONTEND_URL` real (paso 1 otra vez).
5. **Datos de demo:** `./infra/seed.sh <API_URL>`.
6. Flujo completo: crear evento → inscribirse con un correo verificado → llega la confirmación con `.ics` → enviar aviso de cambio → llega el correo → el botón de WhatsApp abre el texto.

## Fallos típicos
- **CORS:** revisa la configuración CORS de la Function URL (`AllowOrigins *`, métodos GET/POST, cabecera `content-type`).
- **502 o 500:** `aws logs tail /aws/lambda/sea-avisos-api --since 10m`.
- **No llega el correo:** la dirección no está verificada en SES (sandbox) o está en spam.
- **AccessDenied:** falta un permiso en `infra/policy.json`; añádelo y vuelve a desplegar.
- **Rol IAM recién creado falla al crear la Lambda:** espera 10 s y repite.

Plan B si a las 19:30 no funciona: demo con `MOCK = true` y enseñar código y consola de AWS.
