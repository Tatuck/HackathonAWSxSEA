"""Redacción de avisos con Amazon Bedrock (subtarea A4 ⭐).

draft(event, note) -> {"email": {"subject", "body"}, "whatsapp": str}
"""
import json
import os

REGION = "eu-west-1"
PUBLIC_FIELDS = ("title", "club", "university", "date", "location", "description")

SYSTEM_PROMPT = (
    "Eres el asistente de comunicación de SEA, una asociación que agrupa clubs "
    "universitarios de Madrid. A partir de los datos de un evento y de una nota "
    "del organizador, redacta un aviso para los inscritos en dos versiones:\n"
    "1. Un correo electrónico formal en español, con asunto claro y cuerpo bien "
    "estructurado (saludo, información clave del evento, despedida en nombre del club).\n"
    "2. Un mensaje de WhatsApp corto en español, cercano, con algunos emojis y las "
    "palabras clave en *negrita* (formato de WhatsApp con asteriscos).\n"
    "No inventes datos que no aparezcan en el evento o en la nota.\n"
    "Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni bloques "
    "de código, con esta forma exacta:\n"
    '{"email": {"subject": "...", "body": "..."}, "whatsapp": "..."}'
)

_client = None


def _get_client():
    global _client
    if _client is None:
        import boto3

        _client = boto3.client("bedrock-runtime", region_name=REGION)
    return _client


def _build_user_message(event: dict, note: str) -> str:
    data = {k: event.get(k, "") for k in PUBLIC_FIELDS}  # nunca adminCode
    return (
        "Datos del evento:\n"
        + json.dumps(data, ensure_ascii=False, indent=2)
        + "\n\nNota del organizador:\n"
        + (note or "(sin nota, redacta un aviso informativo general)")
    )


def _fallback_whatsapp(event: dict, note: str) -> str:
    lines = [f"📢 *{event.get('title', 'Aviso')}*"]
    if event.get("date"):
        lines.append(f"📅 {event['date']}")
    if event.get("location"):
        lines.append(f"📍 {event['location']}")
    if note:
        lines.append(note)
    return "\n".join(lines)


def parse_response(text: str, event: dict, note: str = "") -> dict:
    """Extrae el JSON del texto del modelo y lo normaliza. ValueError si no se puede."""
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("La respuesta del modelo no contiene JSON")
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise ValueError(f"JSON inválido en la respuesta del modelo: {exc}") from exc
    if not isinstance(data, dict):
        raise ValueError("La respuesta del modelo no es un objeto JSON")

    email = data.get("email")
    if not isinstance(email, dict):
        email = {}
    subject = email.get("subject") or data.get("subject") or event.get("title", "Aviso")
    body = email.get("body") or data.get("body") or note or ""
    whatsapp = data.get("whatsapp") or _fallback_whatsapp(event, note)
    if not body and not data.get("whatsapp"):
        raise ValueError("La respuesta del modelo no contiene contenido útil")
    return {
        "email": {"subject": str(subject), "body": str(body)},
        "whatsapp": str(whatsapp),
    }


def draft(event: dict, note: str) -> dict:
    model_id = os.environ.get("BEDROCK_MODEL_ID", "").strip()
    if not model_id:
        raise RuntimeError("BEDROCK_MODEL_ID no configurado")
    resp = _get_client().converse(
        modelId=model_id,
        system=[{"text": SYSTEM_PROMPT}],
        messages=[{"role": "user", "content": [{"text": _build_user_message(event, note)}]}],
        inferenceConfig={"maxTokens": 800, "temperature": 0.4},
    )
    content = resp.get("output", {}).get("message", {}).get("content", [])
    text = "".join(part.get("text", "") for part in content if isinstance(part, dict))
    return parse_response(text, event, note)


if __name__ == "__main__":
    ev = {
        "title": "Taller de AWS",
        "club": "Club de Tecnología",
        "university": "uc3m",
        "date": "2026-12-10T18:00",
        "location": "Aula 2.1.A",
        "description": "Introducción a Lambda",
        "adminCode": "secreto",
    }
    msg = _build_user_message(ev, "Cambio de aula")
    assert "secreto" not in msg and "adminCode" not in msg

    fake = (
        'Aquí tienes:\n```json\n{"email": {"subject": "Cambio de aula", '
        '"body": "Estimados asistentes: ..."}, "whatsapp": "📢 *Cambio de aula*"}\n```'
    )
    out = parse_response(fake, ev, "Cambio de aula")
    assert out["email"]["subject"] == "Cambio de aula"
    assert out["whatsapp"].startswith("📢")

    partial = parse_response('{"email": {"body": "Hola"}}', ev, "nota")
    assert partial["email"]["subject"] == "Taller de AWS"
    assert "*Taller de AWS*" in partial["whatsapp"]

    for bad in ("sin json", "{roto}"):
        try:
            parse_response(bad, ev)
        except ValueError:
            pass
        else:
            raise AssertionError(f"debería fallar: {bad}")

    os.environ.pop("BEDROCK_MODEL_ID", None)
    try:
        draft(ev, "x")
    except RuntimeError as e:
        assert "BEDROCK_MODEL_ID" in str(e)
    print("ai.py OK:", json.dumps(out, ensure_ascii=False))
