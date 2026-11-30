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
| C9 | Parcours clavier première visite → première note → résultats, puis pratique lente multi-notes et écran rempli | clavier seul ; notes jugées ; résultat produit par l'application ; écran rempli sans écart C1/C3 |
| C10 | Contraste du texte posé sur la scène 3D (libellés de scène et HUD) | pixel composite derrière les glyphes, borne analytique sur fond blanc et stress en décor clair : 4,5:1 (3:1 pour le grand texte) |

Le balayage C1 ne saute plus un texte translucide : il compose la couleur du texte et celle des fonds avec l'opacité cumulée des ancêtres. Seuls les contrôles réellement désactivés (`disabled`), `aria-hidden` ou non rendus sont exclus, et leurs nombres sont écrits dans `browser.json` (`excluded`). Les boutons de difficulté absente restent cliquables : ils gardent un texte à 9,3:1 (bordure pointillée, sans opacité de groupe) et sont mesurés sur un morceau de bibliothèque ne portant qu'une partition `EASY`, injecté dans le DOM puis retiré. Le même état est vérifié statiquement dans `tests/v39_a11y.test.cjs`.

C1 et C3 couvrent les cinq vues ; C4 reste limité à la bibliothèque, aux réglages et aux résultats. Les écarts mesurés dans les nouvelles vues ont été corrigés dans `src/style.css` plutôt qu'exemptés : les `summary` (modules et studio) et le bouton « Modifier » des lignes d'événement atteignent maintenant 24 px.

C2 est étendu aux cinq vues : le test place le focus sur le premier contrôle de la vue puis lit les douze arrêts suivants au clavier. Chaque arrêt rendu dans la vue doit porter le contour de 2 px ; les arrêts qui tombent sur le document lui-même en fin d'ordre de tabulation sont comptés (`bodyStops`) mais pas jugés, car ils ne correspondent à aucun contrôle. C5 est étendu aux modules et au studio en plus des réglages, sous le même émulateur de zoom 200 % (320 px de large à un facteur 2). Sur ce build, l'extension n'a révélé aucun écart : les douze arrêts demandés portent tous le contour (dix sont rendus dans les résultats, les deux autres tombant sur le document en fin d'ordre), et modules comme studio mesurent `scrollWidth = innerWidth = 320`. Aucune règle de thème n'a donc été ajoutée pour ces deux contrôles ; les corrections de cibles du lot précédent restent seules responsables des passages C1/C3.

C9 suit un parcours entièrement clavier, sans clic ni remplissage par le test : stockage vidé, huit tabulations jusqu'à `JOUER MA PREMIÈRE NOTE`, Entrée, appui sur la touche de la première note dans sa fenêtre de jugement, puis attente de la fin de partie produite par le moteur. Le résultat obtenu est un jugement positif sur la première note (`SAFE` sur ce run, la fenêtre variant de quelques millisecondes) ; l'écran de résultats affiche le mode `play` et ses décomptes, qui concordent avec ceux du moteur (`countsText`). Aucun écart clavier n'a été relevé : la carte, la touche de jeu et l'écran de résultats sont atteignables sans souris.

Un second parcours clavier vérifie un écran de résultats réellement rempli, que le premier run (une note manquée) ne produit pas. Le test lance une pratique lente `{from:3.2,to:7.2,rate:.5}` et joue chaque note avec les mêmes touches réelles, sans événement synthétique ; les fenêtres deux fois plus larges absorbent la latence du pilote. Les deux parcours attendent la fenêtre avec un minuteur grossier puis interrogent le transport jusqu'à l'instant de la note avant de frapper une fois, ce qui évite les appuis trop précoces qui consommeraient la note. Sur ce run : 8 notes jouées, 8 jugements positifs, score 8 000, combo maximal 8, précision 100 %, `FULL COMBO`. Ces valeurs varient ; les assertions portent sur des seuils (au moins 4 notes positives, combo maximal ≥ 3, score et précision non nuls). L'écran rempli est ensuite repassé par les scans C1 et C3 : 34 textes contrôlés, aucun sous 4,5:1 (3:1 pour le grand texte), 4 cibles contrôlées, aucune sous 24 px et `REJOUER` à 44 px. Les mesures de ces scans sont conservées dans `keyboardSuccess` (`browser.json`) et dans le détail de C9.

C10 mesure le texte qui repose sur le rendu 3D, là où le balayage CSS ne voyait qu'un fond transparent. La méthode prend deux captures du même écran, l'une avec le texte visible et l'autre avec les glyphes masqués par la peinture seule (`color` et `-webkit-text-fill-color` transparents, `text-shadow` coupée) : le fond propre de l'élément — les nouveaux scrims — reste donc dans l'image de référence, contrairement à `visibility:hidden` qui l'aurait effacé. Le rendu de la scène est gelé entre les deux prises pour que le décor ne bouge pas, et le transport audio est mis en pause pendant la paire. La différence entre les deux images donne les pixels réellement couverts par les glyphes, à condition que le pixel aille vers la couleur du texte (un `text-shadow` sombre ne compte plus comme glyphe) ; le contraste est calculé pour chacun avec la couleur et l'opacité du texte composées sur le pixel de fond échantillonné. Le libellé de scène est mesuré dans la bibliothèque, le HUD en partie, le jugement après une note jugée (son horodatage est épinglé le temps de la capture pour qu'il ne s'efface pas) et le combo après deux notes réussies en entraînement à 50 %. Les états transitoires sont obtenus en appuyant sur le moteur à l'instant exact de la note (`engine.press` / `engine.release`), ce qui rend la mesure déterministe ; le chemin clavier réel reste prouvé par C9.

La preuve ne dépend plus de la seule scène de démonstration. Pour chaque couple texte/scrim, le test calcule une **borne analytique du pire cas** : les fonds des ancêtres (les scrims) sont composés sur du blanc pur, puis la couleur et l'opacité du texte sont composées dessus, et le ratio doit tenir le seuil. Cette borne est écrite dans chaque entrée (`white`) et assertée avec la mesure réelle ; sur ce build, les minima sont 5,36 / 8,21 / 5,91 pour le libellé, 6,86 pour le combo, 6,11 et 3,80 pour le jugement, 4,76 pour l'horloge du HUD. Un **stress de décor clair** complète la mesure : la classe `v39-stress` applique `grayscale(1) invert(1) brightness(1.7) saturate(0)` aux canvas, ce qui éclaircit fortement la scène, puis le libellé de bibliothèque et le HUD sont rééchantillonnés. Les résultats (`sceneStress`) restent au-dessus des seuils — minima 5,39 / 8,27 / 5,95 pour le libellé et 7,69 pour l'horloge — et le test vérifie que le filtre est réellement appliqué à un canvas.

Les écarts étaient réels avant correction. Dans la bibliothèque, les glyphes descendaient à 1,03:1 (`small`), 1,10:1 (lien), 1,17:1 (`NEON ARENA`) et 1,35:1 (`eyebrow`) sur les zones claires de la scène. Dans le HUD, le titre tombait à 4,1:1 et l'horloge à 2,46:1. Quatre corrections ont été apportées au thème plutôt qu'exemptées : fond sombre à 0,76 derrière `.stage-label` avec textes secondaires éclaircis (`#b9c9d8`, `#c3d3dd`), fond à 0,75 derrière `.hud-song` et `.hud-center`, fond à 0,75 derrière `.game-bottom`, fond à 0,70 derrière `#judgment` et `#combo` (qui n'avaient qu'une ombre portée). Après reconstruction, les minima mesurés sont 5,89 / 9,03 / 6,49 / 6,49 dans la bibliothèque, 10,92 / 13,28 / 9,21 / 13,30 / 14,03 / 10,46 dans le HUD, 8,62 pour le jugement rose et 13,84 pour la variante mint, et 18,18 pour le combo.

Les règles `@media (max-width:720px)` réorganisent la bibliothèque, les réglages, l'éditeur et les résultats. Aucun `overflow-x:hidden` n'est utilisé pour masquer un débordement.

## Rapport par build (`UX-09`)

`python3 tools/a11y_report.py` écrit `qa/v39/accessibility/report.json` avec la version, le `buildSha256` de `index.html` et le commit. Le rapport ne relaie que les mesures navigateur : C1–C10 passent en `passed` quand `browser.json` du même build est présent, sinon les dix contrôles restent `pending`. Les vérifications statiques de thème restent dans `tests/v39_a11y.test.cjs` (`npm test`) et ne sont pas recopiées dans le rapport, où elles n'auraient été qu'une copie plus faible.

Le classeur se régénère avec `python3 tools/build_backlog_v39.py` : la feuille « Manquants » vient du JSON et du CSV vérifiés identiques, les cellules A25 et A29 de la feuille « Synthèse » viennent de `planning/SYNTHESE_V39.json` (compteurs, libellés C1–C10, identifiants encore Partiel, gabarits de phrase). Le générateur recoupe cette source avec `VERSION.txt`, le hash de `index.html`, la table `CHECKS` de `tools/a11y_report.py` et les statuts du backlog ; 17 onglets et 16 tables sont conservés et `--check` échoue si le classeur est périmé. `python3 tools/verify_pr39.py` relit A25 et A29, refuse un rapport absent, produit sur un autre build, ou contenant une mesure en échec. Il exige aussi la preuve navigateur `qa/v39/results.json` et la triple cohérence classeur/JSON/CSV.

## Preuve auto-descriptive

`qa/v39/accessibility/browser.json` embarque un bloc `environment` : OS et noyau (`platform`), version de Python, version de Playwright lue dans les métadonnées du paquet, version de Chromium (`browser.version`), `navigator.userAgent`, chemin de l'exécutable, commande exacte relancée et variables d'environnement utiles (`PLAYWRIGHT_BROWSERS_PATH`, `LD_LIBRARY_PATH`, `FONTCONFIG_FILE`, `XDG_CACHE_HOME`, plus `CHROMIUM_PATH` s'il est défini). Le champ `reproduce` résume l'installation hors dépôt : venv, `playwright install chromium --only-shell`, extraction `dpkg-deb -x` des bibliothèques dans `/tmp/syslibs`, polices DejaVu via `FONTCONFIG_FILE` minimal, et rappel de l'exécution sous `xvfb-run` en CI. `tools/verify_pr39.py` refuse désormais une preuve dont ces champs manquent. Ces chemins `/tmp` ne survivent pas à l'archivage : recréer l'environnement avant de rejouer la mesure.

## Preuves

- `python3 build.py` : deux sorties identiques, sans CDN.
- `npm test` : 1 429 tests logiques, dont 7 pour la première visite et 13 pour les contrôles statiques d'accessibilité (dont C2 cinq vues, C5 trois vues, parcours clavier C9 et échantillonnage C10).
- `python3 tests/launcher_test.py` : 10 contrôles.
- `python3 tools/verify_release.py` : build déterministe et empreinte.
- `tests/v39_browser_test.py` : première visite, un clic, saut, rejeu, stockage hostile.
- `tests/v39_a11y_browser.py` : mesures C0–C10, dont un écran de résultats produit par une partie courte terminée, un parcours clavier complet et l'échantillonnage pixel du texte sur la scène 3D.

Les résultats navigateur ont été exécutés localement le 28 novembre 2026 avec Chromium headless 143 (Playwright 1.57), sur le build `ea48a3c2…` : 16 contrôles de première visite et 11 contrôles d'accessibilité (C0 et C1–C10), tous réussis, avec les journaux et captures sous `qa/v39/`. La CI de la PR les rejoue sur le commit publié ; les preuves locales ne remplacent ni un appareil physique ni une session humaine.

## Limites

- Aucune conformité WCAG n'est revendiquée : le rapport est un relevé technique, pas un audit.
- L'écran de résultats mesuré vient d'une partie courte d'entraînement terminée **sans aucune frappe** (une note manquée, 0,00 %) : il prouve la mise en page réelle de cet écran, pas celle d'une partie longue, d'un plein combo ou d'un rang élevé.
- Le canvas de jeu, les lecteurs d'écran, le daltonisme réel et les appareils physiques restent hors preuve (`UX-04` partiel).
- C9 prouve le chemin clavier, pas une partie réussie : la vie tombe à zéro pendant l'attente des notes non jouées et l'écran affiche `LIVE FAILED`. C2 ne juge que les arrêts rendus dans la vue ; `browser.json` conserve le nombre d'arrêts sur le document.
- C2 et C5 mesurent l'état par défaut des vues, pas un état modal, un panneau replié ni une fenêtre redimensionnée en cours de partie.
- C10 reste une capture figée d'une scène de démonstration et d'un entraînement du morceau intégré, à l'échelle 1 : la géométrie et les couleurs réellement peintes viennent de ces deux scènes, et le stress éclaircit les canvas sans changer la mise en page. La borne analytique couvre le pire cas de luminance sur fond blanc pour chaque couple texte/scrim, pas une autre police, une autre taille de texte ou un autre thème. Le rendu de la scène est gelé le temps de la paire de captures et l'horodatage du jugement est épinglé : c'est une mesure de présentation, pas une preuve de jouabilité.
- Les captures pixel dépendent de Pillow (`requirements-test.txt`) ; un environnement sans Pillow fait échouer la mesure au lieu de la contourner.
- `GAME-12` reste **Partiel** : cinq sessions humaines `QA-07` doivent mesurer la compréhension et le temps `ready` → première note ; un test navigateur ne mesure pas la compréhension.
- `QA-13` reste **Partiel** : le protocole, le formulaire et la grille sont écrits, leur relecture indépendante reste à faire avant la première session ; aucune session n'est tenue.
- La latence acoustique, les codecs et la matrice réelle des anciennes bibliothèques conservent leurs travaux restants.
