import { listEvents, getEvent, signup, mySignedUpEventIds } from "./api.js";
import { MOCK } from "./config.js";
import { UNIVERSITY_LIST, getUniversity, getUniversityLogo } from "./universities.js";
import { getUser, updateUser, onUserChange, syncSignedUpEvents } from "./session.js";
import { segHTML, segDate, daysUntil } from "./segments.js";

const REFRESH_INTERVAL_MS = 5000;
const DEFAULT_EVENT_DURATION_MINUTES = 90;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO_STUDENTS = [
  "Sofía Navarro",
  "Hugo Morales",
  "Valeria Castro",
  "Daniel Ortega",
  "Paula Mendoza",
  "Álvaro Gil",
  "Marta Rubio",
  "Mateo Delgado",
  "Claudia Serrano",
  "Diego Vargas",
  "Irene Molina",
  "Adrián Romero",
];

const ANNOUNCEMENT_META = {
  info: { label: "Info", badgeClass: "badge-info" },
  change: { label: "Cambio", badgeClass: "badge-change" },
  reminder: { label: "Recordatorio", badgeClass: "badge-reminder" },
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

const ICON_CLOCK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const ICON_PIN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';

function buildDateTile(iso) {
  const parsed = iso ? new Date(iso) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return "";
  const month = new Intl.DateTimeFormat("es-ES", { month: "short" }).format(parsed).replace(".", "");
  const day = parsed.getDate();
  return `<span class="date-tile" aria-hidden="true"><span class="date-tile-month">${escapeHtml(month)}</span><span class="date-tile-day">${day}</span></span>`;
}

function formatEventDate(iso) {
  if (!iso) return "Fecha por confirmar";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function formatAnnouncementDate(iso) {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function formatDateBadge(iso) {
  if (!iso) return { month: "PRÓX", day: "--" };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { month: "PRÓX", day: "--" };
  const monthRaw = new Intl.DateTimeFormat("es-ES", { month: "short" }).format(parsed);
  const month = monthRaw.replace(/\.$/, "").toUpperCase();
  const day = String(parsed.getDate());
  return { month, day };
}

function formatSignupCount(count) {
  const n = Number(count) || 0;
  return n === 1 ? "1 inscrito" : `${n} inscritos`;
}

function triggerPulse(el) {
  if (!el) return;
  el.classList.remove("pulse-update");
  void el.offsetWidth;
  el.classList.add("pulse-update");
}

function formatIcsDateUtc(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    "T" +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z"
  );
}

function escapeIcsText(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function getEventDateRange(event) {
  const parsed = event?.date ? new Date(event.date) : new Date();
  const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const end = new Date(start.getTime() + DEFAULT_EVENT_DURATION_MINUTES * 60 * 1000);
  return { start, end };
}

function buildGoogleCalendarUrl(event) {
  const { start, end } = getEventDateRange(event);
  const detailsParts = [];
  if (event?.description) detailsParts.push(event.description);
  if (event?.club) detailsParts.push(`Organiza: ${event.club}`);
  if (typeof window !== "undefined" && window.location?.href) {
    detailsParts.push(`Más detalles: ${window.location.href}`);
  }

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event?.title || "Evento SEA",
    dates: `${formatIcsDateUtc(start)}/${formatIcsDateUtc(end)}`,
    details: detailsParts.join("\n\n"),
    location: event?.location || "",
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadEventIcs(event) {
  if (!event) return;
  const { start, end } = getEventDateRange(event);
  const safeId = String(event.id || "evento").replace(/[^a-zA-Z0-9_-]/g, "");
  const detailsParts = [];
  if (event.description) detailsParts.push(event.description);
  if (event.club) detailsParts.push(`Organiza: ${event.club}`);
  if (typeof window !== "undefined" && window.location?.href) {
    detailsParts.push(`Más detalles: ${window.location.href}`);
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SEA Avisos//Eventos Universitarios//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${safeId}@sea-avisos`,
    `DTSTAMP:${formatIcsDateUtc(new Date())}`,
    `DTSTART:${formatIcsDateUtc(start)}`,
    `DTEND:${formatIcsDateUtc(end)}`,
    `SUMMARY:${escapeIcsText(event.title || "Evento SEA")}`,
    `DESCRIPTION:${escapeIcsText(detailsParts.join("\n\n"))}`,
    `LOCATION:${escapeIcsText(event.location || "")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  const blob = new Blob([`${lines.join("\r\n")}\r\n`], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sea-evento-${safeId}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  if (!ok) {
    throw new Error("No se pudo copiar al portapapeles.");
  }
}

function showToast(message, variant = "default") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast";
  if (variant === "success") toast.classList.add("toast-success");
  if (variant === "error") toast.classList.add("toast-error");
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 4200);
}

function normalizeUniversityEntries(byUniversity) {
  if (!byUniversity || typeof byUniversity !== "object") return [];
  return Object.entries(byUniversity)
    .map(([id, rawCount]) => ({
      uni: getUniversity(id),
      count: Number(rawCount) || 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.uni.shortName.localeCompare(b.uni.shortName, "es");
    });
}

function buildUniversityStackMarkup(byUniversity, totalCount, { compact = false } = {}) {
  const entries = normalizeUniversityEntries(byUniversity);
  const sum = entries.reduce((acc, item) => acc + item.count, 0);
  const total = sum || Number(totalCount) || 0;

  if (entries.length === 0) {
    if (compact) return "";
    if (total === 0) {
      return '<p class="text-muted">Aún no hay personas inscritas. Sé la primera en apuntarte.</p>';
    }
    return `<p class="text-muted">${escapeHtml(formatSignupCount(total))} en total.</p>`;
  }

  const segments = entries
    .map(({ uni, count }) => {
      const pct = Math.max(2, Math.round((count / total) * 1000) / 10);
      const label = `${uni.shortName}: ${count}`;
      return `<span class="uni-stack-segment" style="--uni: ${escapeHtml(uni.color)}; width: ${pct}%" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"></span>`;
    })
    .join("");

  const legendItems = entries
    .map(
      ({ uni, count }) =>
        `<span class="uni-legend-item" style="--uni: ${escapeHtml(uni.color)}">${escapeHtml(uni.shortName)} · ${count}</span>`
    )
    .join("");

  return `
    <div>
      <div class="uni-stack-bar" role="img" aria-label="Distribución de inscritos por universidad">
        ${segments}
      </div>
      <div class="uni-legend">${legendItems}</div>
    </div>
  `;
}

/* ==========================================================================
   Feed Page (index.html)
   ========================================================================== */

function initFeedPage() {
  const filtersEl = document.getElementById("university-filters");
  const loadingEl = document.getElementById("events-loading");
  const gridEl = document.getElementById("events-grid");
  const emptyEl = document.getElementById("events-empty");
  const emptyTextEl = document.getElementById("events-empty-text");
  const resetBtn = document.getElementById("events-reset-btn");
  const countEl = document.getElementById("events-count");
  const nextBoardEl = document.getElementById("next-board");

  let allEvents = [];
  let selectedUniversity = "all";
  const latestByEvent = new Map();

  function pickNextEvent() {
    const now = Date.now();
    return allEvents.find((ev) => new Date(ev.date).getTime() >= now - 3 * 3600000) || allEvents[0] || null;
  }

  function renderNextBoard() {
    if (!nextBoardEl) return;
    const ev = pickNextEvent();
    if (!ev) {
      nextBoardEl.innerHTML = `<div class="blk blk-ink hb-board hb-board-empty"><p class="hb-board-meta">Aún no hay eventos publicados.</p></div>`;
      return;
    }
    const uni = getUniversity(ev.university);
    const sd = segDate(ev.date);
    const days = daysUntil(ev.date);
    const count = Number(ev.signupCount) || 0;
    const href = `event.html?id=${encodeURIComponent(ev.id)}`;
    const ann = latestByEvent.get(ev.id);
    const isChange = ann && ann.type === "change";
    const daysTxt = String(Math.min(days, 99)).padStart(2, "0");
    nextBoardEl.innerHTML = `
      <div class="blk blk-ink hb-board">
        <div class="hb-board-top">
          ${getUniversityLogo(uni.id, { size: 18 })}
          <span class="hb-board-meta">${escapeHtml(uni.shortName)} · ${escapeHtml(ev.club)}</span>
          ${isChange ? '<span class="stamp">Cambio</span>' : ""}
        </div>
        <h2 class="hb-board-title"><a href="${href}">${escapeHtml(ev.title)}</a></h2>
        <div class="hb-board-digits">
          <div class="hb-cell">${sd ? segHTML(`${sd.day}·${sd.month}`, { label: sd.label }) : ""}<span class="seg-label">Fecha</span></div>
          <div class="hb-cell">${sd ? segHTML(sd.time, { label: `a las ${sd.time}` }) : ""}<span class="seg-label">Hora</span></div>
          <div class="hb-cell">${segHTML(daysTxt, { label: days === 0 ? "Es hoy" : `Faltan ${days} días`, className: days <= 1 ? "seg-red" : "" })}<span class="seg-label">${days === 0 ? "Es hoy" : days === 1 ? "Falta 1 día" : `Faltan ${days} días`}</span></div>
          <div class="hb-cell">${segHTML(String(Math.min(count, 999)).padStart(2, "0"), { label: formatSignupCount(count) })}<span class="seg-label">Inscritos</span></div>
        </div>
        <p class="hb-board-place">${ICON_PIN}${escapeHtml(ev.location)}</p>
      </div>
      <div class="hb-next-actions">
        <a class="blk blk-orange hb-cta" href="${href}">Inscribirme <span aria-hidden="true">→</span></a>
        ${
          ann
            ? `<div class="blk blk-red hb-notice"><strong>${escapeHtml((ANNOUNCEMENT_META[ann.type] || ANNOUNCEMENT_META.info).label)}</strong><p>${escapeHtml(ann.message)}</p></div>`
            : `<div class="blk hb-notice hb-notice-quiet"><p>Sin avisos por ahora. Si cambia algo, te llega al correo.</p></div>`
        }
      </div>
    `;
  }

  async function loadLatestNotices() {
    const results = await Promise.allSettled(allEvents.map((ev) => getEvent(ev.id)));
    results.forEach((res, i) => {
      if (res.status !== "fulfilled") return;
      const list = Array.isArray(res.value?.announcements) ? res.value.announcements : [];
      const last = [...list].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).pop();
      if (last) latestByEvent.set(allEvents[i].id, last);
    });
    renderNextBoard();
    renderEvents();
  }

  function renderFilterBar() {
    if (!filtersEl) return;
    filtersEl.innerHTML = "";

    const allButton = document.createElement("button");
    allButton.type = "button";
    allButton.className = "filter-pill";
    allButton.dataset.uni = "all";
    allButton.textContent = "Todas";
    if (selectedUniversity === "all") allButton.classList.add("active");
    allButton.setAttribute("aria-pressed", String(selectedUniversity === "all"));
    allButton.addEventListener("click", () => setFilter("all"));
    filtersEl.appendChild(allButton);

    for (const uni of UNIVERSITY_LIST) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-pill";
      btn.dataset.uni = uni.id;
      btn.style.setProperty("--uni", uni.color);
      btn.innerHTML = `${getUniversityLogo(uni.id, { size: 18 })}<span>${escapeHtml(uni.shortName)}</span>`;
      btn.title = uni.name;
      const isActive = selectedUniversity === uni.id;
      if (isActive) btn.classList.add("active");
      btn.setAttribute("aria-pressed", String(isActive));
      btn.addEventListener("click", () => setFilter(uni.id));
      filtersEl.appendChild(btn);
    }
  }

  function setFilter(uniId) {
    selectedUniversity = uniId;
    renderFilterBar();
    renderEvents();
  }

  function renderEvents() {
    if (!gridEl || !emptyEl) return;

    const filtered =
      selectedUniversity === "all"
        ? allEvents
        : allEvents.filter((ev) => ev.university === selectedUniversity);

    if (countEl) {
      const total = filtered.length;
      countEl.textContent = total === 1 ? "1 evento" : `${total} eventos`;
    }

    if (filtered.length === 0) {
      gridEl.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      if (emptyTextEl) {
        if (selectedUniversity === "all") {
          emptyTextEl.textContent = "Todavía no hay eventos publicados.";
        } else {
          const uni = getUniversity(selectedUniversity);
          emptyTextEl.textContent = `No hay eventos publicados de ${uni.name} en este momento.`;
        }
      }
      if (resetBtn) {
        resetBtn.classList.toggle("hidden", selectedUniversity === "all");
      }
      return;
    }

    emptyEl.classList.add("hidden");
    gridEl.classList.remove("hidden");

    gridEl.innerHTML = filtered
      .map((ev) => {
        const uni = getUniversity(ev.university);
        const count = Number(ev.signupCount) || 0;
        const stackHtml = buildUniversityStackMarkup(ev.byUniversity, count, { compact: true });
        const href = `event.html?id=${encodeURIComponent(ev.id)}`;
        const sd = segDate(ev.date);
        const ann = latestByEvent.get(ev.id);
        const isChange = ann && ann.type === "change";

        return `
          <li class="blk hb-row${isChange ? " is-changed" : ""}">
            <div class="hb-row-date blk-ink">
              ${sd ? segHTML(`${sd.day}·${sd.month}`, { label: sd.label }) : ""}
              ${sd ? segHTML(sd.time, { label: `a las ${sd.time}`, className: "hb-seg-time" }) : ""}
            </div>
            <div class="hb-row-body">
              <div class="hb-row-top">
                ${getUniversityLogo(uni.id, { size: 18 })}
                <span class="hb-row-club">${escapeHtml(uni.shortName)} · ${escapeHtml(ev.club)}</span>
                ${isChange ? '<span class="stamp">Cambio</span>' : ""}
              </div>
              <h3 class="hb-row-title"><a href="${href}">${escapeHtml(ev.title)}</a></h3>
              <p class="hb-row-place">${ICON_PIN}${escapeHtml(ev.location)}</p>
            </div>
            <div class="hb-row-side">
              <p class="hb-row-count">${segHTML(String(Math.min(count, 999)).padStart(2, "0"), { label: formatSignupCount(count), className: "seg-on-paper" })}<span class="seg-label">Inscritos</span></p>
              ${stackHtml}
              <a class="hb-row-cta" href="${href}" tabindex="-1" aria-hidden="true">Ver evento <span>→</span></a>
            </div>
          </li>
        `;
      })
      .join("");
  }

  let hasLoadError = false;

  async function loadFeed() {
    hasLoadError = false;
    if (loadingEl) loadingEl.classList.remove("hidden");
    if (gridEl) gridEl.classList.add("hidden");
    if (emptyEl) emptyEl.classList.add("hidden");
    if (resetBtn) resetBtn.textContent = "Ver todas las universidades";

    try {
      const data = await listEvents();
      const rawEvents = Array.isArray(data?.events) ? data.events : [];
      allEvents = [...rawEvents].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );
      if (loadingEl) loadingEl.classList.add("hidden");
      renderEvents();
      renderNextBoard();
      loadLatestNotices().catch(() => {});
    } catch (err) {
      hasLoadError = true;
      if (loadingEl) loadingEl.classList.add("hidden");
      if (emptyEl) emptyEl.classList.remove("hidden");
      if (emptyTextEl) {
        emptyTextEl.textContent =
          err?.message || "No hemos podido cargar los eventos. Inténtalo de nuevo.";
      }
      if (resetBtn) {
        resetBtn.textContent = "Reintentar";
        resetBtn.classList.remove("hidden");
      }
      showToast("Error al cargar el listado de eventos.", "error");
    }
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (hasLoadError) {
        loadFeed();
      } else {
        setFilter("all");
      }
    });
  }

  renderFilterBar();
  loadFeed();
}

/* ==========================================================================
   Event Detail Page (event.html)
   ========================================================================== */

function initEventPage() {
  const params = new URLSearchParams(window.location.search);
  const eventId = (params.get("id") || "").trim();

  const heroLoadingEl = document.getElementById("event-hero-loading");
  const heroContentEl = document.getElementById("event-hero-content");
  const errorSectionEl = document.getElementById("event-error");
  const errorTitleEl = document.getElementById("event-error-title");
  const errorTextEl = document.getElementById("event-error-text");
  const bodyEl = document.getElementById("event-body");

  const uniChipEl = document.getElementById("event-uni-chip");
  const clubEl = document.getElementById("event-club");
  const titleEl = document.getElementById("event-title");
  const dateEl = document.getElementById("event-date");
  const locationEl = document.getElementById("event-location");
  const descriptionEl = document.getElementById("event-description");
  const directWhatsappEl = document.getElementById("event-whatsapp-direct");

  const openQrBtn = document.getElementById("btn-open-qr");
  const eventGcalBtn = document.getElementById("event-gcal-btn");
  const eventIcsBtn = document.getElementById("event-ics-btn");
  const eventShareBtn = document.getElementById("event-share-btn");

  const liveCountEl = document.getElementById("live-signup-count");
  const uniBarEl = document.getElementById("event-uni-bar");
  const attendanceDemoBarEl = document.getElementById("attendance-demo-bar");
  const demoSignupBtn = document.getElementById("demo-signup-btn");

  const annCountEl = document.getElementById("announcements-count");
  const annListEl = document.getElementById("announcements-list");
  const annEmptyEl = document.getElementById("announcements-empty");

  const signupCardEl = document.getElementById("signup-card");
  const signupGateEl = document.getElementById("signup-gate");
  const signupCtaEl = document.getElementById("event-signup-cta");
  const alreadyBadgeEl = document.getElementById("event-already-badge");

  const successCardEl = document.getElementById("signup-success");
  const successMessageEl = document.getElementById("success-message");
  const successWhatsappBtn = document.getElementById("success-whatsapp-btn");
  const successNoWhatsappEl = document.getElementById("success-no-whatsapp");
  const successGcalBtn = document.getElementById("success-gcal-btn");
  const successIcsBtn = document.getElementById("success-ics-btn");

  const qrModalEl = document.getElementById("qr-modal");
  const qrModalTitleEl = document.getElementById("qr-modal-title");
  const qrModalCloseEl = document.getElementById("qr-modal-close");
  const qrImageEl = document.getElementById("qr-image");
  const qrFallbackEl = document.getElementById("qr-fallback");
  const qrUrlEl = document.getElementById("qr-url");
  const qrCopyBtn = document.getElementById("qr-copy-btn");
  const qrLiveCountEl = document.getElementById("qr-live-count");
  const qrUniBarEl = document.getElementById("qr-uni-bar");
  const qrDemoBarEl = document.getElementById("qr-demo-bar");
  const qrDemoSignupBtn = document.getElementById("qr-demo-signup-btn");

  let currentEvent = null;
  let lastSignupCount = null;
  let lastFocusedBeforeModal = null;
  let isRefreshing = false;
  let isSimulating = false;
  let simCounter = 0;
  let refreshTimerId = null;
  let seg = null;
  let blinkTimerId = null;
  const segDateEl = document.getElementById("event-seg-date");
  const segTimeEl = document.getElementById("event-seg-time");
  const segDaysEl = document.getElementById("event-seg-days");
  const daysLabelEl = document.getElementById("event-days-label");
  const liveSegEl = document.getElementById("live-signup-seg");
  const latestChangeEl = document.getElementById("event-latest-change");

  function showFatalError(title, message) {
    if (heroLoadingEl) heroLoadingEl.classList.add("hidden");
    if (heroContentEl) heroContentEl.classList.add("hidden");
    if (bodyEl) bodyEl.classList.add("hidden");
    if (errorTitleEl) errorTitleEl.textContent = title;
    if (errorTextEl) errorTextEl.textContent = message;
    if (errorSectionEl) errorSectionEl.classList.remove("hidden");
  }

  function renderEventHeader(ev) {
    const uni = getUniversity(ev.university);
    document.title = `${ev.title} — SEA Avisos`;

    if (uniChipEl) {
      uniChipEl.style.setProperty("--uni", uni.color);
      uniChipEl.innerHTML = `${getUniversityLogo(uni.id, { size: 18 })}${escapeHtml(uni.name)}`;
    }
    if (clubEl) clubEl.textContent = ev.club || "";
    if (titleEl) titleEl.textContent = ev.title || "";
    if (dateEl) dateEl.textContent = formatEventDate(ev.date);
    if (seg) {
      const d = seg.segDate(ev.date);
      if (d && segDateEl) {
        segDateEl.innerHTML = seg.segHTML(`${d.day}·${d.month}`, { label: d.label, className: "ev-seg-lg" });
      }
      if (d && segTimeEl) {
        segTimeEl.innerHTML = seg.segHTML(d.time, { label: `a las ${d.time}`, className: "ev-seg-lg" });
      }
      const days = seg.daysUntil(ev.date);
      if (segDaysEl) {
        segDaysEl.innerHTML = seg.segHTML(String(days).padStart(2, "0"), {
          label: days === 0 ? "Es hoy" : `Faltan ${days} días`,
          className: "ev-seg-lg",
        });
      }
      if (daysLabelEl) daysLabelEl.textContent = days === 0 ? "Es hoy" : days === 1 ? "Falta 1 día" : `Faltan ${days} días`;
    }
    if (locationEl) locationEl.textContent = ev.location || "";
    if (descriptionEl) {
      descriptionEl.textContent = ev.description || "";
      descriptionEl.classList.toggle("hidden", !ev.description);
    }

    renderSignupState();

    const gcalUrl = buildGoogleCalendarUrl(ev);
    if (eventGcalBtn) eventGcalBtn.href = gcalUrl;
    if (successGcalBtn) successGcalBtn.href = gcalUrl;
    if (qrModalTitleEl) qrModalTitleEl.textContent = ev.title || "Escanea para inscribirte";
  }

  function renderAttendance(signupCount, byUniversity, { announceIncrease = false } = {}) {
    const nextCount = Number(signupCount) || 0;
    const increased = lastSignupCount !== null && nextCount > lastSignupCount;
    const delta = increased ? nextCount - lastSignupCount : 0;
    lastSignupCount = nextCount;

    const countLabel = formatSignupCount(nextCount);
    const stackMarkup = buildUniversityStackMarkup(byUniversity, nextCount, {
      compact: false,
    });

    if (liveCountEl) {
      liveCountEl.textContent = countLabel;
    }
    if (liveSegEl && seg) {
      liveSegEl.innerHTML = seg.segHTML(String(nextCount).padStart(3, " "), {
        label: countLabel,
        className: `ev-seg-count${increased ? " seg-blink" : ""}`,
      });
      if (increased) {
        clearTimeout(blinkTimerId);
        blinkTimerId = setTimeout(() => {
          liveSegEl.querySelector(".seg")?.classList.remove("seg-blink");
        }, 2000);
      }
    }
    if (uniBarEl) {
      uniBarEl.innerHTML = stackMarkup;
    }
    if (qrLiveCountEl) {
      qrLiveCountEl.textContent = countLabel;
    }
    if (qrUniBarEl) {
      qrUniBarEl.innerHTML = stackMarkup;
    }

    if (increased) {
      triggerPulse(liveCountEl);
      triggerPulse(qrLiveCountEl);
      if (announceIncrease) {
        const msg =
          delta === 1
            ? "Nueva inscripción recibida en directo."
            : `+${delta} nuevas inscripciones en directo.`;
        showToast(msg, "success");
      }
    }
  }

  function renderAnnouncements(announcements) {
    if (!annListEl || !annEmptyEl) return;
    const list = Array.isArray(announcements)
      ? [...announcements].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      : [];

    if (latestChangeEl) {
      const lastChange = list.find((ann) => ann.type === "change");
      if (lastChange) {
        latestChangeEl.innerHTML = `
          <span class="stamp">Cambio</span>
          <p class="ev-change-msg">${escapeHtml(lastChange.message)}</p>
          <span class="ev-change-when mono">${escapeHtml(formatAnnouncementDate(lastChange.createdAt))}</span>`;
        latestChangeEl.classList.remove("hidden");
      } else {
        latestChangeEl.innerHTML = "";
        latestChangeEl.classList.add("hidden");
      }
    }

    if (annCountEl) {
      annCountEl.textContent = list.length === 1 ? "1 aviso" : `${list.length} avisos`;
    }

    if (list.length === 0) {
      annListEl.innerHTML = "";
      annListEl.classList.add("hidden");
      annEmptyEl.classList.remove("hidden");
      return;
    }

    annEmptyEl.classList.add("hidden");
    annListEl.classList.remove("hidden");

    annListEl.innerHTML = list
      .map((ann) => {
        const typeKey = ANNOUNCEMENT_META[ann.type] ? ann.type : "info";
        const meta = ANNOUNCEMENT_META[typeKey];
        const when = formatAnnouncementDate(ann.createdAt);
        const sentCount = Number(ann.sentTo) || 0;
        const sentLabel =
          sentCount > 0
            ? `Enviado a ${sentCount} ${sentCount === 1 ? "persona" : "personas"}`
            : "Sin envíos registrados";
        const typeTag =
          typeKey === "change"
            ? `<span class="stamp">${escapeHtml(meta.label)}</span>`
            : `<span class="${escapeHtml(meta.badgeClass)}">${escapeHtml(meta.label)}</span>`;

        return `
          <li class="announcement-item ev-trace-row" data-type="${escapeHtml(typeKey)}">
            <div class="ev-trace-meta">
              <span class="ev-trace-when mono">${escapeHtml(when)}</span>
              ${typeTag}
              <span class="ev-trace-sent mono">${escapeHtml(sentLabel)}</span>
            </div>
            <p>${escapeHtml(ann.message)}</p>
          </li>
        `;
      })
      .join("");
  }

  async function refreshEvent({ silent = false, announceIncrease = true } = {}) {
    if (!eventId || isRefreshing) return;
    isRefreshing = true;

    try {
      const data = await getEvent(eventId);
      if (seg === null) {
        try {
          seg = await import("./segments.js");
        } catch {
          seg = false;
        }
      }
      if (!data || !data.event) {
        throw new Error("Evento no encontrado.");
      }

      const firstLoad = !currentEvent;
      currentEvent = data.event;
      renderEventHeader(data.event);
      if (firstLoad) {
        await syncUserSignups();
        renderSignupGate();
      }
      renderAttendance(data.signupCount, data.byUniversity, {
        announceIncrease: silent && announceIncrease,
      });
      renderAnnouncements(data.announcements);

      if (heroLoadingEl) heroLoadingEl.classList.add("hidden");
      if (errorSectionEl) errorSectionEl.classList.add("hidden");
      if (heroContentEl) heroContentEl.classList.remove("hidden");
      if (bodyEl) bodyEl.classList.remove("hidden");
    } catch (err) {
      if (!silent) {
        const isNotFound = err?.status === 404;
        showFatalError(
          isNotFound ? "Evento no encontrado" : "No hemos podido cargar el evento",
          err?.message || "Vuelve al listado principal para elegir otro evento."
        );
      }
    } finally {
      isRefreshing = false;
    }
  }

  function openQrModal() {
    if (!qrModalEl) return;
    lastFocusedBeforeModal =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const pageUrl = window.location.href;
    if (qrUrlEl) qrUrlEl.textContent = pageUrl;
    if (qrFallbackEl) qrFallbackEl.classList.add("hidden");
    if (qrImageEl) {
      qrImageEl.classList.remove("hidden");
      qrImageEl.src = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(
        pageUrl
      )}`;
    }

    qrModalEl.classList.remove("hidden");
    qrModalCloseEl?.focus();
  }

  function closeQrModal() {
    if (!qrModalEl || qrModalEl.classList.contains("hidden")) return;
    qrModalEl.classList.add("hidden");
    if (lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)) {
      lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
  }

  async function copyEventLink() {
    try {
      await copyTextToClipboard(window.location.href);
      showToast("Enlace copiado al portapapeles", "success");
    } catch {
      showToast("No se pudo copiar el enlace.", "error");
    }
  }

  async function shareEvent() {
    const url = window.location.href;
    const title = currentEvent?.title || "Evento SEA";
    const text = currentEvent?.club
      ? `${title} · ${currentEvent.club} (${formatEventDate(currentEvent.date)})`
      : title;

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }

    await copyEventLink();
  }

  async function simulateLiveSignup() {
    if (!MOCK || !currentEvent || isSimulating) return;
    isSimulating = true;

    const demoButtons = [demoSignupBtn, qrDemoSignupBtn].filter(Boolean);
    for (const btn of demoButtons) {
      btn.disabled = true;
      btn.textContent = "Simulando…";
    }

    try {
      const otherUnis = UNIVERSITY_LIST.filter((u) => u.id !== currentEvent.university);
      const pool = otherUnis.length > 0 ? otherUnis : UNIVERSITY_LIST;
      const randomUni = pool[Math.floor(Math.random() * pool.length)];
      const randomName = DEMO_STUDENTS[Math.floor(Math.random() * DEMO_STUDENTS.length)];
      simCounter += 1;
      const slug = randomName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.|\.$/g, "");
      const email = `${slug}.${Date.now()}.${simCounter}@alumnos.${randomUni.id}.es`;

      await signup(eventId, {
        name: randomName,
        email,
        university: randomUni.id,
        channels: ["email"],
      });

      await refreshEvent({ silent: true, announceIncrease: true });
    } catch (err) {
      showToast(err?.message || "No se pudo simular la inscripción.", "error");
    } finally {
      isSimulating = false;
      for (const btn of demoButtons) {
        btn.disabled = false;
        btn.textContent = "Simular inscripción en directo";
      }
    }
  }

  // El perfil solo guarda una copia: antes de decir "ya estás inscrito" la contrastamos
  // con las inscripciones reales (si la API las conoce). Emite onUserChange si cambia.
  async function syncUserSignups() {
    const user = getUser();
    if (!user || !user.uniEmail) return;
    try {
      syncSignedUpEvents(await mySignedUpEventIds(user.uniEmail));
    } catch {
      /* sin dato fiable: mantenemos lo que diga el perfil */
    }
  }

  function isSignedUp(user) {
    return Boolean(
      user && Array.isArray(user.signedUpEvents) && user.signedUpEvents.includes(eventId)
    );
  }

  function setFormError(message) {
    const el = document.getElementById("error-form");
    if (el) el.textContent = message || "";
  }

  // WhatsApp del grupo + CTA del hero: solo visibles si el usuario ya está inscrito.
  function renderSignupState() {
    const user = getUser();
    const signedUp = isSignedUp(user);
    const waUrl = safeHttpUrl(currentEvent?.whatsappGroupUrl);
    if (directWhatsappEl) {
      if (signedUp && waUrl) {
        directWhatsappEl.href = waUrl;
        directWhatsappEl.classList.remove("hidden");
      } else {
        directWhatsappEl.classList.add("hidden");
      }
    }
    if (alreadyBadgeEl) alreadyBadgeEl.classList.toggle("hidden", !signedUp);
    if (signupCtaEl) signupCtaEl.classList.toggle("hidden", signedUp);
  }

  function renderSignupGate() {
    renderSignupState();
    if (!signupGateEl) return;
    setFormError("");
    const user = getUser();

    if (successCardEl && !successCardEl.classList.contains("hidden")) return;

    if (!user) {
      signupGateEl.innerHTML = `
        <div class="gate-card">
          <p class="gate-title">Entra con tu perfil de estudiante para apuntarte con un clic</p>
          <p class="text-muted">
            Usa el botón <strong>«Entrar como…»</strong> de la barra superior
            <span class="gate-arrow" aria-hidden="true">↗</span>
          </p>
        </div>`;
      return;
    }

    if (isSignedUp(user)) {
      const waUrl = safeHttpUrl(currentEvent?.whatsappGroupUrl);
      signupGateEl.innerHTML = `
        <div class="gate-card gate-card-done">
          <p class="gate-title">✓ Ya estás inscrito</p>
          <p class="text-muted">Los avisos de este evento llegan a ${escapeHtml(user.uniEmail || "tu correo")}.</p>
          ${
            waUrl
              ? `<a class="btn btn-whatsapp btn-lg" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">Abrir grupo de WhatsApp</a>`
              : `<p class="text-muted">El club todavía no ha añadido el grupo de WhatsApp.</p>`
          }
        </div>`;
      return;
    }

    if (!user.uniEmailVerified) {
      signupGateEl.innerHTML = `
        <div class="gate-card">
          <p class="gate-title">Verifica tu correo universitario para inscribirte</p>
          <p class="text-muted">Solo los estudiantes verificados pueden apuntarse a los eventos de la SEA.</p>
          <a class="btn btn-primary btn-lg" href="perfil.html">Ir a mi perfil</a>
        </div>`;
      return;
    }

    const uni = getUniversity(user.university);
    signupGateEl.innerHTML = `
      <div class="gate-card">
        <div class="gate-profile">
          <span class="gate-avatar" aria-hidden="true">${escapeHtml(
            (user.name || "?").trim().charAt(0).toUpperCase()
          )}</span>
          <div>
            <p class="gate-name">${escapeHtml(user.name || "")}</p>
            <span class="uni-chip" style="--uni:${escapeHtml(uni.color)}">${getUniversityLogo(uni.id, { size: 18 })}${escapeHtml(uni.shortName || uni.name)}</span>
          </div>
        </div>
        <p class="gate-email"><span class="mono">${escapeHtml(user.uniEmail || "")}</span> <span class="gate-ok">✓ verificado</span></p>
        <button id="one-click-signup" type="button" class="btn btn-primary btn-lg gate-btn">Apuntarme con un clic</button>
      </div>`;
    document.getElementById("one-click-signup")?.addEventListener("click", handleOneClickSignup);
  }

  async function handleOneClickSignup(e) {
    const btn = e.currentTarget;
    const user = getUser();
    if (!user || !user.uniEmailVerified) {
      renderSignupGate();
      return;
    }
    setFormError("");
    btn.disabled = true;
    btn.textContent = "Inscribiendo…";
    try {
      const res = await signup(eventId, {
        name: user.name,
        email: user.uniEmail,
        university: user.university,
        channels: ["email"],
      });
      const prev = Array.isArray(user.signedUpEvents) ? user.signedUpEvents : [];
      showSuccessScreen(res, user.uniEmail);
      updateUser({ signedUpEvents: prev.includes(eventId) ? prev : [...prev, eventId] });
      showToast("Inscripción confirmada.", "success");
      refreshEvent({ silent: true });
    } catch (err) {
      const msg = err?.message || "No se pudo completar la inscripción. Inténtalo de nuevo.";
      setFormError(msg);
      showToast(msg, "error");
      btn.disabled = false;
      btn.textContent = "Apuntarme con un clic";
    }
  }

  function showSuccessScreen(response, email) {
    if (signupCardEl) signupCardEl.classList.add("hidden");
    if (successCardEl) successCardEl.classList.remove("hidden");

    if (successMessageEl) {
      if (response?.emailSent === false) {
        successMessageEl.textContent = `Tu inscripción está registrada. El correo de confirmación a ${email} no se pudo entregar (revisa si tu dirección está verificada en el entorno de pruebas).`;
      } else {
        successMessageEl.textContent = `Te hemos enviado la confirmación a ${email} con los detalles y el archivo para tu calendario (.ics).`;
      }
    }

    const waUrl = safeHttpUrl(response?.whatsappGroupUrl || currentEvent?.whatsappGroupUrl);
    if (successWhatsappBtn && successNoWhatsappEl) {
      if (waUrl) {
        successWhatsappBtn.href = waUrl;
        successWhatsappBtn.classList.remove("hidden");
        successNoWhatsappEl.classList.add("hidden");
      } else {
        successWhatsappBtn.classList.add("hidden");
        successNoWhatsappEl.classList.remove("hidden");
      }
    }

    successCardEl?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  onUserChange(() => {
    // Si cambia de perfil, salimos de la pantalla de éxito y repintamos.
    const user = getUser();
    if (successCardEl && !successCardEl.classList.contains("hidden") && !isSignedUp(user)) {
      successCardEl.classList.add("hidden");
      signupCardEl?.classList.remove("hidden");
    }
    renderSignupGate();
    syncUserSignups();
  });

  if (openQrBtn) {
    openQrBtn.addEventListener("click", openQrModal);
  }
  if (qrModalCloseEl) {
    qrModalCloseEl.addEventListener("click", closeQrModal);
  }
  if (qrModalEl) {
    qrModalEl.addEventListener("click", (e) => {
      if (e.target === qrModalEl) closeQrModal();
    });
  }
  if (qrImageEl) {
    qrImageEl.addEventListener("error", () => {
      qrImageEl.classList.add("hidden");
      if (qrFallbackEl) qrFallbackEl.classList.remove("hidden");
    });
  }
  if (qrCopyBtn) {
    qrCopyBtn.addEventListener("click", copyEventLink);
  }
  if (eventShareBtn) {
    eventShareBtn.addEventListener("click", shareEvent);
  }

  const handleDownloadIcs = () => {
    if (!currentEvent) return;
    downloadEventIcs(currentEvent);
    showToast("Archivo .ics descargado.", "success");
  };
  if (eventIcsBtn) eventIcsBtn.addEventListener("click", handleDownloadIcs);
  if (successIcsBtn) successIcsBtn.addEventListener("click", handleDownloadIcs);

  if (MOCK) {
    if (attendanceDemoBarEl) attendanceDemoBarEl.classList.remove("hidden");
    if (qrDemoBarEl) qrDemoBarEl.classList.remove("hidden");
    if (demoSignupBtn) demoSignupBtn.addEventListener("click", simulateLiveSignup);
    if (qrDemoSignupBtn) qrDemoSignupBtn.addEventListener("click", simulateLiveSignup);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && qrModalEl && !qrModalEl.classList.contains("hidden")) {
      e.preventDefault();
      closeQrModal();
    }
  });

  if (!eventId) {
    showFatalError(
      "Falta el identificador del evento",
      "Abre un evento desde el listado principal para ver sus detalles e inscribirte."
    );
    return;
  }

  refreshEvent({ silent: false }).then(() => {
    if (currentEvent) {
      refreshTimerId = window.setInterval(() => {
        refreshEvent({ silent: true });
      }, REFRESH_INTERVAL_MS);
    }
  });

  window.addEventListener("beforeunload", () => {
    if (refreshTimerId) window.clearInterval(refreshTimerId);
  });
}

function renderFooterUniversities() {
  const el = document.getElementById("footer-unis");
  if (!el) return;
  el.innerHTML = UNIVERSITY_LIST.map(
    (u) =>
      `<span class="footer-uni-pill">${getUniversityLogo(u.id, { size: 18 })}<span>${escapeHtml(u.shortName)}</span></span>`
  ).join("");
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */

renderFooterUniversities();
const page = document.body?.dataset?.page;
if (page === "feed") {
  initFeedPage();
} else if (page === "event") {
  initEventPage();
}
