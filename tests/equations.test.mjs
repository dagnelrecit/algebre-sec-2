// Vérifie chaque équation de data/equations.js : node tests/equations.test.mjs
// (les équations avec paramètres {a} {b} {c} {d} {v} sont essayées 30 fois chacune)
import { BANQUE, NOUVEAUX_NIVEAUX } from '../data/equations.js';
import { preparer, ID_VALIDE } from '../js/gen/banque.js';
import { generate, MODULE_BY_ID } from '../js/gen/index.js';
import { checkAnswer } from '../js/math/check.js';

let fail = 0, total = 0;
const m5 = MODULE_BY_ID.m5.themes;
for (const [id, liste] of Object.entries(BANQUE)) {
  if (!ID_VALIDE.test(id)) { fail++; console.log(`✗ Nom de niveau invalide : « ${id} » (lettres et chiffres, sans espace)`); continue; }
  if (!m5[id]) { fail++; console.log(`✗ Le niveau « ${id} » n'apparaît pas dans l'application`); continue; }
  if (m5[id].bonus && !(NOUVEAUX_NIVEAUX || {})[id]) console.log(`  (info) Le niveau « ${id} » n'a pas de titre dans NOUVEAUX_NIVEAUX`);
  for (const texte of liste) {
    total++;
    const essais = /\{[a-dv]\}/.test(texte) ? 30 : 1;
    let ok = true, exemple = null;
    for (let i = 0; i < essais; i++) {
      const p = preparer(texte, { produitCroise: id === 'prop' });
      if (!p.ok) { ok = false; console.log(`✗ [${id}] « ${texte} » → ${p.raison}`); break; }
      exemple = p;
    }
    if (!ok) { fail++; continue; }
    if (essais === 1) console.log(`  ✓ [${id}] ${texte}   →   ${exemple.v} = ${exemple.solution.toString()}`);
  }
}
// Chaque niveau du module 5 doit produire des questions qui se corrigent
for (const t of Object.keys(m5)) for (let i = 0; i < 300; i++) {
  const q = generate('m5', t);
  const r = checkAnswer(q, q.answer.toString());
  if (r.status !== 'correct' || !q.steps.some(s => s.final)) { fail++; if (fail < 20) console.log('✗ ÉCHEC', t, q.source, r); }
}
console.log(fail ? `\n${fail} problème(s) à corriger` : `\nBanque d'équations : ${total} équations valides ✔`);
process.exit(fail ? 1 : 0);
