/**
 * minitest.js — Mini-test de 10, 15 ou 20 questions lancé par l'enseignant pour un groupe.
 *  - Les questions sont pigées dans les modules choisis par l'enseignant, réparties également entre eux.
 *  - Le tirage est reproductible (graine = minitest + code de l'élève) : si l'élève recharge la page,
 *    il retrouve exactement les mêmes questions et ses réponses déjà écrites. Chaque élève a sa propre version.
 */
import { MODULES, MODULE_BY_ID, generate } from './gen/index.js';
import { viderSacs } from './gen/banque.js';

export const NB_QUESTIONS = 20;

function hacher(texte) {
  let h = 1779033703 ^ texte.length;
  for (let i = 0; i < texte.length; i++) { h = Math.imul(h ^ texte.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
}
/** Générateur pseudo-aléatoire (mulberry32) à partir d'un texte. */
function aleatoire(graine) {
  let a = hacher(graine)();
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Exécute fn en remplaçant temporairement Math.random par un tirage reproductible. */
function avecGraine(graine, fn) {
  const original = Math.random;
  Math.random = aleatoire(graine);
  try { return fn(); } finally { Math.random = original; }
}

/** Plan du minitest : n questions réparties entre les modules, thèmes en alternance, difficulté croissante dans chaque module. */
export function planMinitest(modules, n = NB_QUESTIONS) {
  const mods = MODULES.filter((m) => modules.includes(m.id));
  if (!mods.length) return [];
  const parModule = mods.map((m, i) => Math.floor(n / mods.length) + (i < n % mods.length ? 1 : 0));
  const plan = [];
  mods.forEach((m, i) => {
    const themes = Object.keys(m.themes).sort(() => Math.random() - 0.5);
    const k = parModule[i];
    const items = [];
    for (let j = 0; j < k; j++) items.push({ m: m.id, t: themes[j % themes.length], d: Math.min(3, 1 + Math.floor((j * 3) / k)) });
    // Module 5 : les thèmes sont des niveaux, on les place du plus simple au plus difficile
    if (m.progressive === false) { const ordre = Object.keys(m.themes); items.sort((a, b) => ordre.indexOf(a.t) - ordre.indexOf(b.t)); }
    plan.push(...items);
  });
  return plan;
}

/** Les questions de cet élève pour ce minitest (toujours les mêmes). */
export function questionsMinitest(mt, code) {
  return avecGraine(`${mt.id}|${code}`, () => {
    viderSacs();
    const plan = planMinitest(mt.modules, mt.n || NB_QUESTIONS);
    const qs = plan.map((it) => generate(it.m, it.t, it.d));
    viderSacs();
    return qs;
  });
}

export const nomsModules = (ids) => MODULES.filter((m) => (ids || []).includes(m.id)).map((m) => `${m.num}. ${m.titre}`);
export { MODULE_BY_ID };
