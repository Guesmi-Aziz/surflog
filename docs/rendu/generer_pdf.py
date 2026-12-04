#!/usr/bin/env python3
"""Génère docs/rendu/SurfLog-rendu.pdf, le dossier de rendu du sujet national.

Les captures viennent de docs/rendu/captures.mjs (application réelle, données de démo).
Rendu HTML avec les polices et couleurs de l'application, impression PDF par Chrome headless.

Usage : python3 docs/rendu/generer_pdf.py [--url https://…] [--chrome /chemin/vers/chrome]
"""
import argparse
import html
import shutil
import subprocess
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SHOTS = HERE / "captures"
FONTS = ROOT / "front-end" / "node_modules" / "@fontsource"
REPO = "https://github.com/Guesmi-Aziz/surflog"

# Couleurs de l'application (front-end/src/styles/app.css)
SEA, SEA_LINE, INK, INK_SOFT, BUOY, ALERT, KELP = "#e3eff2", "#c3dbe3", "#123b4f", "#45667a", "#ffc91f", "#b8202f", "#2b6652"


def esc(s):
    return html.escape(str(s))


def jpeg(name, width):
    """PNG 2x → JPEG plus léger pour le PDF (limite de dépôt : 10 Mo)."""
    src = SHOTS / f"{name}.png"
    out = HERE / "build" / f"{name}.jpg"
    out.parent.mkdir(exist_ok=True)
    im = Image.open(src).convert("RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(out, quality=84, optimize=True)
    return out.as_uri()


def phone(name, caption):
    return f'<figure class="phone"><img src="{jpeg(name, 560)}" alt=""><figcaption>{caption}</figcaption></figure>'


def screen(name, caption, crop=None):
    return f'<figure class="screen"><img src="{jpeg(name, 1500)}" alt=""><figcaption>{caption}</figcaption></figure>'


def table(head, rows, cls=""):
    th = "".join(f"<th>{h}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f'<table class="{cls}"><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table>'


def font(family, file, weight):
    return f"@font-face {{ font-family: '{family}'; font-weight: {weight}; src: url('{(FONTS / file).as_uri()}') format('woff2'); }}"


def build(url):
    access = (f'<a href="{esc(url)}">{esc(url)}</a>' if url
              else '<span class="todo">adresse publique ajoutée après le déploiement</span>')

    css = f"""
{font('Atkinson Hyperlegible', 'atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2', 400)}
{font('Atkinson Hyperlegible', 'atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2', 700)}
{font('Big Shoulders Display', 'big-shoulders-display/files/big-shoulders-display-latin-700-normal.woff2', 700)}
{font('Big Shoulders Display', 'big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2', 900)}
@page {{ size: A4; margin: 0; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Atkinson Hyperlegible', sans-serif; color: {INK}; font-size: 9.7pt; line-height: 1.45; margin: 0; }}
h1, h2, h3 {{ font-family: 'Big Shoulders Display', sans-serif; font-weight: 900; line-height: 1; margin: 0; }}
h2 {{ font-size: 25pt; margin: 0 0 3mm; break-after: avoid; }}
h3 {{ font-size: 14pt; font-weight: 700; margin: 5mm 0 1.5mm; break-after: avoid; }}
p {{ margin: 0 0 2.2mm; }}
a {{ color: {INK}; }}
.page {{ break-before: page; padding: 14mm; }}
.lede {{ font-size: 11.5pt; color: {INK_SOFT}; max-width: 165mm; margin-bottom: 4mm; }}
.todo {{ background: #fff2cc; color: {INK}; padding: 0 1.5mm; }}

.cover {{ background: {INK}; color: white; padding: 16mm 16mm 12mm; height: 297mm; overflow: hidden; display: flex; flex-direction: column; }}
.cover .kicker {{ color: {BUOY}; font-weight: 700; font-size: 10.5pt; }}
.cover h1 {{ font-size: 76pt; margin: 4mm 0 2mm; }}
.cover .sub {{ font-family: 'Big Shoulders Display'; font-weight: 700; font-size: 22pt; line-height: 1.05; max-width: 150mm; }}
.cover .pitch {{ font-size: 11.5pt; max-width: 160mm; margin-top: 6mm; color: #d6e6ec; }}
.cover .phones {{ display: flex; gap: 6mm; margin-top: 9mm; }}
.cover .phones img {{ width: 56mm; border-radius: 4mm; display: block; border: 1px solid #3b6275; }}
.cover .meta {{ margin-top: auto; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; font-size: 9.5pt; border-top: 1px solid #3b6275; padding-top: 4mm; }}
.cover .meta b {{ display: block; color: {BUOY}; font-size: 8.5pt; margin-bottom: 0.5mm; }}
.cover .meta a {{ color: white; }}

.answers {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; margin: 2mm 0 5mm; }}
.answer {{ background: {SEA}; border-radius: 3mm; padding: 4mm; }}
.answer .q {{ font-size: 8.6pt; color: {INK_SOFT}; margin-bottom: 1.5mm; }}
.answer .a {{ font-family: 'Big Shoulders Display'; font-weight: 900; font-size: 15pt; line-height: 1.05; margin-bottom: 2mm; }}
.answer p {{ font-size: 9pt; margin: 0; }}

table {{ width: 100%; border-collapse: collapse; font-size: 8.8pt; margin: 1mm 0 3mm; break-inside: avoid; }}
th {{ text-align: left; font-weight: 700; color: {INK_SOFT}; border-bottom: 1.5px solid {INK}; padding: 1.4mm 2mm 1.4mm 0; }}
td {{ border-bottom: 1px solid {SEA_LINE}; padding: 1.4mm 2mm 1.4mm 0; vertical-align: top; }}
td:first-child {{ font-weight: 700; white-space: nowrap; }}
.ok {{ color: {KELP}; font-weight: 700; }}

.row {{ display: flex; gap: 8mm; align-items: flex-start; justify-content: center; }}
.phone {{ margin: 0; flex: 0 0 46mm; }}
.phone img {{ width: 100%; border-radius: 3mm; border: 1px solid {SEA_LINE}; display: block; }}
figcaption {{ font-size: 8.4pt; color: {INK_SOFT}; margin-top: 1.5mm; line-height: 1.35; }}
figcaption b {{ color: {INK}; }}
.screen {{ margin: 0 0 3mm; break-inside: avoid; }}
.screen img {{ width: 100%; border-radius: 2mm; border: 1px solid {SEA_LINE}; display: block; }}
.step {{ display: grid; grid-template-columns: 9mm 1fr; gap: 2mm; margin-bottom: 2.5mm; break-inside: avoid; }}
.step .n {{ background: {BUOY}; color: {INK}; font-family: 'Big Shoulders Display'; font-weight: 900; font-size: 14pt; border-radius: 50%; width: 8mm; height: 8mm; display: flex; align-items: center; justify-content: center; }}
.cols {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }}
.box {{ background: {SEA}; border-radius: 3mm; padding: 3.5mm 4mm; margin-bottom: 3mm; break-inside: avoid; }}
.box h3 {{ margin-top: 0; }}
.box p:last-child, .box ul:last-child {{ margin-bottom: 0; }}
ul {{ margin: 0 0 2mm; padding-left: 4.5mm; }}
li {{ margin-bottom: 0.8mm; }}
code {{ font-family: 'DejaVu Sans Mono', monospace; font-size: 8pt; background: {SEA}; padding: 0 1mm; border-radius: 1mm; }}
pre {{ font-family: 'DejaVu Sans Mono', monospace; font-size: 7.9pt; background: {INK}; color: #e3eff2; border-radius: 2mm; padding: 3mm 3.5mm; margin: 1mm 0 3mm; white-space: pre-wrap; }}
.foot {{ font-size: 8pt; color: {INK_SOFT}; margin-top: 4mm; }}
"""

    fiche = [
        ("Ville, Spot", "Spot trouvé par GPS ou par nom parmi les 2 054 sites de baignade côtiers officiels ; la ville vient avec", "<span class='ok'>automatique</span>"),
        ("Nom du Waterman", "Pseudonyme choisi une fois (jamais de nom réel)", "<span class='ok'>une fois</span>"),
        ("Date, heure de début et de fin", "Bouton « À l’eau » en entrant, « Sortir de l’eau » en sortant ; corrigeables", "<span class='ok'>2 touches</span>"),
        ("Durée de baignade (hh:mm)", "Calculée (ou saisie pour une session déjà faite) ; contrôlée : pas dans le futur, fin avant minuit", "<span class='ok'>automatique</span>"),
        ("Fréquentation du spot", "Baigneurs, pratiquants nautiques, bateaux de pêche, de loisir, à voiles : compteurs −/+ ; vide = « non compté », différent de 0", "estimation"),
        ("Produits utilisés dans la journée", "Les 9 produits de la fiche (crème solaire, parfum/déodorant, crème hydratante, maquillage, essence, cigarette, engrais/pesticides, peintures, autre)", "1 touche chacun"),
        ("Pollution visible", "Quantité de déchets, et 10 signes : déchets plastiques, mousse, irisations, eau colorée, odeur d’égout, rejet…", "1 touche chacun"),
        ("En plus", "Conditions à l’heure d’entrée (vagues, houle, eau, air, vent, marée) relevées seules ; symptômes signalés les jours suivants, avec consentement", "<span class='ok'>automatique</span>"),
    ]

    green = [
        ("Spots près de moi", "Coordonnées lues une fois, sélection des 10 plus proches sans trier les 2 054", "9,7 → 0,43 ms par requête (×22,6), mesuré"),
        ("Contrôles Data Detective", "Une nouvelle session ne relance que les contrôles du spot et de la période concernés", "0,53 → 0,004 ms par session hors périmètre, mesuré"),
        ("Conditions", "Le navigateur réutilise la réponse tant qu’elle ne peut pas changer (heure suivante ou fin du cache serveur)", "22,7 Ko et 1 requête évités par visite"),
        ("Chrono", "Pas de rafraîchissement quand l’écran est éteint", "~3 600 rendus évités par heure (estimation)"),
        ("Espace Surfrider", "Chargé seulement quand on l’ouvre", "104,1 → 101,0 Ko gzip pour le surfeur"),
        ("Cache hors ligne", "Ancien cache supprimé à chaque nouvelle version, sans action manuelle", "plus d’accumulation sur le téléphone"),
    ]

    body = f"""
<section class="cover">
  <div class="kicker">Nuit de l’Info 2026 · sujet national · Surfrider Foundation · équipe TEK-Sahrin</div>
  <h1>SurfLog</h1>
  <div class="sub">Suivre l’activité des surfeur·euse·s et l’exposition à leur milieu</div>
  <p class="pitch">
    Une application web mobile qui remplace la fiche papier de Surfrider. Le surfeur y regarde les vagues avant
    d’y aller, lance le chrono en entrant dans l’eau, note en quelques touches ce qu’il a vu, puis suit ses
    progrès. Surfrider reçoit des données vérifiables sur le temps passé dans une eau que personne ne contrôle
    hors saison.
  </p>
  <div class="phones">
    <img src="{jpeg('02-conditions', 560)}" alt="">
    <img src="{jpeg('04-chrono', 560)}" alt="">
    <img src="{jpeg('07-stats', 560)}" alt="">
  </div>
  <div class="meta">
    <div><b>Essayer l’application</b>{access}</div>
    <div><b>Code source</b><a href="{REPO}">{REPO.replace('https://', '')}</a></div>
    <div><b>Démo</b>Pseudo <code style="background:#2a5266;color:white">lea.b</code> pour voir des stats remplies ; espace Surfrider : <code style="background:#2a5266;color:white">/surfrider</code>. Les sessions et décisions ajoutées en ligne sont réinitialisées régulièrement ; les données de démo restent identiques.</div>
  </div>
</section>

<section class="page">
  <h2>Les trois enjeux du sujet, et notre réponse</h2>
  <p class="lede">Le sujet demande une application que les surfeurs aient envie d’ouvrir à chaque session, qui collecte des
  données complètes sans la corvée de la fiche papier, et qui permette à Surfrider de les voir et de les extraire.</p>
  <div class="answers">
    <div class="answer"><div class="q">Motiver à l’utiliser à chaque session</div>
      <div class="a">Ce que le surfeur ouvre déjà, au même endroit</div>
      <p>Avant : vagues, houle, vent et marée de n’importe quelle plage de France. Après : séries, records et
      progrès, comme Strava pour la course. La collecte se fait au passage, sans écran de plus.</p></div>
    <div class="answer"><div class="q">Des données complètes, sans freins</div>
      <div class="a">La fiche papier en 30 secondes</div>
      <p>Lieu, heures et conditions remplis seuls ; le reste en grosses touches, utilisables mains mouillées.
      Sans réseau sur la plage, la session attend sur le téléphone et part seule plus tard.</p></div>
    <div class="answer"><div class="q">Visualiser et extraire pour le plaidoyer</div>
      <div class="a">Un chiffre que Surfrider peut défendre</div>
      <p>Tableau de bord du temps d’exposition hors saison, pollution, santé et fréquentation ; export CSV/JSON
      pseudonymisé. Chaque chiffre est vérifiable jusqu’aux sessions sources.</p></div>
  </div>

  <h3>Chaque champ de la fiche Surfrider est couvert</h3>
  {table(["Fiche papier", "Dans SurfLog", "Effort"], fiche)}

  <h3>Pourquoi des surfeurs l’utiliseraient vraiment</h3>
  <ul>
    <li><b>Un seul outil avant la session</b> : les conditions en direct (Open-Meteo, mises en cache une heure, servies même hors ligne avec leur date) et la qualité officielle de l’eau, avec une alerte après de fortes pluies.</li>
    <li><b>Une raison de revenir après</b> : temps dans l’eau par semaine, série de semaines d’affilée, records (plus longue session, plus grosses vagues, eau la plus froide), et ce que ses sessions apportent à Surfrider.</li>
    <li><b>Rien de bloquant</b> : pas de compte ni de mot de passe, un pseudonyme ; installable sur l’écran d’accueil ; le chrono continue écran verrouillé.</li>
  </ul>
</section>

<section class="page">
  <h2>Le parcours du surfeur</h2>
  <p class="lede">Testé sur téléphone (360 à 390 px de large). Captures de l’application réelle, avec les données de démonstration.</p>
  <div class="row">
    {phone('03-session', '<b>Avant.</b> Le spot est retrouvé par GPS ; un seul gros bouton pour entrer dans l’eau.')}
    {phone('04-chrono', '<b>Pendant.</b> Le chrono tourne, même écran verrouillé ou page rechargée.')}
    {phone('05-fiche', '<b>En sortant.</b> Heures déjà remplies ; déchets, pollution, fréquentation et produits en quelques touches.')}
  </div>
  <div class="row" style="margin-top:5mm">
    {phone('06-sessions', '<b>Les jours suivants.</b> Otite, gastro, irritation : signalées à part, avec un consentement explicite.')}
    {phone('07-stats', '<b>Mes stats.</b> Semaines, séries et records : la motivation à revenir.')}
    {phone('02-conditions', '<b>La veille.</b> Vagues, vent, marée sur 24 h, pour choisir où et quand surfer.')}
  </div>
</section>

<section class="page">
  <h2>Ce que Surfrider reçoit</h2>
  <p class="lede">Un espace sur ordinateur, ouvert depuis l’accueil de l’application (« À quoi servent vos sessions »)
  ou à l’adresse <code>/surfrider</code>. Il commence par expliquer ce qu’il montre et pourquoi.
  L’exemple porte sur la Côte des Basques (Biarritz) en novembre 2026 : 65 sessions, 101 h 52 passées dans l’eau,
  alors qu’aucune analyse officielle de l’eau n’est faite hors de l’été.</p>
  {screen('08-tableau-de-bord', '<b>Tableau de bord.</b> Le temps d’exposition cumulé, son état de vérification, le détail jour par jour, puis la pollution vue dans l’eau (23 sessions sur 65), la santé après la session (49 réponses, 4 avec symptômes), les produits et la fréquentation.')}
  <div class="cols">
    <div class="box"><h3>Export</h3>
      <p>CSV (séparateur « ; », pour les tableurs français) ou JSON, une ligne par session avec sa fiabilité :
      fiable, corrigée, exclue ou à vérifier. Les pseudonymes sont remplacés par un code ; les symptômes ne sont
      donnés qu’en totaux. Les textes libres ne peuvent pas s’exécuter comme formule dans un tableur.</p></div>
    <div class="box"><h3>Données personnelles</h3>
      <p>Pas de nom réel ni de compte. La position GPS, arrondie, ne sert qu’à trouver les spots proches et
      n’est pas enregistrée par SurfLog. Les données de santé ne partent qu’avec une case de consentement cochée, et ne sont jamais
      affichées une par une.</p></div>
  </div>
</section>

<section class="page">
  <h2>Un chiffre vérifiable : Data Detective</h2>
  <p class="lede">Le défi « Data Detective » de BGH Experts &amp; Conseils est intégré au tableau de bord : depuis le
  chiffre affiché, Surfrider peut remonter à ses sources, rejouer une incohérence et décider, avant de citer ce
  chiffre dans son plaidoyer.</p>
  <div class="step"><div class="n">1</div><div><b>D’où vient ce chiffre.</b> La règle de calcul en clair, les valeurs
  qui l’alimentent et les 65 sessions sources telles que reçues, jamais modifiées. Chaque session est valide prise
  seule (contrôlée à la saisie) : les contrôles comparent donc les sessions entre elles.</div></div>
  <div class="step"><div class="n">2</div><div><b>Rejouer une incohérence.</b> Deux anomalies dans la démo :
  une même session envoyée deux fois (chrono puis saisie à la main, −1 h 20) et un chrono oublié, plus de 4 h dans
  l’eau, avec l’heure du coucher du soleil au spot comme preuve (−7 h 07). Le serveur recalcule avant / après sans
  rien changer.</div></div>
  <div class="step"><div class="n">3</div><div><b>Décider, avec un motif.</b> Accepter la correction, la laisser à
  vérifier, ou dire que ce n’est pas une erreur. Le motif est obligatoire, l’historique ne fait que s’allonger, et le
  résultat initial reste affiché à côté du résultat actuel. Une décision prise ne peut plus changer en silence.</div></div>
  {screen('10-simulation', '<b>Rejouer la correction.</b> 101 h 52 → 94 h 45 si le chrono oublié est ramené à la durée habituelle de cette personne ; rien n’est appliqué avant la décision.')}
</section>

<section class="page">
  <h2>Fiabilité, sobriété, technique</h2>
  <div class="cols">
    <div>
      <div class="box"><h3>Sources des données</h3><ul>
        <li><b>Spots</b> : « Qualité des sites de baignade », data.gouv.fr (Licence Ouverte 2.0) : 2 054 sites côtiers dans 30 départements, avec leur classement officiel, établi l’été seulement.</li>
        <li><b>Conditions</b> : Open-Meteo, API Marine et Forecast (CC BY 4.0), sans clé ; une réponse par spot et par heure, partagée par tous les surfeurs.</li>
        <li><b>Démo</b> : 65 sessions de novembre 2026, générées à partir des conditions réelles de ce mois.</li>
      </ul></div>
      <div class="box"><h3>Hors ligne</h3>
        <p>Application installable (PWA). L’interface s’ouvre sans réseau, les dernières prévisions restent
        affichées avec leur date, et une session envoyée sans réseau attend sur le téléphone, puis part seule,
        une seule fois, au retour du réseau.</p></div>
    </div>
    <div>
      <div class="box"><h3>Qualité</h3><ul>
        <li>32 tests automatiques du back-end (API, règles, Data Detective, stats), base en mémoire et Open-Meteo simulé.</li>
        <li>Audit complet du code : chaque erreur trouvée a été corrigée et couverte par un test.</li>
        <li>Parcours vérifiés dans Chrome, sur téléphone (360 et 390 px) et sur ordinateur.</li>
      </ul></div>
      <div class="box"><h3>Technique</h3><ul>
        <li><b>Front-end</b> : React 19, Vite ; 101 Ko gzip de JavaScript pour le surfeur.</li>
        <li><b>Back-end</b> : Node 22, Express 5, SQLite intégré à Node (<code>node:sqlite</code>), sans autre service externe qu’Open-Meteo.</li>
      </ul>
      <pre>cd back-end  &amp;&amp; npm install &amp;&amp; npm start
cd front-end &amp;&amp; npm install &amp;&amp; npm run dev</pre>
      </div>
    </div>
  </div>
  <h3>Sobriété (GreenSkill)</h3>
  <p>Le projet est passé au skill GreenSkill de l’équipe : 6 corrections, mesurées quand c’était possible
  (rapport complet : <code>docs/rapport-greenskill.md</code>).</p>
  {table(["Où", "Correction", "Gain"], green)}
  <p class="foot">Dossier généré par <code>docs/rendu/generer_pdf.py</code> à partir de l’application réelle (captures :
  <code>docs/rendu/captures.mjs</code>). Code : {REPO}.</p>
</section>
"""
    return f'<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>SurfLog : dossier de rendu</title><style>{css}</style></head><body>{body}</body></html>'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=None, help="adresse publique de l'application")
    ap.add_argument("--chrome", default=None)
    a = ap.parse_args()
    chrome = a.chrome or next((shutil.which(c) for c in ("google-chrome", "chromium", "chromium-browser", "chrome") if shutil.which(c)), None)
    if not chrome:
        raise SystemExit("Chrome ou Chromium introuvable (option --chrome).")
    html_path = HERE / "build" / "SurfLog-rendu.html"
    html_path.parent.mkdir(exist_ok=True)
    html_path.write_text(build(a.url), encoding="utf-8")
    pdf_path = HERE / "SurfLog-rendu.pdf"
    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files",
                    f"--print-to-pdf={pdf_path}", html_path.as_uri()], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"{pdf_path} ({pdf_path.stat().st_size / 1e6:.1f} Mo)")


if __name__ == "__main__":
    main()
