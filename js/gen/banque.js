/**
 * Banque d'équations de l'enseignant (data/equations.js) : lecture, paramètres, validation, tirage sans répétition.
 */
import { BANQUE, NOUVEAUX_NIVEAUX, PART_BANQUE } from '../../data/equations.js';
import { parse, varsOf, evaluate } from '../math/expr.js';
import { resoudre } from '../math/steps.js';
import { choice, shuffle, LETTRES_SIMPLES } from './util.js';

export { NOUVEAUX_NIVEAUX, PART_BANQUE };
export const ID_VALIDE = /^[a-z][a-z0-9]{0,15}$/i;

/** Remplace {a}…{d} (nombres de 2 à 9, différents) et {v} (lettre). */
export function substituer(modele) {
  const nombres = shuffle([2, 3, 4, 5, 6, 7, 8, 9]);
  const v = choice(LETTRES_SIMPLES);
  return modele.replace(/\{([a-d])\}/g, (_, k) => String(nombres['abcd'.indexOf(k)])).replace(/\{v\}/g, v);
}

/**
 * Prépare une équation écrite par l'enseignant.
 * Renvoie { ok: true, lhs, rhs, v, solution } ou { ok: false, raison }.
 */
export function preparer(texte, { produitCroise = false } = {}) {
  const src = substituer(String(texte));
  const morceaux = src.split('=');
  if (morceaux.length !== 2 || !morceaux[0].trim() || !morceaux[1].trim()) return { ok: false, raison: 'il faut exactement un signe =' };
  const [lhs, rhs] = morceaux.map(s => s.trim());
  let la, ra;
  try { la = parse(lhs); ra = parse(rhs); } catch (e) { return { ok: false, raison: e.message }; }
  const vars = new Set([...varsOf(la), ...varsOf(ra)]);
  if (vars.size !== 1) return { ok: false, raison: vars.size ? 'une seule inconnue est permise' : 'aucune inconnue' };
  const v = [...vars][0];
  let r;
  try { r = resoudre(lhs, rhs, v, { produitCroise }); } catch (e) { return { ok: false, raison: e.message }; }
  if (!r.solution) return { ok: false, raison: 'aucune solution unique (les inconnues s\'annulent)' };
  try {
    const env = { [v]: r.solution };
    if (!evaluate(la, env).eq(evaluate(ra, env))) return { ok: false, raison: 'la validation échoue' };
  } catch (e) { return { ok: false, raison: 'un dénominateur devient nul avec la solution' }; }
  return { ok: true, lhs, rhs, v, solution: r.solution };
}

const sacs = {};
/** Vide les tirages sans répétition (le minitest regénère ainsi exactement les mêmes questions). */
export function viderSacs() { Object.keys(sacs).forEach((k) => delete sacs[k]); }
/** Équations (texte) d'un niveau. */
export function equationsDe(themeId) {
  const liste = BANQUE[themeId];
  return Array.isArray(liste) ? liste.filter(e => typeof e === 'string' && e.includes('=')) : [];
}
/** Pige une équation du niveau, sans répétition tant que la banque n'est pas épuisée. */
export function piger(themeId, opts = {}) {
  const liste = equationsDe(themeId);
  for (let essai = 0; essai < liste.length * 3 + 5 && liste.length; essai++) {
    if (!sacs[themeId] || !sacs[themeId].length) sacs[themeId] = shuffle([...liste]);
    const texte = sacs[themeId].pop();
    const p = preparer(texte, opts);
    if (p.ok) return p;
    console.warn(`Banque d'équations (${themeId}) : « ${texte} » ignorée — ${p.raison}`);
  }
  return null;
}

/** Niveaux de la banque qui n'existent pas encore dans l'application. */
export function nouveauxNiveaux(idsExistants) {
  return Object.keys(BANQUE).filter(id => !idsExistants.includes(id) && ID_VALIDE.test(id) && equationsDe(id).length);
}
export const tirerBanque = () => Math.random() < (typeof PART_BANQUE === 'number' ? PART_BANQUE : 0.4);
