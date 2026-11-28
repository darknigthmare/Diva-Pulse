# V39 — Première visite et accessibilité mesurable

## Périmètre

Ce lot ouvre une entrée de première visite (`GAME-12`) et rend l'accessibilité mesurable sur le build publié (`UX-08`, `UX-09`). Il ne touche ni au moteur de rythme, ni au barème `rules4`, ni aux formats sauvegardés. Version de l'application : **39.0.0**. Formats inchangés : bibliothèque 5, conteneur binaire 1, Director 19/20, replay 1.

## Première visite (`GAME-12`)

`src/first-visit.js` ajoute une carte **non bloquante** dans la bibliothèque :

- quatre glyphes expliqués en toutes lettres (△, □, ×, ○) avec les touches `D F J K` ;
- `HOLD` et `CHAIN` décrits en texte, sans dépendre d'une couleur ;
- un bouton principal qui sélectionne le premier morceau disponible et lance le live : **un clic** mène à la première note (`CLICKS_TO_FIRST_NOTE = 1`, plafond du critère : trois) ;
- `PASSER` masque la carte et conserve le choix ; `Comment jouer ?` propose `REVOIR LA PREMIÈRE VISITE` ;
- aucun minuteur, aucun envoi réseau, aucun compte.

Comportement sans stockage local : `readState` et `writeState` encapsulent `localStorage` dans un `try/catch`. Si le stockage est absent ou refuse l'accès, la carte revient à l'ouverture suivante, aucune exception n'est levée et la bibliothèque reste utilisable. Un contenu stocké illisible est ignoré.

La carte ne recouvre jamais la bibliothèque : les cartes de morceaux et `LANCER LE LIVE` restent actifs quand elle est visible.

## Mesures d'accessibilité (`UX-08`)

`tests/v39_a11y.test.cjs` vérifie statiquement les jetons de thème, le focus, les tailles de cible et les règles de reflow. `tests/v39_a11y_browser.py` mesure le DOM construit des vues **bibliothèque, modules, studio, réglages et résultats** et écrit `qa/v39/accessibility/browser.json`. L'écran de résultats n'est pas fabriqué à la main : le test lance une partie courte d'entraînement (`practice` 0–4 s à 125 %, sans entrée) et attend que le moteur la termine. Le DOM mesuré est celui que l'application produit elle-même (`LIVE FINISHED`, partition, précision, décompte des jugements, graphique de timing) ; la preuve de cette exécution est recopiée dans le détail de C1 (`resultsRun`) et à la racine de `browser.json`.

| ID | Contrôle | Seuil |
| --- | --- | --- |
| C1 | Contraste du texte, cinq vues (résultats issus d'une partie terminée) et difficulté absente cliquable | 4,5:1 |
| C2 | Focus clavier visible, cinq vues | contour 2 px sur chaque arrêt mesuré |
| C3 | Cibles interactives, cinq vues (résultats issus d'une partie terminée) | 24 px ; 44 px pour les actions principales |
| C4 | Reflow | aucun défilement horizontal à 320 px (bibliothèque, réglages, résultats) |
| C5 | Zoom | 200 % sans défilement horizontal (réglages, modules, studio) |
| C6 | États actifs | attribut DOM (`aria-current`, `aria-pressed`, `role=progressbar`), pas la couleur seule |
| C7 | Surfaces non textuelles | 3:1 |
| C8 | Ordre de focus | aucun piège détecté sur 30 tabulations |
| C9 | Parcours clavier première visite → première note → résultats | clavier seul ; note jugée ; résultat produit par l'application |

Le balayage C1 ne saute plus un texte translucide : il compose la couleur du texte et celle des fonds avec l'opacité cumulée des ancêtres. Seuls les contrôles réellement désactivés (`disabled`), `aria-hidden` ou non rendus sont exclus, et leurs nombres sont écrits dans `browser.json` (`excluded`). Les boutons de difficulté absente restent cliquables : ils gardent un texte à 9,3:1 (bordure pointillée, sans opacité de groupe) et sont mesurés sur un morceau de bibliothèque ne portant qu'une partition `EASY`, injecté dans le DOM puis retiré. Le même état est vérifié statiquement dans `tests/v39_a11y.test.cjs`.

C1 et C3 couvrent les cinq vues ; C4 reste limité à la bibliothèque, aux réglages et aux résultats. Les écarts mesurés dans les nouvelles vues ont été corrigés dans `src/style.css` plutôt qu'exemptés : les `summary` (modules et studio) et le bouton « Modifier » des lignes d'événement atteignent maintenant 24 px.

C2 est étendu aux cinq vues : le test place le focus sur le premier contrôle de la vue puis lit les douze arrêts suivants au clavier. Chaque arrêt rendu dans la vue doit porter le contour de 2 px ; les arrêts qui tombent sur le document lui-même en fin d'ordre de tabulation sont comptés (`bodyStops`) mais pas jugés, car ils ne correspondent à aucun contrôle. C5 est étendu aux modules et au studio en plus des réglages, sous le même émulateur de zoom 200 % (320 px de large à un facteur 2). Sur ce build, l'extension n'a révélé aucun écart : les douze arrêts demandés portent tous le contour (dix sont rendus dans les résultats, les deux autres tombant sur le document en fin d'ordre), et modules comme studio mesurent `scrollWidth = innerWidth = 320`. Aucune règle de thème n'a donc été ajoutée pour ces deux contrôles ; les corrections de cibles du lot précédent restent seules responsables des passages C1/C3.

C9 suit un parcours entièrement clavier, sans clic ni remplissage par le test : stockage vidé, huit tabulations jusqu'à `JOUER MA PREMIÈRE NOTE`, Entrée, appui sur la touche de la première note dans sa fenêtre de jugement, puis attente de la fin de partie produite par le moteur. Le résultat obtenu est un jugement positif sur la première note (`SAFE` sur ce run, la fenêtre variant de quelques millisecondes) ; l'écran de résultats affiche le mode `play` et ses décomptes, qui concordent avec ceux du moteur (`countsText`). Aucun écart clavier n'a été relevé : la carte, la touche de jeu et l'écran de résultats sont atteignables sans souris.

Les règles `@media (max-width:720px)` réorganisent la bibliothèque, les réglages, l'éditeur et les résultats. Aucun `overflow-x:hidden` n'est utilisé pour masquer un débordement.

## Rapport par build (`UX-09`)

`python3 tools/a11y_report.py` écrit `qa/v39/accessibility/report.json` avec la version, le `buildSha256` de `index.html` et le commit. Les contrôles statiques sont toujours évalués ; C1–C9 passent en `browser` quand la mesure navigateur du même build est présente, sinon C4, C5, C8 et C9 restent `pending`.

`python3 tools/verify_pr39.py` refuse un rapport absent, produit sur un autre build, ou contenant une mesure en échec. Il exige aussi la preuve navigateur `qa/v39/results.json` et la triple cohérence classeur/JSON/CSV.

## Preuve auto-descriptive

`qa/v39/accessibility/browser.json` embarque un bloc `environment` : OS et noyau (`platform`), version de Python, version de Playwright lue dans les métadonnées du paquet, version de Chromium (`browser.version`), `navigator.userAgent`, chemin de l'exécutable, commande exacte relancée et variables d'environnement utiles (`PLAYWRIGHT_BROWSERS_PATH`, `LD_LIBRARY_PATH`, `FONTCONFIG_FILE`, `XDG_CACHE_HOME`, plus `CHROMIUM_PATH` s'il est défini). Le champ `reproduce` résume l'installation hors dépôt : venv, `playwright install chromium --only-shell`, extraction `dpkg-deb -x` des bibliothèques dans `/tmp/syslibs`, polices DejaVu via `FONTCONFIG_FILE` minimal, et rappel de l'exécution sous `xvfb-run` en CI. `tools/verify_pr39.py` refuse désormais une preuve dont ces champs manquent. Ces chemins `/tmp` ne survivent pas à l'archivage : recréer l'environnement avant de rejouer la mesure.

## Preuves

- `python3 build.py` : deux sorties identiques, sans CDN.
- `npm test` : 1 428 tests logiques, dont 7 pour la première visite et 12 pour les contrôles statiques d'accessibilité (dont C2 cinq vues, C5 trois vues et parcours clavier C9).
- `python3 tests/launcher_test.py` : 10 contrôles.
- `python3 tools/verify_release.py` : build déterministe et empreinte.
- `tests/v39_browser_test.py` : première visite, un clic, saut, rejeu, stockage hostile.
- `tests/v39_a11y_browser.py` : mesures C0–C9, dont un écran de résultats produit par une partie courte terminée et un parcours clavier complet.

Les résultats navigateur ont été exécutés localement le 28 novembre 2026 avec Chromium headless 143 (Playwright 1.57), sur le build `19c9cbef…` : 16 contrôles de première visite et 10 contrôles d'accessibilité (C0 et C1–C9), tous réussis, avec les journaux et captures sous `qa/v39/`. La CI de la PR les rejoue sur le commit publié ; les preuves locales ne remplacent ni un appareil physique ni une session humaine.

## Limites

- Aucune conformité WCAG n'est revendiquée : le rapport est un relevé technique, pas un audit.
- L'écran de résultats mesuré vient d'une partie courte d'entraînement terminée **sans aucune frappe** (une note manquée, 0,00 %) : il prouve la mise en page réelle de cet écran, pas celle d'une partie longue, d'un plein combo ou d'un rang élevé.
- Le canvas de jeu, les lecteurs d'écran, le daltonisme réel et les appareils physiques restent hors preuve (`UX-04` partiel).
- C9 prouve le chemin clavier, pas une partie réussie : la vie tombe à zéro pendant l'attente des notes non jouées et l'écran affiche `LIVE FAILED`. C2 ne juge que les arrêts rendus dans la vue ; `browser.json` conserve le nombre d'arrêts sur le document.
- C2 et C5 mesurent l'état par défaut des vues, pas un état modal, un panneau replié ni une fenêtre redimensionnée en cours de partie.
- `GAME-12` reste **Partiel** : cinq sessions humaines `QA-07` doivent mesurer la compréhension et le temps `ready` → première note ; un test navigateur ne mesure pas la compréhension.
- `QA-13` reste **Partiel** : le protocole, le formulaire et la grille sont écrits, leur relecture indépendante reste à faire avant la première session ; aucune session n'est tenue.
- La latence acoustique, les codecs et la matrice réelle des anciennes bibliothèques conservent leurs travaux restants.
