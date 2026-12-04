export const UNIVERSITIES = {
  uc3m: {
    id: "uc3m",
    name: "Universidad Carlos III",
    shortName: "UC3M",
    color: "#1F3A93",
  },
  upm: {
    id: "upm",
    name: "Universidad Politécnica de Madrid",
    shortName: "UPM",
    color: "#0072CE",
  },
  icade: {
    id: "icade",
    name: "Comillas ICADE",
    shortName: "ICADE",
    color: "#8C1D40",
  },
  ucjc: {
    id: "ucjc",
    name: "Universidad Camilo José Cela",
    shortName: "UCJC",
    color: "#E35205",
  },
  ucm: {
    id: "ucm",
    name: "Universidad Complutense",
    shortName: "UCM",
    color: "#B4182D",
  },
  uem: {
    id: "uem",
    name: "Universidad Europea",
    shortName: "UEM",
    color: "#00A19A",
  },
  cunef: {
    id: "cunef",
    name: "CUNEF",
    shortName: "CUNEF",
    color: "#111827",
  },
};

export const UNIVERSITY_LIST = Object.values(UNIVERSITIES);

export function getUniversity(id) {
  return (
    UNIVERSITIES[id] || {
      id: id || "other",
      name: id || "Universidad",
      shortName: (id || "SEA").toUpperCase(),
      color: "#4B5563",
    }
  );
}

const UNIVERSITY_LOGOS = {
  // UC3M: escudo azul marino con corona académica geométrica y siglas C3
  uc3m: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#1F3A93"/>` +
    `<path d="M5 7.5L8 5.2L12 7L16 5.2L19 7.5" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<line x1="6" y1="9.2" x2="18" y2="9.2" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/>` +
    `<text x="12" y="18.2" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="9.5" font-weight="800" letter-spacing="-0.3">C3</text>` +
    `</svg>`,

  // UPM: emblema azul politécnico con vértice técnico superior y siglas UPM
  upm: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#0072CE"/>` +
    `<polygon points="12,3.2 18.8,7.4 5.2,7.4" fill="#FFFFFF" fill-opacity="0.28"/>` +
    `<line x1="4.5" y1="8.8" x2="19.5" y2="8.8" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.1"/>` +
    `<text x="12" y="17.8" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="7.4" font-weight="800" letter-spacing="-0.2">UPM</text>` +
    `</svg>`,

  // ICADE: blasón heráldico granate con contorno de escudo interior y monograma IC
  icade: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#8C1D40"/>` +
    `<path d="M5 4.5H19V12.5C19 16.6 15.8 19.3 12 20.6C8.2 19.3 5 16.6 5 12.5V4.5Z" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.2"/>` +
    `<text x="12" y="15.3" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="9" font-weight="800" letter-spacing="0.2">IC</text>` +
    `</svg>`,

  // UCJC: emblema naranja con trazo diagonal moderno y siglas CJ
  ucjc: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#E35205"/>` +
    `<path d="M14.5 0H24V9.5L14.5 0Z" fill="#FFFFFF" fill-opacity="0.24"/>` +
    `<rect x="3" y="3" width="18" height="18" rx="3" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1"/>` +
    `<text x="12" y="16.2" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="9.5" font-weight="800" letter-spacing="-0.2">CJ</text>` +
    `</svg>`,

  // UCM: escudo carmesí complutense con doble arco clásico superior y siglas UCM
  ucm: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#B4182D"/>` +
    `<path d="M6 8.2C7.8 5.4 16.2 5.4 18 8.2" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.4" stroke-linecap="round"/>` +
    `<circle cx="12" cy="5.1" r="1.2" fill="#FFFFFF" fill-opacity="0.9"/>` +
    `<text x="12" y="17.8" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="7.4" font-weight="800" letter-spacing="-0.2">UCM</text>` +
    `</svg>`,

  // UEM: emblema turquesa con chevron dinámico inferior y siglas UE
  uem: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#00A19A"/>` +
    `<path d="M5 18.6L12 20.8L19 18.6" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<text x="12" y="14.8" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="9.5" font-weight="800" letter-spacing="-0.2">UE</text>` +
    `</svg>`,

  // CUNEF: emblema negro institucional con doble filete arquitectónico y monograma CF
  cunef: (px) =>
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="#111827"/>` +
    `<line x1="4.5" y1="5.2" x2="19.5" y2="5.2" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="1.3" stroke-linecap="round"/>` +
    `<line x1="4.5" y1="19" x2="19.5" y2="19" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.1" stroke-linecap="round"/>` +
    `<text x="12" y="15.5" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="9.2" font-weight="800" letter-spacing="0.2">CF</text>` +
    `</svg>`,
};

export function getUniversityLogo(id, { size = 18 } = {}) {
  const px = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 18;
  const key = typeof id === "string" ? id.toLowerCase() : "";
  const builder = UNIVERSITY_LOGOS[key];
  if (builder) {
    return `<span class="uni-logo" aria-hidden="true">${builder(px)}</span>`;
  }

  const uni = getUniversity(id);
  const rawLabel = (uni.shortName || "SEA").replace(/[^A-Z0-9]/gi, "").slice(0, 3).toUpperCase() || "SEA";
  const fontSize = rawLabel.length <= 2 ? 9.2 : 7.4;
  return (
    `<span class="uni-logo" aria-hidden="true">` +
    `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="24" height="24" rx="5" fill="${uni.color}"/>` +
    `<rect x="2.5" y="2.5" width="19" height="19" rx="3" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1"/>` +
    `<text x="12" y="15.4" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="${fontSize}" font-weight="800">${rawLabel}</text>` +
    `</svg>` +
    `</span>`
  );
}
