# Matériaux MMD dans le rendu Three.js

Dans les réglages, choisir le rendu **Three.js**, puis ouvrir le diagnostic du pack MMD et **Personnaliser les matériaux PBR**. Choisir le modèle et sa surface ; les préréglages peau, cheveux, tissu et métal restent des choix explicites. Leur sélection ne remplace ni la géométrie, ni le rig, ni les textures d’origine.

La rugosité, le caractère métallique et l’intensité des normales sont réglables par surface. Les cartes de normales et de rugosité proviennent uniquement des fichiers du pack local. Ajouter ses cartes autorisées au pack lors de l’import, puis les sélectionner par leur nom. La normale utilise une texture linéaire et la convention OpenGL +Y ou DirectX −Y choisie ; la rugosité lit le canal vert, conformément au matériau Three.js. Le logiciel ne fabrique pas de détails de production à partir de l’albédo.

**Prévisualiser** affiche le brouillon. **Annuler** restaure les paramètres et le rendu d’origine. **Enregistrer** conserve les réglages après la transaction de stockage ; un refus laisse le brouillon modifiable et permet de réessayer. Les exports JSON de réglages et les pulsebundles conservent les noms des cartes, même lorsque les identifiants des fichiers sont réattribués à l’import. Les références ambiguës, les URL et les fichiers qui ne sont pas des textures sont refusés.

Ces matériaux sont propres au moteur Three.js. Le diagnostic distingue les réglages enregistrés et les cartes réellement actives ; les contours natifs et les effets MME indisponibles restent signalés. Le rendu classique demeure accessible. Les cartes d’étalonnage du test sont des mires originales de 2 × 2 pixels : elles vérifient le pipeline, sans constituer des textures finales de personnage.

Les [preuves](validation/materiaux_pbr.json) couvrent les pixels, le stockage, l’annulation, le rechargement, le transfert d’archive et le format téléphone simulé. La création et la validation artistique de cartes finales, avec leurs notices, restent nécessaires pour les modèles destinés à la diffusion.
