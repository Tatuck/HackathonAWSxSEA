// Sesión simulada (perfiles demo, sin contraseña) — contrato PLAN.md 10.2
import { getUniversity } from "./universities.js";

const SESSION_KEY = "sea-session";
const USER_PREFIX = "sea-user-";

export const DEMO_PROFILES = [
  {
    id: "lucia",
    name: "Lucía Martín",
    university: "upm",
    role: "student",
    uniEmail: "lucia.martin@alumnos.upm.es",
    phone: "",
  },
  {
    id: "javier",
    name: "Javier Ortega",
    university: "cunef",
    role: "student",
    uniEmail: "javier.ortega@cunef.edu",
    phone: "",
  },
  {
    id: "marta",
    name: "Marta Ruiz",
    university: "icade",
    role: "student",
    uniEmail: "marta.ruiz@alu.comillas.edu",
    phone: "",
  },
  {
    id: "clara",
    name: "Clara Vidal",
    university: "cunef",
    role: "organizer",
    roleTitle: "Organizadora",
    club: "CUNEF Entrepreneurship Club",
    uniEmail: "clara.vidal@cunef.edu",
    phone: "",
  },
  {
    id: "pablo",
    name: "Pablo Sanz",
    university: "icade",
    role: "organizer",
    roleTitle: "Organizador",
    club: "Club de Robótica ICAI",
    uniEmail: "pablo.sanz@alu.comillas.edu",
    phone: "",
  },
];

/** true si el usuario es organizador de un club (único rol con acceso al panel). */
export function isOrganizer(user) {
  return Boolean(user && user.role === "organizer");
}

export const UNI_DOMAINS = {
  uc3m: ["alumnos.uc3m.es", "uc3m.es"],
  upm: ["alumnos.upm.es", "upm.es"],
  icade: ["alu.comillas.edu", "comillas.edu"],
  ucjc: ["ucjc.edu"],
  ucm: ["ucm.es"],
  uem: ["universidadeuropea.es"],
  cunef: ["cunef.edu"],
};

export function isUniEmail(email, university) {
  const domains = UNI_DOMAINS[university];
  if (!domains) return false;
  const at = String(email || "").trim().toLowerCase().lastIndexOf("@");
  if (at < 1) return false;
  const domain = String(email).trim().toLowerCase().slice(at + 1);
  return domains.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/* ---------- almacenamiento ---------- */

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* modo privado o cuota llena: seguimos en memoria */
  }
}

function currentId() {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function buildUser(id) {
  const base = DEMO_PROFILES.find((p) => p.id === id);
  if (!base) return null;
  const saved = readJson(USER_PREFIX + id) || {};
  return {
    club: "",
    uniEmailVerified: false,
    signedUpEvents: [],
    ...base,
    ...saved,
    id: base.id,
  };
}

const listeners = new Set();

function emit() {
  const user = getUser();
  listeners.forEach((cb) => {
    try {
      cb(user);
    } catch (err) {
      console.error(err);
    }
  });
}

export function getUser() {
  const id = currentId();
  return id ? buildUser(id) : null;
}

export function login(id) {
  if (!DEMO_PROFILES.some((p) => p.id === id)) return null;
  try {
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    /* ignore */
  }
  emit();
  return getUser();
}

export function logout() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

export function updateUser(patch = {}) {
  const id = currentId();
  if (!id) return null;
  const saved = readJson(USER_PREFIX + id) || {};
  const { id: _ignore, ...rest } = patch || {};
  writeJson(USER_PREFIX + id, { ...saved, ...rest });
  emit();
  return getUser();
}

/**
 * Alinea user.signedUpEvents con la lista real de inscripciones (ids).
 * Si ids no es un array (dato desconocido) no toca nada. Solo emite si cambia algo.
 */
export function syncSignedUpEvents(ids) {
  const user = getUser();
  if (!user || !Array.isArray(ids)) return user;
  const prev = Array.isArray(user.signedUpEvents) ? user.signedUpEvents : [];
  const next = [...new Set(ids)];
  const same = prev.length === next.length && next.every((id) => prev.includes(id));
  return same ? user : updateUser({ signedUpEvents: next });
}

export function onUserChange(cb) {
  if (typeof cb !== "function") return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Cambios desde otra pestaña
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === SESSION_KEY || (e.key && e.key.startsWith(USER_PREFIX))) emit();
  });
}

/* ---------- helpers de presentación ---------- */

export function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || "")
    .join("")
    .toUpperCase();
}

export function roleLabel(role, user) {
  if (role !== "organizer") return "Estudiante";
  return (user && user.roleTitle) || "Organización";
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "style") node.setAttribute("style", v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  [].concat(children).forEach((c) => c && node.append(c));
  return node;
}

export function avatarEl(user, size = "") {
  const uni = getUniversity(user.university);
  return el("span", {
    class: `avatar${size ? ` avatar-${size}` : ""}`,
    style: `--uni: ${uni.color}`,
    "aria-hidden": "true",
    text: initials(user.name),
  });
}

/* ---------- barra superior ---------- */

// El panel solo existe para organizadores: el resto no ve los enlaces que llevan a él.
function syncOrganizerLinks(user) {
  const show = isOrganizer(user);
  document.querySelectorAll('a[href$="admin.html"], a[href^="./admin.html"], a[href^="admin.html"]').forEach((a) => {
    a.hidden = !show;
    a.style.display = show ? "" : "none"; // .nav-link y .btn fijan display y pisarían [hidden]
  });
}

function closeAllMenus() {
  document.querySelectorAll(".session-menu").forEach((m) => {
    m.hidden = true;
  });
  document.querySelectorAll(".session-trigger").forEach((b) => b.setAttribute("aria-expanded", "false"));
}

function profileItem(profile, current) {
  const uni = getUniversity(profile.university);
  const isCurrent = current && current.id === profile.id;
  const btn = el(
    "button",
    {
      type: "button",
      role: "menuitemradio",
      "aria-checked": isCurrent ? "true" : "false",
      class: `session-item${isCurrent ? " is-current" : ""}`,
      "data-profile": profile.id,
    },
    [
      avatarEl(profile, "sm"),
      el("span", { class: "session-item-text" }, [
        el("span", { class: "session-item-name", text: profile.name }),
        el("span", {
          class: "session-item-meta",
          text: `${uni.shortName} · ${profile.role === "organizer" ? `${roleLabel(profile.role, profile)}${profile.club ? ` · ${profile.club}` : ""}` : "Estudiante"}`,
        }),
      ]),
    ]
  );
  return btn;
}

function renderNav() {
  const nav = document.querySelector(".nav-links");
  if (!nav) return;

  let slot = nav.querySelector("[data-session-slot]");
  if (!slot) {
    slot = el("div", { class: "session-slot", "data-session-slot": "" });
    nav.append(slot);
  }
  slot.replaceChildren();

  const user = getUser();
  syncOrganizerLinks(user);
  const onProfilePage = /perfil\.html$/.test(location.pathname);

  if (user) {
    const link = el("a", {
      class: `nav-link${onProfilePage ? " active" : ""}`,
      href: "perfil.html",
      "aria-current": onProfilePage ? "page" : null,
      text: "Mi perfil",
    });
    slot.append(link);
  }

  const menuId = "session-menu";
  const trigger = el("button", {
    type: "button",
    class: `session-trigger${user ? "" : " is-guest"}`,
    "aria-haspopup": "menu",
    "aria-expanded": "false",
    "aria-controls": menuId,
  });
  if (user) {
    trigger.setAttribute("aria-label", `Sesión de ${user.name}. Cambiar de perfil o cerrar sesión`);
    trigger.append(
      avatarEl(user, "sm"),
      el("span", { class: "session-trigger-name", text: user.name.split(" ")[0] }),
      el("span", { class: "session-caret", "aria-hidden": "true" })
    );
  } else {
    trigger.append(el("span", { text: "Entrar como…" }), el("span", { class: "session-caret", "aria-hidden": "true" }));
  }

  const menu = el("div", { class: "session-menu", id: menuId, role: "menu", "aria-label": "Perfiles demo" });
  menu.hidden = true;
  menu.append(
    el("p", {
      class: "session-menu-label",
      role: "presentation",
      text: user ? "Cambiar de perfil" : "Elige un perfil demo",
    })
  );
  DEMO_PROFILES.forEach((p) => menu.append(profileItem(p, user)));
  if (user) {
    menu.append(el("hr", { class: "session-sep", role: "separator" }));
    menu.append(el("a", { class: "session-item session-action", role: "menuitem", href: "perfil.html", text: "Mi perfil" }));
    menu.append(
      el("button", {
        type: "button",
        class: "session-item session-action is-danger",
        role: "menuitem",
        "data-logout": "",
        text: "Cerrar sesión",
      })
    );
  } else {
    menu.append(el("p", { class: "session-menu-note", role: "presentation", text: "Demo sin contraseña: los cambios se guardan en este navegador." }));
  }

  const items = () => [...menu.querySelectorAll('[role^="menuitem"]')];
  const open = (focusLast = false) => {
    closeAllMenus();
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const list = items();
    const target = focusLast ? list[list.length - 1] : list.find((i) => i.getAttribute("aria-checked") === "true") || list[0];
    target?.focus();
  };
  const close = (refocus = true) => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (refocus) trigger.focus();
  };

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.hidden) open();
    else close();
  });
  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      open();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      open(true);
    }
  });

  menu.addEventListener("keydown", (e) => {
    const list = items();
    const idx = list.indexOf(document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(idx + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(idx - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === "Tab") {
      close(false);
    }
  });

  menu.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = e.target.closest("[data-profile]");
    if (item) {
      close(false);
      login(item.dataset.profile);
      document.querySelector(".session-trigger")?.focus();
      return;
    }
    if (e.target.closest("[data-logout]")) {
      close(false);
      logout();
      document.querySelector(".session-trigger")?.focus();
    }
  });

  slot.append(el("div", { class: "session-wrap" }, [trigger, menu]));
}

function mountNav() {
  if (typeof document === "undefined") return;
  if (document.documentElement.dataset.seaSession === "mounted") return;
  document.documentElement.dataset.seaSession = "mounted";

  renderNav();
  onUserChange(renderNav);
  document.addEventListener("click", closeAllMenus);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountNav, { once: true });
  } else {
    mountNav();
  }
}
