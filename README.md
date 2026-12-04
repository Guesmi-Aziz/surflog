# SurfLog

Nuit de l'Info 2026, **sujet national** (Surfrider Foundation) : suivre l'activité des
surfeur·euse·s et leur exposition au milieu, et remonter à Surfrider les données qui appuient la
surveillance des eaux littorales toute l'année.

## Plan

| # | Étape | État |
|---|---|---|
| 1 | Modèle de données (fiche Surfrider), spots nationaux, conditions en direct avec cache | ✅ backend |
| 2 | Parcours « Session » mobile : chrono début/fin, saisie rapide (fréquentation, produits, pollution), hors ligne | ✅ |
| 3 | Page « Avant la session » : conditions en direct, marées, qualité officielle des eaux | ⏳ |
| 4 | « Mes stats » du surfeur (motivation, façon Strava) | ⏳ |
| 5 | Tableau de bord Surfrider : filtres, graphiques, export CSV/JSON | ⏳ |
| 6 | PWA et hors ligne, passe GreenSkill, README | ⏳ |

## Lancer

```bash
cd back-end  && npm install && npm start   # API sur http://localhost:3000/api
cd front-end && npm install && npm run dev # http://localhost:5173
```

Détails : [back-end/README.md](back-end/README.md), [front-end/README.md](front-end/README.md).
