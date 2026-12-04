/**
 * Lists of values the app collects. The products and attendance fields follow
 * the Surfrider form (sujet national, "Les données suivies par Surfrider").
 * Served by GET /api/reference so the frontend builds its forms from them.
 */

export const ACTIVITIES = [
  { code: 'surf', label: 'Surf' },
  { code: 'longboard', label: 'Longboard' },
  { code: 'bodyboard', label: 'Bodyboard' },
  { code: 'bodysurf', label: 'Bodysurf' },
  { code: 'kitesurf', label: 'Kitesurf' },
  { code: 'windsurf', label: 'Planche à voile' },
  { code: 'wingfoil', label: 'Wingfoil' },
  { code: 'paddle', label: 'Stand up paddle' },
  { code: 'nage', label: 'Nage en mer' },
  { code: 'autre', label: 'Autre' },
];

/** "Produits utilisés dans la journée" — exactly the Surfrider list. */
export const PRODUCTS = [
  { code: 'creme_solaire', label: 'Crème solaire' },
  { code: 'parfum_deodorant', label: 'Parfum / Déodorant' },
  { code: 'creme_hydratante', label: 'Crème hydratante' },
  { code: 'maquillage', label: 'Maquillage' },
  { code: 'essence', label: 'Essence' },
  { code: 'cigarette', label: 'Cigarette' },
  { code: 'engrais_pesticides', label: 'Engrais / pesticides' },
  { code: 'peintures', label: 'Peintures' },
  { code: 'autre', label: 'Autre' },
];

/** "Fréquentation du spot" — counts estimated by the waterman. */
export const ATTENDANCE = [
  { code: 'swimmers', label: 'Baigneurs' },
  { code: 'nauticalUsers', label: "Pratiquants d'activités nautiques" },
  { code: 'boatsFishing', label: 'Bateaux de pêche' },
  { code: 'boatsLeisure', label: 'Bateaux de loisir' },
  { code: 'boatsSailing', label: 'Bateaux à voiles' },
];

/** Visible pollution (bacteriological and chemical signs, waste). */
export const POLLUTION_SIGNS = [
  { code: 'dechets_plastiques', label: 'Déchets plastiques' },
  { code: 'megots', label: 'Mégots' },
  { code: 'dechets_volumineux', label: 'Déchets volumineux (bois, ferraille…)' },
  { code: 'mousse', label: 'Mousse suspecte' },
  { code: 'hydrocarbures', label: 'Irisations / hydrocarbures' },
  { code: 'eau_coloree', label: 'Eau trouble ou colorée' },
  { code: 'odeur', label: "Odeur d'égout" },
  { code: 'rejet', label: 'Rejet ou écoulement visible' },
  { code: 'algues', label: "Prolifération d'algues" },
  { code: 'autre', label: 'Autre' },
];

/** Symptoms after a session (the three most cited by surfers, plus related ones). */
export const SYMPTOMS = [
  { code: 'otite', label: 'Otite / douleur à l’oreille' },
  { code: 'gastro', label: 'Gastro-entérite' },
  { code: 'irritation_cutanee', label: 'Irritation cutanée' },
  { code: 'conjonctivite', label: 'Irritation des yeux' },
  { code: 'orl', label: 'Sinusite / gorge' },
  { code: 'autre', label: 'Autre' },
];

export const WASTE_LEVELS = [
  { code: 'aucun', label: 'Aucun' },
  { code: 'quelques', label: 'Quelques-uns' },
  { code: 'beaucoup', label: 'Beaucoup' },
];

export const codes = (list) => new Set(list.map((x) => x.code));
