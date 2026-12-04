"""SEA Avisos: router de la API (Lambda Function URL, payload 2.0).

Rutas: ver PLAN.md, sección 3.3. Depende de db.py y notify.py (sección 3.4)
y, de forma opcional, de ai.py.
"""
import base64
import json
import re
import secrets
import sys
import time
import uuid
from datetime import datetime, timezone
from decimal import Decimal

if __name__ == "__main__":
    # Prueba local: se inyectan fakes en memoria ANTES de importar db/notify,
    # para no llamar a AWS ni depender de que esos archivos estén listos.
    import types

    _fake_db = types.ModuleType("db")
    _STORE = {"events": {}, "signups": {}, "anns": {}}

    def _list_events():
        return [dict(e) for e in _STORE["events"].values()]

    def _get_event(event_id):
        e = _STORE["events"].get(event_id)
        return dict(e) if e else None

    def _put_event(event):
        _STORE["events"][event["id"]] = dict(event)
        return event

    def _list_signups(event_id):
        return list(_STORE["signups"].get(event_id, {}).values())

    def _put_signup(event_id, signup):
        _STORE["signups"].setdefault(event_id, {})[signup["email"]] = dict(signup)

    def _list_announcements(event_id):
        return list(_STORE["anns"].get(event_id, []))

    def _put_announcement(event_id, ann):
        _STORE["anns"].setdefault(event_id, []).append(dict(ann))

    _STORE["verify"] = {}
    _STORE["profiles"] = {}

    def _put_verification(email, code, expires_at, university=""):
        _STORE["verify"][email] = {"code": code, "expiresAt": int(expires_at), "attempts": 0,
                                   "university": university}

    def _get_verification(email):
        v = _STORE["verify"].get(email)
        return dict(v) if v else None

    def _increment_verify_attempts(email):
        _STORE["verify"][email]["attempts"] += 1
        return _STORE["verify"][email]["attempts"]

    def _delete_verification(email):
        _STORE["verify"].pop(email, None)

    def _put_profile(email, university):
        p = {"email": email, "university": university, "verifiedAt": "now"}
        _STORE["profiles"][email] = p
        return p

    for _n, _f in [("list_events", _list_events), ("get_event", _get_event),
                   ("put_event", _put_event), ("list_signups", _list_signups),
                   ("put_signup", _put_signup), ("list_announcements", _list_announcements),
                   ("put_announcement", _put_announcement),
                   ("put_verification", _put_verification),
                   ("get_verification", _get_verification),
                   ("increment_verify_attempts", _increment_verify_attempts),
                   ("delete_verification", _delete_verification),
                   ("put_profile", _put_profile)]:
        setattr(_fake_db, _n, _f)

    _fake_notify = types.ModuleType("notify")
    _fake_notify.send_signup_confirmation = lambda event, signup: True
    _fake_notify.send_announcement = lambda event, signups, t, m: sum(
        1 for s in signups if s.get("email"))
    _fake_notify.send_verification_code = lambda email, code, uni: False  # fuerza devCode
    _fake_notify.whatsapp_text = lambda event, t, m: f"[{t}] {event.get('title')}: {m}"

    sys.modules["db"] = _fake_db
    sys.modules["notify"] = _fake_notify

import db  # noqa: E402
import notify  # noqa: E402

try:
    import ai  # noqa: E402
    if not hasattr(ai, "draft"):
        ai = None
except Exception:  # ImportError o fallo al cargar boto3/config
    ai = None


UNIVERSITY_IDS = {"uc3m", "upm", "icade", "ucjc", "ucm", "uem", "cunef"}
CHANNELS = {"email", "whatsapp"}
ANN_TYPES = {"info", "change", "reminder"}
VERIFY_TTL = 600  # 10 minutos
VERIFY_MAX_ATTEMPTS = 5
EVENT_FIELDS = ["id", "title", "club", "university", "date", "location",
                "description", "whatsappGroupUrl", "createdAt"]


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


# ---------- utilidades ----------

def _json_default(o):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    if isinstance(o, (set, frozenset)):
        return list(o)
    raise TypeError(f"No serializable: {type(o)}")


def _resp(status, body=None):
    r = {"statusCode": status, "headers": {"Content-Type": "application/json"}}
    if body is not None:
        r["body"] = json.dumps(body, default=_json_default, ensure_ascii=False)
    else:
        r["body"] = ""
    return r


def _now():
    return datetime.now(timezone.utc).isoformat()


def _public(event):
    return {k: v for k, v in event.items() if k not in ("adminCode", "PK", "SK")}


def _clean(item):
    return {k: v for k, v in item.items() if k not in ("PK", "SK")}


def _body(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded") and raw:
        raw = base64.b64decode(raw).decode("utf-8")
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        raise HttpError(400, "JSON no válido")
    if not isinstance(data, dict):
        raise HttpError(400, "El cuerpo debe ser un objeto JSON")
    return data


def _query(event):
    q = event.get("queryStringParameters")
    if q:
        return q
    raw = event.get("rawQueryString") or ""
    if not raw:
        return {}
    from urllib.parse import parse_qs
    return {k: v[0] for k, v in parse_qs(raw).items()}


def _str(data, key):
    v = data.get(key)
    return v.strip() if isinstance(v, str) else ""


def _get_event_or_404(event_id):
    ev = db.get_event(event_id)
    if not ev:
        raise HttpError(404, "Evento no encontrado")
    return ev


def _check_code(ev, code):
    if not code or str(code) != str(ev.get("adminCode", "")):
        raise HttpError(403, "Código de organizador incorrecto")


# ---------- handlers ----------

def list_events(req):
    events = []
    for ev in db.list_events():
        pub = _public(ev)
        pub["signupCount"] = len(db.list_signups(ev["id"]))
        events.append(pub)
    events.sort(key=lambda e: str(e.get("date", "")))
    return 200, {"events": events}


def create_event(req):
    data = req["body"]
    for f in ("title", "club", "university", "date", "adminCode"):
        if not _str(data, f):
            raise HttpError(400, f"Falta el campo '{f}'")
    if data["university"].strip() not in UNIVERSITY_IDS:
        raise HttpError(400, "Universidad no válida")
    ev = {
        "id": uuid.uuid4().hex[:8],
        "title": _str(data, "title"),
        "club": _str(data, "club"),
        "university": _str(data, "university"),
        "date": _str(data, "date"),
        "location": _str(data, "location"),
        "description": _str(data, "description"),
        "whatsappGroupUrl": _str(data, "whatsappGroupUrl"),
        "adminCode": _str(data, "adminCode"),
        "createdAt": _now(),
    }
    db.put_event(ev)
    return 200, {"event": _public(ev)}


def get_event(req, event_id):
    ev = _get_event_or_404(event_id)
    signups = db.list_signups(event_id)
    by_uni = {}
    for s in signups:
        u = s.get("university")
        if u:
            by_uni[u] = by_uni.get(u, 0) + 1
    anns = sorted((_clean(a) for a in db.list_announcements(event_id)),
                  key=lambda a: str(a.get("createdAt", "")))
    return 200, {"event": _public(ev), "signupCount": len(signups),
                 "byUniversity": by_uni, "announcements": anns}


def create_signup(req, event_id):
    ev = _get_event_or_404(event_id)
    data = req["body"]
    name = _str(data, "name")
    email = _str(data, "email").lower()
    uni = _str(data, "university")
    if not name:
        raise HttpError(400, "Falta el nombre")
    if "@" not in email:
        raise HttpError(400, "Email no válido")
    if uni not in UNIVERSITY_IDS:
        raise HttpError(400, "Universidad no válida")
    # PLAN 10: los avisos van siempre por correo; "channels" se ignora si llega.
    signup = {"name": name, "email": email, "university": uni,
              "channels": ["email"], "createdAt": _now()}
    db.put_signup(event_id, signup)
    try:
        email_sent = bool(notify.send_signup_confirmation(ev, signup))
    except Exception as e:  # sandbox de SES, etc.
        print(f"[notify] error confirmación: {e!r}")
        email_sent = False
    return 200, {"ok": True, "whatsappGroupUrl": ev.get("whatsappGroupUrl", ""),
                 "emailSent": email_sent}


def list_signups(req, event_id):
    ev = _get_event_or_404(event_id)
    _check_code(ev, req["query"].get("code"))
    signups = sorted((_clean(s) for s in db.list_signups(event_id)),
                     key=lambda s: str(s.get("createdAt", "")))
    return 200, {"signups": signups}


def _announce(ev, ann_type, message):
    signups = db.list_signups(ev["id"])
    try:
        sent_to = int(notify.send_announcement(ev, signups, ann_type, message) or 0)
    except Exception as e:
        print(f"[notify] error aviso: {e!r}")
        sent_to = 0
    db.put_announcement(ev["id"], {"type": ann_type, "message": message,
                                   "sentTo": sent_to, "createdAt": _now()})
    try:
        wa = notify.whatsapp_text(ev, ann_type, message)
    except Exception as e:
        print(f"[notify] error whatsapp_text: {e!r}")
        wa = f"{ev.get('title', '')}: {message}"
    return 200, {"ok": True, "sentTo": sent_to, "whatsappText": wa}


def create_announcement(req, event_id):
    ev = _get_event_or_404(event_id)
    data = req["body"]
    _check_code(ev, data.get("adminCode"))
    ann_type = _str(data, "type")
    message = _str(data, "message")
    if ann_type not in ANN_TYPES:
        raise HttpError(400, "Tipo de aviso no válido (info, change, reminder)")
    if not message:
        raise HttpError(400, "El mensaje está vacío")
    return _announce(ev, ann_type, message)


def remind(req, event_id):
    ev = _get_event_or_404(event_id)
    _check_code(ev, req["body"].get("adminCode"))
    date = ev.get("date") or "la fecha indicada"
    try:
        date = notify._format_date(date)
    except Exception:
        pass
    place = ev.get("location") or "el lugar indicado"
    message = f"¡Te esperamos! Recuerda: {date} en {place}."
    return _announce(ev, "reminder", message)


def verify_start(req):
    data = req["body"]
    email = _str(data, "email").lower()
    uni = _str(data, "university")
    if "@" not in email:
        raise HttpError(400, "Email no válido")
    if uni not in UNIVERSITY_IDS:
        raise HttpError(400, "Universidad no válida")
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.put_verification(email, code, int(time.time()) + VERIFY_TTL, uni)
    try:
        sent = bool(notify.send_verification_code(email, code, uni))
    except Exception as e:
        print(f"[notify] error código: {e!r}")
        sent = False
    body = {"ok": True, "emailSent": sent}
    if not sent:
        body["devCode"] = code
    return 200, body


def verify_confirm(req):
    data = req["body"]
    email = _str(data, "email").lower()
    code = _str(data, "code") or str(data.get("code") or "").strip()
    bad = HttpError(400, "Código incorrecto o caducado")
    if "@" not in email or not code:
        raise bad
    v = db.get_verification(email)
    if not v or int(v.get("expiresAt", 0)) < time.time():
        raise bad
    if int(v.get("attempts", 0)) >= VERIFY_MAX_ATTEMPTS:
        raise bad
    if not secrets.compare_digest(str(v.get("code", "")), code):
        db.increment_verify_attempts(email)
        raise bad
    uni = _str(data, "university")
    db.put_profile(email, uni if uni in UNIVERSITY_IDS else (v.get("university") or ""))
    db.delete_verification(email)
    return 200, {"verified": True}


def ai_draft(req):
    if ai is None:
        raise HttpError(501, "IA no disponible")
    data = req["body"]
    ev = db.get_event(_str(data, "eventId"))
    if not ev:
        raise HttpError(404, "Evento no encontrado")
    try:
        result = ai.draft(_public(ev), _str(data, "note"))
    except Exception as e:
        print(f"[ai] error: {e!r}")
        raise HttpError(501, "IA no disponible")
    return 200, result


ROUTES = [
    ("GET", re.compile(r"^/events$"), list_events),
    ("POST", re.compile(r"^/events$"), create_event),
    ("GET", re.compile(r"^/events/([^/]+)$"), get_event),
    ("POST", re.compile(r"^/events/([^/]+)/signups$"), create_signup),
    ("GET", re.compile(r"^/events/([^/]+)/signups$"), list_signups),
    ("POST", re.compile(r"^/events/([^/]+)/announcements$"), create_announcement),
    ("POST", re.compile(r"^/events/([^/]+)/remind$"), remind),
    ("POST", re.compile(r"^/ai/draft$"), ai_draft),
    ("POST", re.compile(r"^/verify/start$"), verify_start),
    ("POST", re.compile(r"^/verify/confirm$"), verify_confirm),
]


def handler(event, context):
    try:
        http = (event.get("requestContext") or {}).get("http") or {}
        method = (http.get("method") or event.get("httpMethod") or "GET").upper()
        path = event.get("rawPath") or http.get("path") or event.get("path") or "/"
        if len(path) > 1:
            path = path.rstrip("/")
        if method == "OPTIONS":
            return _resp(204)
        for m, rx, fn in ROUTES:
            match = rx.match(path)
            if match and m == method:
                req = {"body": _body(event) if method == "POST" else {},
                       "query": _query(event)}
                status, body = fn(req, *match.groups())
                return _resp(status, body)
        return _resp(404, {"error": "Ruta no encontrada"})
    except HttpError as e:
        return _resp(e.status, {"error": e.message})
    except Exception as e:
        import traceback
        print(f"[error] {e!r}")
        traceback.print_exc()
        return _resp(500, {"error": "Error interno"})


if __name__ == "__main__":
    def call(method, path, body=None, query=""):
        ev = {"requestContext": {"http": {"method": method}}, "rawPath": path,
              "rawQueryString": query, "isBase64Encoded": False,
              "body": json.dumps(body) if body is not None else None}
        r = handler(ev, None)
        print(f"{method} {path}{'?' + query if query else ''} -> {r['statusCode']}")
        return r["statusCode"], (json.loads(r["body"]) if r["body"] else None)

    ok = True

    def expect(got, want):
        global ok
        if got != want:
            ok = False
            print(f"   FALLO: esperado {want}, obtenido {got}")

    s, _ = call("OPTIONS", "/events"); expect(s, 204)
    s, b = call("POST", "/events", {"title": "Charla AWS", "club": "AWS Club",
                                    "university": "cunef", "date": "2026-12-11T18:00",
                                    "location": "Aula 1.02", "adminCode": "demo",
                                    "whatsappGroupUrl": "https://chat.whatsapp.com/x"})
    expect(s, 200); expect("adminCode" in b["event"], False)
    eid = b["event"]["id"]
    s, _ = call("POST", "/events", {"title": "x", "club": "y", "university": "harvard",
                                    "date": "2026", "adminCode": "z"}); expect(s, 400)
    s, b = call("POST", f"/events/{eid}/signups", {"name": "Ana", "email": "ana@upm.es",
                                                   "university": "upm",
                                                   "channels": ["email", "whatsapp"]})
    expect(s, 200); expect(b["emailSent"], True)
    s, _ = call("POST", f"/events/{eid}/signups", {"name": "B", "email": "nope",
                                                   "university": "upm"}); expect(s, 400)
    s, b = call("GET", f"/events/{eid}"); expect(s, 200)
    expect(b["signupCount"], 1); expect(b["byUniversity"], {"upm": 1})
    s, b = call("GET", "/events"); expect(s, 200); expect(b["events"][0]["signupCount"], 1)
    s, _ = call("GET", f"/events/{eid}/signups", query="code=mal"); expect(s, 403)
    s, b = call("GET", f"/events/{eid}/signups", query="code=demo"); expect(len(b["signups"]), 1)
    s, _ = call("POST", f"/events/{eid}/announcements",
                {"adminCode": "mal", "type": "change", "message": "Aula 2.01"}); expect(s, 403)
    s, b = call("POST", f"/events/{eid}/announcements",
                {"adminCode": "demo", "type": "change", "message": "Aula 2.01"})
    expect(s, 200); expect(b["sentTo"], 1)
    s, b = call("POST", f"/events/{eid}/remind", {"adminCode": "demo"}); expect(s, 200)
    s, b = call("GET", f"/events/{eid}"); expect(len(b["announcements"]), 2)
    s, _ = call("GET", "/events/noexiste"); expect(s, 404)
    s, _ = call("POST", "/ai/draft", {"eventId": eid, "note": "cambio"})
    print(f"   /ai/draft -> {s} (501 si ai.py no está listo)")
    s, _ = call("GET", "/nada"); expect(s, 404)
    # signup sin channels y con channels antiguos -> siempre ["email"]
    s, _ = call("POST", f"/events/{eid}/signups", {"name": "C", "email": "C@UC3M.ES",
                                                   "university": "uc3m"}); expect(s, 200)
    s, _ = call("POST", f"/events/{eid}/signups", {"name": "D", "email": "d@ucm.es",
                                                   "university": "ucm",
                                                   "channels": ["whatsapp"]}); expect(s, 200)
    s, b = call("GET", f"/events/{eid}/signups", query="code=demo")
    expect(sorted(x["email"] for x in b["signups"]), ["ana@upm.es", "c@uc3m.es", "d@ucm.es"])
    expect({tuple(x["channels"]) for x in b["signups"]}, {("email",)})
    # verificación
    s, _ = call("POST", "/verify/start", {"email": "x", "university": "upm"}); expect(s, 400)
    s, _ = call("POST", "/verify/start", {"email": "a@b.es", "university": "mit"}); expect(s, 400)
    s, b = call("POST", "/verify/start", {"email": "Lucia@Alumnos.UPM.es", "university": "upm"})
    expect(s, 200); expect(b["emailSent"], False); expect(len(b.get("devCode", "")), 6)
    code = b["devCode"]
    wrong = "000000" if code != "000000" else "111111"
    s, b = call("POST", "/verify/confirm", {"email": "lucia@alumnos.upm.es", "code": wrong})
    expect(s, 400); expect(b["error"], "Código incorrecto o caducado")
    s, b = call("POST", "/verify/confirm", {"email": "LUCIA@alumnos.upm.es", "code": code})
    expect(s, 200); expect(b, {"verified": True})
    s, _ = call("POST", "/verify/confirm", {"email": "lucia@alumnos.upm.es", "code": code})
    expect(s, 400)  # ya consumido
    s, b = call("POST", "/verify/start", {"email": "m@ucm.es", "university": "ucm"})
    code = b["devCode"]
    for _ in range(5):
        call("POST", "/verify/confirm", {"email": "m@ucm.es", "code": wrong})
    s, _ = call("POST", "/verify/confirm", {"email": "m@ucm.es", "code": code})
    expect(s, 400)  # bloqueado tras 5 intentos
    print("OK" if ok else "HAY FALLOS")
    sys.exit(0 if ok else 1)
