/**
 * Sésame — application : navigation, générateurs, vérification, récents, réglages.
 */
import {
  generatePassword, generatePassphrase, generatePin, assessPassword,
  strength, crackSeconds, humanDuration, wordCount,
  PASSWORD_MIN, WORDS_MIN, WORDS_MAX, PIN_MIN, PIN_MAX,
} from "./random-core.js";
import { paintSecret, revealSecret, feedback } from "./effects.js";
import { Store } from "./store.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const store = new Store();
const prefs = store.prefs();

const PASSWORD_UI_MAX = 64;
const RECENTS_MAX = 20;
const CLIPBOARD_DELAY = 30_000;

const state = {
  password: { ...prefs.password },
  passphrase: { ...prefs.passphrase },
  pin: { ...prefs.pin },
  current: { password: null, passphrase: null, pin: null }, // { value, entropy }
  hidden: prefs.hideByDefault,
  recents: [], // en mémoire uniquement : jamais écrit sur l'appareil
  revealed: new Set(), // récents affichés en clair
};

state.password.length = Math.min(Math.max(state.password.length, PASSWORD_MIN), PASSWORD_UI_MAX);

const KIND_LABEL = { password: "Mot de passe", passphrase: "Phrase secrète", pin: "Code PIN" };
const KIND_ICON = { password: "i-key", passphrase: "i-phrase", pin: "i-pin" };
const fmtBits = (b) => Math.round(b).toLocaleString("fr-FR");

/* ==========================================================================
   Message éphémère et presse-papiers
   ========================================================================== */

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

let clipTimer;
async function copySecret(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    toast("Copie impossible sur ce navigateur");
    return false;
  }
  feedback(store.prefs().sound, "copy");
  clearTimeout(clipTimer);
  if (store.prefs().clearClipboard) {
    toast("Copié, effacé du presse-papiers dans 30 s");
    clipTimer = setTimeout(async () => {
      try {
        // Ne vide que si le presse-papiers contient encore notre secret
        if ((await navigator.clipboard.readText()) !== text) return;
      } catch {
        /* lecture refusée : on vide quand même */
      }
      try {
        await navigator.clipboard.writeText("");
        toast("Presse-papiers vidé");
      } catch {
        /* page en arrière-plan : le navigateur refuse, rien à faire */
      }
    }, CLIPBOARD_DELAY);
  } else {
    toast("Copié dans le presse-papiers");
  }
  return true;
}

/* ==========================================================================
   Navigation par ancre (#motdepasse, #phrase, #pin, #verifier, #recents)
   ========================================================================== */

const VIEWS = ["motdepasse", "phrase", "pin", "verifier", "recents"];

function route() {
  const name = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "motdepasse";
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".tabs a").forEach((a) => {
    if (a.getAttribute("href") === `#${name}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (name === "recents") renderRecents();
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);

/* ==========================================================================
   Coffres : affichage du secret dans chaque générateur
   ========================================================================== */

const vaults = Object.fromEntries(
  $$("[data-vault]").map((slot) => {
    slot.append($("#vaultTpl").content.cloneNode(true));
    const kind = slot.dataset.vault;
    if (kind === "passphrase") $("[data-secret]", slot).classList.add("words");
    const v = {
      secret: $("[data-secret]", slot),
      copy: $("[data-copy]", slot),
      eye: $("[data-eye]", slot),
      regen: $("[data-regen]", slot),
      meter: $("[data-meter]", slot),
      strength: $("[data-strength]", slot),
    };
    v.copy.addEventListener("click", async () => {
      const cur = state.current[kind];
      if (cur && (await copySecret(cur.value))) addRecent(kind, cur);
    });
    v.regen.addEventListener("click", () => generate(kind));
    v.eye.addEventListener("click", () => setHidden(!state.hidden));
    v.secret.addEventListener("click", () => {
      if (state.hidden) setHidden(false);
    });
    return [kind, v];
  })
);

function paintMeter(meter, level) {
  meter.dataset.level = level;
  $$("i", meter).forEach((seg, i) => seg.classList.toggle("on", i <= level));
}

function renderStrength(kind) {
  const cur = state.current[kind];
  const v = vaults[kind];
  if (!cur) return;
  const s = strength(cur.entropy);
  paintMeter(v.meter, s.level);
  v.strength.replaceChildren();
  const b = document.createElement("b");
  b.textContent = s.label;
  b.dataset.level = s.level;
  v.strength.append(
    b,
    ` : environ ${fmtBits(cur.entropy)} bits d’entropie. En moyenne ${humanDuration(crackSeconds(cur.entropy))} pour le trouver à dix milliards d’essais par seconde.`
  );
}

function paintEye(btn) {
  btn.setAttribute("aria-pressed", String(state.hidden));
  btn.setAttribute("aria-label", state.hidden ? "Afficher" : "Masquer");
  $("use", btn).setAttribute("href", state.hidden ? "#i-eye" : "#i-eye-off");
}

function setHidden(hidden) {
  state.hidden = hidden;
  Object.entries(vaults).forEach(([kind, v]) => {
    paintEye(v.eye);
    if (state.current[kind]) paintSecret(v.secret, state.current[kind].value, { hidden });
  });
}

/* ==========================================================================
   Génération
   ========================================================================== */

const GENERATORS = {
  password: () => generatePassword(state.password),
  passphrase: () => generatePassphrase(state.passphrase),
  pin: () => generatePin(state.pin),
};

function generate(kind, { animate = true, quiet = false } = {}) {
  let res;
  try {
    res = GENERATORS[kind]();
  } catch (err) {
    toast(err.message);
    return;
  }
  state.current[kind] = { value: res.value, entropy: res.entropy };
  const el = vaults[kind].secret;
  el.classList.toggle("is-long", res.value.length > 28);
  if (animate) revealSecret(el, res.value, { hidden: state.hidden });
  else paintSecret(el, res.value, { hidden: state.hidden });
  renderStrength(kind);
  if (!quiet) feedback(store.prefs().sound, "result");
}

/* ==========================================================================
   Mot de passe
   ========================================================================== */

function renderPasswordSettings() {
  const p = state.password;
  $("#pwLength").value = Math.min(p.length, PASSWORD_UI_MAX);
  $("#pwLengthOut").textContent = p.length;
  $("#pwLength").style.setProperty("--fill", `${((p.length - PASSWORD_MIN) / (PASSWORD_UI_MAX - PASSWORD_MIN)) * 100}%`);
  $$("[data-set]").forEach((c) => c.setAttribute("aria-pressed", String(!!p[c.dataset.set])));
  $("#pwNoAmbiguous").checked = p.noAmbiguous;
  $("#pwRequireEach").checked = p.requireEach;
  store.setPrefs({ password: { ...p } });
}

$("#pwLength").addEventListener("input", (e) => {
  state.password.length = Number(e.target.value);
  renderPasswordSettings();
  generate("password", { animate: false, quiet: true });
});
$("#pwLength").addEventListener("change", () => generate("password"));

$$("[data-set]").forEach((c) =>
  c.addEventListener("click", () => {
    const key = c.dataset.set;
    const p = state.password;
    const active = ["lower", "upper", "digits", "symbols"].filter((k) => p[k]);
    if (p[key] && active.length === 1) return toast("Garde au moins un type de caractères");
    p[key] = !p[key];
    renderPasswordSettings();
    generate("password");
  })
);
$("#pwNoAmbiguous").addEventListener("change", (e) => {
  state.password.noAmbiguous = e.target.checked;
  renderPasswordSettings();
  generate("password");
});
$("#pwRequireEach").addEventListener("change", (e) => {
  state.password.requireEach = e.target.checked;
  renderPasswordSettings();
  generate("password");
});

/* ==========================================================================
   Phrase secrète
   ========================================================================== */

function renderPassphraseSettings() {
  const p = state.passphrase;
  $("#ppWords").textContent = p.words;
  $$("#sepChips .chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.sep === p.separator)));
  $("#ppCapitalize").checked = p.capitalize;
  $("#ppAddNumber").checked = p.addNumber;
  const n = wordCount();
  $("#ppInfo").textContent = `Chaque mot est tiré parmi ${n.toLocaleString("fr-FR")}, soit environ ${Math.log2(n).toFixed(1).replace(".", ",")} bits par mot.`;
  store.setPrefs({ passphrase: { ...p } });
}

$$("#sepChips .chip").forEach((c) =>
  c.addEventListener("click", () => {
    state.passphrase.separator = c.dataset.sep;
    renderPassphraseSettings();
    generate("passphrase");
  })
);
$("#ppCapitalize").addEventListener("change", (e) => {
  state.passphrase.capitalize = e.target.checked;
  renderPassphraseSettings();
  generate("passphrase");
});
$("#ppAddNumber").addEventListener("change", (e) => {
  state.passphrase.addNumber = e.target.checked;
  renderPassphraseSettings();
  generate("passphrase");
});

/* ==========================================================================
   Code PIN
   ========================================================================== */

function renderPinSettings() {
  $("#pinLength").textContent = state.pin.length;
  $("#pinAvoidWeak").checked = state.pin.avoidWeak;
  store.setPrefs({ pin: { ...state.pin } });
}
$("#pinAvoidWeak").addEventListener("change", (e) => {
  state.pin.avoidWeak = e.target.checked;
  renderPinSettings();
  generate("pin");
});

/* ==========================================================================
   Compteurs − / +
   ========================================================================== */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

$$(".stepper button[data-step]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const step = Number(btn.dataset.step);
    switch (btn.dataset.target) {
      case "pwLength":
        state.password.length = clamp(state.password.length + step, PASSWORD_MIN, PASSWORD_UI_MAX);
        renderPasswordSettings();
        generate("password");
        break;
      case "ppWords":
        state.passphrase.words = clamp(state.passphrase.words + step, WORDS_MIN, WORDS_MAX);
        renderPassphraseSettings();
        generate("passphrase");
        break;
      case "pinLength":
        state.pin.length = clamp(state.pin.length + step, PIN_MIN, PIN_MAX);
        renderPinSettings();
        generate("pin");
        break;
    }
  })
);

/* ==========================================================================
   Vérifier un mot de passe (rien n'est gardé ni envoyé)
   ========================================================================== */

function renderCheck() {
  const value = $("#checkInput").value;
  const res = assessPassword(value);
  const verdict = $("#checkVerdict");
  const list = $("#checkIssues");
  if (res.empty) {
    paintMeter($("#checkMeter"), -1);
    verdict.textContent = "En attente d’un mot de passe";
    list.replaceChildren();
    return;
  }
  const s = strength(res.bits);
  paintMeter($("#checkMeter"), s.level);
  verdict.replaceChildren();
  const b = document.createElement("b");
  b.textContent = s.label;
  b.dataset.level = s.level;
  verdict.append(b, ` : environ ${fmtBits(res.bits)} bits, soit ${humanDuration(crackSeconds(res.bits))} en moyenne pour le trouver.`);
  list.replaceChildren(
    ...(res.issues.length ? res.issues : ["Aucun motif courant repéré."]).map((txt) => {
      const li = document.createElement("li");
      li.textContent = txt;
      if (!res.issues.length) li.className = "ok";
      return li;
    })
  );
}
$("#checkInput").addEventListener("input", renderCheck);
$("#checkEye").addEventListener("click", () => {
  const input = $("#checkInput");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  const btn = $("#checkEye");
  btn.setAttribute("aria-pressed", String(show));
  btn.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe");
  $("use", btn).setAttribute("href", show ? "#i-eye-off" : "#i-eye");
});

/* ==========================================================================
   Récents (en mémoire, le temps de la session)
   ========================================================================== */

const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short" });
let recentSeq = 0;

function addRecent(kind, { value, entropy }) {
  if (!store.prefs().keepRecents) return;
  if (state.recents[0]?.value === value) return;
  state.recents.unshift({ id: ++recentSeq, kind, value, entropy, at: new Date() });
  state.recents = state.recents.slice(0, RECENTS_MAX);
}

function forgetRecents() {
  state.recents = [];
  state.revealed.clear();
}

function renderRecents() {
  const list = $("#recentsList");
  const keep = store.prefs().keepRecents;
  $("#recentsLede").textContent = keep
    ? "Les derniers secrets que tu as copiés. Ils restent en mémoire le temps de la session et disparaissent quand tu fermes ou recharges la page."
    : "Les récents sont désactivés dans les réglages : rien n’est gardé, même en mémoire.";
  $("#recentsClear").hidden = state.recents.length === 0;

  if (!state.recents.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Rien pour l’instant. Copie un mot de passe, une phrase ou un code : il apparaîtra ici jusqu’à la fermeture de la page.";
    list.replaceChildren(li);
    return;
  }

  list.replaceChildren(
    ...state.recents.map((r) => {
      const li = document.createElement("li");
      const ico = document.createElement("span");
      ico.className = "ico";
      ico.innerHTML = `<svg aria-hidden="true"><use href="#${KIND_ICON[r.kind]}"/></svg>`;

      const body = document.createElement("div");
      body.className = "body";
      const secret = document.createElement("p");
      secret.className = r.kind === "passphrase" ? "secret small words" : "secret small";
      paintSecret(secret, r.value, { hidden: !state.revealed.has(r.id) });
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = `${KIND_LABEL[r.kind]}, ${strength(r.entropy).label.toLowerCase()}, copié à ${timeFmt.format(r.at)}`;
      body.append(secret, meta);

      const actions = document.createElement("div");
      actions.className = "row";
      const eye = document.createElement("button");
      eye.type = "button";
      eye.className = "icon-btn plain";
      const shown = state.revealed.has(r.id);
      eye.setAttribute("aria-label", shown ? "Masquer" : "Afficher");
      eye.innerHTML = `<svg aria-hidden="true"><use href="#${shown ? "i-eye-off" : "i-eye"}"/></svg>`;
      eye.addEventListener("click", () => {
        if (shown) state.revealed.delete(r.id);
        else state.revealed.add(r.id);
        renderRecents();
      });
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "icon-btn plain";
      copy.setAttribute("aria-label", "Copier");
      copy.innerHTML = `<svg aria-hidden="true"><use href="#i-copy"/></svg>`;
      copy.addEventListener("click", () => copySecret(r.value));
      actions.append(eye, copy);

      li.append(ico, body, actions);
      return li;
    })
  );
}

$("#recentsClear").addEventListener("click", () => {
  forgetRecents();
  renderRecents();
  toast("Récents oubliés");
});

/* ==========================================================================
   Discrétion : quand l'appli passe en arrière-plan, on masque tout
   ========================================================================== */

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  if (!state.hidden) setHidden(true);
  state.revealed.clear();
  if ($("#view-recents").classList.contains("is-active")) renderRecents();
  const check = $("#checkInput");
  if (check.type === "text") $("#checkEye").click();
});

/* ==========================================================================
   Réglages
   ========================================================================== */

const dialog = $("#settingsDialog");
$("#settingsBtn").addEventListener("click", () => {
  const p = store.prefs();
  $("#prefClipboard").checked = p.clearClipboard;
  $("#prefHide").checked = p.hideByDefault;
  $("#prefRecents").checked = p.keepRecents;
  $("#prefSound").checked = p.sound;
  dialog.showModal();
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
});

$("#prefClipboard").addEventListener("change", (e) => store.setPrefs({ clearClipboard: e.target.checked }));
$("#prefHide").addEventListener("change", (e) => {
  store.setPrefs({ hideByDefault: e.target.checked });
  setHidden(e.target.checked);
});
$("#prefRecents").addEventListener("change", (e) => {
  store.setPrefs({ keepRecents: e.target.checked });
  if (!e.target.checked) forgetRecents();
  renderRecents();
});
$("#prefSound").addEventListener("change", (e) => {
  store.setPrefs({ sound: e.target.checked });
  feedback(e.target.checked, "result");
});

$("#wipeLocal").addEventListener("click", () => {
  if (!confirm("Remettre les réglages à zéro et oublier les récents ?")) return;
  store.wipe();
  location.reload();
});

/* ==========================================================================
   Démarrage
   ========================================================================== */

renderPasswordSettings();
renderPassphraseSettings();
renderPinSettings();
setHidden(state.hidden);
route();
const first = { motdepasse: "password", phrase: "passphrase", pin: "pin" }[location.hash.slice(1)] || "password";
Object.keys(GENERATORS).forEach((k) => generate(k, { animate: k === first, quiet: true }));

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch((err) => console.warn("Service worker", err));
}
