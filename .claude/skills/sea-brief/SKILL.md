---
name: sea-brief
description: Ejecuta una de las subtareas (A1, A2, A3, A4, B1, B2, B3, B4) del PLAN.md del proyecto SEA Avisos respetando el contrato y el reparto de archivos. Usar cuando alguien diga "haz el brief A2", "/sea-brief B1" o pida trabajar en una parte del plan.
---

# Ejecutar un brief del plan

Argumento: el id del brief (A1–A4 o B1–B4). Si no lo dan, pregúntalo.

1. Lee `PLAN.md` entero, sobre todo la sección 3 (contrato), la 4 (dueños de archivos) y el brief pedido en la sección 6.
2. **Solo crea o edita los archivos que la sección 4 asigna a ese brief.** Si necesitas un cambio en otro archivo o en el contrato, no lo hagas: dilo en tu respuesta final para que el equipo lo decida.
3. Respeta el contrato al pie de la letra: rutas, nombres de campos, ids de universidades (`uc3m, upm, icade, ucjc, ucm, uem, cunef`) y firmas de funciones Python.
4. Sin frameworks ni dependencias: HTML + JS vanilla (módulos ES) en el front; Python 3.12 solo con la biblioteca estándar y boto3 en el back. Región `eu-west-1`.
5. Prueba lo que puedas en local:
   - Python: `python3 -m py_compile backend/src/*.py`.
   - Front: `python3 -m http.server -d frontend 8000` con `MOCK = true`.
6. Al terminar: `git pull --rebase && git add <tus archivos> && git commit -m "<id>: <resumen>" && git push`. Nunca `git add -A` (podrías subir archivos de otro agente a medias).
7. Respuesta final en 3 líneas: qué hiciste, cómo probarlo y qué queda pendiente o necesita a otra persona.

Prioridad: que funcione antes de que quede bonito. Lo marcado con ⭐ en el plan solo si lo obligatorio ya va.
