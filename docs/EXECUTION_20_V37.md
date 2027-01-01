# Exécution des vingt améliorations V37

Les vingt propositions ont été traitées en parallèle. **15 sur 20 sont terminées dans leur périmètre logiciel, soit 75 % ; quatre restent partielles et une dépend des modèles authentiques absents.** Ce calcul n’accorde aucun crédit arbitraire aux éléments partiels. Il ne mesure ni une qualité AAA ni une fidélité officielle Project DIVA. Le [manifeste des preuves](validation/execution20.json) identifie les builds réellement testés et les limites.

| Nº | Livraison et vérification | État |
|---|---|---|
| 1 | Bible, Excel/JSON/CSV et guides synchronisés ; critères/dépendances conservés ; gate contre les anciens compteurs. | Terminé |
| 2 | Références classiques : 20 scènes, 30 HUD, 100 PNG et neuf mutations réelles. Matrice complémentaire des huit mondes en natif/Three. Référence technique distincte de l’approbation artistique des nouveaux rendus. | Partiel |
| 3 | Contours MMD par matériau, aperçu, annulation, stockage et transfert d’archive. | Terminé |
| 4 | Diagnostic MME par modèle et moteur ; équivalents natifs et effets indisponibles explicites. | Terminé |
| 5 | Mapping d’axes et gains entre rigs ; même geste sur Vela/Aube autorisés. | Terminé |
| 6 | Courbes caméra bornées, précision VMD 1/127, refus/retry/annulation ; copie binaire et échantillons conservés. | Terminé |
| 7 | Accessoires ancrés aux os, offsets/visibilité ; seek et rechargement sans dérive. | Terminé |
| 8 | Rappels désactivables ; date confirmée par relecture d’une copie locale complète. | Terminé |
| 9 | GLB invalide refusé ; ancien modèle et références persistées restaurés. | Terminé |
| 10 | Objectifs, médailles, difficultés, XP et tournées locales ; modes assistés séparés. | Terminé |
| 11 | Guide des techniques depuis Pause, touches configurées et essai choisi explicitement. | Terminé |
| 12 | Récompense refusée expliquée et réessayable ; absence de double récompense et de retour intempestif. | Terminé |
| 13 | Noms japonais/Unicode, casse, espaces et chemins relatifs ; ambiguïtés/corruptions refusées avant publication. | Terminé |
| 14 | Invalidation du cache après remplacement ; paramètres de filtre et pixels cohérents avec le rechargement. | Terminé |
| 15 | Quatre acteurs réellement animés cadrés ; option pour les prises MMD, roulis et orthographique ; mode réduit fixe. Quatuor dense et budgets logiciels vérifiés. | Terminé |
| 16 | Cinq pistes manuelles, 32 combinaisons de verrous, archive et seconde régénération ; réglages visibles capturés avant analyse. | Terminé |
| 17 | [Atelier PBR](MATERIAUX_PBR_V37.md) : cartes locales normales/rugosité, préréglages explicites, conventions, aperçu et archives. Cartes finales et validation artistique des modèles de production encore nécessaires. | Partiel |
| 18 | Pipeline de catalogue prêt pour Calne Ca/Hagane Miku, mais aucun modèle authentique avec notice originale obtenu. Les sondes Internet ont reçu 403/502 ; cela ne prouve pas l’absence de modèles en ligne. | Bloqué |
| 19 | Banc de mesure volontaire CPU/GPU, p50/p95/p99, mémoire estimée et compteurs audio explicites. **Aucune séance sur appareil physique** ; le rendu logiciel reste identifié comme tel. | Partiel |
| 20 | Chromium/Firefox, clavier, 44 vues/formats et axe qualifiés sur les builds indiqués ; correction du groupe de touches. Safari, WebKit récent fonctionnel et séances avec lecteurs d’écran restent ouverts. | Partiel |

Les items terminés 3–12 et 14 prolongent les livraisons du [premier lot parallèle](BIBLE_V37_REVISION_PARALLELE.md). Les études humaines générales de `GAME-08` et `UX-06`, le corpus universel MMD et les appareils physiques ne sont pas clos par cette table.

## État détaillé de la bible

| Statut | Nombre sur 136 | Pourcentage |
|---|---:|---:|
| Fait | 69 | 50,7 % |
| Partiel | 38 | 27,9 % |
| À faire | 17 | 12,5 % |
| À valider | 12 | 8,8 % |

**67 critères restent ouverts.** Ce lot ajoute cinq critères Fait à la base de 64 : `DIR-09`, `MMD-07`, `MMD-11`, `ANI-09` et `ANI-11`. Le [manifeste de réconciliation](../planning/EXECUTION_20_REVISION_V37.json) conserve chaque état précédent, le critère inchangé, les preuves et la portée. Le classeur garde ses 17 feuilles, 16 tables, styles, formules et historiques.

## Vérification et usage

Les [courbes/verrous](validation/courbes_verrous.json), les [matériaux/textures](validation/materiaux_pbr.json), les [navigateurs et l’accessibilité](validation/browser_accessibility.json) et le [lot coordonné](validation/execution20.json) gardent leurs hashes de build. Les rapports d’essais effectués avant la dernière correction ARIA restent attribués à leur build ; les suites CI vérifient à nouveau le commit soumis. Les 1 398 tests historiques, les 335 tests du projet et le gate de treize suites navigateur sont conservés.

La CI `53130286159` a validé les jobs référence, création et stockage sur `f39ac0e`. Son parcours Académie a révélé une horloge insuffisamment contrôlée dans le harnais : sous charge, quatre MISS pouvaient précéder le contrôle automatique. Le jeu refusait correctement la médaille. Le test arrête maintenant le vrai transport dans le décompte initial et vérifie aussi la réussite de la médaille précédente et les cinq préalables. Les exigences de score, zéro MISS et six leçons restent intactes. Les [preuves négative et positive](validation/academy_transport_ci.json) distinguent cette correction de test du code du jeu, inchangé.

Le [protocole appareils](RELEVES_APPAREILS.md) explique le relevé GPU facultatif : huit requêtes en vol au maximum, aucune lecture de résultat non prêt, invalidation sur disjoint/perte de contexte et suppression à la fin de prise. Un compteur indisponible reste `null`. Les observations axe `incomplete` sont rapportées séparément des violations ; une liste vide n’obtient aucun faux élément.

La suite utile porte sur les quatre dépendances concrètes restantes : cartes et modèles de production autorisés ; revue des captures des nouveaux mondes/PBR ; essais GPU/mobile/manette physiques ; Safari et lecteurs d’écran réels. Les modèles et notices locaux ne sont pas publiés par ces modifications ; GUMI reste exclu des distributions publiques selon sa notice.
