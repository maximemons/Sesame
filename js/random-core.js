/**
 * Sésame — cœur du hasard et de la génération.
 *
 * Tout passe par crypto.getRandomValues (générateur cryptographique du navigateur),
 * jamais par Math.random. Les entiers sont tirés par rejet pour éviter le biais
 * du modulo : chaque caractère, chaque mot a exactement la même probabilité.
 *
 * Module sans dépendance ni accès au DOM : utilisable dans l'appli, un worker ou des tests.
 */

import { WORDS } from "./wordlist.js";

const UINT32 = 0x100000000;

function cryptoSource() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== "function") {
    throw new Error("Générateur aléatoire sécurisé indisponible dans ce navigateur.");
  }
  return c;
}

/** Entier uniforme dans [0, n[ (n ≤ 2^32). */
export function randomBelow(n) {
  if (!Number.isInteger(n) || n <= 0 || n > UINT32) {
    throw new RangeError("randomBelow : n doit être un entier entre 1 et 2^32.");
  }
  const c = cryptoSource();
  const buf = new Uint32Array(1);
  const limit = UINT32 - (UINT32 % n); // au-delà, on rejette pour rester uniforme
  for (;;) {
    c.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

/** Entier uniforme dans [min, max] (bornes incluses). */
export function randomInt(min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError("randomInt : bornes invalides.");
  }
  return min + randomBelow(max - min + 1);
}

/** Un élément au hasard. */
export function pick(list) {
  if (!list.length) throw new RangeError("La liste est vide.");
  return list[randomBelow(list.length)];
}

/** Mélange de Fisher-Yates : renvoie une nouvelle liste, l'originale est intacte. */
export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ==========================================================================
   Mots de passe
   ========================================================================== */

export const CHARSETS = Object.freeze({
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!#$%&*+-=?@^_~.,:;/()[]{}<>",
});
/** Caractères faciles à confondre à l'écrit ou à l'oral. */
export const AMBIGUOUS = "0OoIl1|`'\"{}[]()/\\,.;:";

export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 128;

/** Jeux de caractères effectivement utilisés, après retrait éventuel des ambigus. */
export function passwordSets({ lower = true, upper = true, digits = true, symbols = true, noAmbiguous = false } = {}) {
  const wanted = { lower, upper, digits, symbols };
  return Object.entries(CHARSETS)
    .filter(([k]) => wanted[k])
    .map(([k, chars]) => [k, noAmbiguous ? [...chars].filter((ch) => !AMBIGUOUS.includes(ch)).join("") : chars])
    .filter(([, chars]) => chars.length > 0);
}

/**
 * Nombre exact de mots de passe possibles de longueur n contenant au moins un
 * caractère de chaque jeu (inclusion-exclusion), en BigInt.
 */
function countWithEach(sizes, n) {
  const k = sizes.length;
  let total = 0n;
  for (let mask = 0; mask < 1 << k; mask++) {
    let pool = 0;
    let removed = 0;
    sizes.forEach((s, i) => {
      if (mask & (1 << i)) removed++;
      else pool += s;
    });
    const term = BigInt(pool) ** BigInt(n);
    total += removed % 2 ? -term : term;
  }
  return total;
}

function log2Big(x) {
  if (x <= 0n) return 0;
  const s = x.toString(2);
  const head = Number.parseInt(s.slice(0, 53), 2);
  return Math.log2(head) + Math.max(0, s.length - 53);
}

/** Entropie en bits d'un mot de passe généré avec ces réglages. */
export function passwordEntropy(opts) {
  const sets = passwordSets(opts);
  const n = opts.length;
  if (!sets.length) return 0;
  const sizes = sets.map(([, c]) => c.length);
  if (opts.requireEach && n >= sets.length) return log2Big(countWithEach(sizes, n));
  return n * Math.log2(sizes.reduce((a, b) => a + b, 0));
}

/**
 * Génère un mot de passe.
 *  - requireEach : au moins un caractère de chaque jeu choisi. Tirage uniforme
 *    parmi les mots de passe valides (on retire tant que la contrainte n'est pas remplie).
 * Renvoie { value, entropy }.
 */
export function generatePassword(opts) {
  const { length, requireEach = true } = opts;
  if (!Number.isInteger(length) || length < PASSWORD_MIN || length > PASSWORD_MAX) {
    throw new RangeError(`Entre ${PASSWORD_MIN} et ${PASSWORD_MAX} caractères.`);
  }
  const sets = passwordSets(opts);
  if (!sets.length) throw new RangeError("Choisis au moins un type de caractères.");
  const pool = sets.map(([, c]) => c).join("");

  for (;;) {
    let value = "";
    for (let i = 0; i < length; i++) value += pool[randomBelow(pool.length)];
    const ok = !requireEach || length < sets.length || sets.every(([, chars]) => [...value].some((ch) => chars.includes(ch)));
    if (ok) return { value, entropy: passwordEntropy({ ...opts, requireEach }) };
  }
}

/* ==========================================================================
   Phrases secrètes
   ========================================================================== */

export const WORDS_MIN = 3;
export const WORDS_MAX = 12;
export const SEPARATORS = Object.freeze({
  dash: "-",
  dot: ".",
  underscore: "_",
  space: " ",
  digit: "", // un chiffre au hasard entre chaque mot
});

export function wordCount() {
  return WORDS.length;
}

/** Entropie en bits d'une phrase secrète générée avec ces réglages. */
export function passphraseEntropy({ words, separator = "dash", addNumber = false }) {
  let bits = words * Math.log2(WORDS.length);
  if (separator === "digit") bits += (words - 1) * Math.log2(10);
  if (addNumber) bits += Math.log2(100) + Math.log2(words + 1); // 2 chiffres, placés au hasard
  return bits;
}

/**
 * Génère une phrase secrète.
 *  - words      : nombre de mots (3 à 12)
 *  - separator  : clé de SEPARATORS
 *  - capitalize : majuscule au début de chaque mot (lisibilité, n'ajoute pas d'entropie)
 *  - addNumber  : un nombre de 2 chiffres glissé à une position au hasard
 * Renvoie { value, words: [...], entropy }.
 */
export function generatePassphrase(opts) {
  const { words, separator = "dash", capitalize = false, addNumber = false } = opts;
  if (!Number.isInteger(words) || words < WORDS_MIN || words > WORDS_MAX) {
    throw new RangeError(`Entre ${WORDS_MIN} et ${WORDS_MAX} mots.`);
  }
  let parts = Array.from({ length: words }, () => pick(WORDS));
  if (capitalize) parts = parts.map((w) => w[0].toUpperCase() + w.slice(1));
  const chosen = [...parts];
  if (addNumber) {
    const num = String(randomBelow(100)).padStart(2, "0");
    parts.splice(randomBelow(parts.length + 1), 0, num);
  }

  let value;
  if (separator === "digit") {
    value = parts.reduce((acc, p, i) => (i === 0 ? p : acc + String(randomBelow(10)) + p), "");
  } else {
    value = parts.join(SEPARATORS[separator] ?? "-");
  }
  return { value, words: chosen, entropy: passphraseEntropy(opts) };
}

/* ==========================================================================
   Codes PIN
   ========================================================================== */

export const PIN_MIN = 4;
export const PIN_MAX = 12;

/** Code trop facile à deviner : chiffres tous identiques, suite, ou année 19xx / 20xx. */
export function isWeakPin(pin) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = "01234567890123456789";
  const down = "98765432109876543210";
  if (up.includes(pin) || down.includes(pin)) return true;
  if (pin.length === 4 && /^(19|20)\d\d$/.test(pin)) return true;
  if (pin.length % 2 === 0 && pin.slice(0, pin.length / 2) === pin.slice(pin.length / 2)) return true; // 1212, 123123
  return false;
}

/** Entropie d'un PIN (codes faibles exclus si demandé). */
export function pinEntropy({ length, avoidWeak = true }) {
  if (!avoidWeak) return length * Math.log2(10);
  if (length <= 6) {
    let ok = 0;
    const total = 10 ** length;
    for (let i = 0; i < total; i++) if (!isWeakPin(String(i).padStart(length, "0"))) ok++;
    return Math.log2(ok);
  }
  return length * Math.log2(10); // au-delà, l'écart est négligeable
}

/** Génère un code PIN. Renvoie { value, entropy }. */
export function generatePin({ length = 6, avoidWeak = true } = {}) {
  if (!Number.isInteger(length) || length < PIN_MIN || length > PIN_MAX) {
    throw new RangeError(`Entre ${PIN_MIN} et ${PIN_MAX} chiffres.`);
  }
  for (;;) {
    let value = "";
    for (let i = 0; i < length; i++) value += String(randomBelow(10));
    if (!avoidWeak || !isWeakPin(value)) return { value, entropy: pinEntropy({ length, avoidWeak }) };
  }
}

/* ==========================================================================
   Robustesse
   ========================================================================== */

/** Essais par seconde d'un attaquant équipé, hors ligne, face à un hachage rapide. */
export const GUESSES_PER_SECOND = 1e10;

/** Niveau de robustesse à partir de l'entropie en bits. */
export function strength(bits) {
  if (bits < 40) return { level: 0, label: "Faible" };
  if (bits < 60) return { level: 1, label: "Moyen" };
  if (bits < 80) return { level: 2, label: "Fort" };
  return { level: 3, label: "Très fort" };
}

/** Durée moyenne pour trouver le secret en force brute (la moitié de l'espace), en secondes. */
export function crackSeconds(bits) {
  return 2 ** Math.max(0, bits - 1) / GUESSES_PER_SECOND;
}

/** Durée lisible en français. */
export function humanDuration(seconds) {
  const units = [
    [3600 * 24 * 365.25 * 1e9, "milliard d’années", "milliards d’années"],
    [3600 * 24 * 365.25 * 1e6, "million d’années", "millions d’années"],
    [3600 * 24 * 365.25 * 1000, "millénaire", "millénaires"],
    [3600 * 24 * 365.25 * 100, "siècle", "siècles"],
    [3600 * 24 * 365.25, "an", "ans"],
    [3600 * 24 * 30.44, "mois", "mois"],
    [3600 * 24, "jour", "jours"],
    [3600, "heure", "heures"],
    [60, "minute", "minutes"],
    [1, "seconde", "secondes"],
  ];
  if (seconds < 1) return "moins d’une seconde";
  if (seconds > 3600 * 24 * 365.25 * 1e12) return "bien plus que l’âge de l’Univers";
  for (const [size, one, many] of units) {
    if (seconds >= size) {
      const n = Math.round(seconds / size);
      return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
    }
  }
  return "moins d’une seconde";
}

/* ==========================================================================
   Vérification d'un mot de passe saisi (estimation locale, rien n'est envoyé)
   ========================================================================== */

// Mots de passe parmi les plus répandus dans les fuites publiques
const COMMON = new Set([
  "123456", "123456789", "12345678", "12345", "1234567", "1234567890", "111111", "000000", "123123",
  "654321", "666666", "121212", "112233", "password", "motdepasse", "azerty", "azertyuiop", "qwerty",
  "qwertyuiop", "abc123", "iloveyou", "jetaime", "doudou", "soleil", "chouchou", "loulou", "marseille",
  "football", "bonjour", "coucou", "nicolas", "camille", "princesse", "admin", "administrateur",
  "welcome", "letmein", "monkey", "dragon", "master", "sunshine", "qwerty123", "azerty123",
  "password1", "password123", "passw0rd", "p@ssw0rd", "motdepasse1", "secret", "toto", "test",
  "superman", "batman", "pokemon", "starwars", "baseball", "shadow", "michael", "liverpool",
  "chocolat", "cheval", "julien", "thomas", "olivier", "amour", "bisous", "maman", "papa",
]);

const WORDS_SET = new Set(WORDS);
const COMMON_WORDS = [...COMMON].filter((w) => /^[a-z]{5,}$/.test(w));

const KEYBOARD_ROWS = ["azertyuiop", "qsdfghjklm", "wxcvbn", "qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"];

/**
 * Estime la robustesse d'un mot de passe tapé par la personne.
 * Estimation volontairement prudente : jeux de caractères présents, longueur,
 * puis pénalités pour les motifs que les attaquants essaient en premier.
 * Renvoie { bits, issues: [phrases], empty }.
 */
export function assessPassword(pw) {
  const issues = [];
  const s = String(pw || "");
  if (!s) return { bits: 0, issues, empty: true };
  const lower = s.toLowerCase();
  const len = [...s].length;

  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26;
  if (/[A-Z]/.test(s)) pool += 26;
  if (/\d/.test(s)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(s)) pool += 33;
  const perChar = Math.log2(Math.max(pool, 2));
  let bits = len * perChar;

  // Écriture « leet » : p@ssw0rd se lit password
  const deleet = lower.replace(/@/g, "a").replace(/0/g, "o").replace(/[1!]/g, "i").replace(/3/g, "e").replace(/\$/g, "s");
  const lettersOnly = lower.replace(/[^a-z]/g, "");

  if (COMMON.has(lower) || COMMON.has(deleet) || COMMON.has(lettersOnly) || COMMON.has(lower.replace(/[^a-z0-9]+$/, "").replace(/\d+$/, ""))) {
    issues.push("Il repose sur un mot de passe parmi les plus utilisés : il est essayé en premier.");
    return { bits: Math.min(bits, 10), issues, empty: false };
  }

  // Mots du dictionnaire : chacun ne vaut qu'environ 11 bits, quelle que soit sa longueur.
  // On recompte alors le reste caractère par caractère, un séparateur répété ne comptant qu'une fois.
  const found = [];
  let rest = lower;
  for (const t of new Set(lower.match(/[a-z]{4,}/g) || [])) {
    const w = WORDS_SET.has(t) || COMMON.has(t) ? t : COMMON_WORDS.find((c) => t.includes(c));
    if (!w) continue;
    const count = rest.split(w).length - 1;
    for (let i = 0; i < count; i++) found.push(w);
    rest = rest.split(w).join("\u0000");
  }
  if (found.length) {
    issues.push(
      found.length > 2 && len >= 20
        ? "Il est fait de mots du dictionnaire : c’est le principe d’une phrase secrète, à condition que les mots soient tirés au hasard."
        : "Il repose sur des mots du dictionnaire : les attaques par dictionnaire les essaient d’abord."
    );
    const leftover = rest.replace(/\u0000/g, "");
    const seps = new Set(leftover.replace(/[a-z0-9]/g, ""));
    bits =
      found.length * Math.log2(WORDS.length + COMMON.size) +
      (/[A-Z]/.test(s) ? found.length : 0) + // majuscules possibles sur chaque mot
      (leftover.match(/\d/g) || []).length * Math.log2(10) +
      (leftover.match(/[a-z]/g) || []).length * Math.log2(26) +
      seps.size * Math.log2(33);
  }

  const repeats = s.match(/(.)\1{2,}/g);
  if (repeats) {
    issues.push("Le même caractère se répète plusieurs fois de suite.");
    repeats.forEach((r) => (bits -= (r.length - 1) * perChar));
  }

  let seqCount = 0;
  const ALPHA = "abcdefghijklmnopqrstuvwxyz";
  [...KEYBOARD_ROWS, ALPHA].forEach((row) => {
    for (let i = 0; i + 4 <= row.length; i++) {
      const part = row.slice(i, i + 4);
      if (lower.includes(part) || lower.includes([...part].reverse().join(""))) seqCount++;
    }
  });
  if (seqCount) {
    issues.push("Il contient une suite de touches ou de lettres (azer, 1234, abcd…).");
    bits -= Math.min(len, seqCount + 3) * perChar * 0.75;
  }

  if (/(19|20)\d\d/.test(s)) {
    issues.push("Il contient une année : les dates sont testées très tôt.");
    bits -= 4 * Math.log2(10) - Math.log2(200);
  }

  if (len < 12) issues.push("Il fait moins de 12 caractères.");
  if (pool <= 26) issues.push("Il n’utilise qu’un seul type de caractères.");

  return { bits: Math.max(0, bits), issues, empty: false };
}
