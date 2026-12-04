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
