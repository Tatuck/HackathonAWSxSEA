import { API_URL, MOCK } from "./config.js";
import * as mock from "./mock.js";

// Modo demo: todo vive en el navegador del visitante (localStorage). Nadie más ve lo que
// crea y no se llama a AWS, así que no hay nada de lo que abusar.
if (MOCK && typeof document !== "undefined" && !document.querySelector(".demo-banner")) {
  const bar = document.createElement("div");
  bar.className = "demo-banner";
  bar.setAttribute("role", "note");
  bar.innerHTML =
    'Demo con datos de ejemplo: lo que crees o envíes se queda en tu navegador y no le llega a nadie. ' +
    '<button type="button">Reiniciar demo</button>';
  bar.querySelector("button").addEventListener("click", () => {
    Object.keys(localStorage).filter((k) => k.startsWith("sea")).forEach((k) => localStorage.removeItem(k));
    location.reload();
  });
  document.body.prepend(bar);
}

function buildUrl(path) {
  const base = String(API_URL || "").replace(/\/+$/, "");
  return `${base}${path}`;
}

async function request(path, options = {}) {
  const { method = "GET", body } = options;
  const headers = { Accept: "application/json" };
  const fetchOptions = { method, headers };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(body);
  }

  const res = await fetch(buildUrl(path), fetchOptions);

  let payload = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      (payload && typeof payload.error === "string" && payload.error) ||
      res.statusText ||
      `Error HTTP ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return payload;
}

export function listEvents() {
  if (MOCK) return mock.listEvents();
  return request("/events");
}

export async function createEvent(data) {
  if (MOCK) return mock.createEvent(data);
  // Si el despliegue tiene EVENT_CREATE_KEY, la API responde 401 y se pide la clave una vez.
  const send = () =>
    request("/events", { method: "POST", body: { ...data, createKey: sessionStorage.getItem("seaCreateKey") || "" } });
  try {
    return await send();
  } catch (err) {
    if (err.status !== 401) throw err;
    const key = window.prompt("Clave de organizador para publicar eventos:");
    if (!key) throw err;
    sessionStorage.setItem("seaCreateKey", key.trim());
    return send();
  }
}

export function getEvent(id) {
  if (MOCK) return mock.getEvent(id);
  return request(`/events/${encodeURIComponent(id)}`);
}

export function signup(id, data) {
  if (MOCK) return mock.signup(id, data);
  return request(`/events/${encodeURIComponent(id)}/signups`, {
    method: "POST",
    body: data,
  });
}

/**
 * Eventos en los que está inscrito un correo. Con MOCK lo sabe el mock; la API real
 * no lo expone (contrato 3.3), así que devuelve null y se confía en el perfil.
 */
export async function mySignedUpEventIds(email) {
  if (MOCK) return mock.signedUpEventIds(email);
  return null;
}

export function listSignups(id, code) {
  if (MOCK) return mock.listSignups(id, code);
  const query = `?code=${encodeURIComponent(code ?? "")}`;
  return request(`/events/${encodeURIComponent(id)}/signups${query}`);
}

export function announce(id, data) {
  if (MOCK) return mock.announce(id, data);
  return request(`/events/${encodeURIComponent(id)}/announcements`, {
    method: "POST",
    body: data,
  });
}

export function remind(id, code) {
  if (MOCK) return mock.remind(id, code);
  return request(`/events/${encodeURIComponent(id)}/remind`, {
    method: "POST",
    body: { adminCode: code },
  });
}

export function aiDraft(id, note, code) {
  if (MOCK) return mock.aiDraft(id, note);
  return request("/ai/draft", {
    method: "POST",
    body: { eventId: id, note, adminCode: code },
  });
}

export function verifyStart(email, university) {
  if (MOCK) return mock.verifyStart(email, university);
  return request("/verify/start", {
    method: "POST",
    body: { email, university },
  });
}

export function verifyConfirm(email, code) {
  if (MOCK) return mock.verifyConfirm(email, code);
  return request("/verify/confirm", {
    method: "POST",
    body: { email, code },
  });
}
