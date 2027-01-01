# Vingt améliorations pour Diva Pulse V37

Le [bilan d’exécution des vingt propositions](EXECUTION_20_V37.md) détaille les fonctions livrées, les preuves et les limites restantes.

Ces propositions prolongent les fonctions existantes et renvoient aux critères de la bible. Leur présence ici ne valide aucun critère. Le [suivi JSON](../planning/BACKLOG_V37.json), son CSV et son classeur restent la référence.

| Nº | Amélioration proposée | Critères | Résultat attendu |
|---|---|---|---|
| 1 | Relier la bible aux preuves actuelles | Tous | Statuts cohérents dans Excel/JSON/CSV, limites et travaux restants explicites. |
| 2 | Détecter les régressions visuelles en CI | QA-08 | Horloge, seed et caméra fixes ; écarts mesurés et contre-épreuves shader/CSS. |
| 3 | Éditer les contours MMD par matériau | MMD-09 | Largeur/couleur activables, aperçu, annulation et conservation dans les archives. |
| 4 | Expliquer les effets MME pris en charge | MMD-10, MMD-13 | Équivalents natifs identifiés et effets ignorés signalés ; aucun shader importé exécuté. |
| 5 | Renforcer le mapping entre rigs | ANI-01, ANI-02 | Axes/gains contrôlables et même geste vérifié sur deux rigs autorisés. |
| 6 | Éditer les courbes de caméra | DIR-09 | Poignées bornées et échantillonnage identique après export/import. |
| 7 | Fiabiliser les accessoires attachés | ART-03 | Ancrage main/os, offsets et visibilité sans dérive après rechargement. |
| 8 | Vérifier les rappels de sauvegarde | SAV-11 | Fréquence désactivable et date validée par relecture d’une copie locale complète. |
| 9 | Éprouver le rollback d’un GLB invalide | SAV-09 | Ancien modèle rendu à nouveau, sans publier un fichier défectueux. |
| 10 | Clarifier les objectifs et leur progression | GAME-06 | Réussite, médailles et tournées persistées sans compte, modes assistés séparés. |
| 11 | Proposer les leçons depuis une prise | GAME-08 | Guide des techniques, touches réellement configurées et essai explicitement choisi. |
| 12 | Reprendre une récompense refusée | UX-06, GAME-08 | Erreur expliquée, nouvelle tentative sûre et absence de double récompense. |
| 13 | Éprouver les textures multilingues | MMD-11, MMD-12 | Chemins japonais/accents normalisés, ambiguïtés et fichiers corrompus refusés. |
| 14 | Stabiliser les filtres après remplacement | PER-02, MMD-15 | Premier rendu identique au rechargement malgré un ancien palier de pression. |
| 15 | Contraindre la caméra autour de quatre acteurs | ANI-11, MMD-16 | Visages et membres cadrés, mouvement réduit respecté et budget affiché. |
| 16 | Protéger toutes les pistes manuelles | ANI-09 | Régénération et montage gardent les clés verrouillées et leur identité. |
| 17 | Compléter les matériaux des modèles | ART-01, MMD-08 | Cartes de normales/rugosité et réglages par surface issus de sources autorisées. |
| 18 | Intégrer Calne Ca et Hagane Miku authentiques | ART-01, MMD-14 | Modèles complets, variantes identifiées, notices et droits avant diffusion. |
| 19 | Mesurer sur les appareils physiques | QA-03, PER-01/02/04 | Temps p50/p95/p99, mémoire et interruptions audio sur GPU et contrôleurs réels. |
| 20 | Qualifier les autres navigateurs et l’accessibilité | QA-02, UX-02/04 | Rapports par moteur et lecteur d’écran, navigation clavier et erreurs accessibles. |

Le travail parallèle porte sur le contrôle visuel, l’atelier MMD et l’Académie. La coordination traite les régressions, la preuve des sauvegardes et la cohérence du suivi. Les validations humaines, les appareils absents et les modèles sans source autorisée conservent leurs travaux ouverts. La qualité AAA et la fidélité officielle Project DIVA 1:1 ne se déduisent pas d’un nombre de tests ni de l’ajout de Three.js.
