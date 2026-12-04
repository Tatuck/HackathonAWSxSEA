import {
  listEvents,
  createEvent,
  getEvent,
  listSignups,
  announce,
  remind,
  aiDraft,
} from "./api.js";
import { UNIVERSITY_LIST, getUniversity } from "./universities.js";
import { getUser } from "./session.js";
import { segHTML } from "./segments.js";

const ANN_TYPE_META = {
  info: { label: "Aviso general", badgeClass: "badge-info" },
  change: { label: "Cambio importante", badgeClass: "badge-change" },
  reminder: { label: "Recordatorio", badgeClass: "badge-reminder" },
};

const state = {
  events: [],
  managed: null, // { eventId, adminCode, event, signups, byUniversity, announcements }
  lastWhatsappText: "",
  qrModal: {
    isOpen: false,
    eventId: "",
    publicUrl: "",
    lastTotal: 0,
    intervalId: null,
  },
};

const els = {
  // Create form
  createForm: document.getElementById("create-event-form"),
  evTitle: document.getElementById("ev-title"),
  evClub: document.getElementById("ev-club"),
  evUniversity: document.getElementById("ev-university"),
  evDate: document.getElementById("ev-date"),
  evLocation: document.getElementById("ev-location"),
  evWhatsapp: document.getElementById("ev-whatsapp"),
  evDescription: document.getElementById("ev-description"),
  evAdminCode: document.getElementById("ev-admin-code"),
  createFormError: document.getElementById("create-form-error"),
  createSubmitBtn: document.getElementById("create-submit-btn"),

  // Manage form & panel
  loadForm: document.getElementById("load-event-form"),
  manageSelect: document.getElementById("manage-event-select"),
  manageCode: document.getElementById("manage-admin-code"),
  manageCodeError: document.getElementById("manage-code-error"),
  loadSignupsBtn: document.getElementById("load-signups-btn"),
  refreshEventsBtn: document.getElementById("refresh-events-btn"),
  managedPanel: document.getElementById("managed-event-panel"),
  managedUniChip: document.getElementById("managed-uni-chip"),
  managedEventTitle: document.getElementById("managed-event-title"),
  managedEventMeta: document.getElementById("managed-event-meta"),
  showQrBtn: document.getElementById("show-qr-btn"),
  publicEventLink: document.getElementById("public-event-link"),
  metricTotal: document.getElementById("metric-total"),
  metricEmail: document.getElementById("metric-email"),
  metricUnis: document.getElementById("metric-unis"),
  uniBarChart: document.getElementById("uni-bar-chart"),
  uniBarEmpty: document.getElementById("uni-bar-empty"),
  signupsTableWrap: document.getElementById("signups-table-wrap"),
  signupsTbody: document.getElementById("signups-tbody"),
  signupsEmpty: document.getElementById("signups-empty"),

  // Announce section
  announceSection: document.getElementById("announce-section"),
  announceTargetLabel: document.getElementById("announce-target-label"),
  aiDraftControls: document.getElementById("ai-draft-controls"),
  aiNoteInput: document.getElementById("ai-note-input"),
  aiDraftBtn: document.getElementById("ai-draft-btn"),
  aiDraftStatus: document.getElementById("ai-draft-status"),
  aiUnavailableNote: document.getElementById("ai-unavailable-note"),
  announceForm: document.getElementById("announce-form"),
  announceType: document.getElementById("announce-type"),
  announceMessage: document.getElementById("announce-message"),
  announceFormError: document.getElementById("announce-form-error"),
  sendAnnounceBtn: document.getElementById("send-announce-btn"),
  sendRemindBtn: document.getElementById("send-remind-btn"),
  announceResult: document.getElementById("announce-result"),
  announceResultTitle: document.getElementById("announce-result-title"),
  whatsappPreview: document.getElementById("whatsapp-preview"),
  whatsappShareBtn: document.getElementById("whatsapp-share-btn"),
  copyWhatsappBtn: document.getElementById("copy-whatsapp-btn"),
  sentAnnouncementsList: document.getElementById("sent-announcements-list"),
  sentAnnouncementsEmpty: document.getElementById("sent-announcements-empty"),

  // QR Modal
  qrModalBackdrop: document.getElementById("qr-modal-backdrop"),
  qrModalTitle: document.getElementById("qr-modal-title"),
  qrModalClose: document.getElementById("qr-modal-close"),
  qrImage: document.getElementById("qr-image"),
  qrFallback: document.getElementById("qr-fallback"),
  qrUrl: document.getElementById("qr-url"),
  qrCopyUrlBtn: document.getElementById("qr-copy-url-btn"),
  qrLiveStats: document.getElementById("qr-live-stats"),
  qrLiveTotal: document.getElementById("qr-live-total"),
  qrUniStackBar: document.getElementById("qr-uni-stack-bar"),
  qrUniLegend: document.getElementById("qr-uni-legend"),
  qrLiveEmpty: document.getElementById("qr-live-empty"),

  // Toasts
  toastContainer: document.getElementById("toast-container"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateEs(iso) {
  if (!iso) return "Fecha por confirmar";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatShortDateEs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function showInlineError(el, message) {
  if (!el) return;
  if (!message) {
    el.textContent = "";
    el.classList.add("hidden");
    return;
  }
  el.textContent = message;
  el.classList.remove("hidden");
}

function showToast(message, options = {}) {
  const { variant = "default", linkHref = "", linkText = "", durationMs = 5000 } = options;
  const toast = document.createElement("div");
  toast.className = "toast";
  if (variant === "success") toast.classList.add("toast-success");
  if (variant === "error") toast.classList.add("toast-error");
  toast.setAttribute("role", variant === "error" ? "alert" : "status");

  const textSpan = document.createElement("span");
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  if (linkHref && linkText) {
    const link = document.createElement("a");
    link.href = linkHref;
    link.textContent = linkText;
    toast.appendChild(link);
  }

  els.toastContainer.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}

function setButtonLoading(button, isLoading, loadingLabel) {
  if (!button) return;
  if (isLoading) {
    button.dataset.originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = loadingLabel;
  } else {
    button.disabled = false;
    if (button.dataset.originalLabel) {
      button.textContent = button.dataset.originalLabel;
    }
  }
}

function populateUniversitySelect() {
  const fragment = document.createDocumentFragment();
  for (const uni of UNIVERSITY_LIST) {
    const option = document.createElement("option");
    option.value = uni.id;
    option.textContent = `${uni.shortName} — ${uni.name}`;
    fragment.appendChild(option);
  }
  els.evUniversity.appendChild(fragment);
}

function setDefaultEventDate() {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  d.setHours(18, 30, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  const localValue = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
  els.evDate.value = localValue;
}

async function loadEventsList({ selectId = "" } = {}) {
  const previousSelected = selectId || els.manageSelect.value;
  els.manageSelect.disabled = true;

  try {
    const res = await listEvents();
    const events = Array.isArray(res?.events) ? res.events : [];
    state.events = events;

    els.manageSelect.textContent = "";

    if (events.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No hay eventos creados todavía";
      els.manageSelect.appendChild(opt);
      return;
    }

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecciona un evento";
    els.manageSelect.appendChild(placeholder);

    for (const ev of events) {
      const uni = getUniversity(ev.university);
      const opt = document.createElement("option");
      opt.value = ev.id;
      const count = typeof ev.signupCount === "number" ? ev.signupCount : 0;
      opt.textContent = `${ev.title} · ${uni.shortName} (${count} ${
        count === 1 ? "inscrito" : "inscritos"
      })`;
      els.manageSelect.appendChild(opt);
    }

    const orgUser = getOrganizer();
    const clubEvent = orgUser
      ? events.find((ev) => (ev.club || "").trim().toLowerCase() === (orgUser.club || "").trim().toLowerCase())
      : null;
    if (previousSelected && events.some((ev) => ev.id === previousSelected)) {
      els.manageSelect.value = previousSelected;
    } else if (clubEvent) {
      els.manageSelect.value = clubEvent.id;
    } else if (events.length > 0) {
      els.manageSelect.value = events[0].id;
    }
  } catch (err) {
    els.manageSelect.textContent = "";
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "No se pudieron cargar los eventos";
    els.manageSelect.appendChild(opt);
    showToast(err?.message || "No se pudo cargar la lista de eventos.", { variant: "error" });
  } finally {
    els.manageSelect.disabled = false;
  }
}

async function handleCreateEvent(event) {
  event.preventDefault();
  showInlineError(els.createFormError, "");

  const title = els.evTitle.value.trim();
  const club = els.evClub.value.trim();
  const university = els.evUniversity.value.trim();
  const rawDate = els.evDate.value.trim();
  const location = els.evLocation.value.trim();
  const description = els.evDescription.value.trim();
  const whatsappGroupUrl = els.evWhatsapp.value.trim();
  const adminCode = els.evAdminCode.value.trim();

  if (!title || !club || !university || !rawDate || !location || !adminCode) {
    showInlineError(
      els.createFormError,
      "Completa todos los campos obligatorios: título, club, universidad, fecha, lugar y código de organizador."
    );
    return;
  }

  const parsedDate = new Date(rawDate);
  if (Number.isNaN(parsedDate.getTime())) {
    showInlineError(els.createFormError, "Introduce una fecha y hora válidas.");
    return;
  }

  if (whatsappGroupUrl && !/^https?:\/\//i.test(whatsappGroupUrl)) {
    showInlineError(
      els.createFormError,
      "El enlace de WhatsApp debe empezar por https:// o http://."
    );
    return;
  }

  setButtonLoading(els.createSubmitBtn, true, "Creando evento...");

  try {
    const res = await createEvent({
      title,
      club,
      university,
      date: parsedDate.toISOString(),
      location,
      description,
      whatsappGroupUrl,
      adminCode,
    });

    const created = res?.event;
    const publicHref = created?.id ? `./event.html?id=${encodeURIComponent(created.id)}` : "./index.html";

    showToast("Evento creado y publicado.", {
      variant: "success",
      linkHref: publicHref,
      linkText: "Ver evento",
      durationMs: 7000,
    });

    els.createForm.reset();
    setDefaultEventDate();

    await loadEventsList({ selectId: created?.id || "" });

    if (created?.id) {
      els.manageSelect.value = created.id;
      els.manageCode.value = adminCode;
      await loadManagedEvent(created.id, adminCode, { silentSuccessToast: true });
    }
  } catch (err) {
    const msg = err?.message || "No se pudo crear el evento.";
    showInlineError(els.createFormError, msg);
    showToast(msg, { variant: "error" });
  } finally {
    setButtonLoading(els.createSubmitBtn, false);
  }
}

function computeByUniversity(signups, serverMap) {
  if (serverMap && typeof serverMap === "object" && Object.keys(serverMap).length > 0) {
    return serverMap;
  }
  const counts = {};
  for (const s of signups) {
    const key = s.university || "other";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function renderUniversityBars(byUniversity) {
  const entries = Object.entries(byUniversity)
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

  if (entries.length === 0) {
    els.uniBarChart.innerHTML = "";
    els.uniBarChart.classList.add("hidden");
    els.uniBarEmpty.classList.remove("hidden");
    return;
  }

  const maxCount = Math.max(...entries.map(([, count]) => Number(count)), 1);

  els.uniBarChart.innerHTML = entries
    .map(([uniId, count]) => {
      const uni = getUniversity(uniId);
      const numericCount = Number(count);
      const pct = Math.max(8, Math.round((numericCount / maxCount) * 100));
      return `
        <div class="bar-row">
          <span class="bar-label" title="${escapeHtml(uni.name)}">${escapeHtml(uni.shortName)}</span>
          <div class="bar-track" role="img" aria-label="${escapeHtml(uni.name)}: ${numericCount} inscritos">
            <div class="bar-fill" style="--uni: ${escapeHtml(uni.color)}; width: ${pct}%"></div>
          </div>
          <span class="bar-value">${numericCount}</span>
        </div>
      `;
    })
    .join("");

  els.uniBarChart.classList.remove("hidden");
  els.uniBarEmpty.classList.add("hidden");
}

function renderSignupsTable(signups) {
  if (!Array.isArray(signups) || signups.length === 0) {
    els.signupsTbody.innerHTML = "";
    els.signupsTableWrap.classList.add("hidden");
    els.signupsEmpty.classList.remove("hidden");
    return;
  }

  els.signupsTbody.innerHTML = signups
    .map((signup) => {
      const uni = getUniversity(signup.university);
      const channels = Array.isArray(signup.channels) ? signup.channels : [];
      const channelBadges = [];
      if (channels.includes("email")) {
        channelBadges.push('<span class="channel-tag">Email</span>');
      }
      if (channels.includes("whatsapp")) {
        channelBadges.push('<span class="channel-tag">WhatsApp</span>');
      }
      if (channelBadges.length === 0) {
        channelBadges.push('<span class="text-muted">—</span>');
      }

      return `
        <tr>
          <td><strong>${escapeHtml(signup.name)}</strong></td>
          <td class="mono">${escapeHtml(signup.email)}</td>
          <td>
            <span class="uni-chip" style="--uni: ${escapeHtml(uni.color)}">
              ${escapeHtml(uni.shortName)}
            </span>
          </td>
          <td><div class="channel-list">${channelBadges.join("")}</div></td>
          <td class="mono">${escapeHtml(formatShortDateEs(signup.createdAt))}</td>
        </tr>
      `;
    })
    .join("");

  els.signupsTableWrap.classList.remove("hidden");
  els.signupsEmpty.classList.add("hidden");
}

function renderAnnouncementsList(announcements) {
  const list = Array.isArray(announcements) ? [...announcements] : [];
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (list.length === 0) {
    els.sentAnnouncementsList.innerHTML = "";
    els.sentAnnouncementsList.classList.add("hidden");
    els.sentAnnouncementsEmpty.classList.remove("hidden");
    return;
  }

  els.sentAnnouncementsList.innerHTML = list
    .map((ann) => {
      const type = ANN_TYPE_META[ann.type] ? ann.type : "info";
      const meta = ANN_TYPE_META[type];
      const sentTo = typeof ann.sentTo === "number" ? ann.sentTo : 0;
      return `
        <li class="announcement-item trace-row" data-type="${escapeHtml(type)}">
          <div class="announcement-meta">
            <span class="trace-when mono">${escapeHtml(formatShortDateEs(ann.createdAt))}</span>
            <span class="${meta.badgeClass}">${escapeHtml(meta.label)}</span>
            <span class="trace-sent">
              ${segHTML(String(sentTo), { label: `${sentTo} ${sentTo === 1 ? "correo" : "correos"}`, className: "seg-on-paper" })}
              <span class="trace-sent-unit">${sentTo === 1 ? "correo" : "correos"}</span>
            </span>
          </div>
          <p class="announcement-body">${escapeHtml(ann.message)}</p>
        </li>
      `;
    })
    .join("");

  els.sentAnnouncementsList.classList.remove("hidden");
  els.sentAnnouncementsEmpty.classList.add("hidden");
}

function renderManagedEvent() {
  if (!state.managed) return;
  const { event, signups, byUniversity, announcements } = state.managed;
  const uni = getUniversity(event.university);

  els.managedUniChip.innerHTML = `
    <span class="uni-chip" style="--uni: ${escapeHtml(uni.color)}">
      ${escapeHtml(uni.shortName)} · ${escapeHtml(event.club)}
    </span>
  `;
  els.managedEventTitle.textContent = event.title;
  els.managedEventMeta.innerHTML = `
    <span>${escapeHtml(formatDateEs(event.date))}</span>
    <span>${escapeHtml(event.location)}</span>
  `;
  els.publicEventLink.href = `./event.html?id=${encodeURIComponent(event.id)}`;

  const totalSignups = signups.length;
  const emailSignups = signups.filter(
    (s) => Array.isArray(s.channels) && s.channels.includes("email")
  ).length;
  const representedUnis = Object.values(byUniversity).filter((n) => Number(n) > 0).length;

  els.metricTotal.innerHTML = segHTML(String(totalSignups), { label: `${totalSignups} inscritos` });
  els.metricEmail.innerHTML = segHTML(String(emailSignups), { label: `${emailSignups} con aviso por correo` });
  els.metricUnis.innerHTML = segHTML(String(representedUnis), { label: `${representedUnis} universidades` });
  renderAnnouncePreview();

  renderUniversityBars(byUniversity);
  renderSignupsTable(signups);
  renderAnnouncementsList(announcements);

  els.announceTargetLabel.textContent = `${event.title} · ${emailSignups} ${
    emailSignups === 1 ? "correo suscrito" : "correos suscritos"
  }`;

  els.managedPanel.classList.remove("hidden");
  els.announceSection.classList.remove("hidden");
}

async function loadManagedEvent(eventId, adminCode, options = {}) {
  const { silentSuccessToast = false } = options;
  showInlineError(els.manageCodeError, "");

  if (!eventId) {
    showInlineError(els.manageCodeError, "Selecciona un evento para cargar sus inscritos.");
    return;
  }
  if (!adminCode) {
    showInlineError(els.manageCodeError, "Introduce el código de organizador del evento.");
    return;
  }

  setButtonLoading(els.loadSignupsBtn, true, "Cargando...");

  try {
    const [signupsRes, eventDetailRes] = await Promise.all([
      listSignups(eventId, adminCode),
      getEvent(eventId),
    ]);

    const signups = Array.isArray(signupsRes?.signups) ? signupsRes.signups : [];
    const event = eventDetailRes?.event;
    if (!event) {
      throw new Error("No se encontraron los datos del evento.");
    }

    const switchingEvent = state.managed?.eventId !== eventId;
    state.managed = {
      eventId,
      adminCode,
      event,
      signups,
      byUniversity: computeByUniversity(signups, eventDetailRes?.byUniversity),
      announcements: Array.isArray(eventDetailRes?.announcements)
        ? eventDetailRes.announcements
        : [],
    };

    if (switchingEvent) {
      els.announceResult.classList.add("hidden");
      showInlineError(els.announceFormError, "");
      els.aiDraftStatus.textContent = "";
      els.aiDraftStatus.classList.add("hidden");
    }

    renderManagedEvent();

    if (!silentSuccessToast) {
      showToast(`Inscritos cargados (${signups.length}).`, { variant: "success" });
    }
  } catch (err) {
    if (err && err.status === 403) {
      const msg = "Código de organizador incorrecto. Comprueba el código de este evento.";
      showInlineError(els.manageCodeError, msg);
      showToast(msg, { variant: "error" });
    } else {
      const msg = err?.message || "No se pudieron cargar los inscritos del evento.";
      showInlineError(els.manageCodeError, msg);
      showToast(msg, { variant: "error" });
    }
  } finally {
    setButtonLoading(els.loadSignupsBtn, false);
  }
}

async function handleLoadEventSubmit(event) {
  event.preventDefault();
  const eventId = els.manageSelect.value.trim();
  const adminCode = els.manageCode.value.trim();
  await loadManagedEvent(eventId, adminCode);
}

async function handleAiDraft() {
  if (!state.managed) return;
  showInlineError(els.announceFormError, "");

  const note = els.aiNoteInput.value.trim() || els.announceMessage.value.trim();
  if (!note) {
    els.aiDraftStatus.textContent =
      "Escribe una nota breve (por ejemplo, un cambio de aula) para generar el borrador.";
    els.aiDraftStatus.classList.remove("hidden");
    els.aiNoteInput.focus();
    return;
  }

  els.aiDraftStatus.textContent = "";
  els.aiDraftStatus.classList.add("hidden");
  setButtonLoading(els.aiDraftBtn, true, "Redactando...");

  try {
    const res = await aiDraft(state.managed.eventId, note);
    const bodyText =
      (res && res.email && typeof res.email.body === "string" && res.email.body.trim()) ||
      (res && typeof res.message === "string" && res.message.trim()) ||
      (res && typeof res.whatsapp === "string" && res.whatsapp.trim()) ||
      "";

    if (!bodyText) {
      throw new Error("Respuesta vacía del asistente de IA.");
    }

    els.announceMessage.value = bodyText;
    renderAnnouncePreview();
    els.announceMessage.focus();

    const hints = [];
    if (res?.email?.subject) {
      hints.push(`Asunto sugerido: «${res.email.subject}»`);
    }
    if (res?.whatsapp) {
      hints.push("Al enviar el aviso se generará también el texto listo para WhatsApp.");
    }
    els.aiDraftStatus.textContent =
      hints.join(" · ") || "Borrador rellenado. Puedes revisarlo antes de enviar.";
    els.aiDraftStatus.classList.remove("hidden");
    showToast("Borrador generado con IA.", { variant: "success" });
  } catch {
    els.aiDraftControls.classList.add("hidden");
    els.aiUnavailableNote.classList.remove("hidden");
  } finally {
    setButtonLoading(els.aiDraftBtn, false);
  }
}

function showAnnounceResult(sentTo, whatsappText) {
  const count = Number(sentTo) || 0;
  const peopleLabel = count === 1 ? "persona" : "personas";
  els.announceResultTitle.textContent = `Enviado a ${count} ${peopleLabel} por correo`;

  const text = String(whatsappText || "").trim();
  state.lastWhatsappText = text;
  els.whatsappPreview.textContent = text;
  els.whatsappShareBtn.href = `https://wa.me/?text=${encodeURIComponent(text)}`;

  els.announceResult.classList.remove("hidden");
}

async function refreshManagedAnnouncements() {
  if (!state.managed) return;
  try {
    const detail = await getEvent(state.managed.eventId);
    if (detail) {
      state.managed.announcements = Array.isArray(detail.announcements)
        ? detail.announcements
        : state.managed.announcements;
      renderAnnouncementsList(state.managed.announcements);
    }
  } catch {
    // Non-fatal: keep existing list if refresh fails
  }
}

function renderAnnouncePreview({ sent = false } = {}) {
  const preview = document.getElementById("announce-preview");
  if (!preview) return;
  const type = ANN_TYPE_META[els.announceType.value] ? els.announceType.value : "info";
  const message = els.announceMessage.value.trim();
  const stateEl = document.getElementById("announce-preview-state");
  const isChange = type === "change";
  const pending = !sent && message.length > 0;
  preview.dataset.type = type;
  preview.classList.toggle("is-change-pending", isChange && pending);
  document.getElementById("announce-preview-type").textContent = ANN_TYPE_META[type].label;
  document.getElementById("announce-preview-body").textContent =
    message || "Escribe el mensaje y aquí verás lo que recibirán los inscritos.";
  document.getElementById("announce-preview-body").classList.toggle("is-empty", !message);
  if (sent) {
    stateEl.className = "announce-preview-state";
    stateEl.textContent = "Enviado";
  } else if (isChange && pending) {
    stateEl.className = "announce-preview-state stamp";
    stateEl.innerHTML = `${segHTML("--:--", { label: "Cambio pendiente", className: "seg-red seg-blink" })} Cambio pendiente`;
  } else {
    stateEl.className = "announce-preview-state";
    stateEl.textContent = pending ? "Sin enviar" : "Vacío";
  }
}

async function handleSendAnnounce(event) {
  event.preventDefault();
  if (!state.managed) return;
  showInlineError(els.announceFormError, "");

  const type = els.announceType.value;
  const message = els.announceMessage.value.trim();

  if (!message) {
    showInlineError(els.announceFormError, "Escribe un mensaje antes de enviar el aviso.");
    els.announceMessage.focus();
    return;
  }

  setButtonLoading(els.sendAnnounceBtn, true, "Enviando aviso...");
  els.sendRemindBtn.disabled = true;

  try {
    const res = await announce(state.managed.eventId, {
      adminCode: state.managed.adminCode,
      type,
      message,
    });

    showAnnounceResult(res?.sentTo ?? 0, res?.whatsappText ?? "");
    showToast("Aviso enviado correctamente.", { variant: "success" });

    els.announceMessage.value = "";
    renderAnnouncePreview({ sent: true });
    els.aiNoteInput.value = "";
    els.aiDraftStatus.textContent = "";
    els.aiDraftStatus.classList.add("hidden");

    await refreshManagedAnnouncements();
  } catch (err) {
    const msg = err?.message || "No se pudo enviar el aviso.";
    showInlineError(els.announceFormError, msg);
    showToast(msg, { variant: "error" });
  } finally {
    setButtonLoading(els.sendAnnounceBtn, false);
    els.sendRemindBtn.disabled = false;
  }
}

async function handleSendRemind() {
  if (!state.managed) return;
  showInlineError(els.announceFormError, "");

  setButtonLoading(els.sendRemindBtn, true, "Enviando recordatorio...");
  els.sendAnnounceBtn.disabled = true;

  try {
    const res = await remind(state.managed.eventId, state.managed.adminCode);
    showAnnounceResult(res?.sentTo ?? 0, res?.whatsappText ?? "");
    showToast("Recordatorio enviado a los inscritos.", { variant: "success" });
    await refreshManagedAnnouncements();
  } catch (err) {
    const msg = err?.message || "No se pudo enviar el recordatorio.";
    showInlineError(els.announceFormError, msg);
    showToast(msg, { variant: "error" });
  } finally {
    setButtonLoading(els.sendRemindBtn, false);
    els.sendAnnounceBtn.disabled = false;
  }
}

async function handleCopyWhatsapp() {
  if (!state.lastWhatsappText) return;
  try {
    await navigator.clipboard.writeText(state.lastWhatsappText);
    showToast("Texto de WhatsApp copiado al portapapeles.", { variant: "success" });
  } catch {
    showToast("No se pudo copiar automáticamente. Selecciona el texto de la vista previa.", {
      variant: "error",
    });
  }
}

function sumByUniversity(byUniversity) {
  if (!byUniversity || typeof byUniversity !== "object") return 0;
  return Object.values(byUniversity).reduce((acc, n) => acc + (Number(n) || 0), 0);
}

function triggerPulse(el) {
  if (!el) return;
  el.classList.remove("pulse-update");
  void el.offsetWidth;
  el.classList.add("pulse-update");
}

function renderQrLiveStats(total, byUniversity, { pulse = false } = {}) {
  const safeTotal = Math.max(0, Number(total) || 0);
  els.qrLiveTotal.textContent = `${safeTotal} ${safeTotal === 1 ? "inscrito" : "inscritos"}`;

  const entries = Object.entries(byUniversity || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

  if (entries.length === 0) {
    els.qrUniStackBar.innerHTML = "";
    els.qrUniLegend.innerHTML = "";
    els.qrUniStackBar.classList.add("hidden");
    els.qrUniLegend.classList.add("hidden");
    els.qrLiveEmpty.classList.remove("hidden");
  } else {
    const sum = entries.reduce((acc, [, count]) => acc + Number(count), 0) || 1;
    els.qrUniStackBar.innerHTML = entries
      .map(([uniId, count]) => {
        const uni = getUniversity(uniId);
        const numericCount = Number(count);
        const pct = ((numericCount / sum) * 100).toFixed(2);
        return `<div class="uni-stack-segment" style="--uni: ${escapeHtml(
          uni.color
        )}; width: ${pct}%" title="${escapeHtml(uni.name)}: ${numericCount}"></div>`;
      })
      .join("");

    els.qrUniLegend.innerHTML = entries
      .map(([uniId, count]) => {
        const uni = getUniversity(uniId);
        const numericCount = Number(count);
        return `<span class="uni-legend-item" style="--uni: ${escapeHtml(
          uni.color
        )}">${escapeHtml(uni.shortName)} · ${numericCount}</span>`;
      })
      .join("");

    els.qrUniStackBar.setAttribute(
      "aria-label",
      entries
        .map(([uniId, count]) => `${getUniversity(uniId).shortName}: ${Number(count)}`)
        .join(", ")
    );
    els.qrUniStackBar.classList.remove("hidden");
    els.qrUniLegend.classList.remove("hidden");
    els.qrLiveEmpty.classList.add("hidden");
  }

  if (pulse) {
    triggerPulse(els.qrLiveStats);
  }
}

async function pollQrLiveStats() {
  if (!state.qrModal.isOpen || !state.qrModal.eventId) return;
  const targetEventId = state.qrModal.eventId;

  try {
    const detail = await getEvent(targetEventId);
    if (!state.qrModal.isOpen || state.qrModal.eventId !== targetEventId) return;

    const byUniversity =
      detail?.byUniversity && typeof detail.byUniversity === "object"
        ? detail.byUniversity
        : {};
    const serverTotal =
      typeof detail?.event?.signupCount === "number"
        ? detail.event.signupCount
        : sumByUniversity(byUniversity);
    const didIncrease = serverTotal > state.qrModal.lastTotal;

    state.qrModal.lastTotal = serverTotal;
    renderQrLiveStats(serverTotal, byUniversity, { pulse: didIncrease });

    if (state.managed && state.managed.eventId === targetEventId) {
      if (detail?.event) {
        state.managed.event = detail.event;
      }
      state.managed.byUniversity = byUniversity;
      els.metricTotal.textContent = String(serverTotal);
      els.metricUnis.textContent = String(
        Object.values(byUniversity).filter((n) => Number(n) > 0).length
      );
      renderUniversityBars(byUniversity);
    }
  } catch {
    // Non-fatal: keep last known stats and retry on next tick
  }
}

function stopQrPolling() {
  if (state.qrModal.intervalId !== null) {
    window.clearInterval(state.qrModal.intervalId);
    state.qrModal.intervalId = null;
  }
}

function openQrModal() {
  if (!state.managed) return;
  const { eventId, event, signups, byUniversity } = state.managed;
  const publicUrl = new URL(`event.html?id=${encodeURIComponent(eventId)}`, window.location.href)
    .href;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(
    publicUrl
  )}`;

  stopQrPolling();

  const initialTotal =
    typeof event.signupCount === "number"
      ? Math.max(event.signupCount, signups.length)
      : signups.length;

  state.qrModal.isOpen = true;
  state.qrModal.eventId = eventId;
  state.qrModal.publicUrl = publicUrl;
  state.qrModal.lastTotal = initialTotal;

  els.qrModalTitle.textContent = event.title || "QR del evento";
  els.qrUrl.textContent = publicUrl;
  els.qrUrl.title = publicUrl;

  els.qrFallback.classList.add("hidden");
  els.qrImage.classList.remove("hidden");
  els.qrImage.alt = `Código QR de inscripción para ${event.title || "el evento"}`;
  els.qrImage.src = qrSrc;

  renderQrLiveStats(initialTotal, byUniversity, { pulse: false });

  els.qrModalBackdrop.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  els.qrModalClose.focus();

  state.qrModal.intervalId = window.setInterval(pollQrLiveStats, 5000);
}

function closeQrModal() {
  if (!state.qrModal.isOpen) return;
  stopQrPolling();
  state.qrModal.isOpen = false;
  state.qrModal.eventId = "";
  els.qrModalBackdrop.classList.add("hidden");
  document.body.style.overflow = "";
  if (els.showQrBtn) {
    els.showQrBtn.focus();
  }
}

async function handleCopyQrUrl() {
  if (!state.qrModal.publicUrl) return;
  try {
    await navigator.clipboard.writeText(state.qrModal.publicUrl);
    showToast("Enlace del evento copiado al portapapeles.", { variant: "success" });
  } catch {
    showToast("No se pudo copiar automáticamente. Selecciona el enlace debajo del QR.", {
      variant: "error",
    });
  }
}

function handleDocumentKeydown(event) {
  if (event.key === "Escape" && state.qrModal.isOpen) {
    closeQrModal();
  }
}

function getOrganizer() {
  try {
    const user = getUser();
    return user && user.role === "organizer" ? user : null;
  } catch {
    return null;
  }
}

// Sesión de organizadora: rellena el código "demo" y sustituye la petición del código por un aviso.
function applyOrganizerSession() {
  const user = getOrganizer();
  if (!user) return;
  const label = `Sesión de organizadora: ${user.name || "Organizadora"}${user.club ? ` · ${user.club}` : ""}`;
  for (const input of [els.evAdminCode, els.manageCode]) {
    if (!input) continue;
    input.value = "demo";
    const field = input.closest(".field");
    if (!field) continue;
    for (const child of field.children) {
      if (child.classList.contains("field-error")) continue;
      child.classList.add("hidden");
    }
    const note = document.createElement("p");
    note.className = "field-hint organizer-session-note";
    note.innerHTML = `<strong>${escapeHtml(label)}</strong><br />Código de organizador aplicado automáticamente.`;
    field.prepend(note);
  }
  if (els.evClub && !els.evClub.value && user.club) els.evClub.value = user.club;
}

function init() {
  applyOrganizerSession();
  populateUniversitySelect();
  setDefaultEventDate();

  const params = new URLSearchParams(window.location.search);
  const initialEventId = params.get("id") || "";
  loadEventsList({ selectId: initialEventId });

  els.createForm.addEventListener("submit", handleCreateEvent);
  els.loadForm.addEventListener("submit", handleLoadEventSubmit);
  els.refreshEventsBtn.addEventListener("click", () => loadEventsList());
  els.aiDraftBtn.addEventListener("click", handleAiDraft);
  els.announceForm.addEventListener("submit", handleSendAnnounce);
  els.sendRemindBtn.addEventListener("click", handleSendRemind);
  els.announceType.addEventListener("change", () => renderAnnouncePreview());
  els.announceMessage.addEventListener("input", () => renderAnnouncePreview());
  renderAnnouncePreview();
  els.copyWhatsappBtn.addEventListener("click", handleCopyWhatsapp);

  els.showQrBtn.addEventListener("click", openQrModal);
  els.qrModalClose.addEventListener("click", closeQrModal);
  els.qrModalBackdrop.addEventListener("click", (event) => {
    if (event.target === els.qrModalBackdrop) {
      closeQrModal();
    }
  });
  els.qrCopyUrlBtn.addEventListener("click", handleCopyQrUrl);
  els.qrImage.addEventListener("error", () => {
    els.qrImage.classList.add("hidden");
    els.qrFallback.classList.remove("hidden");
  });
  document.addEventListener("keydown", handleDocumentKeydown);
}

init();
