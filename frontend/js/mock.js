import { UNIVERSITIES, getUniversity } from "./universities.js";

const STORAGE_KEY = "sea_avisos_mock_v2";
const LATENCY_MS = 300;
const VALID_CHANNELS = new Set(["email", "whatsapp"]);
const VALID_ANN_TYPES = new Set(["info", "change", "reminder"]);

function delay(ms = LATENCY_MS) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function isoDaysFromNow(days, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function formatDateEs(iso) {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function createSeedState() {
  return {
    events: [
      {
        id: "ev-cunef1",
        title: "Venture Capital & Fintech Night",
        club: "CUNEF Entrepreneurship Club",
        university: "cunef",
        date: isoDaysFromNow(2, 18, 30),
        location: "Campus Almagro · Aula Magna, Madrid",
        description:
          "Mesa redonda abierta a todas las universidades sobre rondas seed en España, pagos embebidos y salidas de talento técnico hacia fondos.",
        whatsappGroupUrl: "https://chat.whatsapp.com/SeaCunefFintechNight",
        adminCode: "demo",
        createdAt: isoHoursAgo(48),
      },
      {
        id: "ev-uc3m2",
        title: "Taller práctico: Despliegue Serverless en AWS",
        club: "UC3M Start & Cloud Club",
        university: "uc3m",
        date: isoDaysFromNow(3, 17, 30),
        location: "Campus Leganés · Edificio Sabatini, Lab 2.1.C04",
        description:
          "Construye y despliega una API real con Lambda, DynamoDB y S3 en 90 minutos. Trae portátil; abierto a estudiantes de cualquier campus.",
        whatsappGroupUrl: "https://chat.whatsapp.com/SeaUc3mServerlessLab",
        adminCode: "demo",
        createdAt: isoHoursAgo(36),
      },
      {
        id: "ev-upm3",
        title: "Demo Day: Prototipos de IA Aplicada",
        club: "UPM Builders Society",
        university: "upm",
        date: isoDaysFromNow(5, 19, 0),
        location: "ETSIINF Montegancedo · Salón de Actos",
        description:
          "Seis equipos de distintas universidades presentan demos en vivo de agentes, visión artificial y herramientas para desarrolladores.",
        whatsappGroupUrl: "https://chat.whatsapp.com/SeaUpmDemoDayIA",
        adminCode: "demo",
        createdAt: isoHoursAgo(24),
      },
      {
        id: "ev-icade4",
        title: "Product Strategy & Go-To-Market para Founders",
        club: "ICADE Startup Lab",
        university: "icade",
        date: isoDaysFromNow(6, 18, 0),
        location: "Alberto Aguilera · Sala de Conferencias E-204",
        description:
          "Caso práctico con dos fundadores ex-alumnos sobre validación B2B, pricing inicial y cómo conseguir los primeros 20 clientes.",
        whatsappGroupUrl: "https://chat.whatsapp.com/SeaIcadeProductGTM",
        adminCode: "demo",
        createdAt: isoHoursAgo(18),
      },
      {
        id: "ev-icai5",
        title: "Taller de robótica: tu primer robot con ROS 2",
        club: "Club de Robótica ICAI",
        university: "icade",
        date: isoDaysFromNow(4, 17, 0),
        location: "ICAI Alberto Aguilera 25 · Laboratorio de Robótica, sótano 1",
        description:
          "Montamos y programamos un robot móvil con ROS 2 y una Raspberry Pi. Plazas limitadas por kits; abierto a todas las universidades.",
        whatsappGroupUrl: "https://chat.whatsapp.com/SeaIcaiRoboticaRos2",
        adminCode: "demo",
        createdAt: isoHoursAgo(40),
      },
      {
        id: "ev-cunef0",
        title: "Pitch Night de otoño",
        club: "CUNEF Entrepreneurship Club",
        university: "cunef",
        date: isoDaysFromNow(-12, 19, 0),
        location: "Campus Almagro · Auditorio",
        description: "Ocho equipos presentaron su startup en 3 minutos ante un jurado de inversores.",
        whatsappGroupUrl: "",
        adminCode: "demo",
        createdAt: isoHoursAgo(24 * 30),
      },
    ],
    signupsByEvent: {
      "ev-icai5": [
        { name: "Marta Ruiz", email: "marta.ruiz@alu.comillas.edu", university: "icade", channels: ["email"], createdAt: isoHoursAgo(38) },
        { name: "Hugo Prieto", email: "hugo.prieto@upm.example", university: "upm", channels: ["email"], createdAt: isoHoursAgo(33) },
        { name: "Nerea Castillo", email: "nerea.castillo@uc3m.example", university: "uc3m", channels: ["email"], createdAt: isoHoursAgo(27) },
        { name: "Iván Ramos", email: "ivan.ramos@icade.example", university: "icade", channels: ["email"], createdAt: isoHoursAgo(21) },
        { name: "Laura Vega", email: "laura.vega@ucm.example", university: "ucm", channels: ["email"], createdAt: isoHoursAgo(9) },
        { name: "Sergio Blanco", email: "sergio.blanco@uem.example", university: "uem", channels: ["email"], createdAt: isoHoursAgo(3) },
      ],
      "ev-cunef0": [
        { name: "Paula Domínguez", email: "paula.d@cunef.example", university: "cunef", channels: ["email"], createdAt: isoHoursAgo(24 * 20) },
        { name: "Rubén Lara", email: "ruben.lara@ucjc.example", university: "ucjc", channels: ["email"], createdAt: isoHoursAgo(24 * 16) },
      ],
      "ev-cunef1": [
        {
          name: "Lucía Fernández",
          email: "lucia.fernandez@cunef.example",
          university: "cunef",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(30),
        },
        {
          name: "Mateo Navarro",
          email: "mateo.navarro@upm.example",
          university: "upm",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(22),
        },
        {
          name: "Clara Serrano",
          email: "clara.serrano@uc3m.example",
          university: "uc3m",
          channels: ["email"],
          createdAt: isoHoursAgo(14),
        },
        {
          name: "Álvaro Méndez",
          email: "alvaro.mendez@icade.example",
          university: "icade",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(8),
        },
      ],
      "ev-uc3m2": [
        {
          name: "Diego Morales",
          email: "diego.morales@uc3m.example",
          university: "uc3m",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(26),
        },
        {
          name: "Sofía Herrera",
          email: "sofia.herrera@upm.example",
          university: "upm",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(19),
        },
        {
          name: "Pablo Ortega",
          email: "pablo.ortega@ucm.example",
          university: "ucm",
          channels: ["email"],
          createdAt: isoHoursAgo(11),
        },
      ],
      "ev-upm3": [
        {
          name: "Irene Castro",
          email: "irene.castro@upm.example",
          university: "upm",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(20),
        },
        {
          name: "Hugo Delgado",
          email: "hugo.delgado@uem.example",
          university: "uem",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(15),
        },
        {
          name: "Valeria Ruiz",
          email: "valeria.ruiz@ucjc.example",
          university: "ucjc",
          channels: ["whatsapp"],
          createdAt: isoHoursAgo(7),
        },
      ],
      "ev-icade4": [
        {
          name: "Martín Vega",
          email: "martin.vega@icade.example",
          university: "icade",
          channels: ["email", "whatsapp"],
          createdAt: isoHoursAgo(12),
        },
        {
          name: "Paula Domínguez",
          email: "paula.dominguez@cunef.example",
          university: "cunef",
          channels: ["email"],
          createdAt: isoHoursAgo(5),
        },
      ],
    },
    announcementsByEvent: {
      "ev-icai5": [
        {
          type: "info",
          message: "Si tienes portátil con Ubuntu, tráelo: instalaremos ROS 2 al principio de la sesión.",
          sentTo: 5,
          createdAt: isoHoursAgo(20),
        },
      ],
      "ev-cunef0": [
        {
          type: "reminder",
          message: "Mañana es la Pitch Night: abrimos puertas a las 18:45.",
          sentTo: 2,
          createdAt: isoHoursAgo(24 * 13),
        },
      ],
      "ev-cunef1": [
        {
          type: "info",
          message:
            "Abrimos puertas 15 minutos antes con café y acreditaciones en el hall principal.",
          sentTo: 4,
          createdAt: isoHoursAgo(10),
        },
      ],
      "ev-uc3m2": [
        {
          type: "change",
          message:
            "Cambio de laboratorio: pasamos del Lab 2.1.C02 al Lab 2.1.C04 (misma planta, más enchufes).",
          sentTo: 3,
          createdAt: isoHoursAgo(4),
        },
      ],
      "ev-upm3": [],
      "ev-icade4": [],
    },
  };
}

let memoryState = null;

// localStorage (no sessionStorage): las inscripciones del mock deben durar lo mismo
// que el perfil demo (session.js), o el perfil diría "inscrito" en eventos que ya no te tienen.
function loadState() {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        memoryState = JSON.parse(raw);
        return memoryState;
      }
    }
  } catch {
    // Fallback to in-memory state when localStorage is unavailable.
  }

  if (!memoryState) {
    memoryState = createSeedState();
    saveState(memoryState);
  }
  return memoryState;
}

function saveState(state) {
  memoryState = state;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function toPublicEvent(ev) {
  const { adminCode: _hidden, ...publicEv } = ev;
  return { ...publicEv };
}

function countByUniversity(signups) {
  const counts = {};
  for (const s of signups) {
    counts[s.university] = (counts[s.university] || 0) + 1;
  }
  return counts;
}

function buildEventUrl(id) {
  try {
    if (typeof window !== "undefined" && window.location && window.location.origin !== "null") {
      const base = window.location.pathname.replace(/[^/]*$/, "");
      return `${window.location.origin}${base}event.html?id=${encodeURIComponent(id)}`;
    }
  } catch {
    // Fallback URL
  }
  return `https://sea-avisos.example/event.html?id=${encodeURIComponent(id)}`;
}

function buildWhatsappText(ev, type, message) {
  const headers = {
    info: "📣 *AVISO DEL EVENTO*",
    change: "⚠️ *CAMBIO IMPORTANTE*",
    reminder: "⏰ *RECORDATORIO*",
  };
  const header = headers[type] || headers.info;
  const uni = getUniversity(ev.university);
  return [
    header,
    `*${ev.title}* (${ev.club} · ${uni.shortName})`,
    "",
    message,
    "",
    `📅 ${formatDateEs(ev.date)}`,
    `📍 ${ev.location}`,
    `🔗 Detalles e inscripción: ${buildEventUrl(ev.id)}`,
  ].join("\n");
}

function randomId() {
  return Math.random().toString(16).slice(2, 10).padEnd(8, "0");
}

export async function listEvents() {
  await delay();
  const state = loadState();
  const events = [...state.events]
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map((ev) => {
      const signups = state.signupsByEvent[ev.id] || [];
      return {
        ...toPublicEvent(ev),
        signupCount: signups.length,
        byUniversity: countByUniversity(signups),
      };
    });
  return { events };
}

export async function createEvent(data = {}) {
  await delay();
  const title = String(data.title || "").trim();
  const club = String(data.club || "").trim();
  const university = String(data.university || "").trim();
  const date = String(data.date || "").trim();
  const location = String(data.location || "").trim();
  const description = String(data.description || "").trim();
  const whatsappGroupUrl = String(data.whatsappGroupUrl || "").trim();
  const adminCode = String(data.adminCode || "").trim();

  if (!title || !club || !date || !location || !adminCode) {
    throw httpError(400, "Faltan campos obligatorios para crear el evento.");
  }
  if (!UNIVERSITIES[university]) {
    throw httpError(400, "Universidad no válida.");
  }

  const state = loadState();
  const newEvent = {
    id: randomId(),
    title,
    club,
    university,
    date,
    location,
    description,
    whatsappGroupUrl,
    adminCode,
    createdAt: new Date().toISOString(),
  };

  state.events.push(newEvent);
  state.signupsByEvent[newEvent.id] = [];
  state.announcementsByEvent[newEvent.id] = [];
  saveState(state);

  return { event: toPublicEvent(newEvent) };
}

/** Ids de los eventos en los que está inscrito este correo (fuente de verdad del mock). */
export async function signedUpEventIds(email) {
  const state = loadState();
  const target = String(email || "").trim().toLowerCase();
  if (!target) return [];
  return state.events
    .filter((ev) => (state.signupsByEvent[ev.id] || []).some((s) => s.email === target))
    .map((ev) => ev.id);
}

export async function getEvent(id) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }

  const signups = state.signupsByEvent[ev.id] || [];
  const announcements = [...(state.announcementsByEvent[ev.id] || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  return {
    event: toPublicEvent(ev),
    signupCount: signups.length,
    byUniversity: countByUniversity(signups),
    announcements,
  };
}

export async function signup(id, data = {}) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }

  const name = String(data.name || "").trim();
  const email = String(data.email || "").trim().toLowerCase();
  const university = String(data.university || "").trim();
  const rawChannels = Array.isArray(data.channels) ? data.channels : ["email"];
  const channels = [...new Set(rawChannels.filter((c) => VALID_CHANNELS.has(c)))];

  if (!name) {
    throw httpError(400, "Introduce tu nombre.");
  }
  if (!email || !email.includes("@")) {
    throw httpError(400, "Introduce un correo electrónico válido.");
  }
  if (!UNIVERSITIES[university]) {
    throw httpError(400, "Selecciona una universidad válida.");
  }
  if (channels.length === 0) {
    throw httpError(400, "Selecciona al menos un canal de aviso.");
  }

  const list = state.signupsByEvent[ev.id] || [];
  const existingIdx = list.findIndex((s) => s.email === email);
  const record = {
    name,
    email,
    university,
    channels,
    createdAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    list[existingIdx] = record;
  } else {
    list.push(record);
  }
  state.signupsByEvent[ev.id] = list;
  saveState(state);

  return {
    ok: true,
    whatsappGroupUrl: ev.whatsappGroupUrl || "",
    emailSent: channels.includes("email"),
  };
}

export async function listSignups(id, code) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }
  if (!code || code !== ev.adminCode) {
    throw httpError(403, "Código de organizador incorrecto.");
  }

  const signups = [...(state.signupsByEvent[ev.id] || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return { signups };
}

export async function announce(id, data = {}) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }
  if (!data.adminCode || data.adminCode !== ev.adminCode) {
    throw httpError(403, "Código de organizador incorrecto.");
  }

  const type = VALID_ANN_TYPES.has(data.type) ? data.type : "info";
  const message = String(data.message || "").trim();
  if (!message) {
    throw httpError(400, "El mensaje del aviso no puede estar vacío.");
  }

  const signups = state.signupsByEvent[ev.id] || [];
  const sentTo = signups.filter((s) => Array.isArray(s.channels) && s.channels.includes("email")).length;

  const announcement = {
    type,
    message,
    sentTo,
    createdAt: new Date().toISOString(),
  };

  state.announcementsByEvent[ev.id] = state.announcementsByEvent[ev.id] || [];
  state.announcementsByEvent[ev.id].push(announcement);
  saveState(state);

  return {
    ok: true,
    sentTo,
    whatsappText: buildWhatsappText(ev, type, message),
  };
}

export async function remind(id, code) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }
  if (!code || code !== ev.adminCode) {
    throw httpError(403, "Código de organizador incorrecto.");
  }

  const message = `Te esperamos en ${ev.title} (${formatDateEs(ev.date)}) en ${ev.location}. ¡No llegues tarde!`;
  const signups = state.signupsByEvent[ev.id] || [];
  const sentTo = signups.filter((s) => Array.isArray(s.channels) && s.channels.includes("email")).length;

  const announcement = {
    type: "reminder",
    message,
    sentTo,
    createdAt: new Date().toISOString(),
  };

  state.announcementsByEvent[ev.id] = state.announcementsByEvent[ev.id] || [];
  state.announcementsByEvent[ev.id].push(announcement);
  saveState(state);

  return {
    ok: true,
    sentTo,
    whatsappText: buildWhatsappText(ev, "reminder", message),
  };
}

export async function aiDraft(id, note) {
  await delay();
  const state = loadState();
  const ev = state.events.find((item) => item.id === id);
  if (!ev) {
    throw httpError(404, "Evento no encontrado.");
  }

  const cleanNote = String(note || "").trim() || "Actualización logística del evento";
  const uni = getUniversity(ev.university);
  const when = formatDateEs(ev.date);

  return {
    email: {
      subject: `Actualización sobre ${ev.title} (${ev.club})`,
      body: [
        `Hola,`,
        ``,
        `Te escribimos desde ${ev.club} (${uni.name}) con una actualización importante sobre "${ev.title}":`,
        ``,
        `${cleanNote}.`,
        ``,
        `Detalles confirmados:`,
        `- Fecha y hora: ${when}`,
        `- Lugar: ${ev.location}`,
        ``,
        `Gracias por confirmar tu asistencia. ¡Nos vemos allí!`,
      ].join("\n"),
    },
    whatsapp: [
      `📣 *${ev.title}* (${ev.club})`,
      `Actualización rápida: ${cleanNote}.`,
      `📅 ${when} · 📍 ${ev.location}`,
    ].join("\n"),
  };
}

// --- Verificación del correo universitario (PLAN.md 10.1) ---
const verifyCodes = new Map(); // email -> {code, expiresAt, attempts}
const VERIFY_TTL_MS = 10 * 60 * 1000;
const VERIFY_MAX_ATTEMPTS = 5;

function normEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export async function verifyStart(email, university) {
  await delay();
  const key = normEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) {
    throw httpError(400, "Introduce un correo electrónico válido.");
  }
  if (!UNIVERSITIES[university]) {
    throw httpError(400, "Universidad no válida.");
  }
  const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  verifyCodes.set(key, { code, expiresAt: Date.now() + VERIFY_TTL_MS, attempts: 0 });
  return { ok: true, emailSent: false, devCode: code };
}

export async function verifyConfirm(email, code) {
  await delay();
  const entry = verifyCodes.get(normEmail(email));
  if (!entry || entry.expiresAt < Date.now() || entry.attempts >= VERIFY_MAX_ATTEMPTS) {
    throw httpError(400, "Código incorrecto o caducado");
  }
  if (String(code || "").trim() !== entry.code) {
    entry.attempts += 1;
    throw httpError(400, "Código incorrecto o caducado");
  }
  verifyCodes.delete(normEmail(email));
  return { verified: true };
}
