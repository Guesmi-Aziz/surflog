# SurfLog — Frontend

React 19 + Vite, sans bibliothèque d'interface. Pensé pour un téléphone tenu avec les mains mouillées,
en plein soleil.

```bash
npm install
npm run dev     # http://localhost:5173 ; /api est redirigé vers le backend (localhost:3000)
npm run build
```

Variables (facultatives) : `VITE_API_URL` (défaut `/api`), `API_PROXY_TARGET` (dev, défaut
`http://localhost:3000`).

## Parcours

0. **Conditions** (avant la session) :
   - vagues, période et direction de la houle, vent et rafales, température de l'eau et de l'air ;
   - prochaines pleines et basses mers ;
   - graphique des 24 prochaines heures : vagues et marée dans deux graphiques qui partagent l'axe
     des heures, avec un détail de l'heure au toucher, au survol ou au clavier, et un tableau pour
     l'accessibilité ;
   - alerte après de fortes pluies (≥ 5 mm en 24 h) ;
   - classement officiel de l'eau, en rappelant qu'il ne repose que sur l'été ;
   - hors ligne, les dernières prévisions gardées sur le téléphone sont affichées avec leur date.
1. **Premier lancement** : un pseudo, jamais de nom réel.
2. **Session** :
   - le spot est choisi par GPS (spots les plus proches) ou par recherche, puis mémorisé ;
   - la bouée **« À l'eau »** lance le chrono ; il survit à un écran verrouillé ou à un rechargement
     (stocké sur le téléphone) ;
   - **« Sortir de l'eau »** l'arrête.
3. **Après la session**, la fiche Surfrider en quelques touches :
   - déchets et signes de pollution ;
   - fréquentation (compteurs « non compté » par défaut, différent de 0) ;
   - produits utilisés, remarque.
   Les heures viennent du chrono et peuvent être corrigées. Le brouillon est gardé tant qu'il n'est pas
   envoyé.
4. **Session déjà faite** : même fiche, avec les heures à saisir (remplace la fiche papier).
5. **Mes sessions** :
   - historique avec les conditions de mer relevées automatiquement ;
   - signalement de symptômes plus tard, avec un consentement explicite.

6. **Mes stats** (façon Strava) :
   - série de semaines d'affilée à l'eau et temps par semaine sur 12 semaines ;
   - totaux, mois en cours comparé au précédent, records (plus longue session, plus grosses
     vagues, eau la plus froide), hauteur des vagues surfées, spots ;
   - ce que ses sessions apportent à Surfrider (fiches, sessions hors saison de baignade,
     signalements, suivis santé) et les sessions en cours de vérification.

## Espace Surfrider (`/surfrider`)

Écran large, pour les analystes, sans la barre d'onglets du surfeur.

- **Tableau de bord** : temps d'exposition cumulé à la Côte des Basques (le chiffre vérifié par Data
  Detective) avec son état de vérification, détail par jour (les jours avec une anomalie non résolue
  sont marqués), pollution vue, symptômes (totaux), produits, fréquentation, export CSV/JSON.
- **Vérification des données** : règle de calcul, résultat initial et actuel côte à côte, anomalies,
  sessions sources (lignes concernées surlignées), historique des décisions.
- **Anomalie** : explication, preuves (valeurs en cause surlignées), simulation avant / après
  calculée par le serveur, décision avec motif obligatoire. Le nom de l'analyste est gardé sur
  l'appareil.

## Hors ligne et installation (PWA)

- **Application installable** : manifeste, icônes générées depuis la bouée
  (`python3 scripts/make-icons.py`), raccourcis Conditions et Mes stats.
- **Service worker** (`public/sw.js`, écrit à la main, sans dépendance), actif seulement dans le
  build de production. Il garde l'interface sur le téléphone, donc l'application s'ouvre sans
  réseau dès la première visite (vérifié en coupant le serveur). Il ne met jamais l'API en cache :
  l'application garde déjà ses propres données, avec leur date.
- **Pages Surfrider** chargées à la demande : les surfeur·euse·s ne les téléchargent pas.
- **Chrono** : il ne se redessine pas quand l'écran est éteint.
- **Sessions sans réseau** : la session est gardée dans une file sur le téléphone. Elle est
  renvoyée au retour de la connexion (événement `online`) ou au prochain lancement. Chaque session porte un
  `clientId` : le serveur ne l'enregistre jamais deux fois.

## Choix visuels

- **Papier de carte marine** (`#E3EFF2`) et encre Atlantique (`#123B4F`).
- **Un seul élément fort** : la bouée jaune qui lance et arrête le chrono. Pendant la session, l'écran
  passe en eau profonde.
- **Typographies** :
  - *Atkinson Hyperlegible*, conçue pour la lisibilité, pour le texte ;
  - *Big Shoulders Display*, façon signalétique de plage, pour les titres et le chrono.
  Les polices sont embarquées : pas d'appel à un service externe.
- **Accessibilité** :
  - cibles tactiles d'au moins 44 px ;
  - focus visible ;
  - `prefers-reduced-motion` respecté ;
  - lien d'évitement.
