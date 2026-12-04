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

// Logos oficiales de cada universidad (iconos de sus webs y Wikimedia Commons)
const UNIVERSITY_LOGOS = {
  uc3m: "img/unis/uc3m.svg",
  upm: "img/unis/upm.png",
  icade: "img/unis/icade.png",
  ucjc: "img/unis/ucjc.png",
  ucm: "img/unis/ucm.png",
  uem: "img/unis/uem.png",
  cunef: "img/unis/cunef.png",
};

export function getUniversityLogo(id, { size = 18 } = {}) {
  const px = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 18;
  const key = typeof id === "string" ? id.toLowerCase() : "";
  const src = UNIVERSITY_LOGOS[key];
  if (src) {
    return (
      `<span class="uni-logo" aria-hidden="true">` +
      `<img src="${src}" width="${px}" height="${px}" alt="" loading="lazy" decoding="async">` +
      `</span>`
    );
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
