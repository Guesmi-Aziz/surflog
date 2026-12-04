/**
 * Downloads the official list of French bathing sites and keeps the coastal ones
 * (sea water) in data/sources/spots-cotiers.json. The file is committed so the
 * app works offline; run this script again only to refresh it (yearly dataset).
 *
 * Source: data.gouv.fr "Qualité des sites de baignade" (TACCT, Licence Ouverte 2.0).
 */
import { writeFileSync } from 'node:fs';
import { spotId } from '../domain/spots.js';

const DATASET = 'https://www.data.gouv.fr/datasets/qualite-des-sites-de-baignade-1/';
const CSV = 'https://static.data.gouv.fr/resources/qualite-des-sites-de-baignade-1/20260709-081710/qualite-sites-baignade.csv';
const OUT = new URL('../../data/sources/spots-cotiers.json', import.meta.url);
const EXPECTED_COLUMNS = 18;

const res = await fetch(CSV);
if (!res.ok) throw new Error(`${res.status} on ${CSV}`);
const [header, ...lines] = (await res.text()).trim().split('\n');
const cols = header.trim().split(';');
if (cols.length !== EXPECTED_COLUMNS) throw new Error(`Format inattendu : ${cols.length} colonnes`);

const spots = [];
for (const line of lines) {
  const values = line.trim().split(';');
  if (values.length !== EXPECTED_COLUMNS) throw new Error(`Ligne mal formée : ${line}`);
  const r = Object.fromEntries(values.map((v, i) => [cols[i], v]));
  if (r.type_eau_norm !== 'COTIERE') continue;
  spots.push({
    id: spotId(r.code_geographique, r.nom_site),
    name: r.nom_site,
    commune: r.libelle_geographique,
    communeCode: r.code_geographique,
    departmentCode: r.departement,
    department: r.libelle_departement,
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    officialQuality: r.qualite,
    dataStatus: r.statut_donnees,
  });
}

const ids = new Set(spots.map((s) => s.id));
if (ids.size !== spots.length) throw new Error('Identifiants de spots non uniques');

writeFileSync(
  OUT,
  JSON.stringify({
    source: 'Qualité des sites de baignade (data.gouv.fr)',
    publisher: 'TACCT',
    license: 'Licence Ouverte 2.0',
    url: DATASET,
    note: 'Classement officiel établi sur les prélèvements de la saison balnéaire (été) uniquement.',
    fetchedAt: new Date().toISOString(),
    spots,
  }) + '\n',
);
console.log(`${spots.length} sites de baignade côtiers enregistrés.`);
