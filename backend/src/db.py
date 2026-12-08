"""Acceso a DynamoDB para SEA Avisos (tabla única con claves PK/SK).

Ver PLAN.md, secciones 3.2 y 3.4. Los valores numéricos se devuelven como
Decimal; la conversión a JSON la hace app.py.
"""

import os
import time
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key

REGION = "eu-west-1"
_TABLE = None


def _table():
    """Crea el recurso de la tabla la primera vez que se usa (import sin AWS)."""
    global _TABLE
    if _TABLE is None:
        name = os.environ.get("TABLE_NAME", "sea-avisos")
        _TABLE = boto3.resource("dynamodb", region_name=REGION).Table(name)
    return _TABLE


def _pk(event_id: str) -> str:
    return f"EVENT#{event_id}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _strip(item: dict) -> dict:
    return {k: v for k, v in item.items() if k not in ("PK", "SK")}


def _query_prefix(event_id: str, prefix: str) -> list[dict]:
    kwargs = {
        "KeyConditionExpression": Key("PK").eq(_pk(event_id)) & Key("SK").begins_with(prefix),
        "ScanIndexForward": True,
    }
    items: list[dict] = []
    while True:
        resp = _table().query(**kwargs)
        items.extend(_strip(i) for i in resp.get("Items", []))
        last = resp.get("LastEvaluatedKey")
        if not last:
            return items
        kwargs["ExclusiveStartKey"] = last


def list_events() -> list[dict]:
    kwargs = {"FilterExpression": Attr("SK").eq("META")}
    items: list[dict] = []
    while True:
        resp = _table().scan(**kwargs)
        items.extend(_strip(i) for i in resp.get("Items", []))
        last = resp.get("LastEvaluatedKey")
        if not last:
            return items
        kwargs["ExclusiveStartKey"] = last


def get_event(event_id: str) -> dict | None:
    """Devuelve el evento completo (incluye adminCode) o None."""
    resp = _table().get_item(Key={"PK": _pk(event_id), "SK": "META"})
    item = resp.get("Item")
    return _strip(item) if item else None


def put_event(event: dict) -> dict:
    clean = _strip(event)
    _table().put_item(Item={**clean, "PK": _pk(clean["id"]), "SK": "META"})
    return clean


def list_signups(event_id: str) -> list[dict]:
    return _query_prefix(event_id, "SIGNUP#")


def put_signup(event_id: str, signup: dict) -> None:
    email = str(signup["email"]).strip().lower()
    item = {**_strip(signup), "PK": _pk(event_id), "SK": f"SIGNUP#{email}"}
    _table().put_item(Item=item)


def list_announcements(event_id: str) -> list[dict]:
    return _query_prefix(event_id, "ANN#")


def put_announcement(event_id: str, ann: dict) -> None:
    ts = ann.get("createdAt") or _now_iso()
    item = {**_strip(ann), "PK": _pk(event_id), "SK": f"ANN#{ts}"}
    _table().put_item(Item=item)


# ---------- verificación de correo (PLAN 10.1) ----------

def _user_pk(email: str) -> str:
    return f"USER#{str(email).strip().lower()}"


def put_verification(email: str, code: str, expires_at: int, university: str = "") -> None:
    _table().put_item(Item={"PK": _user_pk(email), "SK": "VERIFY", "code": str(code),
                            "expiresAt": int(expires_at), "attempts": 0,
                            "university": university})


def get_verification(email: str) -> dict | None:
    """{code, expiresAt, attempts} o None."""
    resp = _table().get_item(Key={"PK": _user_pk(email), "SK": "VERIFY"})
    item = resp.get("Item")
    return _strip(item) if item else None


def increment_verify_attempts(email: str) -> int:
    resp = _table().update_item(
        Key={"PK": _user_pk(email), "SK": "VERIFY"},
        UpdateExpression="ADD attempts :one",
        ExpressionAttributeValues={":one": 1},
        ReturnValues="UPDATED_NEW",
    )
    return int(resp.get("Attributes", {}).get("attempts", 0))


def delete_verification(email: str) -> None:
    _table().delete_item(Key={"PK": _user_pk(email), "SK": "VERIFY"})


def put_profile(email: str, university: str) -> dict:
    profile = {"email": str(email).strip().lower(), "university": university,
               "verifiedAt": _now_iso()}
    _table().put_item(Item={**profile, "PK": _user_pk(email), "SK": "PROFILE"})
    return profile


def get_profile(email: str) -> dict | None:
    resp = _table().get_item(Key={"PK": _user_pk(email), "SK": "PROFILE"})
    item = resp.get("Item")
    return _strip(item) if item else None


# ---------- límite de peticiones por IP ----------

def hit_rate(key: str, window_s: int) -> int:
    """Suma 1 al contador de `key` en la ventana actual y devuelve el total.

    expiresAt es el atributo TTL de la tabla: DynamoDB borra solo los contadores viejos.
    """
    now = int(time.time())
    start = now - now % window_s
    resp = _table().update_item(
        Key={"PK": f"RATE#{key}", "SK": str(start)},
        UpdateExpression="ADD hits :one SET expiresAt = :exp",
        ExpressionAttributeValues={":one": 1, ":exp": start + 2 * window_s},
        ReturnValues="UPDATED_NEW",
    )
    return int(resp["Attributes"]["hits"])
