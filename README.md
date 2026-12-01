# Sésame

Mots de passe, phrases secrètes et codes PIN tirés au hasard, sans triche et sans fuite. Pensé pour le téléphone, installable comme une appli (PWA). Fichiers statiques et service worker, sans serveur, sans compte, sans compilation : tout est généré dans le navigateur et fonctionne hors ligne.

## Ce qu’on peut générer

- **Mot de passe** :
  - de **6 à 64 caractères**, au curseur ou au compteur ;
  - quatre types à combiner : minuscules, majuscules, chiffres, symboles (il en reste toujours au moins un) ;
  - **Éviter les caractères ambigus** : sans `0 O o`, `1 l I |`, crochets ni guillemets, pour les codes à recopier à la main ;
  - **Au moins un de chaque** (activé par défaut) : pour les sites qui exigent un chiffre, une majuscule ou un symbole.
- **Phrase secrète** :
  - de **3 à 12 mots** (6 par défaut), tirés parmi 1534 mots français courants, sans accents ;
  - entre les mots : tiret, point, tiret bas, espace, ou **un chiffre au hasard** (plus d’entropie) ;
  - **Majuscule à chaque mot** et **Glisser un nombre** (deux chiffres placés au hasard), activés par défaut ;
  - la ligne ne se coupe qu’entre deux mots, jamais au milieu.
- **Code PIN** :
  - de **4 à 12 chiffres** (6 par défaut) ;
  - **Éviter les codes faciles** : pas de chiffres tous identiques (0000), de suite (1234, 9876), de motif répété (1212, 123123) ni d’année (1987, 2024).

Chaque secret s’affiche dans le **coffre**, caractère par caractère : chiffres en émeraude, symboles et séparateurs en safran, lettres en clair. On le copie, on le masque, on en tire un autre. Changer un réglage en tire un nouveau aussitôt.

Sous le coffre, une **jauge de solidité** en quatre crans (faible, moyen, fort, très fort) donne l’entropie en bits et le temps moyen pour trouver le secret par force brute, à dix milliards d’essais par seconde (un attaquant bien équipé, hors ligne, face à un hachage rapide).

| Entropie        | Niveau    |
| --------------- | --------- |
| moins de 40 bits | Faible    |
| 40 à 59 bits    | Moyen     |
| 60 à 79 bits    | Fort      |
| 80 bits et plus | Très fort |

## Un hasard honnête

- Tout passe par `crypto.getRandomValues`, le générateur cryptographique du navigateur, jamais par `Math.random`.
- Les entiers sont tirés **par rejet** : pas de biais du modulo, chaque caractère et chaque mot a exactement la même chance.
- **Au moins un de chaque** est obtenu en retirant tant que la contrainte n’est pas remplie : le tirage reste uniforme parmi les mots de passe valides, et l’entropie affichée est calculée exactement (inclusion-exclusion).
- L’entropie d’une phrase secrète suppose que l’attaquant **connaît la liste de mots et les réglages** : elle ne compte que ce qui est vraiment tiré au hasard. La majuscule à chaque mot n’ajoute donc rien.
- Le secret est tiré **avant** l’animation : le déchiffrage du coffre ne fait que montrer un résultat déjà décidé.

## Vérifier un mot de passe

L’onglet **Vérifier** estime la solidité d’un mot de passe tapé ou collé, avec la même jauge. L’estimation est volontairement prudente :

- mot de passe parmi les plus répandus, y compris écrit en « leet » (`P@ssw0rd`) ou suivi de chiffres : 10 bits au plus ;
- mots du dictionnaire : environ 11 bits chacun, quelle que soit leur longueur ;
- suites de touches ou de lettres (`azer`, `1234`, `abcd`), caractères répétés, années : pénalités ;
- moins de 12 caractères, un seul type de caractères : signalés.

L’analyse se fait sur l’appareil. Le champ ne propose ni saisie automatique ni correction, et ce qui est tapé n’est jamais gardé.

## Récents

Les derniers secrets **copiés** (20 au plus), masqués, avec leur type, leur niveau et l’heure. On peut les afficher un par un, les recopier, ou les oublier d’un bouton.

Ils restent **en mémoire seulement**, le temps de la session : ils disparaissent quand on ferme ou recharge la page, et ne sont jamais écrits sur l’appareil. On peut les couper dans **Réglages › Garder les récents pendant la session**.

## Discrétion

- **Presse-papiers vidé après 30 secondes** (activé par défaut), seulement s’il contient encore le secret copié.
- Dès que l’appli passe en **arrière-plan** (changement d’onglet ou d’appli), les secrets affichés sont masqués, les récents repliés et le champ de vérification remis en mode masqué.
- **Masquer les secrets à l’affichage** : le coffre montre des points ; on touche le secret ou l’œil pour le voir.

## Réglages

- **Vider le presse-papiers 30 secondes après une copie** : activé par défaut.
- **Masquer les secrets à l’affichage** : désactivé par défaut.
- **Garder les récents pendant la session** : activé par défaut.
- **Son et vibration** : désactivé par défaut.
- **Effacer les données de cet appareil** : remet les réglages à zéro et oublie les récents.

## Charte graphique

- **Logo** : une serrure. Fond émeraude, entrée de clé en safran, une couronne de goupilles en pointillés. Fichiers : `favicon.svg`, `favicon.ico`, `icons/`.
- **Couleurs** : l’émeraude et le safran portent le sens partout (chiffres et symboles dans les secrets, jauge, puces de caractères) ; le reste reste neutre. Le coffre est toujours sombre, en thème clair comme en thème sombre.

  | Rôle                       | Clair     | Sombre    |
  | -------------------------- | --------- | --------- |
  | Émeraude (chiffres, solide) | `#0E7A5A` | `#5FD3AE` |
  | Safran (symboles, moyen)   | `#B86E00` | `#F4B54C` |
  | Encre, boutons principaux  | `#142420` | `#E6EEEA` |
  | Fond                       | `#ECF1EE` | `#0B1311` |
  | Surface                    | `#FFFFFF` | `#141E1B` |
  | Coffre                     | `#12241F` | `#050A08` |
  | Faible, suppression        | `#C2372D` | `#FF7B70` |

- **Typographie** : *Bricolage Grotesque* pour les titres et les niveaux, *Instrument Sans* pour le texte, *JetBrains Mono* pour les secrets, où chaque caractère doit se distinguer (Google Fonts).
- **Formes** : boutons et puces en pilule, coffre aux coins plus ronds que les panneaux, jauge en quatre crans.
- **Mouvement** : seul le secret bouge, en se déchiffrant de gauche à droite comme les rouleaux d’un cadenas, en réponse à un geste. Tout est coupé si le système demande moins d’animations.

---

## Lancer et héberger

Aucune installation : ce sont des fichiers statiques.

- En local : `npx serve .` puis `http://localhost:3000` (ou `python3 -m http.server`).
- En ligne : n’importe quel hébergement statique (GitHub Pages, Netlify, un serveur web…). Le service worker, l’installation et le presse-papiers demandent du HTTPS (ou `localhost`).

Après une mise à jour des fichiers, changer `VERSION` dans `sw.js` pour que les appareils récupèrent la nouvelle version.

## Données personnelles et sécurité

Un mot de passe est une donnée confidentielle par excellence. Sésame est construit pour n’en garder aucun :

- **Aucun secret ne quitte le navigateur** : pas de serveur, pas de compte, pas de mesure d’audience. Seules les polices sont chargées depuis Google Fonts (les secrets n’y transitent pas).
- **Aucun secret n’est écrit sur l’appareil** : `localStorage` ne contient que les réglages. Les récents vivent en mémoire et meurent avec la page.
- Le service worker ne met en cache que les fichiers de l’appli.
- L’analyse de l’onglet **Vérifier** est locale ; aucune base de fuites n’est interrogée.
- Un secret généré se range dans un **gestionnaire de mots de passe**, pas dans un fichier, un mail ou une messagerie. Un secret par site.

## Structure

```
index.html
css/style.css
js/app.js                navigation, coffres, mot de passe, phrase, PIN, vérification, récents, réglages
js/random-core.js        hasard cryptographique : entiers sans biais, générateurs, entropie, estimation de solidité
js/wordlist.js           1534 mots français pour les phrases secrètes
js/effects.js            affichage coloré et déchiffrage du secret, son, vibration
js/store.js              stockage dans le navigateur : réglages uniquement
sw.js                    service worker : hors ligne, cache des polices
manifest.webmanifest     installation sur l’écran d’accueil, raccourcis
icons/                   icônes de l’appli et badge
```

Données du navigateur (`localStorage`) :

```
ses:prefs   { sound, clearClipboard, keepRecents, hideByDefault,
              password: { length, lower, upper, digits, symbols, noAmbiguous, requireEach },
              passphrase: { words, separator: "dash" | "dot" | "underscore" | "space" | "digit", capitalize, addNumber },
              pin: { length, avoidWeak } }
```

En mémoire seulement (perdu à la fermeture) :

```
récents     [{ id, kind: "password" | "passphrase" | "pin", value, entropy, at }]  (20 au plus)
```
