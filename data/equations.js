/**
 * BANQUE D'ÉQUATIONS — Module 5 (Résolution d'équations)
 * ======================================================
 * Ce fichier peut être modifié SANS toucher au reste de l'application.
 *
 * ➜ Pour ajouter une équation : copie une ligne et change l'équation, entre apostrophes, suivie d'une virgule.
 *   L'application la RÉSOUT toute seule : réponse, démarche étape par étape et validation.
 *
 * Comment écrire une équation (« à la calculatrice ») :
 *   - une seule inconnue (x, y, a, n…) et un seul signe =
 *   - 3x  ou  3*x         multiplication (le * est facultatif devant une lettre ou une parenthèse)
 *   - 2x/30   ou  (12x-4)/4   fraction : mets le numérateur entre parenthèses s'il a plusieurs termes
 *   - 3/(4x)  ou  16/(2x-1)   inconnue au dénominateur : parenthèses autour du dénominateur
 *   - (-2)^2   ou  4^2x       puissances (^2 = au carré)
 *   - 0,4x  ou  0.4x          décimales (virgule ou point)
 *   - -5/2                    fraction négative
 *
 * Paramètres aléatoires (facultatifs) : {a} {b} {c} {d} deviennent des nombres de 2 à 9 (tous différents)
 * et {v} une lettre au hasard. Exemple : '{a}({v} - {b}) + (3)^2 = {c}{v} - 4'
 *   → une nouvelle équation à chaque fois. (La réponse peut alors être une fraction.)
 *
 * Où va l'équation? Chaque liste ci-dessous correspond à un niveau du module 5 :
 *   n1 n2 n3 n4 n5 frac → niveaux existants (les équations de la banque s'ajoutent aux équations générées)
 *   puis                → Puissances, parenthèses et signes
 *   prop                → Proportions (résolues par produit croisé)
 * Pour créer un NOUVEAU niveau (ex. une révision d'examen), ajoute une liste avec un nouveau nom
 * (lettres et chiffres seulement, sans espace) et donne-lui un titre dans NOUVEAUX_NIVEAUX, plus bas.
 *
 * Après une modification : change le numéro dans version.json (comme pour toute mise à jour du site).
 * Une équation mal écrite, sans solution ou du 2e degré est simplement ignorée (et signalée
 * dans la console du navigateur et par « node tests/equations.test.mjs »).
 */

export const BANQUE = {

  // ---- Puissances, parenthèses et signes (banque de Nancy) ----
  puis: [
    '-3(-3x) + 4 - (2x + 3) + (1)^2 = 47',
    '6(x - 2) + (5)^2x - 30x + 4 = 8',
    '(-1)^2 + (12x - 4)/4 - x - 3x + 10 = 30',
    '10 - (x + 4) + 12x - (3)^2 = 20',
    '(-2)^2x - 4(2x - 1) + 5 = 12',
    '-(x + 7) + 4^2x - 2 + 6 = 23',
    '12x - 2 + 3(x - 1) - (-1)^2 = 40',
    // '5(2 - x) + (-3)^2 + 4x - 1 + x = 12',   ← retirée : les x s'annulent (18 = 12), aucune solution
    '(10)^2 + 4x - 3(x + 4) + 7 = 24',
    '12x - (4)^2 + 3x - (6 + x) = 32',
    '10(x - 3) + (3)^2 - x + 4 = 22',
    '(-4)^2 + 2(9 - x) + 5x = 13',
    '5(2x - 1) + (2)^2 + 4x = 15',
    '-3(2 + x) - (2)^2 + 1 - 2x = 16',
    '4x - (3)^2 + 4(x - 2) + x = 20',
  ],

  // ---- Proportions : résolues par produit croisé (cahier, chapitre 3) ----
  prop: [
    '2x/30 = 1/3',
    '3/(4x) = 5/10',
    '1/8 = 2/(x + 4)',
    '0,4x/14 = 64/4',
    '16/(2x - 1) = -20/6',
    '56/(4x) = 8/7',
    '3/(-1) = -4/(6x)',
    '3/(2x) = 6',
    '(24x - 1)/3 = 9/4',
    '(-x + 2)/(-16) = -5/2',
    '(4x - 2)/2 = 2/3',
    '14/9 = 2(x - 7)/3',
    '(6y + 2)/16 = (4y - 6)/4',
    '(12x + 9)/15 = (-6x + 4)/16',
    '(-2n + 3)/7 = 4n - 7',
  ],

  // ---- Inconnue des deux côtés ----
  n3: [
    '8x - 16 = 24 + 6x',
    '30x - 3 = 20x + 3',
  ],

  // ---- Parenthèses ----
  n4: [
    '2(3x - 2) = -2x - 16 + 4x',
    '5(x - 5) + 10x - 16 = 4(3 - 2x) + 12',
    '20 - 2,4z + 2,6 + 1,2z = 4(4,2 - 3,4z)',
  ],

  // ---- Équations complexes ----
  n5: [
    '14(a + 4) - 2(-6 + a) = 77',
    '16(b - 3) + 7(1 + b) = 4(b - 2) + 18',
    '5z - 2z + 6 + 10z = 8 + 20 - 23z',
    '26 - 3 + 2h = -4h + 23h - 10',
  ],

  // ---- Équations avec fractions ----
  frac: [
    '2y/3 + 2 = y - 4',
    '2x/6 + 1/6 - 2 = 5/6 - x/6 + 1',
    '3/4(4p - 3) - 2 = 6 - 8p',
    'm/8 + m/4 = m - 2',
    '7n/13 + 4 = n/13 + 3/2',
  ],

  // ---- Exemple de nouveau niveau (enlève les // pour l'activer) ----
  // revision: [
  //   '3(x + 2) - (2)^2 = 2x + 7',
  //   '{a}({v} - {b}) = {c}{v} + 1',
  // ],
};

/** Titres des NOUVEAUX niveaux (ceux qui ne font pas déjà partie de l'application). */
export const NOUVEAUX_NIVEAUX = {
  // revision: 'Révision — examen de janvier',
};

/**
 * Dans un niveau qui a AUSSI des équations générées automatiquement (n1 à n5, frac, puis, prop),
 * proportion des questions pigées dans la banque ci-dessus (0 = jamais, 1 = toujours).
 * Un niveau créé ici (NOUVEAUX_NIVEAUX) utilise toujours sa banque.
 */
export const PART_BANQUE = 0.4;
