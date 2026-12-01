/**
 * Sésame — effets : affichage du secret (caractères colorés par type), déchiffrage
 * animé, son, vibration.
 * Les animations sont décoratives : le secret est tiré AVANT, dans random-core.js.
 */
import { randomBelow } from "./random-core.js";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Son et vibration ---------- */

let audio = null;
function tone(freq, duration = 0.08, type = "triangle", gain = 0.06) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration);
    osc.connect(g).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + duration);
  } catch {
    /* audio indisponible : on ignore */
  }
}

export function feedback(enabled, kind = "result") {
  if (!enabled) return;
  if (kind === "copy") {
    navigator.vibrate?.(15);
    tone(660, 0.06, "sine", 0.06);
  } else {
    // petit « clic » de serrure qui s'ouvre
    navigator.vibrate?.([12, 30, 18]);
    tone(420, 0.04);
    setTimeout(() => tone(880, 0.1, "sine", 0.07), 70);
  }
}

/* ---------- Affichage du secret ---------- */

/** Type d'un caractère, pour la couleur : lettre, chiffre, symbole ou espace. */
function kind(ch) {
  if (/[a-zA-Z]/.test(ch)) return "l";
  if (/\d/.test(ch)) return "d";
  if (ch === " ") return "sp";
  return "s";
}

function charSpan(ch) {
  const s = document.createElement("span");
  s.className = `c-${kind(ch)}`;
  s.textContent = ch === " " ? "\u00A0" : ch;
  return s;
}

/**
 * Dessine `value` dans `el`, un caractère par <span> coloré selon son type.
 * Masqué : des points à la place, en gardant la longueur.
 */
const runs = new WeakMap(); // dernier déchiffrage lancé par élément, pour annuler les précédents

export function paintSecret(el, value, { hidden = false } = {}) {
  const words = el.classList.contains("words");
  runs.set(el, (runs.get(el) || 0) + 1);
  el.classList.toggle("is-hidden", hidden);
  el.dataset.len = value.length;
  if (hidden) {
    el.replaceChildren(document.createTextNode("•".repeat(Math.min(value.length, 64))));
    el.setAttribute("aria-label", `Secret masqué, ${value.length} caractères`);
    return;
  }
  el.removeAttribute("aria-label");
  const nodes = [];
  const chars = [...value];
  chars.forEach((ch, i) => {
    nodes.push(charSpan(ch));
    // Phrase secrète : on ne coupe la ligne qu'entre deux mots, jamais dans un mot ou un nombre
    const next = chars[i + 1] || "";
    const isAlnum = (c) => /[a-zA-Z0-9]/.test(c);
    const breakHere = !isAlnum(ch) || (/\d/.test(ch) && /[a-zA-Z]/.test(next));
    if (words && next && breakHere) nodes.push(document.createElement("wbr"));
  });
  el.replaceChildren(...nodes);
}

const NOISE = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789#$%&*+=?@";

/**
 * Déchiffrage : les caractères défilent puis se fixent de gauche à droite,
 * comme les rouleaux d'un cadenas à code.
 */
export async function revealSecret(el, value, { hidden = false } = {}) {
  if (hidden || reducedMotion() || value.length > 80) {
    paintSecret(el, value, { hidden });
    return;
  }
  const run = (runs.get(el) || 0) + 1;
  runs.set(el, run);
  el.classList.remove("is-hidden");
  el.removeAttribute("aria-label");
  const chars = [...value];
  const spans = chars.map((ch) => {
    const s = charSpan(ch);
    if (ch !== " ") s.classList.add("is-rolling");
    return s;
  });
  el.replaceChildren(...spans);

  const frames = 10;
  for (let f = 0; f < frames; f++) {
    const settled = Math.floor(((f + 1) / frames) * chars.length);
    spans.forEach((s, i) => {
      if (chars[i] === " ") return;
      if (i < settled) {
        s.textContent = chars[i];
        s.classList.remove("is-rolling");
      } else {
        s.textContent = NOISE[randomBelow(NOISE.length)];
      }
    });
    await wait(32);
    if (runs.get(el) !== run) return; // un nouveau secret ou un masquage a pris la main
  }
  paintSecret(el, value, { hidden: false });
}
