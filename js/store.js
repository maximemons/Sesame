/**
 * Sésame — stockage local.
 *
 * Seuls les RÉGLAGES sont gardés dans le navigateur (localStorage) : longueur,
 * types de caractères, nombre de mots… Aucun mot de passe, aucune phrase secrète,
 * aucun code n'est jamais écrit sur l'appareil ni envoyé à un serveur.
 */

const LS = {
  prefs: "ses:prefs",
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("Stockage local plein ou bloqué.", err);
  }
}

export const DEFAULT_PREFS = Object.freeze({
  sound: false,
  clearClipboard: true, // vider le presse-papiers 30 s après une copie
  keepRecents: true, // garder les derniers secrets en mémoire, le temps de la session
  hideByDefault: false, // masquer le secret à l'affichage
  password: { length: 20, lower: true, upper: true, digits: true, symbols: true, noAmbiguous: false, requireEach: true },
  passphrase: { words: 6, separator: "dash", capitalize: true, addNumber: true },
  pin: { length: 6, avoidWeak: true },
});

export class Store {
  prefs() {
    const saved = readJSON(LS.prefs, {});
    return {
      ...DEFAULT_PREFS,
      ...saved,
      password: { ...DEFAULT_PREFS.password, ...saved.password },
      passphrase: { ...DEFAULT_PREFS.passphrase, ...saved.passphrase },
      pin: { ...DEFAULT_PREFS.pin, ...saved.pin },
    };
  }

  setPrefs(patch) {
    writeJSON(LS.prefs, { ...this.prefs(), ...patch });
  }

  /** Efface tout ce que l'appli a rangé dans ce navigateur. */
  wipe() {
    Object.values(LS).forEach((k) => localStorage.removeItem(k));
  }
}
