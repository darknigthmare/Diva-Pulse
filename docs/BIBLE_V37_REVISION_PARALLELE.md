# Révision parallèle de la bible V37

Ce document conserve le bilan du lot `e4cd1f1`/`5953cd8`. Les compteurs actuels et les cinq critères clos ensuite figurent dans [le lot des vingt améliorations](EXECUTION_20_V37.md).

Le suivi passe de **50 à 64 critères Fait sur 136**, soit **47,1 %** contre **36,8 %** auparavant. Les 25 lignes réconciliées comprennent 14 critères terminés dans leur périmètre et 11 critères étayés mais encore partiels. Les critères de validation, identifiants, dépendances et 50 acquis antérieurs restent conservés.

| Statut | Nombre | Pourcentage |
|---|---:|---:|
| Fait | 64 | 47,1 % |
| Partiel | 35 | 25,7 % |
| À faire | 20 | 14,7 % |
| À valider | 17 | 12,5 % |

**72 critères restent ouverts.** Ces compteurs ne mesurent ni une qualité AAA ni la finition commerciale du jeu. La validation matérielle et humaine demeure distincte des tests logiciels.

## Changements livrés

Trois agents ont travaillé sur des fichiers distincts : contrôle visuel et fixtures CI ; atelier et diagnostic MMD ; Académie et reprise des médailles. La coordination a corrigé le cache des textures, intégré les validations d’archives et synchronisé le suivi.

- **Atelier des contours MMD** : ouvrir le diagnostic du pack puis « Personnaliser les contours ». Régler activation, largeur, opacité et couleur par matériau. Prévisualiser, annuler ou enregistrer ; les réglages suivent les JSON et pulsebundles. Un refus transactionnel ne publie pas le brouillon. Three.js indique les contours et effets MME indisponibles.
- **Académie** : guide contextuel dans Pause selon les notes, touches et profil de jugement réels ; essai choisi explicitement, prochaine leçon et fin de parcours. Une médaille refusée par le stockage peut être réessayée sans double récompense ni retour intempestif sur une nouvelle prise.
- **Textures et rechargement** : remplacer un modèle invalide désormais le cache de son propriétaire, même si le budget de qualité n’a pas changé. Cela corrige les écarts de pixels observés après rechargement et réaffectation d’une chorégraphie.
- **Régression visuelle** : 20 scènes et 30 états HUD exacts, 100 PNG vérifiés, horloge/seed/caméra consignées. Neuf mutations réellement rendues de shader/CSS doivent échouer ; le budget de bruit est testé séparément et ne remplace jamais le zéro écart classique.
- **CI** : les constructions temporaires copient le bundle Three hors ligne. La déduplication des textures vérifie leur coût avec mipmaps. Les nouveaux scénarios et les contrôles du classeur sont ajoutés aux suites existantes.

## Critères terminés dans leur périmètre

| Critères | Preuve et portée |
|---|---|
| SAV-05, SAV-09, SAV-11 | Abort natif, rollback GLB avec ancien rendu conservé, rappels désactivables et copies locales relues. Crash système/éviction restent distincts. |
| MMD-09, MMD-10, MMD-13 | Contours natifs paramétrés, sous-ensemble MME déclaré sans script arbitraire, diagnostic par modèle et backend. Pas de compatibilité universelle. |
| ANI-01, ART-03 | Même geste sur Vela/Aube autorisés et accessoire calé au poignet ; seek, rechargement et dépendances d’archive contrôlés. |
| GAME-01, GAME-02, GAME-03 | Règles maison versionnées et oracles littéraux de comptes/score/combo/jauge sur accords, HOLD, slides et chaînes. Pas d’équivalence officielle Project DIVA annoncée. |
| GAME-06 | Objectifs, médailles, cinq difficultés, XP, tournées, défis locaux et transfert d’archives. Pas d’étude du plaisir de jeu déduite des assertions. |
| PUB-05, PUB-09 | Inventaire des distributions publiques et portable non signé : installation, mise à jour, retour précédent et retrait sans perte des exports. Droits des catalogues privés distincts. |

Les détails avant/après sont dans [le manifeste de révision](../planning/REVISION_PARALLELE_V37.json). Les [preuves du lot](validation/bible_parallel.json) attribuent chaque résultat à son build ; les essais antérieurs au dernier correctif de diagnostic restent identifiés séparément.

L’[audit des 86 critères initialement ouverts](../planning/AUDIT_OUVERTS_V37.json) conserve leur base `f002161`, leurs actions restantes et vingt propositions reliées. Il sépare les essais exécutés, les rapports d’équipe lus et les références statiques. Ses avis conditionnels ne remplacent pas les statuts courants réconciliés.

## Travaux encore partiels ou nécessaires

Les tissus expérimentaux, les transformations SDEF/QDEF, le corpus MMD, les budgets par plateforme, les traitements Worker, le tutoriel, la reprise des erreurs, les nouvelles références PBR et le formatage conservent leurs limites dans les lignes concernées. Les [20 améliorations proposées](AMELIORATIONS_20_V37.md) définissent la suite sans créer de seconde bible concurrente.

Les modèles Calne Ca/Hagane Miku et les textures de production nécessitent leurs sources autorisées. Les tests sur GPU, téléphones et contrôleurs physiques, Safari, lecteurs d’écran et nouveaux joueurs nécessitent des séances réellement observées. Aucun de ces éléments n’est déclaré terminé par une capture SwiftShader.

## Contrôle du suivi

[JSON](../planning/BACKLOG_V37.json), [CSV](../planning/MANQUANTS_V37.csv) et [classeur](../planning/DIVA_PULSE_MANQUANTS_V37.xlsx) portent les mêmes 136 lignes. `python3 tools/sync_backlog37.py` synchronise le CSV, les cellules courantes et les compteurs du classeur sans réécrire les feuilles historiques. Trois tests vérifient le déterminisme, la conservation de l’historique/styles/formules et le refus des données invalides. Le gate V37 conserve ses exigences de preuves fraîches pour le build examiné.
