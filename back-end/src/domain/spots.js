/** Removes accents and lower-cases, for ids and accent-insensitive search. */
export const normalize = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Stable id: INSEE commune code + slug of the official site name (unique in the dataset). */
export const spotId = (communeCode, name) =>
  `${communeCode}-${normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

/** The open dataset writes site names in upper case without accents: "COTE DES BASQUES" → "Cote Des Basques". */
const DISPLAY = {
  'COTE DES BASQUES': 'Côte des Basques',
  'GRANDE PLAGE SUD (CASINO)': 'Grande Plage Sud (Casino)',
  'GRANDE PLAGE NORD (PALAIS)': 'Grande Plage Nord (Palais)',
};
const SMALL_WORDS = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'en', 'sur', 'aux', 'au']);
const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1);

export function spotLabel(name) {
  if (DISPLAY[name]) return DISPLAY[name];
  return name
    .toLowerCase()
    .split(/(\s+|[()\-/])/)
    .map((w, i) => {
      const elided = w.match(/^([dl])'(.+)$/); // d'or → d'Or, l'ocean → L'Ocean
      if (elided) return `${i > 0 ? elided[1] : elided[1].toUpperCase()}'${capitalize(elided[2])}`;
      return i > 0 && SMALL_WORDS.has(w) ? w : capitalize(w);
    })
    .join('');
}

/** Official classification labels, as shown to users. */
export const QUALITY_LABELS = {
  Excellent: 'Excellente',
  Bon: 'Bonne',
  Suffisant: 'Suffisante',
  Insuffisant: 'Insuffisante',
  'Non classé': 'Non classé',
};

/** Great-circle distance in km. */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
