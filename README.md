# SurfLog

Nuit de l'Info 2026, **sujet national** (Surfrider Foundation) : suivre l'activité des
surfeur·euse·s et leur exposition au milieu, et remonter à Surfrider les données qui appuient la
surveillance des eaux littorales toute l'année.

**Application en ligne : https://surflog.vercel.app**

| Pour | Adresse |
|---|---|
| Les surfeur·euse·s (sur téléphone) | https://surflog.vercel.app |
| Surfrider : tableau de bord et Data Detective (sur ordinateur) | https://surflog.vercel.app/surfrider |
| Vérification d'un résultat | https://surflog.vercel.app/surfrider/verification |

Pour voir « Mes stats » remplies, choisir le pseudo d'un surfeur de la démo, par exemple `lea.b`.
Les sessions et décisions ajoutées en ligne sont réinitialisées régulièrement (voir
[Déploiement](#déploiement-vercel)) ; les données de démo restent identiques.

Dossier de rendu : [docs/rendu/SurfLog-rendu.pdf](docs/rendu/SurfLog-rendu.pdf).

## Plan

| # | Étape | État |
|---|---|---|
| 1 | Modèle de données (fiche Surfrider), spots nationaux, conditions en direct avec cache | ✅ backend |
| 2 | Parcours « Session » mobile : chrono début/fin, saisie rapide (fréquentation, produits, pollution), hors ligne | ✅ |
| 3 | Page « Avant la session » : conditions en direct, marées, qualité officielle des eaux | ✅ |
| 4 | Espace Surfrider : tableau de bord, export CSV/JSON, **Data Detective** (défi BGH Experts & Conseils) | ✅ |
| 5 | « Mes stats » du surfeur (motivation, façon Strava) | ✅ |
| 6 | PWA et hors ligne, passe GreenSkill, README | ✅ |

## Lancer

```bash
cd back-end  && npm install && npm start   # API sur http://localhost:3000/api
cd front-end && npm install && npm run dev # http://localhost:5173
```

Version de production (installable, hors ligne) :

```bash
cd front-end && npm run build && npm run preview  # http://localhost:4173
```

Espace Surfrider : http://localhost:5173/surfrider (carte « À quoi servent vos sessions » sur l'accueil).
`npm run seed` (dans `back-end`) remet la démo à zéro. Pour voir « Mes stats » remplies, prendre
le pseudo d'un surfeur de la démo (par exemple `lea.b` ou `inaki.z`).

## Déploiement (Vercel)

`vercel.json` construit le front-end (fichiers statiques) et sert toute l'API Express comme une
seule fonction (`api/index.js`). Vercel n'a pas de disque persistant : la base SQLite est en
mémoire, chargée au démarrage de chaque instance (spots officiels et démo, environ 0,1 s). Les
sessions envoyées vivent aussi longtemps que l'instance : suffisant pour une démonstration, une
vraie mise en production demanderait une base hébergée.

En ligne sur https://surflog.vercel.app, redéployé à chaque `git push` sur `main`.

Pour un nouveau projet, sur vercel.com : *Add New → Project*, importer le dépôt GitHub, garder le dossier racine `./`
et le préréglage *Other* (tout est dans `vercel.json`), puis *Deploy*. Vérifier ensuite
`/api/health`.

## Défi « Data Detective » (BGH Experts & Conseils)

Le contrôle porte sur un résultat déjà affiché dans le tableau de bord Surfrider : le **temps
d'exposition cumulé** des surfeur·euse·s à la Côte des Basques en novembre 2026 (101 h 52 sur
65 sessions), un chiffre qui sert à montrer à Surfrider combien de temps des personnes sont dans
une eau que personne n'analyse hors saison.

Depuis ce chiffre, bouton « Vérifier ce résultat » :

1. **D'où il vient** : la règle de calcul, les valeurs qui l'alimentent et les 65 sessions sources,
   telles que reçues.
2. **Rejouer une incohérence** : chaque session est valide prise seule (le contrôle à la source est
   fait à la saisie) ; les contrôles comparent donc les sessions entre elles.
   - **Doublon** : la même session envoyée deux fois (chrono puis saisie à la main, `clientId`
     différents) : −1 h 20.
   - **Durée incohérente** : un chrono pas arrêté, plus de 4 h d'affilée dans l'eau (l'heure du
     coucher du soleil au spot est donnée comme preuve) ; durée remplacée par la médiane de la
     personne : −7 h 07.
   La simulation est calculée par le serveur, sans rien modifier, et compare le résultat initial au
   résultat estimé.
3. **Décider** : accepter la correction, la laisser à vérifier, ou dire que ce n'est pas une erreur,
   avec un motif obligatoire et un nom. L'historique est en ajout seul, le résultat initial reste
   affiché à côté du résultat actuel, et l'export indique la fiabilité de chaque ligne.

Une session envoyée depuis l'application est contrôlée tout de suite : saisir deux fois la même
session en novembre à la Côte des Basques crée une nouvelle anomalie.

## Sobriété (GreenSkill)

Le projet est passé au skill GreenSkill : 6 corrections, mesurées quand c'était possible (par
exemple, « spots près de moi » est 22 fois plus rapide, à résultats identiques). Rapport :
[docs/rapport-greenskill.md](docs/rapport-greenskill.md).

## Dossier de rendu

[docs/rendu/SurfLog-rendu.pdf](docs/rendu/SurfLog-rendu.pdf) (6 pages). Pour le refaire, avec les deux
serveurs lancés en version de production sur une base de démo neuve :

```bash
node docs/rendu/captures.mjs                         # captures de l'application réelle
python3 docs/rendu/generer_pdf.py --url https://…    # PDF (Chrome headless)
```

Détails : [back-end/README.md](back-end/README.md), [front-end/README.md](front-end/README.md).
