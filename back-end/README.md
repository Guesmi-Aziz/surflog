# SurfLog — Backend

Node ≥ 22.13, Express, SQLite intégré (`node:sqlite`, rien à compiler).

```bash
npm install
npm start                    # http://localhost:3000/api (base créée et remplie au premier lancement)
npm test                     # base en mémoire, Open-Meteo remplacé par un faux
npm run fetch:spots          # rafraîchir les spots officiels (jeu de données annuel)
npm run snapshot:conditions  # enregistrer des conditions réelles pour les spots de démo (secours hors ligne)
npm run seed                 # remettre la démo Surfrider à zéro (sessions, anomalies, décisions)
npm run generate:demo        # régénérer data/seed/sessions-demo.json (déterministe)
```

## Données

| Donnée | Stratégie | Source |
|---|---|---|
| 2 054 sites de baignade **côtiers** (métropole + outre-mer) et leur classement officiel | **Téléchargée**, versionnée dans `data/sources/spots-cotiers.json` | [data.gouv.fr — Qualité des sites de baignade](https://www.data.gouv.fr/datasets/qualite-des-sites-de-baignade-1/) (TACCT, Licence Ouverte 2.0) |
| Vagues, houle, température de l'eau, hauteur d'eau (marée), vent, météo | **API en direct**, cache d'1 h par spot dans SQLite | [Open-Meteo](https://open-meteo.com/) Marine + Forecast (CC BY 4.0, sans clé) |
| Secours hors ligne pour la démo | `data/sources/conditions-snapshot.json` (10 spots Côte basque et Landes) | Open-Meteo |
| Sessions | Collectées par l'application | — |
| Sessions de démo (65, Côte des Basques, novembre 2026) | Générées à partir des conditions réelles du mois, avec 2 erreurs plantées | `src/scripts/generateDemo.js` |

Le classement officiel repose uniquement sur les prélèvements de **l'été**. La surveillance toute
l'année est justement ce que demande Surfrider.

### Conditions en direct

- **Cache** : au plus un appel à Open-Meteo par spot et par heure (`CONDITIONS_TTL_MIN`). Les
  requêtes simultanées pour un même spot partagent le même appel.
- **Secours** : si Open-Meteo est injoignable, la dernière réponse enregistrée est servie avec
  `stale: true` et `fetchedAt`. Sans aucune réponse enregistrée : `503`.
- **Marées** : pleines et basses mers calculées à partir de la hauteur d'eau horaire du modèle
  marin, au point de grille au large le plus proche du spot. Indicatives à l'heure près ; le
  marnage est faible en Méditerranée.
- **Cache navigateur** : `Cache-Control: private, max-age` jusqu'à la prochaine heure locale ou
  l'expiration du cache serveur (la réponse est identique jusque-là) ; `no-cache` pour des données
  périmées.
- **Fenêtre** : `past_days=1`, pour qu'une session saisie le lendemain récupère ses conditions ;
  `timezone=auto` pour l'outre-mer.

## Modèle de session (fiche Surfrider)

| Fiche | Champ de l'API |
|---|---|
| Ville, Spot | `spotId` (la ville est la commune du spot) |
| Nom du Waterman | `waterman` (pseudonyme) |
| Date, heure de début, heure de fin | `date`, `startTime`, `endTime` |
| Durée (hh:mm) | `declaredDuration`, ou calculée à partir des heures / mesurée par le chrono (`timer: true`) |
| Fréquentation | `attendance.{swimmers, nauticalUsers, boatsFishing, boatsLeisure, boatsSailing}` |
| Produits utilisés | `products[]` (les 9 éléments de la fiche) + `productsOther` |
| Pollution visible | `pollution[]`, `wasteLevel`, `notes` |
| Symptômes (plus tard) | `PATCH /sessions/:id/health` avec `healthConsent: true` |
| Conditions | copiées automatiquement depuis Open-Meteo à l'heure de début |

Règles :
- **Contrôle à la source** : une durée incohérente (écart de plus de 15 min avec les heures), une fin
  avant le début, une date dans le futur ou un code inconnu donnent un `400` qui liste tous les
  problèmes.
- **Synchronisation hors ligne** : l'application génère un `clientId`. Une session renvoyée avec le
  même `clientId` n'est pas dupliquée (`200`, `created: false`).
- **Données de santé (RGPD)** : les symptômes ne sont enregistrés qu'avec un accord explicite, et
  seul·e l'auteur·e de la session peut les ajouter. Il n'y a pas encore d'authentification : le
  contrôle de l'auteur·e porte sur le pseudonyme. Les routes de lecture ne renvoient donc jamais les
  symptômes, seulement `healthReported`. Surfrider les obtiendra sous forme agrégée.

## API (`/api`)

| Méthode | Route | Notes |
|---|---|---|
| GET | `/reference` | Listes : activités, produits, fréquentation, pollution, symptômes |
| GET | `/spots?near=lat,lon` / `?q=` / `?department=` | `limit` ≤ 100 ; jamais la liste complète d'un coup |
| GET | `/spots/:id` | Détail + classement officiel |
| GET | `/spots/:id/conditions` | `current`, `hourly` (J → J+2), `tides.upcoming`, `rainLast24h` (mm), `stale`, `fetchedAt` |
| GET | `/surfers/:waterman/stats` | « Mes stats » : totaux, 12 dernières semaines, série de semaines, records, vagues, spots, contribution ; corrections Data Detective appliquées |
| GET | `/sessions?waterman=` | Historique (ou dernières sessions reçues), sans les symptômes |
| GET | `/sessions/:id` | Sans les symptômes |
| POST | `/sessions` | `201` si créée, `200` si déjà reçue (même `clientId`) |
| PATCH | `/sessions/:id/health` | `{ waterman, symptoms[], healthConsent: true }` |

### Espace Surfrider

| Méthode | Route | Notes |
|---|---|---|
| GET | `/surfrider/results/:id/insights` | Pollution, produits, symptômes (totaux), fréquentation ; sessions exclues retirées |
| GET | `/surfrider/results/:id/export?format=csv\|json` | Une ligne par session, pseudonyme remplacé par `S-xxxxxxxx`, colonne `fiabilite`, pas de symptômes |

### Data Detective

| Méthode | Route | Notes |
|---|---|---|
| GET | `/data-detective/results/:id` | Résultat initial et actuel, règle, entrées, détail par jour, statistiques |
| GET | `/data-detective/results/:id/sources` | Sessions sources et description des champs |
| GET | `/data-detective/results/:id/anomalies` | Anomalies détectées et leur statut |
| GET | `/data-detective/anomalies/:id` | Explication, preuves, correction proposée |
| POST | `/data-detective/anomalies/:id/simulate` | `{ resultId }` → avant / après, sans rien modifier |
| POST | `/data-detective/anomalies/:id/decision` | `{ decision: ACCEPT\|REVIEW\|REJECT, reason, user }` → `201` ; `409` si déjà tranchée |
| GET | `/data-detective/results/:id/history` | Historique des décisions, en ajout seul |

Principes : les sessions ne sont jamais modifiées. Une correction acceptée est un effet (exclure une
session, remplacer une durée) appliqué au moment du calcul ; le résultat initial est donc toujours
recalculable. Les anomalies sont recalculées à chaque nouvelle session, avec une empreinte stable
pour ne pas perdre les décisions. `À vérifier` n'est pas définitif : on peut trancher plus tard.

« Mes stats » suit les mêmes corrections que Surfrider : un doublon accepté n'est compté qu'une
fois, une durée corrigée remplace l'ancienne. Une session dont l'anomalie est encore ouverte reste
comptée mais ne peut pas être un record (un chrono oublié n'est pas une performance).

Erreurs : toujours `{ message }`, en français.
