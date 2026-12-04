import {
  DEMO_PROFILES,
  UNI_DOMAINS,
  getUser,
  login,
  updateUser,
  onUserChange,
  isUniEmail,
  avatarEl,
  roleLabel,
  syncSignedUpEvents,
} from "./session.js";
import { getEvent, verifyStart, verifyConfirm, mySignedUpEventIds } from "./api.js";
import { getUniversity } from "./universities.js";
import { segHTML, segDate, daysUntil } from "./segments.js";

const $ = (id) => document.getElementById(id);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function showToast(message, variant = "default", ms = 4200) {
  const container = $("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = "toast";
  if (variant === "success") toast.classList.add("toast-success");
  if (variant === "error") toast.classList.add("toast-error");
  toast.textContent = message;
  container.appendChild(toast);
  window.setTimeout(() => toast.remove(), ms);
}

function uniChip(uniId) {
  const uni = getUniversity(uniId);
  const chip = document.createElement("span");
  chip.className = "uni-chip";
  chip.style.setProperty("--uni", uni.color);
  chip.textContent = uni.shortName;
  chip.title = uni.name;
  return chip;
}

function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.textContent = label;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
  } else {
    btn.textContent = btn.dataset.label || btn.textContent;
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
}

/* ---------- sin sesión ---------- */

function renderGuest() {
  const grid = $("guest-profiles");
  grid.replaceChildren();
  DEMO_PROFILES.forEach((p) => {
    const uni = getUniversity(p.university);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "profile-pick";
    btn.setAttribute("role", "listitem");
    btn.style.setProperty("--uni", uni.color);
    btn.setAttribute("aria-label", `Entrar como ${p.name}, ${uni.name}, ${roleLabel(p.role)}`);

    const text = document.createElement("span");
    text.className = "profile-pick-text";
    const name = document.createElement("strong");
    name.textContent = p.name;
    const meta = document.createElement("span");
    meta.className = "profile-pick-meta";
    meta.textContent = p.role === "organizer" ? `${roleLabel(p.role, p)} · ${p.club}` : "Estudiante";
    text.append(name, meta);

    btn.append(avatarEl(p, "md"), text, uniChip(p.university));
    btn.addEventListener("click", () => login(p.id));
    grid.append(btn);
  });
}

/* ---------- con sesión ---------- */

let renderedUserId = null;
let pendingEmail = null; // correo al que se envió el último código

function renderHead(user) {
  const uni = getUniversity(user.university);
  $("profile-avatar").replaceChildren(avatarEl(user, "lg"));
  $("profile-name").textContent = user.name;
  const meta = $("profile-meta");
  meta.replaceChildren();
  meta.append(uniChip(user.university));
  const uniName = document.createElement("span");
  uniName.textContent = uni.name;
  const role = document.createElement("span");
  role.className = user.role === "organizer" ? "role-tag is-organizer" : "role-tag";
  role.textContent = roleLabel(user.role, user);
  meta.append(uniName, role);
  renderStats(user);
}

function renderStats(user) {
  const n = Array.isArray(user.signedUpEvents) ? new Set(user.signedUpEvents).size : 0;
  $("profile-stats").innerHTML =
    `<div class="stat-cell">${segHTML(String(n).padStart(2, "0"), { label: `${n} eventos` })}<span class="seg-label">Eventos</span></div>`;
}

function renderOtpCells() {
  const v = $("verify-code").value;
  const cells = $("otp-cells");
  cells.innerHTML = Array.from({ length: 6 }, (_, i) => {
    const ch = v[i];
    const cls = i === v.length && document.activeElement === $("verify-code") ? "otp-cell is-active" : "otp-cell";
    return `<span class="${cls}">${ch ? segHTML(ch, { className: "seg-on-paper" }) : ""}</span>`;
  }).join("");
}

function renderEmailStatus(user) {
  const status = $("email-status");
  status.replaceChildren();
  const uni = getUniversity(user.university);
  const badge = document.createElement("span");
  if (user.uniEmailVerified && user.uniEmail) {
    badge.className = "verified-badge";
    badge.textContent = `Verificado · ${uni.shortName}`;
  } else {
    badge.className = "unverified-badge";
    badge.textContent = "Sin verificar";
  }
  status.append(badge);
  $("email-form").classList.toggle("is-verified", Boolean(user.uniEmailVerified));
}

function updateDomainWarning(user) {
  const input = $("uni-email");
  const warn = $("uni-email-warn");
  const value = input.value.trim();
  const uni = getUniversity(user.university);
  if (value && EMAIL_RE.test(value) && !isUniEmail(value, user.university)) {
    warn.textContent = `No parece un correo de ${uni.shortName}; en la demo se permite.`;
    warn.classList.remove("hidden");
  } else {
    warn.textContent = "";
    warn.classList.add("hidden");
  }
}

function renderEmail(user) {
  const input = $("uni-email");
  const domains = UNI_DOMAINS[user.university] || [];
  $("uni-email-hint").textContent = domains.length
    ? `Dominios de ${getUniversity(user.university).shortName}: ${domains.map((d) => "@" + d).join(", ")}`
    : "";
  if (document.activeElement !== input) input.value = user.uniEmail || "";
  updateDomainWarning(user);
  renderEmailStatus(user);
  $("send-code-btn").textContent = user.uniEmailVerified ? "Volver a verificar" : "Enviar código";
}

function renderPhone(user) {
  const input = $("phone");
  if (document.activeElement !== input) {
    input.value = String(user.phone || "").replace(/^\+34\s?/, "");
  }
}

function renderClub(user) {
  const card = $("club-card");
  const isOrg = user.role === "organizer";
  card.classList.toggle("hidden", !isOrg);
  if (isOrg) {
    $("club-name").textContent = user.club || "Club SEA";
    $("club-role-badge").textContent = roleLabel(user.role, user);
  }
}

let eventsToken = 0;
async function renderEvents(user) {
  const list = $("my-events");
  const ids = Array.isArray(user.signedUpEvents) ? [...new Set(user.signedUpEvents)] : [];
  $("events-count").textContent = ids.length ? `${ids.length} ${ids.length === 1 ? "evento" : "eventos"}` : "";

  if (!ids.length) {
    const li = document.createElement("li");
    li.className = "my-events-empty";
    li.innerHTML = 'Aún no te has apuntado a ningún evento. <a href="index.html#events-heading">Ver próximos eventos</a>';
    list.replaceChildren(li);
    return;
  }

  const token = ++eventsToken;
  list.setAttribute("aria-busy", "true");
  list.replaceChildren(
    ...ids.map(() => {
      const li = document.createElement("li");
      li.className = "my-event";
      li.innerHTML = '<span class="skeleton"></span>';
      return li;
    })
  );

  const results = await Promise.all(
    ids.map((id) =>
      getEvent(id)
        .then((res) => ({ id, event: res && res.event }))
        .catch(() => ({ id, event: null }))
    )
  );
  if (token !== eventsToken) return;

  list.removeAttribute("aria-busy");
  list.replaceChildren(
    ...results.map(({ id, event }) => {
      const li = document.createElement("li");
      li.className = "my-event";
      const a = document.createElement("a");
      a.className = "my-event-link";
      a.href = `event.html?id=${encodeURIComponent(id)}`;

      const sd = event ? segDate(event.date) : null;
      const date = document.createElement("span");
      date.className = "my-event-date";
      date.innerHTML = sd ? segHTML(`${sd.day}·${sd.month}`, { label: sd.label }) : segHTML("--·--", { label: "Sin fecha" });

      const title = document.createElement("span");
      title.className = "my-event-title";
      title.textContent = event ? event.title : "Evento no disponible";

      const meta = document.createElement("span");
      meta.className = "my-event-meta";
      if (event) {
        const days = daysUntil(event.date);
        const left = sd && new Date(event.date) > new Date() ? (days === 0 ? "hoy" : `faltan ${days} ${days === 1 ? "día" : "días"}`) : "";
        meta.textContent = [sd && sd.time, event.club, left].filter(Boolean).join(" · ");
      } else {
        meta.textContent = id;
      }

      const textWrap = document.createElement("span");
      textWrap.className = "my-event-text";
      textWrap.append(title, meta);
      a.append(date, textWrap);
      if (event) a.append(uniChip(event.university));
      const arrow = document.createElement("span");
      arrow.className = "my-event-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";
      a.append(arrow);
      li.append(a);
      return li;
    })
  );
}

function resetCodeForm() {
  pendingEmail = null;
  $("code-form").classList.add("hidden");
  $("verify-code").value = "";
  $("verify-code-error").textContent = "";
  $("dev-code").classList.add("hidden");
  $("dev-code").textContent = "";
  renderOtpCells();
}

function renderUser(user) {
  if (renderedUserId !== user.id) {
    resetCodeForm();
    $("uni-email-error").textContent = "";
    $("phone-error").textContent = "";
    $("uni-email").value = user.uniEmail || "";
    renderedUserId = user.id;
  }
  renderHead(user);
  renderEmail(user);
  renderPhone(user);
  renderClub(user);
  renderEvents(user);
  document.title = `${user.name} · Mi perfil — SEA Avisos`;
}

function render(user) {
  $("profile-guest").classList.toggle("hidden", Boolean(user));
  $("profile-app").classList.toggle("hidden", !user);
  if (user) renderUser(user);
  else {
    renderedUserId = null;
    renderGuest();
    document.title = "Mi perfil — SEA Avisos";
  }
}

/* ---------- eventos de formulario ---------- */

async function sendCode() {
  const user = getUser();
  if (!user) return;
  const input = $("uni-email");
  const errorEl = $("uni-email-error");
  const email = input.value.trim().toLowerCase();
  errorEl.textContent = "";

  if (!EMAIL_RE.test(email)) {
    errorEl.textContent = "Introduce un correo electrónico válido.";
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }
  input.removeAttribute("aria-invalid");

  if (email !== String(user.uniEmail || "").toLowerCase() || user.uniEmailVerified) {
    updateUser({ uniEmail: email, uniEmailVerified: false });
  }

  const btn = $("send-code-btn");
  setBusy(btn, true, "Enviando…");
  $("resend-code-btn").disabled = true;
  try {
    const res = await verifyStart(email, user.university);
    pendingEmail = email;
    $("code-form").classList.remove("hidden");
    $("verify-code-hint").textContent = `Lo hemos enviado a ${email}. Caduca en 10 minutos.`;
    $("verify-code-error").textContent = "";
    const dev = $("dev-code");
    if (res && res.devCode) {
      dev.innerHTML = "";
      const lbl = document.createElement("span");
      lbl.className = "dev-code-label";
      lbl.textContent = "Modo demo: tu código es";
      const b = document.createElement("strong");
      b.className = "dev-code-digits";
      b.innerHTML = segHTML(String(res.devCode), { label: String(res.devCode) });
      dev.append(lbl, b);
      dev.classList.remove("hidden");
      showToast(`Modo demo: tu código es ${res.devCode}`, "default", 8000);
    } else {
      dev.classList.add("hidden");
      showToast(`Código enviado a ${email}`, "success");
    }
    $("verify-code").focus();
  } catch (err) {
    errorEl.textContent = err.message || "No se pudo enviar el código.";
    showToast(errorEl.textContent, "error");
  } finally {
    setBusy(btn, false);
    $("resend-code-btn").disabled = false;
  }
}

async function confirmCode() {
  const user = getUser();
  if (!user || !pendingEmail || $("confirm-code-btn").disabled) return;
  const input = $("verify-code");
  const errorEl = $("verify-code-error");
  const code = input.value.replace(/\D/g, "");
  errorEl.textContent = "";

  if (code.length !== 6) {
    errorEl.textContent = "El código tiene 6 dígitos.";
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }

  const btn = $("confirm-code-btn");
  setBusy(btn, true, "Verificando…");
  try {
    await verifyConfirm(pendingEmail, code);
    input.removeAttribute("aria-invalid");
    updateUser({ uniEmail: pendingEmail, uniEmailVerified: true });
    resetCodeForm();
    showToast(`Correo verificado · ${getUniversity(user.university).shortName}`, "success");
    $("email-status").querySelector(".verified-badge")?.classList.add("is-pop");
  } catch (err) {
    input.setAttribute("aria-invalid", "true");
    errorEl.textContent = err.message || "Código incorrecto o caducado";
    input.select();
  } finally {
    setBusy(btn, false);
  }
}

function savePhone() {
  const input = $("phone");
  const errorEl = $("phone-error");
  const digits = input.value.replace(/\D/g, "").replace(/^0034|^34(?=\d{9}$)/, "");
  errorEl.textContent = "";
  if (digits && !/^[6789]\d{8}$/.test(digits)) {
    errorEl.textContent = "Introduce un móvil español de 9 dígitos (p. ej. 612 345 678).";
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }
  input.removeAttribute("aria-invalid");
  const phone = digits ? `+34${digits}` : "";
  updateUser({ phone });
  input.value = digits ? digits.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : "";
  showToast(phone ? "Teléfono guardado. Listo para WhatsApp Business API." : "Teléfono eliminado.", "success");
}

function bind() {
  $("email-form").addEventListener("submit", (e) => {
    e.preventDefault();
    sendCode();
  });
  $("uni-email").addEventListener("input", () => {
    const user = getUser();
    if (!user) return;
    $("uni-email-error").textContent = "";
    $("uni-email").removeAttribute("aria-invalid");
    updateDomainWarning(user);
    const changed = $("uni-email").value.trim().toLowerCase() !== String(user.uniEmail || "").toLowerCase();
    if (changed && pendingEmail) resetCodeForm();
  });
  // Cambiar el correo quita la verificación
  $("uni-email").addEventListener("change", () => {
    const user = getUser();
    if (!user) return;
    const value = $("uni-email").value.trim().toLowerCase();
    if (value !== String(user.uniEmail || "").toLowerCase()) {
      updateUser({ uniEmail: value, uniEmailVerified: false });
    }
  });

  $("code-form").addEventListener("submit", (e) => {
    e.preventDefault();
    confirmCode();
  });
  $("verify-code").addEventListener("input", (e) => {
    const clean = e.target.value.replace(/\D/g, "").slice(0, 6);
    if (clean !== e.target.value) e.target.value = clean;
    $("verify-code-error").textContent = "";
    e.target.removeAttribute("aria-invalid");
    renderOtpCells();
    if (clean.length === 6) confirmCode();
  });
  $("verify-code").addEventListener("focus", renderOtpCells);
  $("verify-code").addEventListener("blur", renderOtpCells);
  $("resend-code-btn").addEventListener("click", sendCode);

  $("phone-form").addEventListener("submit", (e) => {
    e.preventDefault();
    savePhone();
  });
}

bind();
// La lista "Mis eventos" sale de las inscripciones reales cuando la API las conoce,
// no solo de la copia guardada en el perfil. Si cambia, updateUser vuelve a pintar.
async function syncUserSignups(user) {
  if (!user || !user.uniEmail) return;
  try {
    syncSignedUpEvents(await mySignedUpEventIds(user.uniEmail));
  } catch {
    /* sin dato fiable: mantenemos lo que diga el perfil */
  }
}

render(getUser());
syncUserSignups(getUser());
onUserChange((user) => {
  render(user);
  syncUserSignups(user);
});
