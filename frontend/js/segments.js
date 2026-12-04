// Dígitos de siete segmentos para SEA Avisos (ver css/world.css, clase .seg).
// segHTML("07·12") devuelve el SVG; renderSegments() pinta todo [data-seg="..."].
// Admite 0-9, espacio, "-", ":" y "·" (separadores como celdas propias).

const SEGMENTS = {
  a: "2,0 18,0 15,3 5,3",
  b: "18.5,0.8 20,2.5 20,16.5 18.5,17.5 17,16 17,3.5",
  c: "18.5,18.5 20,19.5 20,33.5 18.5,35.2 17,32.5 17,20",
  d: "5,33 15,33 18,36 2,36",
  e: "1.5,18.5 3,20 3,32.5 1.5,35.2 0,33.5 0,19.5",
  f: "1.5,0.8 3,3.5 3,16 1.5,17.5 0,16.5 0,2.5",
  g: "3,16.5 17,16.5 18.5,18 17,19.5 3,19.5 1.5,18",
};

const DIGITS = {
  0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg",
  5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg",
  "-": "g", " ": "",
};

function digitSvg(ch) {
  const lit = DIGITS[ch] ?? "";
  const polys = Object.entries(SEGMENTS)
    .map(([k, pts]) => `<polygon points="${pts}" class="${lit.includes(k) ? "s-on" : "s-off"}"/>`)
    .join("");
  return `<svg viewBox="0 0 20 36" aria-hidden="true">${polys}</svg>`;
}

function sepSvg(ch) {
  const dots =
    ch === ":"
      ? '<rect x="0" y="9" width="3.4" height="3.4" class="s-on"/><rect x="0" y="23" width="3.4" height="3.4" class="s-on"/>'
      : '<rect x="0" y="32.6" width="3.4" height="3.4" class="s-on"/>';
  return `<svg viewBox="0 0 3.4 36" aria-hidden="true">${dots}</svg>`;
}

/** Marcado de una cifra en segmentos. `label` es el texto accesible (p. ej. "7 de diciembre"). */
export function segHTML(value, { label = "", className = "" } = {}) {
  const text = String(value);
  const cells = [...text].map((ch) => (ch === ":" || ch === "·" || ch === "." ? sepSvg(ch) : digitSvg(ch))).join("");
  const aria = label || text;
  return `<span class="seg ${className}" role="img" aria-label="${aria.replace(/"/g, "&quot;")}">${cells}</span>`;
}

/** Pinta todos los elementos con data-seg="valor" (y data-seg-label opcional). */
export function renderSegments(root = document) {
  root.querySelectorAll("[data-seg]").forEach((el) => {
    el.outerHTML = segHTML(el.dataset.seg, {
      label: el.dataset.segLabel || el.dataset.seg,
      className: el.className || "",
    });
  });
}

/** Fecha ISO -> { day: "07", month: "12", time: "17:30", label } en hora local. */
export function segDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return {
    day: pad(d.getDate()),
    month: pad(d.getMonth() + 1),
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    label: new Intl.DateTimeFormat("es-ES", { dateStyle: "full", timeStyle: "short" }).format(d),
  };
}

/** Días que faltan hasta la fecha (0 si es hoy o ya pasó). */
export function daysUntil(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  const ms = d.setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0);
  return Math.max(0, Math.round(ms / 86400000));
}
