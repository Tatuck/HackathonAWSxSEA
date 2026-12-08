// Panel de organizadores. Solo accesible con un perfil de rol "organizer" (session.js).
// Cada organizador ve y gestiona los eventos de su universidad y crea eventos de su club;
// la universidad anfitriona queda fijada por su perfil (p. ej. Comillas para ICAI/ICADE).
import { listEvents, createEvent, getEvent, listSignups, announce, remind, aiDraft } from "./api.js";
import { UNIVERSITY_LIST, getUniversity, getUniversityLogo } from "./universities.js";
import { DEMO_PROFILES, getUser, login, isOrganizer, onUserChange, updateUser, avatarEl, roleLabel } from "./session.js";
import { segHTML } from "./segments.js";

const ANN_TYPES = {
  info: { label: "Aviso general", badge: "badge-info", subject: (t) => `📣 ${t}` },
  change: { label: "Cambio importante", badge: "badge-change", subject: (t) => `⚠️ Cambio en ${t}` },
  reminder: { label: "Recordatorio", badge: "badge-reminder", subject: (t) => `⏰ Mañana: ${t}` },
};

const TEMPLATES = [
  { label: "Cambio de aula", type: "change", text: (ev) => `Cambiamos de sala: el evento "${ev.title}" será en [nueva aula]. Misma hora; te esperamos allí.` },
  { label: "Retraso", type: "change", text: () => `Empezamos con 15 minutos de retraso. Nueva hora de inicio: [hora]. Perdona las molestias.` },
  { label: "Qué traer", type: "info", text: () => `Para aprovechar la sesión, trae portátil cargado y tu DNI o carné universitario para acceder al edificio.` },
  { label: "Plazas libres", type: "info", text: (ev) => `Quedan plazas libres en "${ev.title}". Si conoces a alguien interesado, pásale el enlace del evento.` },
  { label: "Cancelación", type: "change", text: (ev) => `Lo sentimos: "${ev.title}" queda cancelado. Te avisaremos en cuanto tengamos nueva fecha.` },
  { label: "Gracias", type: "info", text: () => `¡Gracias por venir! Pronto compartiremos las diapositivas y las fotos del evento.` },
];

const $ = (id) => document.getElementById(id);

const state = {
  user: null,
  events: [], // eventos de mi universidad o creados por mí
  when: "upcoming",
  query: "",
  current: null, // { event, signups, byUniversity, announcements, code }
  tab: "summary",
  lastWa: "",
  pollId: null,
};

/* ---------------- utilidades ---------------- */

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const fmt = (iso, opts) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("es-ES", opts).format(d);
};
const fmtLong = (iso) => fmt(iso, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const fmtShort = (iso) => fmt(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function toast(message, variant = "default", ms = 4500) {
  const t = document.createElement("div");
  t.className = `toast${variant === "success" ? " toast-success" : ""}${variant === "error" ? " toast-error" : ""}`;
  t.setAttribute("role", variant === "error" ? "alert" : "status");
  t.textContent = message;
  $("toast-container").append(t);
  setTimeout(() => t.remove(), ms);
}

function setError(el, msg) {
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

function busy(btn, on, label) {
  if (on) {
    btn.dataset.label = btn.textContent;
    btn.textContent = label;
    btn.disabled = true;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg, "success");
  } catch {
    toast("No se pudo copiar automáticamente.", "error");
  }
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isPast = (ev) => new Date(ev.date).getTime() < Date.now() - 3 * 3600 * 1000;
const publicUrl = (id) => new URL(`event.html?id=${encodeURIComponent(id)}`, location.href).href;
const qrSrc = (url, size) =>
  `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(url)}`;

/* ---------- datos del organizador (códigos y asistencia en este navegador) ---------- */

function eventCodes() {
  return (state.user && state.user.eventCodes) || {};
}

function codeFor(eventId) {
  // Los eventos precargados de la demo usan "demo"; los creados aquí, un código propio.
  return eventCodes()[eventId] || "demo";
}

function ownsEvent(ev) {
  return ev.university === state.user.university || Boolean(eventCodes()[ev.id]);
}

const checkinKey = (id) => `sea-checkin-${id}`;
function getCheckins(id) {
  try {
    return new Set(JSON.parse(localStorage.getItem(checkinKey(id)) || "[]"));
  } catch {
    return new Set();
  }
}
function saveCheckins(id, set) {
  try {
    localStorage.setItem(checkinKey(id), JSON.stringify([...set]));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/* ---------------- acceso ---------------- */

function show(id) {
  for (const s of ["boot", "gate", "panel"]) $(s).classList.toggle("hidden", s !== id);
}

function renderGate(user) {
  show("gate");
  $("gate-reason").textContent = user
    ? `Has entrado como ${user.name} (${roleLabel(user.role, user).toLowerCase()}). Solo los organizadores de un club pueden crear eventos, ver inscritos y enviar avisos.`
    : "Entra con un perfil de organizador para crear eventos, ver inscritos y enviar avisos.";
  const box = $("gate-profiles");
  box.replaceChildren();
  for (const p of DEMO_PROFILES.filter(isOrganizer)) {
    const uni = getUniversity(p.university);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gate-profile";
    btn.append(avatarEl(p, "md"));
    const txt = document.createElement("span");
    txt.className = "gate-profile-text";
    txt.innerHTML = `<strong>${esc(p.name)}</strong><span>${esc(p.club)}</span><span class="mono">${esc(uni.name)}</span>`;
    btn.append(txt);
    btn.addEventListener("click", () => login(p.id));
    box.append(btn);
  }
}

/* ---------------- cabecera y KPIs ---------------- */

function renderHero() {
  const u = state.user;
  const uni = getUniversity(u.university);
  $("org-club").textContent = u.club || "Tu club";
  const meta = $("org-meta");
  meta.replaceChildren(avatarEl(u, "sm"));
  meta.insertAdjacentHTML(
    "beforeend",
    `<span><strong>${esc(u.name)}</strong> · ${esc(roleLabel(u.role, u))}</span>
     <span class="uni-chip" style="--uni:${esc(uni.color)}">${getUniversityLogo(uni.id, { size: 16 })}${esc(uni.name)}</span>`
  );
}

function renderKpis() {
  const upcoming = state.events.filter((e) => !isPast(e));
  const signups = state.events.reduce((n, e) => n + (Number(e.signupCount) || 0), 0);
  const unis = new Set();
  state.events.forEach((e) => Object.entries(e.byUniversity || {}).forEach(([k, v]) => v > 0 && unis.add(k)));
  const anns = state.events.reduce((n, e) => n + (Number(e.annCount) || 0), 0);
  const put = (id, v, label) => ($(id).innerHTML = segHTML(String(v), { label: `${v} ${label}` }));
  put("kpi-upcoming", upcoming.length, "eventos próximos");
  put("kpi-signups", signups, "inscritos");
  put("kpi-unis", unis.size, "universidades");
  put("kpi-anns", anns, "avisos enviados");
}

/* ---------------- lista de mis eventos ---------------- */

async function loadEvents({ select } = {}) {
  try {
    const res = await listEvents();
    const all = Array.isArray(res?.events) ? res.events : [];
    const mine = all.filter(ownsEvent);
    // byUniversity y nº de avisos no vienen en GET /events (contrato): se piden por evento.
    const details = await Promise.allSettled(mine.map((e) => getEvent(e.id)));
    details.forEach((d, i) => {
      if (d.status !== "fulfilled") return;
      mine[i].byUniversity = d.value.byUniversity || mine[i].byUniversity || {};
      mine[i].annCount = (d.value.announcements || []).length;
    });
    state.events = mine;
  } catch (err) {
    toast(err?.message || "No se pudieron cargar tus eventos.", "error");
  }
  renderKpis();
  renderList();
  if (select) openEvent(select);
}

function renderList() {
  const q = state.query.toLowerCase();
  const upcoming = state.events.filter((e) => !isPast(e)).sort((a, b) => new Date(a.date) - new Date(b.date));
  const past = state.events.filter(isPast).sort((a, b) => new Date(b.date) - new Date(a.date));
  $("count-upcoming").textContent = upcoming.length;
  $("count-past").textContent = past.length;

  const list = (state.when === "upcoming" ? upcoming : past).filter(
    (e) => !q || `${e.title} ${e.location} ${e.club}`.toLowerCase().includes(q)
  );
  const ul = $("mine-list");
  ul.innerHTML = list
    .map((e) => {
      const d = new Date(e.date);
      const active = state.current?.event.id === e.id;
      const own = e.club === state.user.club;
      return `<li>
        <button type="button" class="mine-item${active ? " is-active" : ""}" data-id="${esc(e.id)}" aria-current="${active}">
          <span class="date-tile"><span class="date-tile-day">${d.getDate()}</span><span class="date-tile-month">${esc(fmt(e.date, { month: "short" }))}</span></span>
          <span class="mine-text">
            <span class="mine-title">${esc(e.title)}</span>
            <span class="mine-meta">${esc(own ? "Tu club" : e.club)} · ${Number(e.signupCount) || 0} inscritos</span>
          </span>
        </button>
      </li>`;
    })
    .join("");

  const empty = $("mine-empty");
  if (list.length) {
    empty.classList.add("hidden");
  } else {
    empty.textContent = q
      ? "Ningún evento coincide con la búsqueda."
      : state.when === "upcoming"
        ? "No tienes eventos próximos. Crea el primero."
        : "Aún no hay eventos pasados.";
    empty.classList.remove("hidden");
  }
}

/* ---------------- espacio de trabajo ---------------- */

function showWs(id) {
  for (const s of ["ws-empty", "ws-create", "ws-event"]) $(s).classList.toggle("hidden", s !== id);
  if (id !== "ws-event") stopPoll();
}

function selectTab(tab) {
  state.tab = tab;
  for (const t of ["summary", "people", "announce", "share"]) {
    const btn = $(`tab-${t}`);
    btn.setAttribute("aria-selected", String(t === tab));
    btn.tabIndex = t === tab ? 0 : -1;
    $(`pane-${t}`).classList.toggle("hidden", t !== tab);
  }
  if (tab === "share") renderShare();
}

async function openEvent(id) {
  const ev = state.events.find((e) => e.id === id);
  if (!ev) return;
  const code = codeFor(id);
  try {
    const [s, detail] = await Promise.all([listSignups(id, code), getEvent(id)]);
    state.current = {
      event: detail.event,
      code,
      signups: Array.isArray(s?.signups) ? s.signups : [],
      byUniversity: detail.byUniversity || {},
      announcements: Array.isArray(detail.announcements) ? detail.announcements : [],
    };
  } catch (err) {
    toast(err?.status === 403 ? "No tienes el código de gestión de este evento." : err?.message || "No se pudo abrir el evento.", "error");
    return;
  }
  history.replaceState(null, "", `?id=${encodeURIComponent(id)}`);
  $("ann-result").classList.add("hidden");
  renderList();
  renderEvent();
  showWs("ws-event");
  selectTab(state.tab);
  startPoll();
}

function renderEvent() {
  const { event: ev, signups, announcements } = state.current;
  const uni = getUniversity(ev.university);
  $("ev-chip").innerHTML = `<span class="uni-chip" style="--uni:${esc(uni.color)}">${getUniversityLogo(uni.id, { size: 16 })}${esc(uni.shortName)} · ${esc(ev.club)}</span>`;
  $("ev-name").textContent = ev.title;
  $("ev-meta").innerHTML = `<span>${esc(fmtLong(ev.date))}</span><span>${esc(ev.location)}</span>`;
  $("ev-public").href = `./event.html?id=${encodeURIComponent(ev.id)}`;
  $("tab-people-count").textContent = signups.length;
  $("tab-ann-count").textContent = announcements.length;
  renderCountdown();
  renderSummary();
  renderPeople();
  renderAnnouncements();
  renderPreview();
  if (state.tab === "share") renderShare();
}

function renderCountdown() {
  const ms = new Date(state.current.event.date).getTime() - Date.now();
  const box = $("ev-countdown");
  if (ms < -3 * 3600 * 1000) {
    box.innerHTML = `<span class="seg-label">Evento terminado</span>`;
    return;
  }
  if (ms <= 0) {
    box.innerHTML = `${segHTML("00:00", { label: "En curso", className: "seg-blink" })}<span class="seg-label">En curso</span>`;
    return;
  }
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const value = days > 0 ? `${days}` : `${hours}`;
  const unit = days > 0 ? (days === 1 ? "día" : "días") : hours === 1 ? "hora" : "horas";
  box.innerHTML = `${segHTML(value, { label: `Faltan ${value} ${unit}` })}<span class="seg-label">${unit} para empezar</span>`;
}

/* ---------- Resumen ---------- */

function renderSummary() {
  const { event: ev, signups, byUniversity, announcements } = state.current;
  const total = signups.length;
  const counts = Object.keys(byUniversity).length ? byUniversity : signups.reduce((m, s) => ((m[s.university] = (m[s.university] || 0) + 1), m), {});
  const unis = Object.values(counts).filter((n) => n > 0).length;
  const external = total ? Math.round((signups.filter((s) => s.university !== ev.university).length / total) * 100) : 0;
  const checked = getCheckins(ev.id).size;
  const set = (id, v, label) => ($(id).innerHTML = segHTML(String(v), { label }));
  set("m-total", total, `${total} inscritos`);
  set("m-unis", unis, `${unis} universidades`);
  set("m-external", external, `${external} % de otras universidades`);
  set("m-checkin", checked, `${checked} asistentes registrados`);

  // Barras por universidad
  const entries = Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  $("uni-bars").innerHTML = entries
    .map(([id, n]) => {
      const u = getUniversity(id);
      return `<div class="bar-row"><span class="bar-label" title="${esc(u.name)}">${esc(u.shortName)}</span>
        <div class="bar-track" role="img" aria-label="${esc(u.name)}: ${n}"><div class="bar-fill" style="--uni:${esc(u.color)};width:${Math.max(8, Math.round((n / max) * 100))}%"></div></div>
        <span class="bar-value">${n}</span></div>`;
    })
    .join("");
  $("uni-bars-empty").classList.toggle("hidden", entries.length > 0);

  // Ritmo: inscripciones de los últimos 7 días
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push({ d, n: 0 });
  }
  signups.forEach((s) => {
    const t = new Date(s.createdAt);
    t.setHours(0, 0, 0, 0);
    const slot = days.find((x) => x.d.getTime() === t.getTime());
    if (slot) slot.n++;
  });
  const peak = Math.max(1, ...days.map((x) => x.n));
  const week = days.reduce((a, x) => a + x.n, 0);
  $("timeline").innerHTML = days
    .map(
      (x) => `<div class="tl-col" title="${x.n} el ${esc(fmt(x.d, { day: "numeric", month: "short" }))}">
        <span class="tl-n">${x.n || ""}</span>
        <span class="tl-bar" style="height:${x.n ? Math.max(8, (x.n / peak) * 100) : 2}%"></span>
        <span class="tl-day">${esc(fmt(x.d, { weekday: "narrow" }))}</span>
      </div>`
    )
    .join("");
  $("timeline").setAttribute("aria-label", `${week} inscripciones en los últimos 7 días`);
  $("timeline-caption").textContent = `${week} ${week === 1 ? "inscripción" : "inscripciones"} en los últimos 7 días.`;

  // Lista de preparación
  const hoursLeft = (new Date(ev.date).getTime() - Date.now()) / 3600000;
  const items = [
    { ok: (ev.description || "").length >= 40, text: "Descripción clara (40+ caracteres)", fix: "duplicate", fixLabel: "Duplicar y mejorar" },
    { ok: Boolean(ev.whatsappGroupUrl), text: "Grupo de WhatsApp enlazado para los inscritos" },
    { ok: unis >= 3, text: "Inscritos de al menos 3 universidades", fix: "tab:share", fixLabel: "Difundir" },
    { ok: announcements.length > 0, text: "Al menos un aviso enviado", fix: "tab:announce", fixLabel: "Escribir aviso" },
    {
      ok: announcements.some((a) => a.type === "reminder"),
      text: hoursLeft > 0 && hoursLeft < 48 ? "Recordatorio enviado (el evento es en menos de 48 h)" : "Recordatorio enviado la víspera",
      fix: "remind",
      fixLabel: "Enviar ahora",
    },
  ];
  const done = items.filter((i) => i.ok).length;
  $("check-score").textContent = `${done}/${items.length}`;
  $("checklist").innerHTML = items
    .map(
      (i) => `<li class="check-item${i.ok ? " is-done" : ""}">
        <span class="check-box" aria-hidden="true"></span>
        <span class="check-text">${esc(i.text)}<span class="sr-only">${i.ok ? " (hecho)" : " (pendiente)"}</span></span>
        ${!i.ok && i.fix ? `<button type="button" class="btn btn-secondary btn-sm" data-fix="${esc(i.fix)}">${esc(i.fixLabel)}</button>` : ""}
      </li>`
    )
    .join("");
}

/* ---------- Inscritos ---------- */

function filteredPeople() {
  const { signups } = state.current;
  const q = $("people-search").value.trim().toLowerCase();
  const uni = $("people-uni").value;
  const sort = $("people-sort").value;
  const list = signups.filter(
    (s) => (!uni || s.university === uni) && (!q || `${s.name} ${s.email}`.toLowerCase().includes(q))
  );
  if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "es"));
  else if (sort === "uni") list.sort((a, b) => getUniversity(a.university).shortName.localeCompare(getUniversity(b.university).shortName));
  else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

function renderPeopleFilter() {
  const sel = $("people-uni");
  const prev = sel.value;
  const present = new Set(state.current.signups.map((s) => s.university));
  sel.innerHTML =
    `<option value="">Todas las universidades</option>` +
    UNIVERSITY_LIST.filter((u) => present.has(u.id))
      .map((u) => `<option value="${esc(u.id)}">${esc(u.shortName)}</option>`)
      .join("");
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

function renderPeople() {
  renderPeopleFilter();
  const { event: ev, signups } = state.current;
  const checks = getCheckins(ev.id);
  const list = filteredPeople();
  $("people-body").innerHTML = list
    .map((s) => {
      const u = getUniversity(s.university);
      const on = checks.has(s.email);
      return `<tr class="${on ? "is-checked" : ""}">
        <td><button type="button" class="checkin${on ? " is-on" : ""}" data-checkin="${esc(s.email)}" aria-pressed="${on}" aria-label="${on ? "Quitar asistencia de" : "Marcar asistencia de"} ${esc(s.name)}">${on ? "Ha venido" : "Marcar"}</button></td>
        <td><strong>${esc(s.name)}</strong></td>
        <td class="mono">${esc(s.email)}</td>
        <td><span class="uni-chip" style="--uni:${esc(u.color)}">${esc(u.shortName)}</span></td>
        <td class="mono">${esc(fmtShort(s.createdAt))}</td>
      </tr>`;
    })
    .join("");
  const has = list.length > 0;
  $("people-wrap").classList.toggle("hidden", !has);
  const empty = $("people-empty");
  empty.classList.toggle("hidden", has);
  empty.textContent = signups.length ? "Nadie coincide con el filtro." : "Aún no hay personas inscritas. Comparte el QR desde Difusión.";
  $("people-count").textContent = `${list.length} de ${signups.length} · ${checks.size} con asistencia`;
}

function toggleCheckin(email) {
  const id = state.current.event.id;
  const set = getCheckins(id);
  set.has(email) ? set.delete(email) : set.add(email);
  saveCheckins(id, set);
  renderPeople();
  renderSummary();
}

function exportCsv() {
  const { event: ev } = state.current;
  const checks = getCheckins(ev.id);
  const rows = [["nombre", "correo", "universidad", "inscripcion", "asistencia"]].concat(
    filteredPeople().map((s) => [s.name, s.email, getUniversity(s.university).shortName, s.createdAt, checks.has(s.email) ? "si" : "no"])
  );
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const slug = ev.title.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  download(`inscritos-${slug || ev.id}.csv`, "﻿" + csv, "text/csv;charset=utf-8");
  toast("CSV descargado.", "success");
}

/* ---------- Avisos ---------- */

function renderTemplates() {
  $("templates").innerHTML = TEMPLATES.map((t, i) => `<button type="button" class="filter-pill" data-template="${i}">${esc(t.label)}</button>`).join("");
}

function renderPreview(sent = false) {
  if (!state.current) return;
  const type = $("ann-type").value;
  const msg = $("ann-message").value.trim();
  $("ann-count").textContent = `${$("ann-message").value.length}/500`;
  const preview = $("ann-preview");
  const pendingChange = type === "change" && msg && !sent;
  preview.classList.toggle("is-change-pending", Boolean(pendingChange));
  $("ann-preview-subject").textContent = `Asunto: ${ANN_TYPES[type].subject(state.current.event.title)}`;
  const body = $("ann-preview-body");
  body.textContent = msg || "Escribe el mensaje y aquí verás lo que recibirán los inscritos.";
  body.classList.toggle("is-empty", !msg);
  const st = $("ann-preview-state");
  const n = state.current.signups.length;
  if (sent) {
    st.className = "announce-preview-state";
    st.textContent = "Enviado";
  } else if (pendingChange) {
    st.className = "announce-preview-state stamp";
    st.textContent = `Cambio pendiente · ${n} destinatarios`;
  } else {
    st.className = "announce-preview-state";
    st.textContent = msg ? `Sin enviar · ${n} destinatarios` : "Vacío";
  }
}

function renderAnnouncements() {
  const list = [...state.current.announcements].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  $("ann-list").innerHTML = list
    .map((a) => {
      const t = ANN_TYPES[a.type] || ANN_TYPES.info;
      const n = Number(a.sentTo) || 0;
      return `<li class="announcement-item trace-row">
        <div class="announcement-meta">
          <span class="trace-when mono">${esc(fmtShort(a.createdAt))}</span>
          <span class="${t.badge}">${esc(t.label)}</span>
          <span class="trace-sent">${segHTML(String(n), { label: `${n} correos`, className: "seg-on-paper" })}<span class="trace-sent-unit">${n === 1 ? "correo" : "correos"}</span></span>
        </div>
        <p class="announcement-body">${esc(a.message)}</p>
        <button type="button" class="link-btn" data-reuse="${esc(a.createdAt)}">Reutilizar texto</button>
      </li>`;
    })
    .join("");
  $("ann-list").classList.toggle("hidden", list.length === 0);
  $("ann-empty").classList.toggle("hidden", list.length > 0);
}

function showResult(sentTo, waText) {
  const n = Number(sentTo) || 0;
  $("ann-result-title").textContent = `Enviado a ${n} ${n === 1 ? "persona" : "personas"} por correo`;
  state.lastWa = String(waText || "").trim();
  $("wa-preview").textContent = state.lastWa;
  $("wa-share").href = `https://wa.me/?text=${encodeURIComponent(state.lastWa)}`;
  $("ann-result").classList.remove("hidden");
}

async function refreshCurrent() {
  if (!state.current) return;
  const id = state.current.event.id;
  try {
    const [s, d] = await Promise.all([listSignups(id, state.current.code), getEvent(id)]);
    if (state.current?.event.id !== id) return;
    const before = state.current.signups.length;
    Object.assign(state.current, {
      event: d.event,
      signups: Array.isArray(s?.signups) ? s.signups : state.current.signups,
      byUniversity: d.byUniversity || {},
      announcements: Array.isArray(d.announcements) ? d.announcements : state.current.announcements,
    });
    const ev = state.events.find((e) => e.id === id);
    if (ev) {
      ev.signupCount = state.current.signups.length;
      ev.byUniversity = state.current.byUniversity;
      ev.annCount = state.current.announcements.length;
    }
    renderEvent();
    renderKpis();
    renderList();
    renderPresent(state.current.signups.length > before);
  } catch {
    /* se reintenta en el siguiente ciclo */
  }
}

async function sendAnnouncement(e) {
  e.preventDefault();
  const msg = $("ann-message").value.trim();
  if (!msg) {
    setError($("ann-error"), "Escribe un mensaje antes de enviar.");
    $("ann-message").focus();
    return;
  }
  setError($("ann-error"), "");
  const btn = $("ann-send");
  busy(btn, true, "Enviando…");
  try {
    const res = await announce(state.current.event.id, { adminCode: state.current.code, type: $("ann-type").value, message: msg });
    showResult(res?.sentTo, res?.whatsappText);
    $("ann-message").value = "";
    $("ai-note").value = "";
    renderPreview(true);
    toast("Aviso enviado.", "success");
    await refreshCurrent();
  } catch (err) {
    setError($("ann-error"), err?.message || "No se pudo enviar el aviso.");
  } finally {
    busy(btn, false);
  }
}

async function sendReminder() {
  const btn = $("remind-send");
  busy(btn, true, "Enviando…");
  try {
    const res = await remind(state.current.event.id, state.current.code);
    showResult(res?.sentTo, res?.whatsappText);
    toast("Recordatorio enviado a los inscritos.", "success");
    await refreshCurrent();
  } catch (err) {
    toast(err?.message || "No se pudo enviar el recordatorio.", "error");
  } finally {
    busy(btn, false);
  }
}

async function draftWithAi() {
  const note = $("ai-note").value.trim() || $("ann-message").value.trim();
  const status = $("ai-status");
  if (!note) {
    status.textContent = "Escribe una nota breve, por ejemplo un cambio de aula.";
    status.classList.remove("hidden");
    $("ai-note").focus();
    return;
  }
  const btn = $("ai-btn");
  busy(btn, true, "Redactando…");
  try {
    const res = await aiDraft(state.current.event.id, note, state.current.code);
    const body = res?.email?.body?.trim() || res?.whatsapp?.trim();
    if (!body) throw new Error("vacío");
    $("ann-message").value = body.slice(0, 500);
    renderPreview();
    status.textContent = res?.email?.subject ? `Asunto sugerido: «${res.email.subject}». Revísalo antes de enviar.` : "Borrador listo. Revísalo antes de enviar.";
    status.classList.remove("hidden");
  } catch {
    status.textContent = "La redacción con IA no está disponible ahora mismo. Usa una plantilla o escribe el mensaje.";
    status.classList.remove("hidden");
  } finally {
    busy(btn, false);
  }
}

/* ---------- Difusión ---------- */

function inviteText(ev) {
  const uni = getUniversity(ev.university);
  return [
    `📣 *${ev.title}*`,
    `Organiza ${ev.club} (${uni.shortName}) y está abierto a las 7 universidades de SEA.`,
    `🗓️ ${fmtLong(ev.date)}`,
    `📍 ${ev.location}`,
    "",
    `Inscríbete aquí: ${publicUrl(ev.id)}`,
  ].join("\n");
}

function renderShare() {
  if (!state.current) return;
  const ev = state.current.event;
  const url = publicUrl(ev.id);
  const img = $("qr-image");
  if (img.dataset.for !== url) {
    img.classList.remove("hidden");
    $("qr-fallback").classList.add("hidden");
    img.src = qrSrc(url, 240);
    img.dataset.for = url;
  }
  $("qr-url").textContent = url;
  const text = inviteText(ev);
  $("invite-text").textContent = text;
  $("invite-wa").href = `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function icsFor(ev) {
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(ev.date);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  const clean = (s) => String(s || "").replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SEA Avisos//ES", "BEGIN:VEVENT",
    `UID:${ev.id}@sea-avisos`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${clean(ev.title)}`, `LOCATION:${clean(ev.location)}`,
    `DESCRIPTION:${clean(`${ev.description || ""}\n${publicUrl(ev.id)}`)}`, `URL:${publicUrl(ev.id)}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

function renderPresent(pulse = false) {
  if ($("present").classList.contains("hidden") || !state.current) return;
  const { event: ev, signups } = state.current;
  $("present-title").textContent = ev.title;
  $("present-total").innerHTML = segHTML(String(signups.length), { label: `${signups.length} inscritos` });
  const counts = signups.reduce((m, s) => ((m[s.university] = (m[s.university] || 0) + 1), m), {});
  const sum = signups.length || 1;
  $("present-bar").innerHTML = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `<div class="uni-stack-segment" style="--uni:${esc(getUniversity(id).color)};width:${((n / sum) * 100).toFixed(2)}%" title="${esc(getUniversity(id).shortName)}: ${n}"></div>`)
    .join("");
  if (pulse) {
    const box = $("present-total");
    box.classList.remove("pulse-update");
    void box.offsetWidth;
    box.classList.add("pulse-update");
  }
}

function openPresent() {
  const ev = state.current.event;
  const qr = $("present-qr");
  qr.src = qrSrc(publicUrl(ev.id), 420);
  qr.alt = `QR de inscripción para ${ev.title}`;
  $("present").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  renderPresent();
  document.querySelector(".present-close").focus();
}

function closePresent() {
  $("present").classList.add("hidden");
  document.body.style.overflow = "";
}

function startPoll() {
  stopPoll();
  state.pollId = setInterval(() => {
    if (document.hidden) return; // sin pestaña visible no se gastan peticiones
    renderCountdown();
    refreshCurrent();
  }, 8000);
}
function stopPoll() {
  if (state.pollId) clearInterval(state.pollId);
  state.pollId = null;
}

/* ---------------- crear / duplicar ---------------- */

function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function openCreate(from = null) {
  const u = state.user;
  const uni = getUniversity(u.university);
  $("create-form").reset();
  setError($("create-error"), "");
  $("create-title").textContent = from ? "Duplicar evento" : "Nuevo evento";
  $("ev-club").textContent = u.club;
  $("ev-university").innerHTML = `${getUniversityLogo(uni.id, { size: 18 })}<span>${esc(uni.name)}</span>`;
  $("ev-uni-hint").textContent = `Como ${roleLabel(u.role, u).toLowerCase()} de ${uni.shortName}, tus eventos se publican siempre en ${uni.name}.`;

  // Sugerencias de lugar: los usados antes en tu universidad
  $("ev-location-list").innerHTML = [...new Set(state.events.map((e) => e.location))].map((l) => `<option value="${esc(l)}"></option>`).join("");

  let date = new Date();
  date.setDate(date.getDate() + 7);
  date.setHours(18, 30, 0, 0);
  if (from) {
    $("ev-title").value = `${from.title} (2ª edición)`.slice(0, 120);
    $("ev-location").value = from.location || "";
    $("ev-whatsapp").value = from.whatsappGroupUrl || "";
    $("ev-description").value = from.description || "";
    const orig = new Date(from.date);
    date = new Date(Math.max(orig.getTime(), Date.now()) + 7 * 86400000);
    date.setHours(orig.getHours(), orig.getMinutes(), 0, 0);
  }
  $("ev-date").value = toLocalInput(date);
  $("ev-date").min = toLocalInput(new Date());
  $("desc-count").textContent = `${$("ev-description").value.length}/600`;

  state.current = null;
  history.replaceState(null, "", location.pathname);
  renderList();
  showWs("ws-create");
  $("ev-title").focus();
}

async function submitCreate(e) {
  e.preventDefault();
  const err = $("create-error");
  const v = (id) => $(id).value.trim();
  const title = v("ev-title");
  const location_ = v("ev-location");
  const rawDate = v("ev-date");
  const wa = v("ev-whatsapp");
  if (!title || !location_ || !rawDate) return setError(err, "Completa el título, la fecha y el lugar.");
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return setError(err, "Introduce una fecha válida.");
  if (date.getTime() < Date.now()) return setError(err, "La fecha tiene que ser futura.");
  if (wa && !/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//i.test(wa)) return setError(err, "El enlace debe ser de chat.whatsapp.com o wa.me.");
  setError(err, "");

  const adminCode = Math.random().toString(36).slice(2, 10);
  const btn = $("create-submit");
  busy(btn, true, "Publicando…");
  try {
    const res = await createEvent({
      title,
      club: state.user.club,
      university: state.user.university, // fijada por el perfil del organizador
      date: date.toISOString(),
      location: location_,
      description: v("ev-description"),
      whatsappGroupUrl: wa,
      adminCode,
    });
    const id = res?.event?.id;
    if (id) {
      state.user = updateUser({ eventCodes: { ...eventCodes(), [id]: adminCode } });
    }
    toast("Evento publicado en el tablón de SEA.", "success");
    state.when = "upcoming";
    syncWhenTabs();
    state.tab = "share";
    await loadEvents({ select: id });
  } catch (ex) {
    setError(err, ex?.message || "No se pudo crear el evento.");
  } finally {
    busy(btn, false);
  }
}

function syncWhenTabs() {
  document.querySelectorAll(".seg-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.when === state.when)));
}

/* ---------------- eventos de la interfaz ---------------- */

function bind() {
  $("new-event-btn").addEventListener("click", () => openCreate());
  $("refresh-btn").addEventListener("click", () => loadEvents({ select: state.current?.event.id }));
  $("mine-search").addEventListener("input", (e) => {
    state.query = e.target.value.trim();
    renderList();
  });
  document.querySelectorAll(".seg-tab").forEach((b) =>
    b.addEventListener("click", () => {
      state.when = b.dataset.when;
      syncWhenTabs();
      renderList();
    })
  );
  $("mine-list").addEventListener("click", (e) => {
    const item = e.target.closest("[data-id]");
    if (item) openEvent(item.dataset.id);
  });

  const tabs = ["summary", "people", "announce", "share"];
  tabs.forEach((t, i) => {
    const btn = $(`tab-${t}`);
    btn.addEventListener("click", () => selectTab(t));
    btn.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      selectTab(next);
      $(`tab-${next}`).focus();
    });
  });

  $("create-form").addEventListener("submit", submitCreate);
  $("ev-description").addEventListener("input", (e) => ($("desc-count").textContent = `${e.target.value.length}/600`));

  ["people-search", "people-uni", "people-sort"].forEach((id) => $(id).addEventListener("input", renderPeople));
  $("people-body").addEventListener("click", (e) => {
    const b = e.target.closest("[data-checkin]");
    if (b) toggleCheckin(b.dataset.checkin);
  });

  $("templates").addEventListener("click", (e) => {
    const b = e.target.closest("[data-template]");
    if (!b || !state.current) return;
    const t = TEMPLATES[Number(b.dataset.template)];
    $("ann-type").value = t.type;
    $("ann-message").value = t.text(state.current.event);
    renderPreview();
    $("ann-message").focus();
  });
  $("ann-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-reuse]");
    if (!b) return;
    const a = state.current.announcements.find((x) => x.createdAt === b.dataset.reuse);
    if (!a) return;
    $("ann-type").value = ANN_TYPES[a.type] ? a.type : "info";
    $("ann-message").value = a.message;
    renderPreview();
    $("ann-message").focus();
  });
  $("ann-type").addEventListener("change", () => renderPreview());
  $("ann-message").addEventListener("input", () => renderPreview());
  $("announce-form").addEventListener("submit", sendAnnouncement);
  $("remind-send").addEventListener("click", sendReminder);
  $("ai-btn").addEventListener("click", draftWithAi);
  $("qr-image").addEventListener("error", () => {
    $("qr-image").classList.add("hidden");
    $("qr-fallback").classList.remove("hidden");
  });

  // Acciones con data-action / data-fix
  document.addEventListener("click", (e) => {
    const fix = e.target.closest("[data-fix]");
    if (fix) {
      const f = fix.dataset.fix;
      if (f.startsWith("tab:")) selectTab(f.slice(4));
      else if (f === "remind") sendReminder();
      else if (f === "duplicate") openCreate(state.current.event);
      return;
    }
    const a = e.target.closest("[data-action]");
    if (!a) return;
    const ev = state.current?.event;
    switch (a.dataset.action) {
      case "new":
        return openCreate();
      case "close-create":
        return showWs("ws-empty");
      case "duplicate":
        return ev && openCreate(ev);
      case "ics":
        return ev && download(`${ev.id}.ics`, icsFor(ev), "text/calendar;charset=utf-8");
      case "copy-emails":
        return copy(filteredPeople().map((s) => s.email).join(", "), "Correos copiados.");
      case "csv":
        return exportCsv();
      case "checkin-reset":
        if (ev && confirm("¿Quitar la asistencia marcada de todas las personas de este evento?")) {
          saveCheckins(ev.id, new Set());
          renderPeople();
          renderSummary();
        }
        return;
      case "copy-wa":
        return copy(state.lastWa, "Texto de WhatsApp copiado.");
      case "copy-link":
        return ev && copy(publicUrl(ev.id), "Enlace copiado.");
      case "copy-invite":
        return ev && copy(inviteText(ev), "Invitación copiada.");
      case "present":
        return ev && openPresent();
      case "present-close":
        return closePresent();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("present").classList.contains("hidden")) closePresent();
  });
}

/* ---------------- arranque ---------------- */

function start() {
  const user = getUser();
  let currentId = user?.id || null;
  onUserChange((u) => {
    // Cambio de perfil: se vuelve a comprobar el acceso desde cero.
    if ((u?.id || null) !== currentId) location.reload();
  });

  if (!isOrganizer(user)) {
    renderGate(user);
    return;
  }

  state.user = user;
  show("panel");
  renderHero();
  renderTemplates();
  bind();
  const initial = new URLSearchParams(location.search).get("id");
  loadEvents({ select: initial || undefined }).then(() => {
    if (!state.current && $("ws-create").classList.contains("hidden")) showWs("ws-empty");
  });
}

start();
