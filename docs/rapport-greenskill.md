# 🌱 Rapport GreenSkill : SurfLog

Passe du skill `greenskill-analyser` sur tout le projet (back-end Node/Express + `node:sqlite`,
front-end React/Vite), le 04/12/2026.

**Résumé :** 6 problèmes corrigés (🔴 1, 🟠 4, 🟡 1), 2 suggestions non appliquées.
Le scanner a remonté 47 candidats ; la plupart sont des faux positifs (scripts lancés une fois à la
main, boucles bornées à quelques éléments, écouteurs du service worker qui vivent autant que lui).

| # | Gravité | Fichier | Problème | Ressource | Correction | Gain |
|---|---|---|---|---|---|---|
| 1 | 🔴 | `back-end/src/services/spotService.js` | « Spots près de moi » : à chaque requête, lecture des 2 054 spots (toutes colonnes), copie de chaque ligne, tri complet pour en garder 10 | Base, CPU, mémoire | Coordonnées lues une fois au démarrage, distances dans un `Float64Array`, sélection des k plus proches sans tout trier, puis k lectures par clé primaire | **9,7 ms → 0,43 ms par requête (×22,6)**, mesuré |
| 2 | 🟠 | `back-end/src/services/dataDetectiveService.js` | Chaque nouvelle session relançait tous les contrôles Data Detective, même hors du spot et de la période contrôlés (la quasi-totalité des sessions en France) | Base, CPU | Contrôle limité aux résultats que la session concerne | **0,53 ms → 0,004 ms** par session hors périmètre, mesuré |
| 3 | 🟠 | `back-end/src/routes/api.js`, `conditionsService.js` | Le serveur garde les conditions 1 h, mais le navigateur les redemandait à chaque visite de l'onglet | Réseau | `Cache-Control: private, max-age` = temps pendant lequel la réponse reste identique (prochaine heure locale ou expiration du cache), `no-cache` si données périmées | 1 requête et **22,7 Ko** évités par visite dans la fenêtre (taille mesurée, sans compression) ; 0 octet transféré vérifié dans Chrome |
| 4 | 🟠 | `front-end/src/pages/SessionPage.jsx` | Chrono redessiné chaque seconde même écran éteint, téléphone dans le sac pendant toute la session | CPU, batterie | Pause quand la page est cachée (`visibilitychange`), mise à jour immédiate au retour | ~3 600 rendus par heure de session évités (estimation) |
| 5 | 🟡 | `front-end/src/App.jsx` | Les pages Surfrider (analystes, sur ordinateur) étaient dans le bundle téléchargé par chaque surfeur | Réseau | `React.lazy` : chargées seulement quand on ouvre l'espace Surfrider ; message clair si le chargement échoue (hors ligne, nouvelle version déployée) | 104,1 → 101,0 Ko gzip pour le surfeur, mesuré au build |
| 6 | 🟠 | `front-end/public/sw.js`, `vite.config.js` | Le cache du service worker n'était vidé que si l'on changeait `VERSION` à la main : à chaque déploiement oublié, les anciens fichiers `/assets/*` restaient sur le téléphone | Stockage du téléphone | Empreinte du build injectée dans `sw.js` au build : chaque nouvelle version installe un nouveau service worker, qui supprime l'ancien cache | Ancien cache supprimé à chaque version, sans action manuelle |

## Détail des corrections

**1. Spots près de moi.**
Avant : `all.all().map((r) => ({ ...r, distance })).sort(...)` puis `slice(0, 10)`.
Après : `distances[i] = distanceKm(...)` sur un index chargé une fois, puis `smallest(distances, k)`
et `byId.get(id)` pour les k spots.
L'ancienne version lisait et copiait toute la table à chaque ouverture de l'onglet Session.
L'invalidation est simple : les spots ne changent qu'à l'import du jeu de données officiel, au
démarrage. Les égalités de distance gardent l'ordre de la table, comme le tri stable d'avant.

**2. Contrôles Data Detective.**
Avant : `onSessionAdded: () => detective.syncAnomalies()`.
Après : `syncAnomalies({ spotId, date })` ignore les résultats dont le spot ou la période ne
correspondent pas.
Les anomalies d'un résultat ne dépendent que de ses propres sessions : contrôler les autres ne
pouvait rien changer.

**3. Conditions.**
`validFor()` = min(secondes avant expiration du cache serveur, secondes avant la prochaine heure
locale). Pendant ce temps, le serveur renverrait exactement la même réponse, donc le comportement
est identique.

**4. Chrono.**
La durée affichée est calculée à partir de l'heure de départ : rien n'est perdu quand on ne la
redessine pas.

**5. Code splitting.**
Gain réel mais faible : l'essentiel du bundle est React et le routeur. Les pages chargées à la
demande ne sont pas dans le cache hors ligne. Sans gestion d'erreur, un import qui échoue aurait
vidé tout l'écran : il affiche maintenant « Pas de connexion : l'espace Surfrider n'a pas pu être
chargé ». Vérifié serveur coupé.

**6. Cache du service worker.**
Avant : `const VERSION = 'surflog-v2'`, à changer à la main.
Après : `const VERSION = 'surflog-__BUILD__'`, remplacé au build par une empreinte des noms des
fichiers générés (qui contiennent leur hash) et du contenu de `public/` (icônes, manifeste, mis
en cache eux aussi). Vérifié : deux builds identiques donnent la même empreinte ; une
modification du CSS ou du manifeste en donne une autre.

## Suggestions non appliquées

- **Compression HTTP (gzip/brotli) des réponses JSON** (`/data-detective/.../sources`, export CSV).
  Elle demande une dépendance (`compression`) ou le proxy de l'hébergement. Le choix dépend du
  déploiement, qui n'est pas encore décidé.
- **Index `sessions(spot_id, date)`.** Les requêtes Data Detective filtrent sur ces colonnes. Avec
  quelques centaines de sessions, le parcours de table reste négligeable. Ce serait un changement
  de schéma à faire quand le volume le justifie.

## Vérification

- `npm test` (back-end) : 27/27 au moment de la passe GreenSkill (32/32 après l’audit qui a suivi), dont 3 nouveaux tests :
  - en-tête `Cache-Control` ;
  - `no-cache` pour les données périmées ;
  - aucun contrôle Data Detective pour une session hors périmètre. Ce test échoue sur l'ancien
    code.
- Spots près de moi : **résultats identiques** entre l'ancienne et la nouvelle version sur
  2 012 requêtes (503 positions, dont la Réunion et le point 0,0, et 4 valeurs de `limit`).
  Mesure sur 1 500 requêtes après échauffement.
- Chrome (build de production) :
  - réponse des conditions : 22 378 octets ; deuxième requête servie par le cache HTTP
    (0 octet transféré) ;
  - espace Surfrider hors ligne : message d'erreur affiché, le reste de l'application fonctionne ;
  - pages Surfrider chargées à la demande ;
  - spots proches de Biarritz corrects.
- Non mesuré : la pause du chrono (comportement de `visibilitychange` vérifié par lecture, pas
  d'automatisation de l'écran éteint) ; le gain en batterie est une estimation.
