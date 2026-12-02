/**
 * teacher.js — Espace enseignant (enseignant.html), sur le modèle de l'application des verbes :
 * identifiant + NIP, onglets Élèves, Thèmes difficiles, Mes groupes, Écoles*, Enseignants*, Mon compte (* administrateur).
 */
import { CONFIG } from './config.js';
import { MODULES, MODULE_BY_ID, themeLabel } from './gen/index.js';
import { h, escapeHtml as e, toast, fmtDuree, fmtDate, pct } from './ui/render.js';
import * as S from './storage.js';
import * as B from './badges.js';
import { surveillerMisesAJour } from './maj.js';
import { ERREURS } from './feedback.js';

const app = document.getElementById('app');
const T = {
  token: null, session: null, lignes: [], lignesMt: [], groupes: [], ecoles: [], orphelins: [], enseignants: [], minitests: [], remises: [], mtOuvert: null,
  tab: 'eleves', f: { groupe: '', eleve: '', module: '', du: '', au: '' },
};
try { const v = JSON.parse(sessionStorage.getItem('alg:ens') || 'null'); if (v) { T.token = v.token; T.session = v.session; } } catch (err) { /* rien */ }
/* Arrivée depuis le hub : jeton signé dans l'adresse (#hub=…). Les comptes, écoles, groupes et NIP se gèrent alors dans le hub. */
const versHub = () => { if (S.HUB) location.href = S.HUB + 'enseignant.html'; };
(() => {
  let m; try { m = /(?:^|[#&])hub=([\w.-]+)/.exec(location.hash); } catch (err) { return; }
  if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (err) { /* ok */ }
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(m[1].split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))));
    if ((p.r !== 't' && p.r !== 'a') || Date.now() > p.exp) return;
    T.token = m[1]; T.session = { role: p.r === 'a' ? 'admin' : 'enseignant', nom: p.nom || p.id, hub: true };
    sessionStorage.setItem('alg:ens', JSON.stringify({ token: T.token, session: T.session }));
  } catch (err) { /* jeton illisible : connexion normale */ }
})();
const enHub = () => !!(T.session && T.session.hub);

S.initApparence(document.getElementById('btnTheme'), document.getElementById('btnLecture'));
surveillerMisesAJour();

/* ---------- Outils ---------- */
const nomEcole = (id) => (T.ecoles.find((x) => x.id === id) || {}).nom || S.nomEcole(id);
function nomGroupe(g) {
  const [ec, num] = String(g).split('-');
  return ec === 'LOCAL' ? `Groupe ${num}` : `${nomEcole(ec)} · ${num}`;
}
const ini = (code) => S.initialesAffichees((S.decouperCode(code) || {}).initiales || code);
const tauxClasse = (r) => (r >= 80 ? 'good' : r < 60 ? 'weak' : 'mid');
const apiT = (action, data = {}, delai) => S.api(action, { token: T.token, ...data }, delai);

/** Bouton à confirmer en deux clics (pas de boîte de dialogue). */
function deuxClics(btn, action, texte = 'Confirmer?') {
  let arme = false, minuterie;
  const libelle = btn.textContent;
  btn.addEventListener('click', async () => {
    if (!arme) { arme = true; btn.textContent = texte; btn.classList.add('arme'); minuterie = setTimeout(() => { arme = false; btn.textContent = libelle; btn.classList.remove('arme'); }, 4000); return; }
    clearTimeout(minuterie); btn.disabled = true;
    try { await action(); } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = libelle; btn.classList.remove('arme'); arme = false; }
  });
}

function majEntete() {
  const qui = document.getElementById('qui'), out = document.getElementById('btnDeconnexion');
  const connecte = !!T.session;
  qui.hidden = !connecte; out.hidden = !connecte;
  if (connecte) qui.textContent = `${T.session.role === 'admin' ? '🛡️' : '🧑‍🏫'} ${T.session.nom}`;
  if (connecte && enHub()) out.textContent = '← Hub';
  out.onclick = async () => {
    if (enHub()) { sessionStorage.removeItem('alg:ens'); T.token = null; T.session = null; versHub(); return; }
    if (!S.LOCAL && T.token) { try { await apiT('logout'); } catch (err) { /* rien */ } }
    sessionStorage.removeItem('alg:ens'); T.token = null; T.session = null; vueConnexion();
  };
}

/* ================= Connexion ================= */
function vueConnexion() {
  majEntete();
  app.innerHTML = `
    <form class="card login-card narrow" id="fNip" autocomplete="on">
      <div style="font-size:2.4rem" aria-hidden="true">🔐</div>
      <h1>Espace enseignant</h1>
      <p class="muted">Connecte-toi avec ton identifiant et ton NIP.</p>
      <label class="field"><span>Identifiant</span><input id="inId" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="ex. dcyr" ${S.LOCAL ? 'value="admin"' : ''}></label>
      <label class="field"><span>NIP</span><input id="inNip" class="nip-input" type="password" inputmode="numeric" maxlength="12" autocomplete="current-password"></label>
      <p class="form-error" id="err" role="alert"></p>
      <button class="btn btn-primary btn-lg" id="btnNip">Entrer</button>
      <p class="aide" style="margin-top:.8rem">${S.LOCAL ? '📴 Mode local : NIP défini dans <code>js/config.js</code> (NIP_LOCAL). Seuls les résultats de cet appareil sont visibles.' : 'Pas de compte? <button type="button" class="link" id="lienDemande">Demander un compte enseignant</button>'}</p>
    </form>`;
  const lien = app.querySelector('#lienDemande');
  if (lien) lien.onclick = vueDemande;
  const f = app.querySelector('#fNip');
  (S.LOCAL ? f.querySelector('#inNip') : f.querySelector('#inId')).focus();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const id = f.querySelector('#inId').value.trim(), nip = f.querySelector('#inNip').value.trim();
    const btn = f.querySelector('#btnNip'); btn.disabled = true;
    try {
      if (S.LOCAL) {
        if (nip !== String(CONFIG.NIP_LOCAL)) throw new Error('NIP incorrect.');
        T.session = { id: 'admin', role: 'admin', nom: 'Mode local' }; T.token = 'local';
      } else {
        const r = await S.api('login', { identifiant: id, pin: nip });
        T.token = r.token; T.session = r.session;
      }
      sessionStorage.setItem('alg:ens', JSON.stringify({ token: T.token, session: T.session }));
      charger();
    } catch (err) { f.querySelector('#err').textContent = err.message; btn.disabled = false; }
  });
}

/* ================= Demande de compte (approuvée par l'administrateur) ================= */
async function vueDemande() {
  app.innerHTML = `
    <form class="card login-card narrow" id="fDemande" autocomplete="off">
      <div style="font-size:2.4rem" aria-hidden="true">🧑‍🏫</div>
      <h1>Demander un compte</h1>
      <p class="muted small">Ta demande sera envoyée à l'administrateur. Tu pourras te connecter dès qu'elle sera approuvée.</p>
      <label class="field"><span>Ton nom (visible par l'administrateur)</span><input name="nom" maxlength="60" placeholder="ex. Mme Tremblay" required></label>
      <label class="field"><span>École</span><select name="ecole" required><option value="">Chargement…</option></select></label>
      <label class="field"><span>Identifiant de connexion</span><input name="identifiant" maxlength="20" autocapitalize="off" spellcheck="false" placeholder="ex. mtremblay" required>
        <small>2 à 20 caractères : lettres minuscules, chiffres, point ou tiret.</small></label>
      <div class="field-row">
        <label class="field"><span>NIP (4 à 8 chiffres)</span><input name="pin" type="password" inputmode="numeric" maxlength="8" required></label>
        <label class="field"><span>Confirme ton NIP</span><input name="pin2" type="password" inputmode="numeric" maxlength="8" required></label>
      </div>
      <label class="field"><span>Ton courriel <em>(facultatif)</em></span><input name="courriel" type="email" maxlength="120" placeholder="pour être avisé·e de l'approbation">
        <small>Utilisé seulement pour t'aviser quand ton compte est activé.</small></label>
      <p class="form-error" id="err" role="alert"></p>
      <button class="btn btn-primary btn-lg" id="btnEnvoyer">Envoyer ma demande</button>
      <p class="aide" style="margin-top:.8rem"><button type="button" class="link" id="retour">← Retour à la connexion</button></p>
    </form>`;
  const f = app.querySelector('#fDemande');
  f.querySelector('#retour').onclick = vueConnexion;
  const ecoles = await S.chargerEcoles();
  f.ecole.innerHTML = ecoles.length
    ? '<option value="">— Choisis ton école —</option>' + ecoles.map((x) => `<option value="${e(x.id)}">${e(x.nom)}</option>`).join('')
    : '<option value="">Aucune école n\'est encore créée</option>';
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const err = f.querySelector('#err');
    if (d.pin !== d.pin2) { err.textContent = 'Les deux NIP ne sont pas identiques.'; return; }
    if (!/^(?:[\p{L}'’ -]|\.(?= |$))+$/u.test(String(d.nom || '').trim().replace(/\s+/g, ' '))) { err.textContent = 'Ton nom ne peut contenir que des lettres, des espaces, des tirets et des apostrophes (ex. Mme Tremblay).'; return; }
    const btn = f.querySelector('#btnEnvoyer'); btn.disabled = true; btn.textContent = 'Envoi…';
    try {
      await S.api('teacherSignup', { nom: d.nom, ecole: d.ecole, identifiant: d.identifiant.trim().toLowerCase(), pin: d.pin, courriel: d.courriel });
      app.innerHTML = `<div class="card login-card narrow"><div style="font-size:2.4rem" aria-hidden="true">📨</div><h1>Demande envoyée!</h1>
        <p>L'administrateur a été avisé. Dès que ta demande sera approuvée, tu pourras te connecter avec l'identifiant <b>${e(d.identifiant.trim().toLowerCase())}</b> et ton NIP${d.courriel ? ' (tu recevras aussi un courriel)' : ''}.</p>
        <button class="btn btn-primary" id="ok">Retour à la connexion</button></div>`;
      app.querySelector('#ok').onclick = vueConnexion;
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Envoyer ma demande'; }
  });
}

/* ================= Chargement ================= */
async function charger() {
  majEntete();
  app.innerHTML = '<div class="card loading">Chargement des résultats…</div>';
  try {
    if (S.LOCAL) {
      T.lignes = S.tentativesLocales().map(normaliser);
      T.groupes = [...new Set(T.lignes.map((l) => l.groupe))].map((g) => ({ groupe: g, enseignant: 'admin', nomEnseignant: 'Mode local', resultats: T.lignes.filter((l) => l.groupe === g).length }));
      T.ecoles = []; T.orphelins = []; T.enseignants = [];
      const loc = S.store.get(S.CLE_MINITESTS_LOCAL, { minitests: [], remises: [] });
      T.minitests = loc.minitests || []; T.remises = loc.remises || [];
    } else {
      const admin = T.session.role === 'admin';
      const [res, grp, ens, mts] = await Promise.all([apiT('getResults', {}, 45000), apiT('listGroups'), admin && !enHub() ? apiT('listTeachers') : Promise.resolve(null), apiT('listMinitests').catch(() => ({ minitests: [], remises: [] }))]);
      T.minitests = mts.minitests || []; T.remises = mts.remises || [];
      T.lignes = (res.lignes || []).map(normaliser);
      T.groupes = grp.groupes || []; T.ecoles = grp.ecoles || []; T.orphelins = grp.orphelins || [];
      T.enseignants = ens ? ens.enseignants : (grp.enseignants || []);
    }
    // Les réponses des minitests sont présentées à part (onglet 📝 Minitests) : elles ne se mêlent pas aux pratiques
    T.lignesMt = T.lignes.filter((l) => l.minitest || l.mode === 'minitest');
    T.lignes = T.lignes.filter((l) => !(l.minitest || l.mode === 'minitest'));
    vueTableau();
  } catch (err) {
    if (/session expirée/i.test(err.message)) {
      const hub = enHub(); sessionStorage.removeItem('alg:ens'); T.session = null; toast(err.message, 'warn');
      if (hub && S.HUB) { setTimeout(versHub, 1200); return; }
      vueConnexion(); return;
    }
    app.innerHTML = `<div class="card"><p class="form-error">Impossible de charger les données : ${e(err.message)}</p><button class="btn btn-primary" id="re">Réessayer</button></div>`;
    app.querySelector('#re').onclick = charger;
  }
}
function normaliser(a) {
  const c = S.decouperCode(a.code) || {};
  return { ...a, groupe: a.groupe || c.groupe || '', initiales: c.initiales || '', resultat: Number(a.resultat) || 0, temps: Number(a.temps) || 0, essais: Number(a.essais) || 0 };
}

/* ================= Tableau de bord ================= */
const ONGLETS = [
  ['eleves', '👥 Élèves'], ['themes', '🔥 Thèmes difficiles'], ['minitests', '📝 Minitests'], ['groupes', '🏫 Mes groupes', 'cloud'],
  ['ecoles', '🏛️ Écoles', 'admin'], ['enseignants', '🧑‍🏫 Enseignants', 'admin'], ['compte', '⚙️ Mon compte'],
];
function vueTableau() {
  const admin = T.session.role === 'admin';
  app.innerHTML = `
    <div class="teacher-head">
      <div><p class="eyebrow">Espace enseignant</p><h1>Bonjour ${e(T.session.nom)}</h1></div>
      <button class="btn btn-ghost" id="btnActualiser">↻ Actualiser</button>
    </div>
    <nav class="tabs" role="tablist">${ONGLETS.filter(([, , cond]) => !cond || (cond === 'admin' ? admin && !S.LOCAL && !enHub() : !S.LOCAL))
      .map(([id, lib]) => { const n = id === 'enseignants' ? T.enseignants.filter((x) => x.enAttente).length : 0;
        const enCours = id === 'minitests' ? T.minitests.filter((m) => m.actif).length : 0;
        return `<button role="tab" data-tab="${id}" aria-selected="${T.tab === id}" class="${T.tab === id ? 'active' : ''}">${lib}${n ? ` <span class="compteur">${n}</span>` : ''}${enCours ? ` <span class="compteur en-cours" title="Minitest en cours">${enCours}</span>` : ''}</button>`; }).join('')}</nav>
    ${admin && T.tab !== 'enseignants' && T.enseignants.some((x) => x.enAttente) ? `<p class="mode-local">📨 ${T.enseignants.filter((x) => x.enAttente).length} demande(s) de compte enseignant en attente : <button class="link" id="voirDemandes">voir les demandes</button></p>` : ''}
    <div id="corps"></div>`;
  app.querySelector('#btnActualiser').onclick = charger;
  const vd = app.querySelector('#voirDemandes'); if (vd) vd.onclick = () => { T.tab = 'enseignants'; vueTableau(); };
  app.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { T.tab = b.dataset.tab; vueTableau(); }; });
  ({ eleves: ongletEleves, themes: ongletThemes, minitests: ongletMinitests, groupes: ongletGroupes, ecoles: ongletEcoles, enseignants: ongletEnseignants, compte: ongletCompte })[T.tab]();
}

/* ---------- Filtres communs ---------- */
function filtrer() {
  const f = T.f;
  const du = f.du ? new Date(f.du + 'T00:00:00') : null, au = f.au ? new Date(f.au + 'T23:59:59') : null;
  return T.lignes.filter((a) => (!f.groupe || a.groupe === f.groupe) && (!f.eleve || a.code === f.eleve) && (!f.module || a.module === f.module)
    && (!du || new Date(a.date) >= du) && (!au || new Date(a.date) <= au));
}
function filtresHtml() {
  const f = T.f;
  const groupes = [...new Set([...T.groupes.map((g) => g.groupe), ...T.lignes.map((l) => l.groupe)])].filter(Boolean).sort();
  const eleves = [...new Set(T.lignes.filter((a) => !f.groupe || a.groupe === f.groupe).map((a) => a.code))].sort();
  return `<div class="card filters">
    <label>Groupe<select data-f="groupe"><option value="">Tous</option>${groupes.map((g) => `<option value="${e(g)}" ${f.groupe === g ? 'selected' : ''}>${e(nomGroupe(g))}</option>`).join('')}</select></label>
    <label>Élève<select data-f="eleve"><option value="">Tous</option>${eleves.map((c) => `<option value="${e(c)}" ${f.eleve === c ? 'selected' : ''}>${e(f.groupe ? ini(c) : S.codeAffiche(c))}</option>`).join('')}</select></label>
    <label>Module<select data-f="module"><option value="">Tous</option>${MODULES.map((m) => `<option value="${m.id}" ${f.module === m.id ? 'selected' : ''}>${m.num}. ${e(m.titre)}</option>`).join('')}</select></label>
    <label>Du<input type="date" data-f="du" value="${e(f.du)}"></label>
    <label>Au<input type="date" data-f="au" value="${e(f.au)}"></label>
    <button class="btn btn-ghost" id="fReset">Réinitialiser</button>
  </div>`;
}
function lierFiltres(corps, redessiner) {
  corps.querySelectorAll('[data-f]').forEach((el) => { el.onchange = () => { T.f[el.dataset.f] = el.value; if (el.dataset.f === 'groupe') T.f.eleve = ''; redessiner(); }; });
  corps.querySelector('#fReset').onclick = () => { T.f = { groupe: '', eleve: '', module: '', du: '', au: '' }; redessiner(); };
}

function agreger(lignes) {
  const par = new Map();
  for (const a of lignes) {
    if (!par.has(a.code)) par.set(a.code, { code: a.code, groupe: a.groupe, n: 0, ok: 0, first: 0, temps: 0, last: '', themes: {} });
    const s = par.get(a.code);
    s.n++; if (a.resultat > 0) s.ok++; if (a.resultat === 1) s.first++; s.temps += a.temps;
    if (!s.last || a.date > s.last) s.last = a.date;
    const k = `${a.module}/${a.theme}`;
    (s.themes[k] = s.themes[k] || { n: 0, ok: 0 }).n++; if (a.resultat > 0) s.themes[k].ok++;
  }
  return [...par.values()].map((s) => ({ ...s, faibles: Object.entries(s.themes).filter(([, t]) => t.n >= 3 && t.ok / t.n < 0.6).sort((x, y) => x[1].ok / x[1].n - y[1].ok / y[1].n).map(([k]) => k) }))
    .sort((a, b) => a.groupe.localeCompare(b.groupe) || a.code.localeCompare(b.code));
}
const etiquetteTheme = (k) => { const [m, t] = k.split('/'); return `M${MODULE_BY_ID[m]?.num || '?'} · ${themeLabel(m, t)}`; };

/* ---------- 👥 Élèves ---------- */
function ongletEleves() {
  const corps = document.getElementById('corps');
  const lignes = filtrer();
  const rangs = agreger(lignes);
  const n = lignes.length, ok = lignes.filter((a) => a.resultat > 0).length, first = lignes.filter((a) => a.resultat === 1).length;
  const tm = n ? lignes.reduce((s, a) => s + a.temps, 0) / n : 0;
  const groupes = [...new Set(lignes.map((a) => a.groupe))].sort();
  corps.innerHTML = `${filtresHtml()}
    <div class="kpis">
      <div class="kpi big"><b>${rangs.length}</b><span>élèves actifs</span></div>
      <div class="kpi big"><b>${n}</b><span>exercices complétés</span></div>
      <div class="kpi big"><b>${pct(ok, n)} %</b><span>taux de réussite</span></div>
      <div class="kpi big"><b>${pct(first, n)} %</b><span>réussis du 1<sup>er</sup> coup</span></div>
      <div class="kpi big"><b>${fmtDuree(tm)}</b><span>temps moyen / question</span></div>
    </div>
    <div class="card"><h2>Réussite par groupe et par module</h2>
      ${groupes.length ? `<div class="tbl-wrap"><table class="tbl heatmap"><thead><tr><th>Groupe</th>${MODULES.map((m) => `<th title="${e(m.titre)}">M${m.num}</th>`).join('')}</tr></thead><tbody>
      ${groupes.map((g) => `<tr><th>${e(nomGroupe(g))}</th>${MODULES.map((m) => {
        const ma = lignes.filter((a) => a.groupe === g && a.module === m.id);
        if (!ma.length) return '<td class="heat none">—</td>';
        const r = pct(ma.filter((a) => a.resultat > 0).length, ma.length);
        return `<td class="heat" style="--r:${r}" title="${ma.length} exercices">${r} %</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucune donnée pour ces filtres.</p>'}
    </div>
    <div class="card">
      <h2>Résultats par élève <span class="muted small">— clique sur un élève pour ouvrir sa fiche</span></h2>
      ${rangs.length ? `<div class="tbl-wrap"><table class="tbl students">
        <thead><tr><th>Groupe</th><th>Élève</th><th>Exercices</th><th>Réussite</th><th>1<sup>er</sup> coup</th><th>Temps moyen</th><th>Thèmes en difficulté</th><th>Dernière activité</th></tr></thead>
        <tbody>${rangs.map((r) => { const t = pct(r.ok, r.n); return `<tr class="clickable" data-code="${e(r.code)}">
          <td>${e(nomGroupe(r.groupe))}</td><td><b>${e(ini(r.code))}</b></td><td>${r.n}</td>
          <td><span class="rate ${tauxClasse(t)}">${t} %</span></td><td>${pct(r.first, r.n)} %</td><td>${fmtDuree(r.temps / r.n)}</td>
          <td>${r.faibles.length ? r.faibles.slice(0, 3).map((k) => `<span class="weak-tag">${e(etiquetteTheme(k))}</span>`).join(' ') : '<span class="muted">—</span>'}</td>
          <td class="muted">${fmtDate(r.last)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">Aucune tentative pour ces filtres.</p>'}
    </div>
    <div id="fiche"></div>`;
  lierFiltres(corps, ongletEleves);
  corps.querySelectorAll('tr[data-code]').forEach((tr) => { tr.onclick = () => ficheEleve(tr.dataset.code, lignes); });
}

async function ficheEleve(code, lignes) {
  const box = document.getElementById('fiche');
  const miens = lignes.filter((a) => a.code === code).sort((a, b) => (a.date < b.date ? 1 : -1));
  const themes = {};
  miens.forEach((a) => { const k = `${a.module}/${a.theme}`; const t = themes[k] = themes[k] || { n: 0, ok: 0, t: 0 }; t.n++; t.t += a.temps; if (a.resultat > 0) t.ok++; });
  box.innerHTML = `<div class="card detail">
    <div class="card-head"><h2>${e(ini(code))} — ${e(nomGroupe((S.decouperCode(code) || {}).groupe || ''))}</h2><button class="btn btn-ghost" id="fermer">Fermer</button></div>
    ${S.LOCAL ? '' : '<p id="etatCompte" class="muted">Vérification du compte…</p>'}
    ${(() => { const l = erreursFrequentes(miens); return l.length ? `<h3>💡 Ses erreurs fréquentes</h3>${erreursHtml(l, false)}` : ''; })()}
    <div class="t-grid">
      <div><h3>Par thème</h3><table class="tbl"><thead><tr><th>Thème</th><th>Essais</th><th>Réussite</th><th>Temps moy.</th></tr></thead><tbody>
        ${Object.entries(themes).sort().map(([k, t]) => { const r = pct(t.ok, t.n); return `<tr><td>${e(etiquetteTheme(k))}</td><td>${t.n}</td><td><span class="rate ${tauxClasse(r)}">${r} %</span></td><td>${fmtDuree(t.t / t.n)}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div><h3>Dernières réponses</h3><div class="tbl-wrap tall"><table class="tbl small"><thead><tr><th>Date</th><th>Question</th><th>Réponse</th><th>Attendu</th><th></th></tr></thead><tbody>
        ${miens.slice(0, 80).map((a) => `<tr><td class="muted">${fmtDate(a.date)}</td><td>${e(a.question)}</td><td>${e(a.reponse)}</td><td>${e(a.attendu)}</td><td>${a.resultat === 1 ? '✓' : a.resultat === 2 ? '↻' : '✕'}</td></tr>`).join('')}
      </tbody></table></div></div>
    </div></div>`;
  box.querySelector('#fermer').onclick = () => { box.innerHTML = ''; };
  box.scrollIntoView({ behavior: 'smooth' });
  if (S.LOCAL) return;
  try {
    const info = await apiT('studentInfo', { code });
    const p = box.querySelector('#etatCompte');
    const pr = info.progression || {};
    p.innerHTML = `Compte : ${enHub() ? '🔗 géré par le hub' : info.nipDefini ? '🔑 NIP défini' : '⚠️ aucun NIP (l\'élève en choisira un à sa prochaine connexion)'}${info.maj ? ` · progression mise à jour le ${fmtDate(info.maj)}` : ''}<br>⭐ Niveau ${B.niveau(pr.xp)} (${pr.xp || 0} XP) · 🔥 ${B.serieJours(pr.jours)} jour(s) de suite · 🏅 ${(pr.badges || []).length} badge(s) ${(pr.badges || []).map((id) => (B.BADGES.find((b) => b.id === id) || {}).icone || '').join(' ')} `;
    if (info.nipDefini && !enHub()) {
      const b = h('button', { class: 'btn btn-sm btn-ghost danger' }, 'Réinitialiser le NIP');
      p.appendChild(b);
      deuxClics(b, async () => { await apiT('resetStudentPin', { code }); toast('NIP réinitialisé : l\'élève en choisira un nouveau. Sa progression est conservée.', 'ok', 5000); ficheEleve(code, lignes); });
    }
  } catch (err) { box.querySelector('#etatCompte').textContent = err.message; }
}

/* ---------- Erreurs fréquentes (diagnostiquées par l'application) ---------- */
function erreursFrequentes(lignes) {
  const par = {};
  lignes.forEach((a) => {
    if (!a.erreur || !ERREURS[a.erreur]) return;
    const x = par[a.erreur] = par[a.erreur] || { code: a.erreur, n: 0, eleves: new Set() };
    x.n++; x.eleves.add(a.code);
  });
  return Object.values(par).sort((a, b) => b.n - a.n);
}
function erreursHtml(liste, avecEleves = true) {
  if (!liste.length) return '<p class="muted">Aucune erreur fréquente reconnue pour ces filtres. (Les réponses enregistrées avant cette mise à jour n\'ont pas de diagnostic.)</p>';
  const max = liste[0].n;
  return `<ul class="hard erreurs">${liste.slice(0, 8).map((x) => { const info = ERREURS[x.code]; return `<li><span><b>${e(info.nom.charAt(0).toUpperCase() + info.nom.slice(1))}</b><br><span class="muted small">${e(info.msg)}</span></span>
    <span class="mini-bar"><span style="width:${Math.round((100 * x.n) / max)}%"></span></span><b>${x.n}×${avecEleves ? `<br><span class="muted small">${x.eleves.size} élève${x.eleves.size > 1 ? 's' : ''}</span>` : ''}</b></li>`; }).join('')}</ul>`;
}

/* ---------- 🔥 Thèmes difficiles ---------- */
function ongletThemes() {
  const corps = document.getElementById('corps');
  const lignes = filtrer();
  const groupes = [...new Set(lignes.map((a) => a.groupe))].sort();
  const cles = [];
  MODULES.forEach((m) => Object.keys(m.themes).forEach((t) => cles.push(`${m.id}/${t}`)));
  const stat = (filtre) => { const l = lignes.filter(filtre); return { n: l.length, ok: l.filter((a) => a.resultat > 0).length }; };
  const lignesThemes = cles.map((k) => ({ k, ...stat((a) => `${a.module}/${a.theme}` === k) })).filter((x) => x.n);
  const pires = [...lignesThemes].filter((x) => x.n >= 5).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 8);
  corps.innerHTML = `${filtresHtml()}
    <div class="card"><h2>💡 Erreurs fréquentes${T.f.groupe ? ` — ${e(nomGroupe(T.f.groupe))}` : ''}</h2>
      <p class="muted small">Erreurs reconnues avec certitude par l'application dans les réponses des élèves. Choisis un groupe dans les filtres pour préparer ta mini-leçon.</p>
      ${erreursHtml(erreursFrequentes(lignes))}
    </div>
    <div class="card"><h2>Thèmes à cibler en mini-leçon</h2>
      ${pires.length ? `<ul class="hard">${pires.map((x) => { const r = pct(x.ok, x.n); return `<li><span>${e(etiquetteTheme(x.k))} <span class="muted small">(${x.n} essais)</span></span><span class="mini-bar"><span style="width:${r}%"></span></span><b>${r} %</b></li>`; }).join('')}</ul>` : '<p class="muted">Pas encore assez de données (5 essais par thème).</p>'}
    </div>
    <div class="card"><h2>Carte de chaleur : thème × groupe</h2>
      ${lignesThemes.length ? `<div class="tbl-wrap"><table class="tbl heatmap"><thead><tr><th>Thème</th>${groupes.map((g) => `<th>${e(nomGroupe(g))}</th>`).join('')}</tr></thead><tbody>
      ${lignesThemes.map((x) => `<tr><th>${e(etiquetteTheme(x.k))}</th>${groupes.map((g) => { const s = stat((a) => a.groupe === g && `${a.module}/${a.theme}` === x.k); if (!s.n) return '<td class="heat none">—</td>'; const r = pct(s.ok, s.n); return `<td class="heat" style="--r:${r}" title="${s.n} essais">${r} %</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Aucune donnée pour ces filtres.</p>'}
    </div>`;
  lierFiltres(corps, ongletThemes);
}

/* ---------- 📝 Minitests ---------- */
const NOMS_MODULES = (ids) => MODULES.filter((m) => (ids || []).includes(m.id)).map((m) => `${m.num}. ${m.titre}`);
const groupesMinitest = () => [...new Set([...T.groupes.map((g) => g.groupe), ...(S.LOCAL ? T.lignes.map((l) => l.groupe) : [])])].filter(Boolean).sort();
async function actionMinitest(action, data) {
  if (!S.LOCAL) return apiT(action, data);
  const c = S.store.get(S.CLE_MINITESTS_LOCAL, { minitests: [], remises: [] });
  c.minitests = c.minitests || []; c.remises = c.remises || [];
  if (action === 'startMinitest') {
    if (c.minitests.some((m) => m.actif && m.groupe === data.groupe)) throw new Error('Ce groupe a déjà un minitest en cours : termine-le d\'abord.');
    c.minitests.push({ id: 't' + Math.random().toString(36).slice(2, 14), proprietaire: 'admin', groupe: data.groupe, titre: data.titre || 'Minitest', modules: data.modules, n: [10, 15, 20].includes(Number(data.n)) ? Number(data.n) : 20, actif: true, montrerResultat: data.montrerResultat, lanceLe: new Date().toISOString(), termineLe: '' });
  } else if (action === 'stopMinitest') {
    const m = c.minitests.find((x) => x.id === data.id); if (m) { m.actif = false; m.termineLe = new Date().toISOString(); }
  } else if (action === 'deleteMinitest') {
    c.minitests = c.minitests.filter((x) => x.id !== data.id); c.remises = c.remises.filter((x) => x.minitest !== data.id);
  }
  S.store.set(S.CLE_MINITESTS_LOCAL, c);
  return { ok: true };
}
/** Élèves connus d'un groupe (ceux qui ont déjà utilisé l'application ou remis le minitest). */
const elevesDuGroupe = (g) => [...new Set([...T.lignes, ...T.lignesMt].filter((a) => a.groupe === g).map((a) => a.code).concat(T.remises.filter((r) => r.groupe === g || (S.decouperCode(r.code) || {}).groupe === g).map((r) => r.code)))].sort();

function ongletMinitests() {
  const corps = document.getElementById('corps');
  const groupes = groupesMinitest();
  const enCours = T.minitests.filter((m) => m.actif);
  const liste = T.minitests.slice().sort((a, b) => String(b.lanceLe).localeCompare(String(a.lanceLe)));
  corps.innerHTML = `
    <form class="card form-minitest" id="fMt">
      <h2>Lancer un minitest</h2>
      <p class="muted small">Le groupe passe en <b>mode minitest</b> : en entrant dans l'application, ses élèves ne voient que le minitest (10, 15 ou 20 questions pigées dans les modules choisis, une version différente par élève, sans correction pendant le test). Dès qu'un élève envoie son minitest, il retrouve l'application habituelle. « Terminer le minitest » rend l'accès à tout le groupe (les réponses déjà écrites sont alors envoyées).</p>
      ${groupes.length ? `<div class="field-row">
        <label class="field"><span>Groupe</span><select name="groupe">${groupes.map((g) => `<option value="${e(g)}" ${enCours.some((m) => m.groupe === g) ? 'disabled' : ''}>${e(nomGroupe(g))}${enCours.some((m) => m.groupe === g) ? ' (minitest en cours)' : ''}</option>`).join('')}</select></label>
        <label class="field"><span>Titre (vu par les élèves)</span><input name="titre" maxlength="60" placeholder="ex. Minitest — réduction" required></label>
      </div>
      <fieldset class="chips"><legend>Modules (un ou plusieurs)</legend>${MODULES.map((m) => `<label class="chip"><input type="checkbox" name="module" value="${m.id}"><span>${m.num}. ${e(m.titre)}</span></label>`).join('')}</fieldset>
      <fieldset class="chips"><legend>Nombre de questions</legend>${[10, 15, 20].map((n) => `<label class="chip"><input type="radio" name="n" value="${n}" ${n === 20 ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
      <p class="muted small">Les questions sont réparties également entre les modules choisis, de difficulté croissante dans chaque module.</p>
      <label class="chip"><input type="checkbox" name="montrer" checked><span>Montrer le résultat (nombre de bonnes réponses) à l'élève après l'envoi</span></label>
      <p class="form-error" id="errMt"></p>
      <button class="btn btn-primary btn-lg">📝 Mettre le groupe en mode minitest</button>` : `<p class="mode-local">${S.LOCAL ? 'Mode local : un groupe apparaît ici dès qu\'un élève a utilisé l\'application sur cet appareil.' : 'Crée d\'abord un groupe (onglet 🏫 Mes groupes).'}</p>`}
    </form>
    <div class="card"><h2>Mes minitests</h2>
      ${liste.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Minitest</th><th>Groupe</th><th>Modules</th><th>État</th><th>Remis</th><th>Moyenne</th><th></th></tr></thead><tbody>
      ${liste.map((m) => { const rem = T.remises.filter((r) => r.minitest === m.id); const nb = elevesDuGroupe(m.groupe).length; const moy = rem.length ? Math.round(rem.reduce((s, r) => s + r.score, 0) / rem.length) : null;
        return `<tr class="${m.actif ? 'mt-actif' : ''}"><td><b>${e(m.titre)}</b><br><span class="muted small">${fmtDate(m.lanceLe)}</span></td><td>${e(nomGroupe(m.groupe))}</td>
          <td class="small">${NOMS_MODULES(m.modules).map(e).join('<br>')}<br><span class="muted">${m.n || 20} questions</span></td>
          <td>${m.actif ? '<span class="tag mid">🔒 En cours</span>' : `<span class="tag">Terminé</span><br><span class="muted small">${fmtDate(m.termineLe)}</span>`}</td>
          <td>${rem.length}${nb ? ` / ${Math.max(nb, rem.length)}` : ''}</td><td>${moy === null ? '—' : `<span class="rate ${tauxClasse(moy)}">${moy} %</span>`}</td>
          <td class="actions-cell"><button class="btn btn-sm btn-primary" data-voir="${e(m.id)}">Résultats</button>${m.actif ? `<button class="btn btn-sm btn-accent" data-terminer="${e(m.id)}">Terminer</button>` : ''}<button class="btn btn-sm btn-ghost danger" data-suppr-mt="${e(m.id)}">Supprimer</button></td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="muted">Aucun minitest pour l\'instant.</p>'}
      <p class="muted small">« Supprimer » retire le minitest, ses remises et les réponses des élèves à ce minitest. Pense à exporter le CSV avant.</p>
    </div>
    <div id="mtDetail"></div>`;
  const f = corps.querySelector('#fMt');
  if (f.groupe) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(f);
    const d = { groupe: fd.get('groupe'), titre: String(fd.get('titre') || '').trim(), modules: fd.getAll('module'), n: Number(fd.get('n')) || 20, montrerResultat: !!fd.get('montrer') };
    if (!d.modules.length) { f.querySelector('#errMt').textContent = 'Choisis au moins un module.'; return; }
    const b = f.querySelector('button.btn-primary'); b.disabled = true;
    try { await actionMinitest('startMinitest', d); toast(`Minitest lancé : le groupe ${nomGroupe(d.groupe)} est en mode minitest.`, 'ok', 5000); charger(); }
    catch (err) { f.querySelector('#errMt').textContent = err.message; b.disabled = false; }
  });
  corps.querySelectorAll('[data-voir]').forEach((b) => { b.onclick = () => { T.mtOuvert = b.dataset.voir; detailMinitest(b.dataset.voir); }; });
  corps.querySelectorAll('[data-terminer]').forEach((b) => deuxClics(b, async () => { await actionMinitest('stopMinitest', { id: b.dataset.terminer }); toast('Minitest terminé : le groupe retrouve l\'application.', 'ok', 4000); charger(); }, 'Rendre l\'accès au groupe?'));
  corps.querySelectorAll('[data-suppr-mt]').forEach((b) => deuxClics(b, async () => { await actionMinitest('deleteMinitest', { id: b.dataset.supprMt }); if (T.mtOuvert === b.dataset.supprMt) T.mtOuvert = null; toast('Minitest supprimé.', 'ok'); charger(); }, 'Supprimer vraiment?'));
  if (T.mtOuvert && T.minitests.some((m) => m.id === T.mtOuvert)) detailMinitest(T.mtOuvert, false);
}

function detailMinitest(id, defiler = true) {
  const box = document.getElementById('mtDetail');
  const m = T.minitests.find((x) => x.id === id); if (!m) return;
  const rem = T.remises.filter((r) => r.minitest === id).sort((a, b) => a.code.localeCompare(b.code));
  const lignes = T.lignesMt.filter((a) => a.minitest === id);
  const pasRemis = elevesDuGroupe(m.groupe).filter((c) => !rem.some((r) => r.code === c));
  const scores = rem.map((r) => r.score).sort((a, b) => a - b);
  const moy = scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : 0;
  const med = scores.length ? scores[Math.floor((scores.length - 1) / 2)] : 0;
  const parModuleEleve = (code, mod) => { const l = lignes.filter((a) => a.code === code && a.module === mod); return l.length ? pct(l.filter((a) => a.resultat > 0).length, l.length) : null; };
  const themes = {};
  lignes.forEach((a) => { const k = `${a.module}/${a.theme}`; const t = themes[k] = themes[k] || { n: 0, ok: 0 }; t.n++; if (a.resultat > 0) t.ok++; });
  box.innerHTML = `<div class="card detail">
    <div class="card-head"><h2>📝 ${e(m.titre)} — ${e(nomGroupe(m.groupe))}</h2><div class="actions-cell"><button class="btn btn-ghost btn-sm" id="mtCsv">⬇ CSV</button><button class="btn btn-ghost btn-sm" id="mtFermer">Fermer</button></div></div>
    <p class="muted small">${NOMS_MODULES(m.modules).map(e).join(' · ')} · ${m.n || 20} questions · lancé le ${fmtDate(m.lanceLe)}${m.actif ? ' · <b>en cours</b> (clique ↻ Actualiser pour voir les nouvelles remises)' : ` · terminé le ${fmtDate(m.termineLe)}`}</p>
    <div class="kpis">
      <div class="kpi big"><b>${rem.length}</b><span>minitests remis</span></div>
      <div class="kpi big"><b>${rem.length ? moy + ' %' : '—'}</b><span>moyenne</span></div>
      <div class="kpi big"><b>${rem.length ? med + ' %' : '—'}</b><span>médiane</span></div>
      <div class="kpi big"><b>${pasRemis.length}</b><span>pas encore remis</span></div>
    </div>
    ${pasRemis.length ? `<p class="${m.actif ? 'mode-local' : 'muted small'}">${m.actif ? '⏳ Pas encore remis' : 'Non remis'} : ${pasRemis.map((c) => e(ini(c))).join(', ')} <span class="muted small">(élèves déjà connus de l'application dans ce groupe)</span></p>` : ''}
    ${rem.length ? `<div class="tbl-wrap"><table class="tbl students"><thead><tr><th>Élève</th><th>Résultat</th>${m.modules.map((x) => `<th>M${MODULE_BY_ID[x]?.num}</th>`).join('')}<th>Remis le</th></tr></thead><tbody>
      ${rem.map((r) => `<tr class="clickable" data-code="${e(r.code)}"><td><b>${e(ini(r.code))}</b></td><td><span class="rate ${tauxClasse(r.score)}">${r.ok} / ${r.n} · ${r.score} %</span></td>
        ${m.modules.map((x) => { const v = parModuleEleve(r.code, x); return v === null ? '<td class="muted">—</td>' : `<td class="heat" style="--r:${v}">${v} %</td>`; }).join('')}<td class="muted">${fmtDate(r.date)}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small">Clique sur un élève pour voir ses réponses.</p>` : '<p class="muted">Aucun minitest remis pour l\'instant.</p>'}
    <div id="mtEleve"></div>
    ${Object.keys(themes).length ? `<div class="t-grid"><div><h3>Réussite par thème (groupe)</h3><ul class="hard">${Object.entries(themes).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).map(([k, t]) => { const r = pct(t.ok, t.n); return `<li><span>${e(etiquetteTheme(k))} <span class="muted small">(${t.n})</span></span><span class="mini-bar"><span style="width:${r}%"></span></span><b>${r} %</b></li>`; }).join('')}</ul></div>
      <div><h3>💡 Erreurs fréquentes</h3>${erreursHtml(erreursFrequentes(lignes))}</div></div>` : ''}
  </div>`;
  box.querySelector('#mtFermer').onclick = () => { T.mtOuvert = null; box.innerHTML = ''; };
  box.querySelector('#mtCsv').onclick = () => {
    const res = { 0: 'Échec', 1: 'Réussi' };
    telecharger(`minitest-${String(m.titre).replace(/[^\w-]+/g, '-').slice(0, 30)}-${jour()}.csv`, [
      ['Élève (code)', 'Bonnes réponses', 'Questions', 'Résultat (%)', ...m.modules.map((x) => `M${MODULE_BY_ID[x]?.num} (%)`), 'Remis le'],
      ...rem.map((r) => [r.code, r.ok, r.n, r.score, ...m.modules.map((x) => parModuleEleve(r.code, x) ?? ''), fmtDate(r.date)]),
      ...pasRemis.map((c) => [c, '', '', 'non remis']),
      [], ['Détail des réponses'], ['Élève (code)', 'Module', 'Thème', 'Question', 'Réponse de l\'élève', 'Réponse attendue', 'Résultat', 'Erreur diagnostiquée'],
      ...lignes.map((a) => [a.code, `M${MODULE_BY_ID[a.module]?.num || ''}`, themeLabel(a.module, a.theme), String(a.question).replace(/^'/, ''), String(a.reponse).replace(/^'/, ''), String(a.attendu).replace(/^'/, ''), res[a.resultat > 0 ? 1 : 0], a.erreur && ERREURS[a.erreur] ? ERREURS[a.erreur].nom : '']),
    ]);
  };
  box.querySelectorAll('tr[data-code]').forEach((tr) => { tr.onclick = () => {
    const l = lignes.filter((a) => a.code === tr.dataset.code);
    const zone = box.querySelector('#mtEleve');
    zone.innerHTML = `<h3>Réponses de ${e(ini(tr.dataset.code))}</h3><div class="tbl-wrap tall"><table class="tbl small"><thead><tr><th>#</th><th>Thème</th><th>Question</th><th>Réponse</th><th>Attendu</th><th></th></tr></thead><tbody>
      ${l.map((a, i) => `<tr><td>${i + 1}</td><td>${e(etiquetteTheme(`${a.module}/${a.theme}`))}</td><td>${e(a.question)}</td><td>${e(a.reponse)}</td><td>${e(a.attendu)}</td><td>${a.resultat > 0 ? '✓' : '✕'}</td></tr>`).join('')}
      </tbody></table></div>`;
    zone.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }; });
  if (defiler) box.scrollIntoView({ behavior: 'smooth' });
}

/* ---------- 🏫 Mes groupes ---------- */
function ongletGroupes() {
  const corps = document.getElementById('corps');
  const admin = T.session.role === 'admin';
  const hub = enHub();
  const actives = hub ? [] : T.ecoles.filter((x) => x.actif);
  const proprios = [{ identifiant: 'admin', nom: 'Administrateur' }, ...T.enseignants.filter((x) => x.actif)];
  corps.innerHTML = `
    <form class="card form-inline" id="fGroupe">
      <h2>Créer un groupe</h2>
      ${actives.length ? `
      <label>École<select name="ecole" required>${actives.map((x) => `<option value="${e(x.id)}">${e(x.nom)}</option>`).join('')}</select></label>
      <label>Numéro<input name="numero" inputmode="numeric" maxlength="4" placeholder="201" required></label>
      ${admin ? `<label>Enseignant<select name="proprietaire">${proprios.map((p) => `<option value="${e(p.identifiant)}">${e(p.nom)}</option>`).join('')}</select></label>` : ''}
      <button class="btn btn-primary">Créer</button>
      <p class="muted small">Les élèves choisissent l'école dans une liste, puis entrent ce numéro et leurs initiales. Dans une école, un numéro n'appartient qu'à un seul enseignant.</p>`
      : `<p class="mode-local">${hub ? '🔗 Les groupes, les écoles et les NIP se gèrent dans le hub. Ici : résultats et suivi.' : admin ? 'Crée d\'abord une école dans l\'onglet 🏛️ Écoles.' : 'Aucune école active : demande à l\'administrateur d\'en créer une.'}</p>`}
    </form>
    <div class="card"><h2>${admin ? 'Tous les groupes' : 'Mes groupes'}</h2>
      ${T.groupes.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Groupe</th><th>Enseignant</th><th>Tentatives</th><th>Actions</th></tr></thead><tbody>
      ${T.groupes.slice().sort((a, b) => a.groupe.localeCompare(b.groupe)).map((g) => `<tr>
        <td><b>${e(nomGroupe(g.groupe))}</b> <span class="muted small">${e(g.groupe)}</span></td>
        <td>${admin && !hub ? `<select data-reattribuer="${e(g.groupe)}">${proprios.map((p) => `<option value="${e(p.identifiant)}" ${p.identifiant === g.enseignant ? 'selected' : ''}>${e(p.nom)}</option>`).join('')}</select>` : e(g.nomEnseignant)}</td>
        <td>${g.resultats}</td>
        <td class="actions-cell"><button class="btn btn-sm btn-ghost danger" data-effacer="${e(g.groupe)}">Effacer les résultats</button>${hub ? '' : `<button class="btn btn-sm btn-ghost danger" data-supprimer="${e(g.groupe)}">Supprimer le groupe</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Aucun groupe pour l\'instant.</p>'}
      <p class="muted small">« Effacer les résultats » garde le groupe et les NIP des élèves. « Supprimer le groupe » retire aussi les comptes élèves. Pense à exporter le CSV avant (⚙️ Mon compte).</p>
    </div>
    ${admin && T.orphelins.length ? `<div class="card"><h2>Résultats orphelins</h2><p class="muted small">Tentatives dont le groupe n'existe plus : attribue-les à un enseignant pour les revoir, ou efface-les.</p>
      <table class="tbl"><tbody>${T.orphelins.map((o) => `<tr><td>${e(o.groupe)}</td><td>${o.resultats} tentatives</td><td><select data-reattribuer="${e(o.groupe)}"><option value="">Attribuer à…</option>${proprios.map((p) => `<option value="${e(p.identifiant)}">${e(p.nom)}</option>`).join('')}</select></td><td><button class="btn btn-sm btn-ghost danger" data-effacer="${e(o.groupe)}">Effacer</button></td></tr>`).join('')}</tbody></table></div>` : ''}`;
  const f = corps.querySelector('#fGroupe');
  if (f.querySelector('[name=numero]')) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    try { await apiT('createGroup', d); toast(`Groupe ${d.numero} créé.`, 'ok'); charger(); } catch (err) { toast(err.message, 'err'); }
  });
  corps.querySelectorAll('[data-reattribuer]').forEach((sel) => { sel.onchange = async () => { if (!sel.value) return; try { await apiT('reassignGroup', { groupe: sel.dataset.reattribuer, proprietaire: sel.value }); toast('Groupe réattribué.', 'ok'); charger(); } catch (err) { toast(err.message, 'err'); } }; });
  corps.querySelectorAll('[data-effacer]').forEach((b) => deuxClics(b, async () => { const r = await apiT('deleteGroup', { groupe: b.dataset.effacer, resultatsSeulement: true }); toast(`${r.supprimees} tentative(s) effacée(s).`, 'ok'); charger(); }));
  corps.querySelectorAll('[data-supprimer]').forEach((b) => deuxClics(b, async () => { await apiT('deleteGroup', { groupe: b.dataset.supprimer }); toast('Groupe supprimé.', 'ok'); charger(); }, 'Supprimer vraiment?'));
}

/* ---------- 🏛️ Écoles (administrateur) ---------- */
function ongletEcoles() {
  const corps = document.getElementById('corps');
  corps.innerHTML = `
    <form class="card form-inline" id="fEcole"><h2>Ajouter une école</h2>
      <label>Code court<input name="id" maxlength="6" placeholder="ESL" style="text-transform:uppercase" required></label>
      <label>Nom visible par les élèves<input name="nom" maxlength="80" placeholder="École secondaire du Lac" required></label>
      <button class="btn btn-primary">Ajouter</button>
      <p class="muted small">Le code (2 à 6 lettres ou chiffres) fait partie du code des élèves (ex. ESL-201-DL) : il ne change plus. Le nom peut être modifié.</p>
    </form>
    <div class="card"><h2>Écoles</h2>
      ${T.ecoles.length ? `<table class="tbl"><thead><tr><th>Code</th><th>Nom</th><th>Groupes</th><th>Active</th><th></th></tr></thead><tbody>
      ${T.ecoles.map((x) => `<tr><td><code class="code">${e(x.id)}</code></td>
        <td><input class="inline-input" data-renommer="${e(x.id)}" value="${e(x.nom)}" maxlength="80"></td><td>${x.groupes}</td>
        <td><label class="switch"><input type="checkbox" data-active="${e(x.id)}" ${x.actif ? 'checked' : ''}><span>${x.actif ? 'oui' : 'non'}</span></label></td>
        <td>${x.groupes ? '' : `<button class="btn btn-sm btn-ghost danger" data-suppr="${e(x.id)}">Supprimer</button>`}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Aucune école. Ajoute tes écoles avant de créer des groupes.</p>'}
    </div>`;
  corps.querySelector('#fEcole').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(ev.target));
    try { await apiT('saveSchool', { nouveau: true, id: d.id.toUpperCase(), nom: d.nom }); toast('École ajoutée.', 'ok'); charger(); } catch (err) { toast(err.message, 'err'); }
  });
  corps.querySelectorAll('[data-renommer]').forEach((inp) => { inp.onchange = async () => { try { await apiT('saveSchool', { id: inp.dataset.renommer, nom: inp.value }); toast('Nom modifié.', 'ok'); } catch (err) { toast(err.message, 'err'); } }; });
  corps.querySelectorAll('[data-active]').forEach((cb) => { cb.onchange = async () => { try { await apiT('saveSchool', { id: cb.dataset.active, actif: cb.checked }); charger(); } catch (err) { toast(err.message, 'err'); } }; });
  corps.querySelectorAll('[data-suppr]').forEach((b) => deuxClics(b, async () => { await apiT('deleteSchool', { id: b.dataset.suppr }); toast('École supprimée.', 'ok'); charger(); }));
}

/* ---------- 🧑‍🏫 Enseignants (administrateur) ---------- */
function ongletEnseignants() {
  const corps = document.getElementById('corps');
  const attente = T.enseignants.filter((x) => x.enAttente);
  const comptes = T.enseignants.filter((x) => !x.enAttente);
  corps.innerHTML = `
    ${attente.length ? `<div class="card demandes"><h2>📨 Demandes en attente (${attente.length})</h2>
      <table class="tbl"><thead><tr><th>Nom</th><th>Identifiant</th><th>École indiquée</th><th>Courriel</th><th>Demandé le</th><th></th></tr></thead><tbody>
      ${attente.map((x) => `<tr><td><b>${e(x.nom)}</b></td><td><code>${e(x.identifiant)}</code></td><td>${e(x.ecole)}</td><td>${e(x.courriel) || '<span class="muted">—</span>'}</td><td class="muted">${fmtDate(x.creeLe)}</td>
        <td class="actions-cell"><button class="btn btn-sm btn-primary" data-approuver="${e(x.identifiant)}">✓ Approuver</button><button class="btn btn-sm btn-ghost danger" data-refuser="${e(x.identifiant)}">Refuser</button></td></tr>`).join('')}
      </tbody></table><p class="muted small">Approuver active le compte${attente.some((x) => x.courriel) ? ' et envoie un courriel à l\'enseignant s\'il en a donné un' : ''}. Refuser supprime la demande.</p></div>` : ''}
    <form class="card form-inline" id="fEns"><h2>Ajouter un enseignant</h2>
      <label>Nom<input name="nom" maxlength="60" placeholder="Mme Roy" required></label>
      <label>Identifiant<input name="identifiant" maxlength="20" placeholder="mroy" autocapitalize="off" required></label>
      <label>NIP de départ<input name="pin" inputmode="numeric" maxlength="8" placeholder="4 à 8 chiffres" required></label>
      <button class="btn btn-primary">Ajouter</button>
      <p class="muted small">Transmets l'identifiant et le NIP à l'enseignant : il pourra changer son NIP dans ⚙️ Mon compte. Chaque enseignant ne voit que ses groupes.</p>
    </form>
    <div class="card"><h2>Comptes enseignants</h2>
      ${comptes.length ? `<table class="tbl"><thead><tr><th>Nom</th><th>Identifiant</th><th>Groupes</th><th>Actif</th><th>Nouveau NIP</th><th></th></tr></thead><tbody>
      ${comptes.map((x) => `<tr><td>${e(x.nom)}</td><td><code>${e(x.identifiant)}</code></td><td>${(x.groupes || []).map((g) => e(nomGroupe(g))).join(', ') || '—'}</td>
        <td><label class="switch"><input type="checkbox" data-actif="${e(x.identifiant)}" ${x.actif ? 'checked' : ''}><span>${x.actif ? 'oui' : 'non'}</span></label></td>
        <td><form class="mini-form" data-nip="${e(x.identifiant)}"><input name="pin" inputmode="numeric" maxlength="8" placeholder="NIP"><button class="btn btn-sm btn-ghost">OK</button></form></td>
        <td>${(x.groupes || []).length ? '' : `<button class="btn btn-sm btn-ghost danger" data-suppr="${e(x.identifiant)}">Supprimer</button>`}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Aucun compte enseignant pour l\'instant.</p>'}
    </div>`;
  corps.querySelector('#fEns').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(ev.target));
    try { await apiT('saveTeacher', { nouveau: true, ...d, identifiant: d.identifiant.toLowerCase() }); toast('Compte créé.', 'ok'); charger(); } catch (err) { toast(err.message, 'err'); }
  });
  corps.querySelectorAll('[data-actif]').forEach((cb) => { cb.onchange = async () => { try { await apiT('saveTeacher', { identifiant: cb.dataset.actif, actif: cb.checked }); charger(); } catch (err) { toast(err.message, 'err'); } }; });
  corps.querySelectorAll('form[data-nip]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await apiT('saveTeacher', { identifiant: f.dataset.nip, pin: f.pin.value.trim() }); toast('Nouveau NIP enregistré.', 'ok'); f.reset(); } catch (err) { toast(err.message, 'err'); }
  }));
  corps.querySelectorAll('[data-suppr]').forEach((b) => deuxClics(b, async () => { await apiT('deleteTeacher', { identifiant: b.dataset.suppr }); toast('Compte supprimé.', 'ok'); charger(); }));
  corps.querySelectorAll('[data-approuver]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await apiT('saveTeacher', { identifiant: b.dataset.approuver, actif: true }); toast('Compte approuvé : l\'enseignant peut maintenant se connecter.', 'ok', 4000); charger(); } catch (err) { toast(err.message, 'err'); b.disabled = false; } }; });
  corps.querySelectorAll('[data-refuser]').forEach((b) => deuxClics(b, async () => { await apiT('deleteTeacher', { identifiant: b.dataset.refuser }); toast('Demande refusée.', 'ok'); charger(); }, 'Refuser vraiment?'));
}

/* ---------- ⚙️ Mon compte ---------- */
function ongletCompte() {
  const corps = document.getElementById('corps');
  const lignes = filtrer();
  corps.innerHTML = `
    <div class="card"><h2>Exporter les résultats (CSV, compatible Excel)</h2>
      <p class="muted small">L'export suit les filtres de l'onglet 👥 Élèves (actuellement : ${lignes.length} tentative${lignes.length > 1 ? 's' : ''}).</p>
      <div class="actions" style="justify-content:flex-start"><button class="btn btn-primary" id="csvDetail">⬇ CSV détaillé (une ligne par question)</button><button class="btn btn-ghost" id="csvSommaire">⬇ CSV sommaire (une ligne par élève)</button></div>
    </div>
    ${S.LOCAL || enHub() ? (enHub() ? '<p class="mode-local">🔗 Ton NIP se change dans le hub.</p>' : '') : `<form class="card form-inline" id="fMonNip"><h2>Changer mon NIP</h2>
      <label>Nouveau NIP ${T.session.role === 'admin' ? '(10 à 12 chiffres)' : '(4 à 8 chiffres)'}<input name="n1" type="password" inputmode="numeric" maxlength="${T.session.role === 'admin' ? 12 : 8}" required></label>
      <label>Confirme<input name="n2" type="password" inputmode="numeric" maxlength="${T.session.role === 'admin' ? 12 : 8}" required></label>
      <button class="btn btn-primary">Enregistrer</button></form>`}`;
  corps.querySelector('#csvDetail').onclick = () => exporterDetail(lignes);
  corps.querySelector('#csvSommaire').onclick = () => exporterSommaire(agreger(lignes));
  const f = corps.querySelector('#fMonNip');
  if (f) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (f.n1.value !== f.n2.value) { toast('Les deux NIP ne sont pas identiques.', 'err'); return; }
    try { await apiT('changePin', { nouveau: f.n1.value }); toast('NIP modifié.', 'ok'); f.reset(); } catch (err) { toast(err.message, 'err'); }
  });
}

/* ---------- CSV : point-virgule + BOM pour Excel en français ---------- */
// Une cellule texte qui commence par = + - @ (ou tabulation) serait exécutée comme une FORMULE par Excel :
// on la préfixe d'une apostrophe (recommandation OWASP « CSV injection »). Les nombres restent des nombres.
const cell = (v) => {
  let s = String(v ?? '');
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\n\r\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function telecharger(nom, rangees) {
  const blob = new Blob(['﻿' + rangees.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: nom });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const jour = () => new Date().toISOString().slice(0, 10);
function exporterDetail(lignes) {
  const res = { 0: 'Échec', 1: 'Réussi (1er essai)', 2: 'Réussi (2e essai)' };
  telecharger(`algebre-detaille-${jour()}.csv`, [
    ['Date', 'Groupe', 'Élève (code)', 'Module', 'Thème', 'Niveau', 'Question', 'Réponse de l\'élève', 'Réponse attendue', 'Résultat', 'Essais', 'Temps (s)', 'Mode', 'Erreur diagnostiquée'],
    ...lignes.map((a) => [fmtDate(a.date), nomGroupe(a.groupe), a.code, `M${MODULE_BY_ID[a.module]?.num || ''} ${MODULE_BY_ID[a.module]?.titre || a.module}`, themeLabel(a.module, a.theme), a.niveau,
      String(a.question).replace(/^'/, ''), String(a.reponse).replace(/^'/, ''), String(a.attendu).replace(/^'/, ''), res[a.resultat] ?? a.resultat, a.essais, a.temps, a.mode, a.erreur && ERREURS[a.erreur] ? ERREURS[a.erreur].nom : ''])]);
}
function exporterSommaire(rangs) {
  telecharger(`algebre-sommaire-${jour()}.csv`, [
    ['Groupe', 'Élève (code)', 'Exercices', 'Réussite (%)', '1er coup (%)', 'Temps moyen (s)', 'Thèmes en difficulté', 'Dernière activité', ...MODULES.map((m) => `M${m.num} réussite (%)`)],
    ...rangs.map((r) => [nomGroupe(r.groupe), r.code, r.n, pct(r.ok, r.n), pct(r.first, r.n), Math.round(r.temps / r.n), r.faibles.map(etiquetteTheme).join(', '), fmtDate(r.last),
      ...MODULES.map((m) => { const ts = Object.entries(r.themes).filter(([k]) => k.startsWith(m.id + '/')); const n = ts.reduce((s, [, t]) => s + t.n, 0); return n ? pct(ts.reduce((s, [, t]) => s + t.ok, 0), n) : ''; })])]);
}

/* ---------- Démarrage ---------- */
if (T.session && (T.token || S.LOCAL)) charger(); else vueConnexion();
