import { listEvents, getEvent, signup } from "./api.js";
import { MOCK } from "./config.js";
import { UNIVERSITY_LIST, getUniversity } from "./universities.js";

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

  let allEvents = [];
  let selectedUniversity = "all";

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
      btn.textContent = uni.shortName;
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

        return `
          <a class="card" href="${href}">
            <div class="card-header">
              <span class="uni-chip" style="--uni: ${escapeHtml(uni.color)}">${escapeHtml(uni.shortName)}</span>
              <span class="text-muted mono">${escapeHtml(ev.club)}</span>
            </div>
            <h3 class="card-title">${escapeHtml(ev.title)}</h3>
            <div class="card-meta">
              <span>${escapeHtml(formatEventDate(ev.date))}</span>
              <span>${escapeHtml(ev.location)}</span>
            </div>
            ${stackHtml}
            <div class="card-footer">
              <span class="mono">${escapeHtml(formatSignupCount(count))}</span>
              <span>Ver detalles →</span>
            </div>
          </a>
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
  const signupFormEl = document.getElementById("signup-form");
  const signupUniversityEl = document.getElementById("signup-university");
  const signupSubmitEl = document.getElementById("signup-submit");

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

  function showFatalError(title, message) {
    if (heroLoadingEl) heroLoadingEl.classList.add("hidden");
    if (heroContentEl) heroContentEl.classList.add("hidden");
    if (bodyEl) bodyEl.classList.add("hidden");
    if (errorTitleEl) errorTitleEl.textContent = title;
    if (errorTextEl) errorTextEl.textContent = message;
    if (errorSectionEl) errorSectionEl.classList.remove("hidden");
  }

  function populateUniversitySelect() {
    if (!signupUniversityEl) return;
    const fragment = document.createDocumentFragment();
    for (const uni of UNIVERSITY_LIST) {
      const opt = document.createElement("option");
      opt.value = uni.id;
      opt.textContent = `${uni.shortName} — ${uni.name}`;
      fragment.appendChild(opt);
    }
    signupUniversityEl.appendChild(fragment);
  }

  function renderEventHeader(ev) {
    const uni = getUniversity(ev.university);
    document.title = `${ev.title} — SEA Avisos`;

    if (uniChipEl) {
      uniChipEl.style.setProperty("--uni", uni.color);
      uniChipEl.textContent = uni.name;
    }
    if (clubEl) clubEl.textContent = ev.club || "";
    if (titleEl) titleEl.textContent = ev.title || "";
    if (dateEl) dateEl.textContent = formatEventDate(ev.date);
    if (locationEl) locationEl.textContent = ev.location || "";
    if (descriptionEl) {
      descriptionEl.textContent = ev.description || "";
      descriptionEl.classList.toggle("hidden", !ev.description);
    }

    if (directWhatsappEl) {
      const waUrl = safeHttpUrl(ev.whatsappGroupUrl);
      if (waUrl) {
        directWhatsappEl.href = waUrl;
        directWhatsappEl.classList.remove("hidden");
      } else {
        directWhatsappEl.classList.add("hidden");
      }
    }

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
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        )
      : [];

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
            ? ` · Enviado a ${sentCount} ${sentCount === 1 ? "persona" : "personas"}`
            : "";

        return `
          <li class="announcement-item" data-type="${escapeHtml(typeKey)}">
            <div class="card-header">
              <span class="${escapeHtml(meta.badgeClass)}">${escapeHtml(meta.label)}</span>
              <span class="text-muted mono">${escapeHtml(when)}${escapeHtml(sentLabel)}</span>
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
      if (!data || !data.event) {
        throw new Error("Evento no encontrado.");
      }
      currentEvent = data.event;

      renderEventHeader(data.event);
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
        channels: ["email", "whatsapp"],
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

  function setFieldError(id, message) {
    const el = document.getElementById(id);
    if (el) el.textContent = message || "";
  }

  function clearAllErrors() {
    setFieldError("error-name", "");
    setFieldError("error-email", "");
    setFieldError("error-university", "");
    setFieldError("error-channels", "");
    setFieldError("error-form", "");
  }

  function readSelectedChannels() {
    if (!signupFormEl) return [];
    const checked = signupFormEl.querySelectorAll('input[name="channels"]:checked');
    return Array.from(checked).map((input) => input.value);
  }

  function validateForm() {
    clearAllErrors();
    const nameInput = document.getElementById("signup-name");
    const emailInput = document.getElementById("signup-email");

    const name = (nameInput?.value || "").trim();
    const email = (emailInput?.value || "").trim();
    const university = (signupUniversityEl?.value || "").trim();
    const channels = readSelectedChannels();

    let firstInvalid = null;

    if (!name) {
      setFieldError("error-name", "Introduce tu nombre y apellidos.");
      firstInvalid = firstInvalid || nameInput;
    }

    if (!email || !EMAIL_PATTERN.test(email)) {
      setFieldError("error-email", "Introduce un correo electrónico válido.");
      firstInvalid = firstInvalid || emailInput;
    }

    const validUni = UNIVERSITY_LIST.some((u) => u.id === university);
    if (!validUni) {
      setFieldError("error-university", "Selecciona tu universidad.");
      firstInvalid = firstInvalid || signupUniversityEl;
    }

    if (channels.length === 0) {
      setFieldError("error-channels", "Elige al menos un canal para recibir avisos.");
      firstInvalid = firstInvalid || signupFormEl?.querySelector('input[name="channels"]');
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return null;
    }

    return { name, email, university, channels };
  }

  function showSuccessScreen(response, selectedChannels) {
    if (signupCardEl) signupCardEl.classList.add("hidden");
    if (successCardEl) successCardEl.classList.remove("hidden");

    const wantedEmail = selectedChannels.includes("email");
    if (successMessageEl) {
      if (wantedEmail && response?.emailSent !== false) {
        successMessageEl.textContent =
          "Te hemos enviado la confirmación a tu correo con los detalles y el archivo para tu calendario (.ics).";
      } else if (wantedEmail && response?.emailSent === false) {
        successMessageEl.textContent =
          "Tu inscripción está registrada. El correo automático no se pudo entregar (revisa si tu dirección está verificada en el entorno de pruebas).";
      } else {
        successMessageEl.textContent =
          "Tu inscripción está registrada. Únete al grupo de WhatsApp para recibir los avisos del evento.";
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

  if (signupFormEl) {
    signupFormEl.addEventListener("input", (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.id === "signup-name") setFieldError("error-name", "");
      if (target.id === "signup-email") setFieldError("error-email", "");
      if (target.id === "signup-university") setFieldError("error-university", "");
      if (target.getAttribute("name") === "channels") setFieldError("error-channels", "");
      setFieldError("error-form", "");
    });

    signupFormEl.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = validateForm();
      if (!payload) return;

      if (signupSubmitEl) {
        signupSubmitEl.disabled = true;
        signupSubmitEl.textContent = "Inscribiendo…";
      }

      try {
        const res = await signup(eventId, payload);
        showToast("Inscripción confirmada.", "success");
        showSuccessScreen(res, payload.channels);
        refreshEvent({ silent: true, announceIncrease: false });
      } catch (err) {
        const msg = err?.message || "No se pudo completar la inscripción. Inténtalo de nuevo.";
        setFieldError("error-form", msg);
        showToast(msg, "error");
      } finally {
        if (signupSubmitEl) {
          signupSubmitEl.disabled = false;
          signupSubmitEl.textContent = "Inscribirme al evento";
        }
      }
    });
  }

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

  populateUniversitySelect();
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

/* ==========================================================================
   Bootstrap
   ========================================================================== */

const page = document.body?.dataset?.page;
if (page === "feed") {
  initFeedPage();
} else if (page === "event") {
  initEventPage();
}
