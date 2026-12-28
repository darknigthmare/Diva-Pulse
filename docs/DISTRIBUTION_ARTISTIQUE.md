# Composer une troupe

Dans **Modules**, choisir un emplacement, puis un interprète et sa tenue. Le contour turquoise indique la sélection. Au clavier, Entrée applique le choix et laisse le focus sur le bouton correspondant. Répéter pour chacun des partenaires. La distribution est enregistrée avec le morceau. Le studio de voix sert à attribuer un texte, une prise ou des expressions à une place de la troupe.

| Interprète | Détails de scène | Interprétation |
| --- | --- | --- |
| Soléa | Chignon asymétrique, peigne solaire, créoles et pantalon évasé | Veste brodée de soleils, regard ambré |
| Onde | Mèche indigo, épingles, écharpe et gants | Vagues tissées, regard bleu |
| Corail | Carré cuivré, fleur à cinq pétales, jupe plissée et bottes | Motifs floraux, taches de rousseur et regard vert |
| Ambra | Automate à visière, casquette et écharpe rouge | Yeux et bouche lumineux |
| Prisme | Automate de vol à deux antennes et stabilisateurs | Visière bleu-vert |
| Silex | Automate à couronne suspendue et pendentifs mobiles | Visière mauve |

Les six modèles et leurs textures sont construits dans le navigateur. Les profils de volume, les armatures, les tissus, les détails de visage et les chorégraphies sont des créations pour Diva Pulse. Aucune photographie, image d’un jeu tiers, voix de synthèse commerciale ou police distante n’est nécessaire. Les conditions des modèles importés restent propres à leurs auteurs. Voir aussi la [fiche de provenance](PROVENANCE_SCENE_V37.md).

## Deux rendus locaux

En WebGL 2, les treize profils géométriques de Soléa, Onde et Corail existent en trois niveaux de détail. Les vêtements ont un imprimé partagé par style. Chaque place garde sa propre texture faciale, y compris si la même personne occupe plusieurs places. La peinture de la bouche, des yeux, des reflets et des sourcils suit le temps musical. Les articulations et les clés enregistrées conservent leur précision indépendamment du rafraîchissement de la texture.

Si WebGL 2 est indisponible au démarrage, la scène de secours reprend les rotations des deux bras par projection, les expressions, les six identités, les quatre tenues et les couleurs du décor. Le bouton **Capturer la scène** enregistre le canevas actif en PNG. Ce rendu 2D reste une interprétation simplifiée de face. Les scènes MMD importées, les caméras 3D, les ombres et la physique des vêtements demandent WebGL 2.

## Vérification de la distribution

Le [relevé de la scène](validation/distribution.json) identifie le fichier HTML par empreinte SHA-256. En Chromium Linux avec SwiftShader, le trio complet et le décor ont envoyé 173 508, 132 284 puis 56 248 triangles selon le niveau de détail. Après 36 changements de distribution, les trois emplacements réutilisaient leurs textures. Les deux contrôles de joues ont relevé zéro pixel assombri de plus de cinq niveaux de rouge. Le test à 512 pixels de côté en relevait 668 avant la correction.

- `node --test tests/project/performers.cjs` vérifie les normales, les triangles, les UV et le partage des maillages sur 80 séries. Les sept gestes parcourent 6 734 positions de paumes à deux bras, avec ouverture, longueur des segments, déplacement maximal et contact en rythme.
- `python3 tests/performers.py` vérifie les portraits, les tenues, les détails, les textures indépendantes et la reconstruction après perte effective du contexte. Le test d’ombre mesure l’écart entre deux rendus de la même zone éclairée. Seule la tête peut y projeter une ombre pendant la seconde passe. Le contrôle porte sur 5 184 pixels pour chacune des deux qualités. La réduction des ombres parasites est obtenue en pondérant les quatre échantillons par leur distance au centre du texel et en ajustant le biais selon la pente et l’empreinte au sol.
- `python3 tests/ensemble.py` contrôle les trois automates, leurs mouvements, leurs écrans et leurs textures après restauration.
- `python3 tests/flat_cast.py` désactive WebGL 2 au démarrage. Il contrôle le choix au clavier, la persistance des trois emplacements, le téléchargement PNG en 390 × 844, la stabilité des poses en mode calme et 16 combinaisons de scène et de lumière. L’émulation d’une largeur de téléphone ne certifie pas son processeur graphique.

Ces vérifications couvrent les combinaisons indiquées. Un changement de distribution, des mouvements importés ou un placement manuel très serré peuvent provoquer des recouvrements. Le mode de référence V37 s’évalue à paramètres identiques sur les scènes et les interprètes déjà présents dans cette version.
