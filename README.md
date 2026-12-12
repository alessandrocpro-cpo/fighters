# CLIMBRAWL · La Tour aux cent étages

MVP jouable. Ouvrir `index.html` dans un navigateur (mobile ou desktop). Sauvegarde : navigateur du joueur + code d'export. Le code de sauvegarde sur compte Claude (capacité `db`) reste en place mais n'est pas activé sur la page publiée, car il impose une connexion.

## Boucle de jeu (rogue-lite)
- **Run** = une montée depuis l'étage 1 ou depuis un portail (ouvert après chaque boss).
- Combats façon MyBrute, mais interactifs : tap au bon moment = coup parfait ou parade sur les coups « ! ». Rage + techniques actives (2 par combat, 3 au niveau 20), à choisir selon les traits de l'adversaire. « Passer » = fin en automatique. Vie persistante dans le run (+20% PV par victoire, 3 fioles).
- **Tension continuer / encaisser** : après chaque victoire, 2 boutons. Encaisser = XP complète + tous les objets du run. Tomber = objets du run perdus + moitié de l'XP du run (`DEATH_XP_KEEP`).
- **Niveau** = 3 points à répartir librement : Force, Agilité, Vitesse, Vitalité (PV). Bouton « Conseil » selon l'origine.
- Tous les 3 niveaux : **Choix de la Brute** entre 2 bonus (pouvoir, familier, PV, points).
- **Sanctuaire** (tous les 5 étages) : vie et fioles restaurées. Ne sécurise plus rien : tout reste en jeu jusqu'à la retraite.
- **Familiers** : emplacements aux niveaux 5, 15, 30. Loot sur les étages (5%) et les boss (15%). Chaque boss de palier a un familier exclusif légendaire (6%) : à farmer via les portails.
- Les ennemis ont aussi des familiers à partir de l'étage 12. Les coups se répartissent entre combattant et familiers.
- Démanteler un objet = XP.
- **Collection** (onglet Héros) façon MyBrute : grille de tous les pouvoirs, armes, familiers et familiers de boss. Débloqué = tuile dorée, verrouillé = estompé, détail au toucher.

## Tutoriel
Progressif (`COACH` dans 90-main) : une carte par notion, affichée une seule fois au moment de la découverte. La carte de bienvenue précise qu'on joue en portrait ou en paysage en tournant l'appareil. Techniques auto à rage pleine : expliquées à la 1re occurrence, désactivables dans les Options. Les familiers ne sont présentés qu'au déblocage du 1er emplacement (niveau 5). En combat, pause sur le premier cercle de coup parfait et de parade.

## Visuel
Fantasy steampunk au crépuscule, interface en flat design pastel (fonds unis, coins arrondis, ni dégradé ni halo). Une couleur = un sens : beurre (action principale, XP), ciel (défense, info), menthe (positif), pêche (attaque, rage), corail (danger), lavande (choix secondaire). Combattants chibi originaux façon anime peint : grands yeux, frange en mèches, tenue en couches, peints sur un calque puis éclairés (lumière chaude, ombre au sol, liseré de contre-jour à la couleur du monde). Combat plein écran : décor du palier derrière, HUD sur cartes sombres, bannière « Coup parfait », cercle de réflexe « TAPE » / « PARE », jauge de rage et boutons de techniques (1 à 3). 10 mondes (Pont des Flèches, Docks de Brume, Fonderie Écarlate, Toits Néon, Serres de Verre, Bas-Fonds Chimiques, Arène des Barons, Beffroi de Cendre, L'Observatoire, Le Sommet), avec dirigeables et particules. Le décor du palier sert de fond flouté à toute l'app. Polices : Permanent Marker (grands titres), Barlow Semi Condensed (interface et texte). Combattants : personnages peints des packs SpriteCanvas, CC0 / domaine public (« Sprites by SpriteCanvas, spritecanvas.com ») : 3 héros au choix (Chevalier, Samouraï, MechBot) et 12 types d'adversaires déclinés en couleur, taille et silhouette. Packs bruts dans `characters/` (non publiés), convertis en atlas WebP par `tools/sprites.py` (`assets/sprites/`, `src/05-sprites.js`), copiés par le build dans `sprites/` à côté de la page. Décors, interface, familiers et héros « Dessiné » sont dessinés en code.

## Écrans et orientations (`styles.css`, `70-arena`)
- **Téléphone portrait** : colonne mobile (480 px max), nav en bas.
- **Téléphone paysage** (hauteur < 560 px) : pleine largeur, nav en rail à gauche, Héros et Sac sur 2 colonnes (`.duo` / `.half`). Combat : HUD resserré, rage et techniques sur une seule bande basse.
- **Tablette et ordinateur** (≥ 700 × 560 px) : plein écran. Portrait = colonne centrée de 720 px ; paysage ≥ 900 px = rail à gauche et 2 colonnes.
- **Caméra de combat** : portrait cadré sur la largeur ; paysage cadré sur la hauteur (`VIEW_H`, `VIEW_H_LOW` pour les écrans bas), décor prolongé en miroir sur les côtés.

## Architecture (`src/`, assemblé par `node tools/build.mjs`)
| Fichier | Rôle |
|---|---|
| 00-core | RNG déterministe, utilitaires |
| 10-data | **Tout le contenu** : stats, origines, armes, affixes, pouvoirs, paliers, familiers, familiers de boss |
| 20-character | Stats dérivées, puissance, familiers, XP, niveaux, choix |
| 30-loot | Objets et familiers |
| 40-enemy | Adversaire fixe par étage + familiers + courbe de difficulté (`DIFF`) |
| 50-combat | Moteur pas à pas déterministe (`createFight` : next/resolve/useActive/runAuto), coups pré-tirés |
| 60-render-char | Combattants chibi cel-shading à liseré néon + familiers (canin, félin, ours) |
| 70-arena | Décors par palier (2 couches + dirigeables), effets, bruitages, lecteur de combat interactif |
| 75-music | Musique procédurale WebAudio : boucle menu (do majeur, 96 bpm) et boucle combat (la mineur, 142 bpm), fondu enchaîné |
| 80-ui | Composants DOM réutilisables |
| 90-main | État, run, écrans |

## Outils
- `node tools/build.mjs` : génère `dist/index.html` (autonome) et `dist/artifact.html`.
- `node tools/balance.mjs 2500 4` : bot rogue-lite (répartition gloutonne, retraite quand le risque dépasse le gain attendu).
- `node tools/runcheck.mjs 900 500` : audit roguelite (mêmes adversaires pour une même sauvegarde, étages hors courbe, première mort d'un nouveau joueur, intérêt d'encaisser ou de continuer selon le portail, rechargement de page en plein combat, ce que la mort enlève et garde). Mesure aussi la force de chaque faveur. Échoue si une cible n'est pas tenue ; ajouter `sans` en troisième argument joue les runs sans prendre de faveur, pour comparer.
- `node tools/rpgcheck.mjs 1500 4` : audit RPG par palier (durée des combats, coups pour tuer / encaisser, victoires des boss selon le niveau du joueur, minutes par niveau, heures pour atteindre les étages) ; échoue si une ligne sort des cibles.

## Réglages
- `DIFF` (40-enemy, dont `lateFrom` / `lateExp` : pente de la fin de tour), `EARLY` (40-enemy : début de tour adouci), `DMG_SCALE` (50-combat : durée des combats), `xpToNext`, `xpReward`, `WIN_HEAL` (20-character), `POINTS_PER_LEVEL`, `CHOICE_EVERY`, `DEATH_XP_KEEP`, `PET_SLOT_LEVELS`, `BOSS_PET_CHANCE` (10-data).

## Process de release
- **Développement continu** : chaque changement est poussé sur GitHub (`main`) et publié sur la page de test Claude.
- **Release** (sur demande explicite uniquement) : incrémenter `GAME_VERSION`, compléter `CHANGELOG.md`, puis pousser `main` sur la branche `release` du dépôt public. GitHub Pages publie uniquement la branche `release` : https://alessandrocpro-cpo.github.io/fighters/
- **Dépôt public** : ne contient que le jeu (src, index.html, build, bot). Le dossier `knowledge/`, les tests et les captures restent en local. Commits signés avec l'email noreply GitHub. Balises `noindex` dans le jeu.
- La version s'affiche dans l'onglet Héros (Options) pour savoir quelle version un testeur utilise.
