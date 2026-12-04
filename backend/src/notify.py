"""Notificaciones de SEA Avisos: correos con Amazon SES (v1) y texto para WhatsApp.

Importar este módulo no llama a AWS: el cliente de SES se crea la primera vez
que hace falta.
"""

import html
import os
import uuid
from datetime import datetime, timedelta, timezone
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.header import Header
from email.utils import formataddr, formatdate, make_msgid

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

REGION = "eu-west-1"
TZ_NAME = "Europe/Madrid"

INK = "#161D26"
ORANGE = "#FF9900"
WHATSAPP_GREEN = "#25D366"

UNIVERSITY_NAMES = {
    "uc3m": "Universidad Carlos III",
    "upm": "Universidad Politécnica de Madrid",
    "icade": "Comillas ICADE",
    "ucjc": "Universidad Camilo José Cela",
    "ucm": "Universidad Complutense",
    "uem": "Universidad Europea",
    "cunef": "CUNEF",
}

_DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
_MONTHS = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
    "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

_ses_client = None


# ---------------------------------------------------------------------------
# Helpers compartidos (también los usa send_announcement / whatsapp_text)
# ---------------------------------------------------------------------------

def _client():
    """Cliente de SES perezoso y cacheado."""
    global _ses_client
    if _ses_client is None:
        import boto3

        _ses_client = boto3.client("ses", region_name=REGION)
    return _ses_client


def _sender() -> str:
    return os.environ.get("SENDER_EMAIL", "")


def _frontend_url() -> str:
    return os.environ.get("FRONTEND_URL", "").rstrip("/")


def _event_link(event) -> str:
    return f"{_frontend_url()}/event.html?id={event['id']}"


def _madrid_tz():
    if ZoneInfo is None:
        return None
    try:
        return ZoneInfo(TZ_NAME)
    except Exception:
        return None


def _parse_iso(iso: str):
    """datetime a partir de ISO (acepta 'Z'). Lanza ValueError si no se puede."""
    s = str(iso).strip()
    if s.endswith("Z") or s.endswith("z"):
        s = s[:-1] + "+00:00"
    return datetime.fromisoformat(s)


def _format_date(iso: str) -> str:
    """'jueves 11 de diciembre, 18:00'. Si falla, devuelve iso tal cual."""
    try:
        dt = _parse_iso(iso)
        if dt.tzinfo is not None:
            tz = _madrid_tz()
            if tz is not None:
                dt = dt.astimezone(tz)
        return f"{_DAYS[dt.weekday()]} {dt.day} de {_MONTHS[dt.month - 1]}, {dt:%H:%M}"
    except Exception:
        return iso if isinstance(iso, str) else str(iso)


def _esc(value) -> str:
    return html.escape(str(value or ""))


def _html_layout(title: str, body_html: str) -> str:
    """Plantilla HTML de correo con estilos inline y la marca SEA."""
    return f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{_esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#F2F3F5;font-family:Helvetica,Arial,sans-serif;color:{INK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F3F5;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
      <tr><td style="background:{INK};padding:20px 28px;border-radius:12px 12px 0 0;">
        <span style="font-size:22px;font-weight:800;color:{ORANGE};letter-spacing:1px;">SEA</span>
        <span style="font-size:16px;color:#FFFFFF;margin-left:6px;">Avisos</span>
      </td></tr>
      <tr><td style="background:#FFFFFF;padding:28px;border-radius:0 0 12px 12px;font-size:15px;line-height:1.55;">
        <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;color:{INK};">{_esc(title)}</h1>
        {body_html}
      </td></tr>
      <tr><td align="center" style="padding:16px;font-size:12px;color:#6B7280;">
        SEA Avisos &middot; Hackathon AWS x SEA
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>"""


def _button(url: str, label: str, color: str = ORANGE) -> str:
    """Botón HTML inline (compatible con clientes de correo)."""
    text_color = "#FFFFFF" if color.upper() != ORANGE else INK
    return (
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;">'
        f'<tr><td style="background:{color};border-radius:8px;">'
        f'<a href="{_esc(url)}" target="_blank" '
        f'style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:700;'
        f'color:{text_color};text-decoration:none;border-radius:8px;">{_esc(label)}</a>'
        "</td></tr></table>"
    )


# ---------------------------------------------------------------------------
# Calendario (.ics)
# ---------------------------------------------------------------------------

_VTIMEZONE_MADRID = [
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Madrid",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
]


def _ics_escape(value) -> str:
    s = str(value or "")
    s = s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    s = s.replace("\r\n", "\\n").replace("\r", "\\n").replace("\n", "\\n")
    return s


def _ics_fold(line: str) -> str:
    """Pliega líneas a 75 octetos (RFC 5545) sin partir caracteres UTF-8."""
    out, current, size = [], "", 0
    for ch in line:
        n = len(ch.encode("utf-8"))
        limit = 75 if not out else 74  # las continuaciones llevan un espacio delante
        if size + n > limit:
            out.append(current)
            current, size = "", 0
        current += ch
        size += n
    out.append(current)
    return "\r\n ".join(out)


def _ics(event) -> str:
    """VCALENDAR con un VEVENT de 2 horas para el evento."""
    now = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    try:
        start = _parse_iso(event.get("date", ""))
    except Exception:
        start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    end = start + timedelta(hours=2)

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SEA Avisos//Hackathon AWS x SEA//ES",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    if start.tzinfo is None:
        lines += _VTIMEZONE_MADRID
        dtstart = f"DTSTART;TZID={TZ_NAME}:{start:%Y%m%dT%H%M%S}"
        dtend = f"DTEND;TZID={TZ_NAME}:{end:%Y%m%dT%H%M%S}"
    else:
        s_utc, e_utc = start.astimezone(timezone.utc), end.astimezone(timezone.utc)
        dtstart = f"DTSTART:{s_utc:%Y%m%dT%H%M%SZ}"
        dtend = f"DTEND:{e_utc:%Y%m%dT%H%M%SZ}"

    link = _event_link(event) if event.get("id") else ""
    description = (event.get("description") or "").strip()
    if link:
        description = (description + "\n\n" if description else "") + f"Más info: {link}"
    organizer = event.get("club") or ""

    lines += [
        "BEGIN:VEVENT",
        f"UID:{event.get('id') or uuid.uuid4().hex}@sea-avisos",
        f"DTSTAMP:{now}",
        dtstart,
        dtend,
        f"SUMMARY:{_ics_escape(event.get('title', 'Evento SEA'))}",
        f"LOCATION:{_ics_escape(event.get('location', ''))}",
        f"DESCRIPTION:{_ics_escape(description)}",
    ]
    if organizer:
        lines.append(f"X-SEA-CLUB:{_ics_escape(organizer)}")
    if link:
        lines.append(f"URL:{link}")
    lines += ["STATUS:CONFIRMED", "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR"]
    return "\r\n".join(_ics_fold(l) for l in lines) + "\r\n"


# ---------------------------------------------------------------------------
# Confirmación de inscripción
# ---------------------------------------------------------------------------

def _confirmation_bodies(event: dict, signup: dict):
    """Devuelve (asunto, texto plano, html) del correo de confirmación."""
    title = event.get("title", "tu evento")
    name = (signup.get("name") or "").strip()
    first = name.split()[0] if name else ""
    when = _format_date(event.get("date", ""))
    where = event.get("location") or "Por confirmar"
    club = event.get("club") or ""
    uni = UNIVERSITY_NAMES.get(event.get("university", ""), event.get("university", ""))
    organizer = f"{club} ({uni})" if club and uni else (club or uni)
    description = (event.get("description") or "").strip()
    wa = (event.get("whatsappGroupUrl") or "").strip()
    link = _event_link(event)

    subject = f"Estás dentro: {title}"

    rows = [("📅 Cuándo", when), ("📍 Dónde", where)]
    if organizer:
        rows.append(("🎓 Organiza", organizer))
    rows_html = "".join(
        f'<tr><td style="padding:6px 12px 6px 0;color:#6B7280;white-space:nowrap;vertical-align:top;">{_esc(k)}</td>'
        f'<td style="padding:6px 0;font-weight:600;">{_esc(v)}</td></tr>'
        for k, v in rows
    )
    desc_html = ""
    if description:
        desc_html = (
            f'<p style="margin:16px 0;white-space:pre-line;">{_esc(description)}</p>'
        )
    wa_html = _button(wa, "Únete al grupo de WhatsApp del evento", WHATSAPP_GREEN) if wa else ""

    body_html = f"""
<p style="margin:0 0 12px 0;">Hola{' ' + _esc(first) if first else ''} 👋</p>
<p style="margin:0 0 16px 0;">Tu plaza en <strong>{_esc(title)}</strong> está confirmada. Te esperamos.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"
  style="width:100%;background:#FFF7EB;border-left:4px solid {ORANGE};border-radius:8px;padding:12px 16px;">
  <tr><td style="padding:12px 16px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0">{rows_html}</table></td></tr>
</table>
{desc_html}
{wa_html}
<p style="margin:16px 0 0 0;font-size:14px;">Te adjuntamos el evento para tu calendario (<em>evento.ics</em>).
Si hay cambios, te avisaremos por aquí.</p>
<p style="margin:12px 0 0 0;font-size:14px;"><a href="{_esc(link)}" style="color:{ORANGE};font-weight:700;">Ver el evento en SEA Avisos</a></p>
"""
    html_body = _html_layout(subject, body_html)

    text_lines = [
        f"Hola{' ' + first if first else ''},",
        "",
        f"Tu plaza en {title} está confirmada.",
        "",
        f"Cuándo: {when}",
        f"Dónde: {where}",
    ]
    if organizer:
        text_lines.append(f"Organiza: {organizer}")
    if description:
        text_lines += ["", description]
    if wa:
        text_lines += ["", f"Únete al grupo de WhatsApp del evento: {wa}"]
    text_lines += ["", f"Ver el evento: {link}", "", "SEA Avisos · Hackathon AWS x SEA"]
    return subject, "\n".join(text_lines), html_body


def send_signup_confirmation(event: dict, signup: dict) -> bool:
    """Correo de confirmación con adjunto .ics. True si SES lo aceptó."""
    try:
        if "email" not in (signup.get("channels") or []):
            return False
        to = (signup.get("email") or "").strip()
        sender = _sender()
        if not to or not sender:
            return False

        subject, text_body, html_body = _confirmation_bodies(event, signup)

        msg = MIMEMultipart("mixed")
        msg["Subject"] = Header(subject, "utf-8")
        msg["From"] = formataddr((str(Header("SEA Avisos", "utf-8")), sender))
        msg["To"] = to
        msg["Date"] = formatdate(localtime=False)
        msg["Message-ID"] = make_msgid(domain="sea-avisos")

        alt = MIMEMultipart("alternative")
        alt.attach(MIMEText(text_body, "plain", "utf-8"))
        alt.attach(MIMEText(html_body, "html", "utf-8"))
        msg.attach(alt)

        ics = MIMEApplication(_ics(event).encode("utf-8"), _subtype="octet-stream")
        ics.replace_header("Content-Type", 'text/calendar; charset="utf-8"; method=PUBLISH; name="evento.ics"')
        ics.add_header("Content-Disposition", "attachment", filename="evento.ics")
        msg.attach(ics)

        _client().send_raw_email(
            Source=sender,
            Destinations=[to],
            RawMessage={"Data": msg.as_string()},
        )
        return True
    except Exception as exc:  # sandbox de SES, correo sin verificar, etc.
        print(f"[notify] send_signup_confirmation falló: {exc!r}")
        return False

# ---------------------------------------------------------------------------
# Parte B: avisos a inscritos y texto para WhatsApp
# ---------------------------------------------------------------------------
import html as _html_mod


def _announcement_subject(event: dict, ann_type: str) -> str:
    title = event.get("title", "Evento")
    if ann_type == "change":
        return f"⚠️ Cambio en {title}"
    if ann_type == "reminder":
        return f"⏰ Mañana: {title}"
    return f"📣 {title}"


def _announcement_bodies(event: dict, signup: dict, ann_type: str, message: str) -> tuple:
    esc = _html_mod.escape
    title = event.get("title", "Evento")
    name = signup.get("name") or ""
    date_txt = _format_date(event.get("date", "")) if event.get("date") else ""
    location = event.get("location", "")
    club = event.get("club", "")
    link = _event_link(event)
    wa = event.get("whatsappGroupUrl") or ""
    subject = _announcement_subject(event, ann_type)

    msg_html = esc(message or "").replace("\r\n", "\n").replace("\n", "<br>")
    parts = [
        f"<p>Hola {esc(name)},</p>" if name else "<p>Hola,</p>",
        f"<p>{msg_html}</p>",
        "<p>",
        f"📅 <strong>Fecha:</strong> {esc(date_txt)}<br>" if date_txt else "",
        f"📍 <strong>Lugar:</strong> {esc(location)}<br>" if location else "",
        f"🏛️ <strong>Organiza:</strong> {esc(club)}" if club else "",
        "</p>",
    ]
    if link:
        parts.append(_button(link, "Ver el evento"))
    if wa:
        parts.append(_button(wa, "Abrir el grupo de WhatsApp", "#25D366"))
    body_html = _html_layout(subject, "".join(parts))

    lines = [f"Hola {name}," if name else "Hola,", "", message or "", ""]
    if date_txt:
        lines.append(f"Fecha: {date_txt}")
    if location:
        lines.append(f"Lugar: {location}")
    if club:
        lines.append(f"Organiza: {club}")
    if link:
        lines += ["", f"Ver el evento: {link}"]
    if wa:
        lines.append(f"Grupo de WhatsApp: {wa}")
    body_text = "\n".join(lines)
    return subject, body_html, body_text


def send_announcement(event: dict, signups: list, ann_type: str, message: str) -> int:
    sender = _sender()
    if not sender:
        return 0
    try:
        client = _client()
    except Exception as exc:  # noqa: BLE001
        print(f"[notify] no se pudo crear el cliente SES: {exc}")
        return 0
    sent = 0
    for signup in signups or []:
        email = (signup or {}).get("email")
        # Los avisos van siempre por correo (PLAN 10): se ignora "channels".
        if not email:
            continue
        try:
            subject, body_html, body_text = _announcement_bodies(event, signup, ann_type, message)
            client.send_email(
                Source=sender,
                Destination={"ToAddresses": [email]},
                Message={
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {
                        "Html": {"Data": body_html, "Charset": "UTF-8"},
                        "Text": {"Data": body_text, "Charset": "UTF-8"},
                    },
                },
            )
            sent += 1
        except Exception as exc:  # noqa: BLE001  (sandbox SES, email no verificado...)
            print(f"[notify] fallo enviando aviso a {email}: {exc}")
    return sent


def send_verification_code(email: str, code: str, university: str) -> bool:
    """Envía el código de verificación del correo universitario. False si falla."""
    sender = _sender()
    if not sender or not email:
        return False
    try:
        uni = UNIVERSITY_NAMES.get(university, university or "tu universidad")
        subject = f"Tu código de verificación SEA: {code}"
        body_html = (
            f'<p style="margin:0 0 12px 0;">Usa este código para verificar tu correo de '
            f'<strong>{_esc(uni)}</strong> en SEA Avisos:</p>'
            f'<p style="margin:20px 0;text-align:center;">'
            f'<span style="display:inline-block;font-size:36px;font-weight:800;letter-spacing:8px;'
            f'color:{INK};background:#FFF4E0;border:2px solid {ORANGE};border-radius:10px;'
            f'padding:14px 24px;font-family:Menlo,Consolas,monospace;">{_esc(code)}</span></p>'
            f'<p style="margin:0 0 8px 0;">El código caduca en <strong>10 minutos</strong>.</p>'
            f'<p style="margin:0;color:#6B7280;font-size:13px;">Si no lo has pedido tú, ignora este correo.</p>'
        )
        body_text = (
            f"Tu código de verificación SEA ({uni}): {code}\n\n"
            "Caduca en 10 minutos. Si no lo has pedido tú, ignora este correo."
        )
        _client().send_email(
            Source=sender,
            Destination={"ToAddresses": [email]},
            Message={
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {
                    "Html": {"Data": _html_layout("Verifica tu correo universitario", body_html),
                             "Charset": "UTF-8"},
                    "Text": {"Data": body_text, "Charset": "UTF-8"},
                },
            },
        )
        return True
    except Exception as exc:  # noqa: BLE001  (sandbox SES, email no verificado...)
        print(f"[notify] fallo enviando código a {email}: {exc}")
        return False


def whatsapp_text(event: dict, ann_type: str, message: str) -> str:
    title = event.get("title", "Evento")
    if ann_type == "change":
        head = f"⚠️ *Cambio en {title}*"
    elif ann_type == "reminder":
        head = f"⏰ *Recordatorio: {title}*"
    else:
        head = f"📣 *{title}*"
    lines = [head]
    if message:
        lines += ["", message.strip(), ""]
    if event.get("date"):
        lines.append(f"📅 {_format_date(event['date'])}")
    if event.get("location"):
        lines.append(f"📍 {event['location']}")
    if event.get("club"):
        lines.append(f"🏛️ {event['club']}")
    if _frontend_url():
        lines += ["", f"👉 {_event_link(event)}"]
    return "\n".join(lines).strip()


# --- prueba local (el orquestador moverá este bloque al final tras unir send_announcement/whatsapp_text) ---
if __name__ == "__main__":
    os.environ.setdefault("FRONTEND_URL", "http://sea-avisos-front.example.com/")
    _demo_event = {
        "id": "ab12cd34",
        "title": "Taller de AWS, Lambda y DynamoDB; de cero a demo",
        "club": "Club de Programación",
        "university": "uc3m",
        "date": "2026-12-11T18:00",
        "location": "Aula 2.1.05, Campus de Leganés",
        "description": "Trae portátil.\nMontaremos una API serverless en 1 hora, con pizza al final.",
        "whatsappGroupUrl": "https://chat.whatsapp.com/EjemploGrupo123",
    }
    _demo_signup = {"name": "Lucía Martín", "email": "lucia@example.com", "university": "upm", "channels": ["email", "whatsapp"]}
    print(_format_date(_demo_event["date"]), "|", _format_date("2026-12-11T17:00:00Z"), "|", _format_date("no-es-fecha"))
    print(_ics(_demo_event))
    _subject, _text, _html = _confirmation_bodies(_demo_event, _demo_signup)
    _out = "/tmp/claude-1000/s/237140688245/scratchpad/confirm.html"
    os.makedirs(os.path.dirname(_out), exist_ok=True)
    with open(_out, "w", encoding="utf-8") as _f:
        _f.write(_html)
    print(_subject)
    print(f"HTML escrito en {_out}")
    # Sin SENDER_EMAIL no se llama a AWS:
    os.environ.pop("SENDER_EMAIL", None)
    print("send_signup_confirmation sin SENDER_EMAIL ->", send_signup_confirmation(_demo_event, _demo_signup))
