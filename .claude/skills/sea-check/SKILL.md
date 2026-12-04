---
name: sea-check
description: Revisa que el código de SEA Avisos cumple el contrato de PLAN.md antes de integrar o entregar (rutas, campos, firmas, ids de universidades, adminCode nunca expuesto). Usar cuando pidan revisar, comprobar, "¿está todo bien?" o antes de la entrega.
---

# Comprobar el contrato

Solo lectura salvo que te pidan arreglar algo. Compara el código con la sección 3 de `PLAN.md`:

1. **Backend (`backend/src/`):** compila (`python3 -m py_compile backend/src/*.py`); `app.py` tiene todas las rutas de 3.3; las firmas de `db.py`, `notify.py` y `ai.py` coinciden con 3.4; ninguna respuesta incluye `adminCode`; las rutas de organizador devuelven 403 con un código incorrecto; los `Decimal` se serializan.
2. **Front (`frontend/`):** `api.js` exporta las ocho funciones de 3.5 y llama a las rutas exactas; el mock devuelve la misma forma de JSON que la API real; las páginas solo usan `api.js` (nada de `fetch` suelto); los ids de universidad son los de 3.1.
3. **Infra (`infra/`):** los scripts usan `eu-west-1`, los nombres `sea-avisos` y `sea-avisos-api`, y las variables de entorno de 3.4.
4. **Entrega:** README con cómo desplegar y lista de la sección 9 del plan.

Devuelve una lista corta: ✅ lo que cumple, ❌ lo que no (archivo:línea y el arreglo en una frase), con los ❌ ordenados por si rompen la demo.
