import { listEvents, getEvent, signup } from "./api.js";
import { UNIVERSITY_LIST, getUniversity } from "./universities.js";

const REFRESH_INTERVAL_MS = 5000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  const liveCountEl = document.getElementById("live-signup-count");
  const uniBarEl = document.getElementById("event-uni-bar");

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

  let currentEvent = null;
  let isRefreshing = false;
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
  }

  function renderAttendance(signupCount, byUniversity) {
    if (liveCountEl) {
      liveCountEl.textContent = formatSignupCount(signupCount);
    }
    if (uniBarEl) {
      uniBarEl.innerHTML = buildUniversityStackMarkup(byUniversity, signupCount, {
        compact: false,
      });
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

  async function refreshEvent({ silent = false } = {}) {
    if (!eventId || isRefreshing) return;
    isRefreshing = true;

    try {
      const data = await getEvent(eventId);
      if (!data || !data.event) {
        throw new Error("Evento no encontrado.");
      }
      currentEvent = data.event;

      renderEventHeader(data.event);
      renderAttendance(data.signupCount, data.byUniversity);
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
        refreshEvent({ silent: true });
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
