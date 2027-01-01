# Navigateurs et accessibilité — qualification V37

Ce guide complète l’item 20 des [améliorations proposées](AMELIORATIONS_20_V37.md), lié à `QA-02` et `UX-02/04`. Une réussite logicielle ne valide ni un lecteur d’écran ni un appareil physique. Le [rapport du lot](validation/browser_accessibility.json) distingue les moteurs, leurs versions, les builds et les contrôles réellement exécutés.

## Résultats par moteur

| Moteur | Résultat observé | Limite |
|---|---|---|
| Firefox ESR 153.5.1 | WebDriver BiDi : IndexedDB, audio rendu, 58/58 notes, deux modèles MMD, accessoire, éclairage, seek exact, rechargement et HTML autonome sans réseau. | Build `cab383fcbab50e4f324788ae2f0a074390d3beab276b2a25afc4a2d204fdc603`, base Git `5953cd8` et arbre de travail modifié. GPU logiciel ; clavier Firefox non qualifié. |
| Chromium 156.0.8078.79 | Six groupes de contrôles clavier ; 44 vues/formats et 2 334 vérifications de cibles ; 20 audits axe, zéro violation automatique. | Même build `cab383…`. Les mêmes commandes sont vérifiées dans plusieurs formats. Vingt et une observations `incomplete` sont conservées. L’émulation tactile ne valide pas un téléphone ; l’essai Gamepad utilise une API simulée. |
| WebKitGTK 2.52.6 | Le lancement du cache extrait échoue avant la session : `WebKitNetworkProcess` est recherché sous `/usr/lib`, où il est absent. | Aucun résultat applicatif récent revendiqué. `WEBKIT_EXEC_PATH` n’a pas résolu ce lancement. Aucun WebKit Playwright disponible dans les caches examinés. |
| Safari, lecteurs d’écran et périphériques physiques | Non exécutés dans ce lot. | Le nom Safari dans le User-Agent de MiniBrowser ne constitue pas un essai Safari. |

Les anciens rapports `firefox.json` et `webkitgtk.json` conservent leurs observations historiques. Ils ne remplacent pas une qualification du build courant.

Les profils sont temporaires. Firefox a nécessité `MOZ_DISABLE_CONTENT_SANDBOX=1` dans ce conteneur, où la création de son espace de noms échoue sur `/proc/self/uid_map` en lecture seule. Ce réglage appartient au banc local ; le jeu ne le demande pas. Le rapport ne qualifie pas la sécurité du navigateur. Les programmes de navigation et axe restent hors du HTML distribué.

## Réexécuter les contrôles logiciels

Utiliser l’environnement Python du projet, son Playwright figé et les navigateurs réellement installés. Ne pas remplacer un moteur absent par une émulation de User-Agent.

```sh
mkdir -p qa/v37/accessibilite
CHROMIUM_PATH=/usr/bin/chromium PULSE_QA_DIR=qa/v37/accessibilite python3 tests/keyboard_studio.py
CHROMIUM_PATH=/usr/bin/chromium PULSE_QA_DIR=qa/v37/accessibilite python3 tests/mobile_views.py
PULSE_QA_DIR=qa/v37/accessibilite python3 tests/other_engines.py firefox
PULSE_QA_DIR=qa/v37/accessibilite python3 tests/other_engines.py webkitgtk
```

`other_engines.py` accepte `FIREFOX_BIN`, `WEBKIT_DRIVER`, `WEBKIT_MINIBROWSER` et `XVFB_BIN`. Sans `DISPLAY`, il lance puis ferme son propre Xvfb. Les bibliothèques nécessaires doivent déjà être accessibles au chargeur système ; un cache de binaires extrait ne garantit pas des chemins de sous-processus fonctionnels.

Le scénario clavier conserve les assertions de focus. Après un échange de touches concurrent avec une sauvegarde de préférences, il attend la valeur enregistrée et le retour effectif du bouton avant l’action suivante. Il ne donne pas artificiellement le focus pour faire passer cette vérification.

Le groupe « Touches actuelles » de l’Académie possède désormais un rôle `group` nommable. Le parcours vérifie son nom accessible et ses six touches ; les deux observations `aria-prohibited-attr` précédentes disparaissent sans filtre axe.

## axe : preuve automatique distincte

Le script optionnel provient de `axe-core@4.11.0`, licence **MPL-2.0**. Il n’est ni installé dans les dépendances du jeu ni chargé depuis un CDN. Fournir `axe.min.js` et son fichier `LICENSE` issu du même paquet :

```sh
PULSE_AXE_SCRIPT=/chemin/axe-core/axe.min.js CHROMIUM_PATH=/usr/bin/chromium PULSE_QA_DIR=qa/v37/accessibilite python3 tests/mobile_views.py
```

Empreinte SHA-256 attendue du script : `e9e5863c33a874f09bc01acd9234b7e3c871479f5eef8802fa582544465e6d01`. Le rapport enregistre aussi la provenance et l’empreinte de la licence. Une mauvaise empreinte ou une licence absente fait échouer le scénario.

Le contrôle conserve les tags WCAG 2 A/AA, 2.1 A/AA, 2.2 AA et les bonnes pratiques. Les violations restent bloquantes. Les règles `incomplete` sont rapportées séparément : elles nécessitent une inspection humaine et ne deviennent pas des réussites. Sans `PULSE_AXE_SCRIPT`, le rapport indique `axe.tested=false` ; le passage du contrôle DOM seul ne constitue pas un audit axe.

Sur le build examiné, 19 observations concernent le contraste et restent à inspecter humainement. Les deux autres concernent `#queueList` avant l’ajout d’un morceau : axe attend un `listitem` dans ce rôle `list` vide. La source annonce déjà l’état vide dans `#queueStatus`, puis crée de vrais `listitem` après ajout ; les vues remplies n’ont plus cette observation. Cette ambiguïté attendue reste dans le rapport brut. Aucun faux enfant ni `aria-busy` n’a été ajouté pour la masquer.

## Protocole humain à exécuter

Ces étapes sont un protocole, pas le compte rendu d’une séance avec un lecteur d’écran. Pour chaque essai, relever OS, navigateur, lecteur/version, périphérique, build SHA-256, actions, annonce attendue et annonce réellement entendue.

1. Sans souris, atteindre un morceau avec Tab et Shift+Tab, puis l’activer avec Entrée et Espace. Vérifier l’ordre et la visibilité du focus, ainsi que l’annonce du morceau sélectionné.
2. Ouvrir les réglages et la rubrique Commandes. Réassigner une touche ; annuler avec Tab et Échap ; essayer une touche réservée. Vérifier l’annonce de l’erreur, le maintien du réglage précédent et le retour au bon contrôle.
3. Créer puis modifier une note dans le Studio au clavier. Exporter sa partition, la réimporter et vérifier les informations annoncées : type, instant et symbole. Tester à 200 % de zoom sans perte des commandes.
4. Ouvrir un dialogue depuis la bibliothèque. Vérifier son nom, son titre, l’ordre interne, la sortie avec Échap et le retour du focus à l’action d’origine. Provoquer un refus de sauvegarde et vérifier que l’annonce ne prétend pas à une réussite.
5. Pendant une prise, mettre en pause. Vérifier l’annonce du dialogue et l’accès à Reprendre, Recommencer et Quitter. La reprise audio reste explicite après une interruption ; les annonces ne doivent pas masquer les informations utiles au jeu.

Prévoir des séances distinctes sur Firefox/NVDA, Safari/VoiceOver et Chromium/Orca, selon les appareils disponibles. Conserver les échecs et les observations `incomplete`. La lecture d’un arbre ARIA, une capture ou l’exécution d’axe ne remplace aucune de ces séances.

## Guides appliqués

Le [guide du projet](GUIDE_DEVELOPPEMENT_GAMEDEV.md) et la fiche [game-ui-ux figée](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/19d93f97c9c1ea0f8b306e77aa81e0d3e352d3e9/skills/disciplines/game-ui-ux/SKILL.md) cadrent les contrôles de focus et de formats. Les commandes de test existantes sont conservées ; les statuts du suivi restent gérés dans la bible centrale.
