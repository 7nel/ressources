import { S, nav, eleve, cours, refDate, moi, isCoord, mesCours, coursActifs, voleeAt, inscriptionsEnCours, nomEleve, labels } from '../state.js';
import { h, card, btn, field, select, input, textarea, seg, levelPicker, levelLegend, phaseBadge, notice, toast, checkbox, empty, redraw, ctPair, reperesSuivi, choixAbsence, badge } from '../ui.js';
import { prochainCours, phaseOf, semaineCle, sortBy, fmtDate, daysBetween, parseNote, fmtNote, evalMode, FORMATIF, DEF_C, DEF_T, heuresJour, libelleAbsence, fmtHeures, estMercredi } from '../domain.js';

const state = { coursId: null, date: null, forDate: null, portee: 'Séance', mode: 'cot' };

export function render(params) {
  const mine = mesCours();
  if (params.cours) state.coursId = Number(params.cours);
  if (!state.coursId) state.coursId = mine.find(c => !c.EstCoaching)?.ID || mine[0]?.ID || null;
  if (params.mode) state.mode = params.mode === 'eval' ? 'eval' : 'cot';
  const ref = refDate();
  if (state.forDate !== ref) { state.date = ref; state.forDate = ref; }

  // Ouverture depuis « À faire » : contrôle d'un devoir à rendre ou saisie d'une évaluation prévue.
  const travail = params.travail ? S.store.get('RS_Travaux', params.travail) : null;
  if (travail) {
    state.coursId = travail.CoursID;
    state.mode = travail.Type === 'Évaluation' ? 'eval' : 'cot';
    if (travail.Type === 'Évaluation') { state.date = travail.Echeance; state.forDate = ref; }
  }
  const travailOuvert = () => { const t = travail && S.store.get('RS_Travaux', travail.ID); return t?.Statut === 'Prévu' ? t : null; };
  const changeStatut = async statut => { if (travailOuvert()) await S.store.update('RS_Travaux', travail.ID, { Statut: statut }); };

  const root = h('div', { class: 'page' });
  let rows = {}; // eleveId → saisie en cours
  let evalEdit = null; // résultat d'évaluation déjà enregistré, rouvert pour correction
  let suite = null; // devoir et évaluation fixés pour la suite, propres au cours et à la date affichés
  const common = { sujet: travail?.Type === 'Évaluation' ? travail.Title : '', coef: '1' };

  function draw() {
    const L = labels();
    const c = cours(state.coursId);
    const v = voleeAt(state.date);
    const phase = v ? phaseOf(state.date, v) : null;
    const inscs = v ? sortBy(inscriptionsEnCours(v.ID).map(i => ({ i, e: eleve(i.EleveID) })), 'e.Nom') : [];
    inscs.sort((a, b) => a.e.Nom.localeCompare(b.e.Nom, 'fr'));
    const coursOpts = [...mine, ...coursActifs().filter(x => !mine.includes(x))];

    const controls = card(null, { cls: 'grp-controls' }, h('div', { class: 'form' },
      h('div', { class: 'row' },
        field('Cours', select([{ value: '', label: 'Choisir…' }, ...coursOpts.map(x => ({ value: x.ID, label: x.Title + (mine.includes(x) ? ' (mon cours)' : '') }))], state.coursId || '', {
          onChange: e => { state.coursId = e.target.value ? Number(e.target.value) : null; rows = {}; draw(); },
        })),
        field('Date', input('date', state.date, { onChange: e => { if (e.target.value) { state.date = e.target.value; rows = {}; draw(); } } })),
        state.mode === 'cot' && field('Portée', seg(['Séance', 'Semaine'], state.portee, val => { state.portee = val; draw(); }, 'Portée'))),
      h('div', { class: 'btn-row' },
        seg([{ value: 'cot', label: 'Cotations C/T' }, { value: 'eval', label: 'Évaluation' }], state.mode, val => { state.mode = val; rows = {}; draw(); }, 'Mode'),
        h('span', { class: 'muted small' }, 'Phase :'), phaseBadge(phase), v && h('span', { class: 'muted small' }, v.Title))));

    let body;
    if (!c) body = card(null, {}, empty('Choisissez un cours.'));
    else if (!v) body = card(null, {}, notice('Aucune volée à cette date (vacances ou pause). Changez la date.', 'info'));
    else if (!inscs.length) body = card(null, {}, empty('Aucun élève en cours dans cette volée.'));
    else if (c.EstCoaching && state.mode === 'eval') body = card(null, {}, notice('Le coaching n\'a pas de note.', 'info'));
    else if (c.EstCoaching && state.mode === 'cot') {
      body = card('Coaching : saisie individuelle', { hint: 'Le coaching n\'a ni cotation C/T ni note : seulement un suivi écrit (travaillé, progrès). Il se saisit élève par élève.' },
        h('div', { class: 'btn-row' }, inscs.map(({ e }) => btn(nomEleve(e), () => nav('saisie', { eleve: e.ID, cours: c.ID }), 'secondary'))));
    } else if (state.mode === 'cot') body = cotations(c, v, phase, inscs, L);
    else body = evaluations(c, v, phase, inscs);

    const t0 = travailOuvert();
    const barreTravail = t0 && card(null, {},
      notice(t0.Type === 'Devoir'
        ? `Contrôle du devoir « ${t0.Title} » : cochez « devoir non fait » pour les élèves qui ne l'ont pas rendu.`
        : `Évaluation prévue le ${fmtDate(t0.Echeance, { day: true })} : « ${t0.Title} ». Saisissez les résultats ci-dessous.`, 'info'),
      h('div', { class: 'btn-row', style: { marginTop: '10px' } },
        t0.Type === 'Devoir' && btn('Tout le monde a rendu', async () => { await changeStatut('Contrôlé'); toast('Devoir contrôlé'); nav('accueil'); }, 'secondary'),
        btn('Annuler ce travail', async () => { await changeStatut('Annulé'); toast('Travail annulé'); nav('accueil'); }, 'ghost')));

    redraw(root,
      h('div', { class: 'page-head' },
        h('div', null, h('h1', null, 'Saisie de groupe'), h('div', { class: 'sub' }, `${fmtDate(state.date, { day: true })} · tous les élèves en cours de la volée`)),
        h('div', { class: 'btn-row' },
          btn('+ Devoir ou évaluation à venir', () => nav('travail', { cours: state.coursId }), 'secondary'),
          btn('Saisie individuelle', () => nav('saisie', { cours: state.coursId }), 'secondary'))),
      barreTravail, controls, body);
  }

  function cotations(c, v, phase, inscs, L) {
    const cle = `${c.ID}|${state.date}`;
    if (suite?.cle !== cle) {
      const prochain = prochainCours(c.Title, state.date, d => !!voleeAt(d));
      suite = { cle, devoir: '', dateDevoir: prochain, evaluation: '', dateEval: prochain };
    }
    // libellé du devoir non fait : celui annoncé pour ce jour s'il existe, sinon la date suffit
    const devoirDuCours = () => (travail?.Type === 'Devoir' && travail.CoursID === c.ID ? travail : null)
      || S.store.where('RS_Travaux', t => t.CoursID === c.ID && t.Type === 'Devoir' && t.Statut !== 'Annulé' && t.Echeance === state.date)[0];
    const suivisDuJour = S.store.where('RS_Suivis', s => s.CoursID === c.ID && s.DateSuivi === state.date);
    const deja = new Set(suivisDuJour.map(s => s.EleveID));
    // même règle que la saisie individuelle : l'auteur corrige pendant 7 jours, la coordination toujours
    const parAuteur = x => isCoord() || (moi()?.ID === x.EnseignantID && daysBetween(String(x.Created).slice(0, 10), refDate()) <= 7);
    const modifiable = sv => typeof sv?.Comportement === 'number' && parAuteur(sv);
    // absences du jour : celle saisie dans ce cours se modifie ici ; une journée saisie ailleurs couvre aussi ce cours
    const absencesDuJour = S.store.where('RS_Absences', a => a.DateAbsence === state.date);
    const absenceIci = el => absencesDuJour.find(a => a.EleveID === el.ID && a.CoursID === c.ID);
    const absencesAilleurs = el => absencesDuJour.filter(a => a.EleveID === el.ID && a.CoursID !== c.ID);
    const devoirDuJour = el => S.store.where('RS_Devoirs', d => d.EleveID === el.ID && d.CoursID === c.ID && d.DateConstat === state.date)[0];
    const errBox = h('div', { 'aria-live': 'assertive' }); // annoncé aux lecteurs d'écran, avertissements compris
    const rowEls = new Map(); // élève → ligne affichée, pour marquer celle qui bloque l'enregistrement
    const list = h('div', null, inscs.map(({ i, e }) => {
      const sv = suivisDuJour.find(x => x.EleveID === e.ID);
      const abs = absenceIci(e);
      const ailleurs = absencesAilleurs(e);
      const journeeAilleurs = !abs && !sv && ailleurs.find(a => a.Duree === 'Journée');
      const done = (deja.has(e.ID) || !!abs || !!journeeAilleurs) && !rows[e.ID]?.edit && !rows[e.ID]?.absEdit;
      const r = rows[e.ID] ||= { c: null, t: null, dv: false, rt: false, mat: false, obs: '', obsOuvert: false, abs: false, duree: null, moment: null };
      // ligne déjà saisie : on rappelle les niveaux enregistrés (C puis T) et les cases cochées au lieu d'une ligne vide
      const absRecap = a => h('span', { class: 'pk' }, badge(`absent · ${libelleAbsence(a)}`, 'warn'),
        h('span', { class: 'muted small' }, a.CoursID === c.ID ? fmtHeures(heuresJour([a])) : `saisi en ${cours(a.CoursID)?.Title || '—'}`));
      const recap = () => abs ? absRecap(abs) : journeeAilleurs ? absRecap(journeeAilleurs)
        : typeof sv?.Comportement === 'number' ? h('span', { class: 'pk' }, ctPair(sv.Comportement, sv.Travail, L), reperesSuivi(sv)) : h('span');
      // « Modifier » rouvre la ligne avec les valeurs enregistrées ; retirer les deux pastilles marque l'élève absent (saisie supprimée)
      const rouvrir = () => {
        if (abs) rows[e.ID] = { absEdit: abs.ID, abs: true, duree: abs.Duree, moment: abs.Moment || null, c: null, t: null, dv: false, rt: false, mat: false, obs: '', obsOuvert: false };
        else {
          const dvEx = devoirDuJour(e);
          rows[e.ID] = { edit: sv.ID, c: sv.Comportement, t: sv.Travail, rt: !!sv.Retard, mat: !!sv.MaterielManquant, dv: !!dvEx, dvDeja: !!dvEx, dvId: dvEx?.ID, obs: sv.Observation || '', obsOuvert: !!sv.Observation, abs: false, duree: null, moment: null };
        }
        draw();
        root.querySelector(`[data-eleve="${e.ID}"] input[type=checkbox], [data-eleve="${e.ID}"] .picker button`)?.focus();
      };
      const peutModifier = abs ? parAuteur(abs) : modifiable(sv);
      const annuler = () => { delete rows[e.ID]; draw(); };
      // commentaire : lien sous le nom ; le champ s'ouvre au clic, sur toute la largeur de la ligne
      const obsZone = h('div', { class: 'grp-obs' });
      const obsBtn = h('span');
      const drawObs = () => {
        obsZone.replaceChildren(...(r.obsOuvert ? [textarea(r.obs, { rows: 2, 'aria-label': `Commentaire ${e.Prenom}`, onInput: ev => { r.obs = ev.target.value; } })] : []));
        obsBtn.replaceChildren(...(r.obsOuvert ? [] : [btn('+ commentaire', () => { r.obsOuvert = true; drawObs(); obsZone.querySelector('textarea')?.focus(); }, 'ghost small grp-obs-btn', { 'aria-label': `Ajouter un commentaire pour ${e.Prenom}` })]));
      };
      if (!done && !r.abs) drawObs();
      const enModif = r.edit || r.absEdit;
      // une absence saisie dans un autre cours ce jour-là (heure, demi-journée) : rappel, la cotation reste possible
      const rappelAilleurs = !done && ailleurs.length > 0 && h('small', { class: 'abs-ailleurs' },
        `absent ${ailleurs.map(a => `${libelleAbsence(a)} (${cours(a.CoursID)?.Title || '—'})`).join(', ')}`);
      const caseAbsent = !done && checkbox('absent', r.abs, val => { r.abs = val; draw(); root.querySelector(`[data-eleve="${e.ID}"] .abs-choix button`)?.focus(); }, { 'aria-label': `${e.Prenom} absent` });
      const ligne = h('div', { class: `grp-row ${done ? 'done' : ''} ${enModif ? 'editing' : ''} ${r.abs ? 'absent' : ''}`, 'data-eleve': e.ID },
        h('div', { class: 'who' }, nomEleve(e),
          h('small', null, done ? '✓ déjà saisi' : enModif ? 'modification en cours' : `${i.Degre} · ${i.ClasseOrigine}`),
          rappelAilleurs,
          done && !journeeAilleurs && peutModifier && btn('Modifier', rouvrir, 'ghost small grp-obs-btn', { 'aria-label': `Modifier la saisie de ${e.Prenom}` }),
          caseAbsent,
          !done && !r.abs && obsBtn,
          enModif && btn('Annuler', annuler, 'ghost small grp-obs-btn', { 'aria-label': `Annuler la modification de ${e.Prenom}` })),
        done ? recap() : r.abs ? h('div', { class: 'grp-abs' }, choixAbsence(r, state.date, draw, e.Prenom)) : h('div', { class: 'grp-col' },
          h('div', { class: 'pk' }, h('span', { class: 'lab', title: `Comportement : ${DEF_C}` }, 'C'), levelPicker(r.c, val => { r.c = val; }, { labels: L, compact: true, name: `Comportement ${e.Prenom}` })),
          h('div', { class: 'grp-checks' }, checkbox('en retard', r.rt, val => { r.rt = val; }))),
        done || r.abs ? h('span') : h('div', { class: 'grp-col grp-col-t' },
          h('div', { class: 'pk' }, h('span', { class: 'lab', title: `Travail : ${DEF_T}` }, 'T'), levelPicker(r.t, val => { r.t = val; }, { labels: L, compact: true, name: `Travail ${e.Prenom}` })),
          h('div', { class: 'grp-checks' },
            checkbox('matériel manquant', r.mat, val => { r.mat = val; }),
            checkbox('devoir non fait', r.dv, val => { r.dv = val; }))),
        done || r.abs ? h('span') : obsZone);
      rowEls.set(e.ID, ligne);
      return ligne;
    }));
    async function save() {
      rowEls.forEach(l => { l.classList.remove('err'); l.querySelector('.err-msg')?.remove(); });
      // aucune pastille ni case « absent » : la ligne n'est pas enregistrée, même avec une case cochée ou un commentaire
      const libre = e => !deja.has(e.ID) && !absenceIci(e);
      const todo = inscs.filter(({ e }) => { const r = rows[e.ID]; return r && (r.edit || r.absEdit || (libre(e) && (r.abs || r.c || r.t))); });
      const sansRien = inscs.filter(({ e }) => { const r = rows[e.ID]; return r && !r.edit && !r.absEdit && libre(e) && !r.abs && !r.c && !r.t && (r.dv || r.rt || r.mat || r.obs.trim()); });
      const retire = r => !r.abs && !r.c && !r.t; // ligne rouverte, vidée : la saisie est supprimée
      const incomplete = todo.filter(({ e }) => { const r = rows[e.ID]; return !r.abs && !retire(r) && (!r.c || !r.t); });
      const sansDuree = todo.filter(({ e }) => { const r = rows[e.ID]; return r.abs && (!r.duree || (r.duree !== 'Journée' && !r.moment)); });
      const fixes = [['Devoir', suite.devoir.trim(), suite.dateDevoir], ['Évaluation', suite.evaluation.trim(), suite.dateEval]].filter(([, titre]) => titre);
      const malDate = fixes.find(([, , d]) => !d || d <= state.date);
      if (malDate) { errBox.replaceChildren(notice(`${malDate[0] === 'Devoir' ? 'Devoir' : 'Évaluation'} à venir : choisissez une date après le ${fmtDate(state.date)}.`, 'danger')); return; }
      if (!todo.length && !fixes.length) { errBox.replaceChildren(notice('Rien à enregistrer : touchez les pastilles d\'au moins un élève, ou cochez « absent », ou fixez un devoir ou une évaluation.', 'warn')); return; }
      if (sansDuree.length) {
        for (const { e } of sansDuree) {
          const l = rowEls.get(e.ID);
          l.classList.add('err');
          l.appendChild(h('div', { class: 'err-msg' }, rows[e.ID].duree ? 'Choisissez matin ou après-midi.' : 'Choisissez heure, demi-journée ou journée.'));
        }
        errBox.replaceChildren(notice(`Durée de l'absence à préciser pour : ${sansDuree.map(x => x.e.Prenom).join(', ')}.`, 'danger'));
        rowEls.get(sansDuree[0].e.ID).scrollIntoView({ block: 'center' });
        return;
      }
      if (incomplete.length) {
        for (const { e } of incomplete) {
          const l = rowEls.get(e.ID), r = rows[e.ID];
          l.classList.add('err');
          l.appendChild(h('div', { class: 'err-msg' }, `${!r.c ? 'C manque' : 'T manque'} : touchez une pastille.`));
        }
        errBox.replaceChildren(notice(`Une seule pastille sur deux pour : ${incomplete.map(x => x.e.Prenom).join(', ')}. Cotez C et T, ou cochez « absent ».`, 'danger'));
        const premiere = rowEls.get(incomplete[0].e.ID);
        premiere.scrollIntoView({ block: 'center' });
        const pickers = premiere.querySelectorAll('.picker'); // premier choix manquant : C, sinon T
        pickers[rows[incomplete[0].e.ID].c ? 1 : 0]?.querySelector('button')?.focus({ preventScroll: true });
        return;
      }
      const nouveauDevoir = ({ e }) => rows[e.ID].dv && !rows[e.ID].dvDeja;
      const ensId = moi()?.ID ?? c.EnseignantID;
      const sk = semaineCle(state.date);
      const retires = []; // [liste, copie] : de quoi rétablir avec « Annuler »
      const retirer = async (list, id) => { const x = S.store.get(list, id); if (!x) return; retires.push([list, x]); await S.store.remove(list, id); };
      for (const { i, e } of todo) {
        const r = rows[e.ID];
        const title = `${e.Prenom} ${e.Nom} · ${c.Title} · ${state.date}`;
        if (r.abs) {
          // absent : la cotation éventuelle du jour est remplacée par l'absence
          if (r.edit) await retirer('RS_Suivis', r.edit);
          if (r.dvId) await retirer('RS_Devoirs', r.dvId);
          const champs = { Duree: r.duree, Moment: r.duree === 'Journée' ? '' : (estMercredi(state.date) ? 'Matin' : r.moment) };
          if (r.absEdit) await S.store.update('RS_Absences', r.absEdit, champs);
          else await S.store.add('RS_Absences', { Title: title, EleveID: e.ID, InscriptionID: i.ID, CoursID: c.ID, EnseignantID: ensId, DateAbsence: state.date, SemaineCle: sk, Phase: phase, ...champs });
          continue;
        }
        if (r.absEdit) await retirer('RS_Absences', r.absEdit); // case « absent » décochée : l'absence est retirée
        if (retire(r)) {
          if (r.edit) await retirer('RS_Suivis', r.edit);
          if (r.dvId) await retirer('RS_Devoirs', r.dvId);
          continue;
        }
        if (r.dvDeja && !r.dv) await retirer('RS_Devoirs', r.dvId);
        if (r.edit) await S.store.update('RS_Suivis', r.edit, { Comportement: r.c, Travail: r.t, Retard: r.rt, MaterielManquant: r.mat, Observation: r.obs.trim() });
        else await S.store.add('RS_Suivis', {
          Title: title, EleveID: e.ID, InscriptionID: i.ID, CoursID: c.ID, EnseignantID: ensId,
          DateSuivi: state.date, SemaineCle: sk, Portee: state.portee, Phase: phase,
          Comportement: r.c, Travail: r.t, Retard: r.rt, MaterielManquant: r.mat, Observation: r.obs.trim(), CoachTravaille: '', CoachProgres: '',
        });
        if (r.dv && !r.dvDeja) {
          await S.store.add('RS_Devoirs', {
            Title: title, EleveID: e.ID, InscriptionID: i.ID, CoursID: c.ID, EnseignantID: ensId,
            DateConstat: state.date, SemaineCle: sk, Phase: phase, SansConsequence: phase === 'Décompression',
            Description: devoirDuCours()?.Title || `Devoir du ${fmtDate(state.date)}`, Statut: 'Ouvert', DateResolution: null,
          });
        }
      }
      for (const [Type, Title, Echeance] of fixes) {
        await S.store.add('RS_Travaux', { Title, Type, CoursID: c.ID, EnseignantID: ensId, Echeance, SemaineCle: semaineCle(Echeance), Statut: 'Prévu' });
      }
      if (travail?.Type === 'Devoir' && todo.some(nouveauDevoir)) await changeStatut('Contrôlé');
      const nAbs = todo.filter(({ e }) => rows[e.ID].abs).length;
      const nRet = todo.filter(({ e }) => !rows[e.ID].abs && retire(rows[e.ID])).length;
      const nMod = todo.filter(({ e }) => !rows[e.ID].abs && !retire(rows[e.ID]) && rows[e.ID].edit).length;
      const nNew = todo.length - nAbs - nRet - nMod;
      const nVides = sansRien.length;
      const annuler = retires.length ? { label: 'Annuler', onClick: async () => {
        for (const [list, x] of retires) { const { ID, UID, Created, Modified, ...champs } = x; await S.store.add(list, champs); }
        toast('Suppression annulée'); draw();
      } } : undefined;
      toast([nNew && `${nNew} suivi${nNew > 1 ? 's' : ''} enregistré${nNew > 1 ? 's' : ''}`, nMod && `${nMod} modifié${nMod > 1 ? 's' : ''}`,
        nAbs && `${nAbs} absence${nAbs > 1 ? 's' : ''} enregistrée${nAbs > 1 ? 's' : ''}`,
        nRet && `${nRet} saisie${nRet > 1 ? 's' : ''} supprimée${nRet > 1 ? 's' : ''}`,
        ...fixes.map(([type, , d]) => `${type === 'Devoir' ? 'devoir fixé' : 'évaluation fixée'} au ${fmtDate(d)}`),
        nVides && `${nVides} sans pastille ni absence : non enregistré${nVides > 1 ? 's' : ''}`].filter(Boolean).join(' · '), 'ok', annuler);
      rows = {};
      suite = null;
      draw();
    }
    const dejaFixes = sortBy(S.store.where('RS_Travaux', t => t.CoursID === c.ID && t.Statut === 'Prévu' && t.Echeance > state.date), 'Echeance');
    return card(`Cotations · ${c.Title}`, { hint: 'Touchez une pastille pour coter, touchez-la à nouveau pour annuler. Élève absent : cochez « absent », puis heure, demi-journée ou journée. Un élève sans pastille ni absence n\'est pas enregistré. Pour corriger : « Modifier ».' },
      levelLegend(L),
      list,
      h('div', { class: 'form', style: { marginTop: '12px' } },
        h('h3', null, 'Pour la suite'),
        dejaFixes.length > 0 && h('p', { class: 'small muted' }, `Déjà fixé : ${dejaFixes.map(t => `${t.Type === 'Devoir' ? 'devoir' : 'évaluation'} « ${t.Title} » le ${fmtDate(t.Echeance)}`).join(' · ')}.`),
        h('div', { class: 'row' },
          field('Devoir pour le prochain cours', input('text', suite.devoir, { placeholder: 'ex. Exercices p. 34', onInput: ev => { suite.devoir = ev.target.value; } })),
          field('Pour le', input('date', suite.dateDevoir, { 'aria-label': 'Date du devoir', onChange: ev => { suite.dateDevoir = ev.target.value; } }))),
        h('div', { class: 'row' },
          field('Évaluation fixée', input('text', suite.evaluation, { placeholder: 'ex. Fractions', onInput: ev => { suite.evaluation = ev.target.value; } })),
          field('Le', input('date', suite.dateEval, { 'aria-label': 'Date de l\'évaluation', onChange: ev => { suite.dateEval = ev.target.value; } }))),
        h('p', { class: 'hint' }, `Facultatif. La date proposée est celle du prochain cours selon la grille horaire ; changez-la si besoin. ${phase === 'Décompression' ? 'Décompression : devoirs non faits enregistrés sans conséquence.' : 'Les devoirs non faits comptent pour la retenue du vendredi.'}`),
        errBox),
      // hors du formulaire : le bouton colle au bas de l'écran tant que la carte (liste comprise) est visible
      h('div', { class: 'btn-row sticky-save' }, btn('Enregistrer', save)));
  }

  function evaluations(c, v, phase, inscs) {
    const mode = evalMode(phase);
    const errBox = h('div');
    const list = h('div', null, inscs.map(({ e }) => {
      const r = rows[e.ID] ||= { note: '', etayage: '', formatif: '' };
      if (mode === 'formatif') {
        return h('div', { class: 'grp-row', style: { gridTemplateColumns: 'minmax(140px,1fr) auto' } },
          h('div', { class: 'who' }, nomEleve(e)),
          seg([{ value: '', label: 'absent' }, ...FORMATIF], r.formatif, val => { r.formatif = val; draw(); }, `Résultat ${e.Prenom}`));
      }
      return h('div', { class: 'grp-eval' },
        h('div', { class: 'who' }, nomEleve(e)),
        input('text', r.note, { inputmode: 'decimal', placeholder: 'note', 'aria-label': `Note ${e.Prenom}`, onInput: ev => { r.note = ev.target.value; } }),
        mode === 'etayee' ? h('div', { class: 'et' }, input('text', r.etayage, { placeholder: 'Étayage (aide apportée)', 'aria-label': `Étayage ${e.Prenom}`, onInput: ev => { r.etayage = ev.target.value; } })) : h('span'));
    }));
    async function save() {
      const errs = [];
      if (!common.sujet.trim()) errs.push('Indiquez le sujet de l\'évaluation.');
      const coef = Number(String(common.coef).replace(',', '.'));
      if (!(coef > 0 && coef <= 10)) errs.push('Coefficient invalide.');
      const todo = [];
      for (const { i, e } of inscs) {
        const r = rows[e.ID];
        if (mode === 'formatif') { if (r.formatif) todo.push({ i, e, rec: { ResultatFormatif: r.formatif, Note: null } }); continue; }
        if (!r.note.trim()) continue;
        const n = parseNote(r.note);
        if (Number.isNaN(n)) { errs.push(`Note invalide pour ${e.Prenom} (entre 1 et 6, au dixième).`); continue; }
        todo.push({ i, e, rec: { Note: n, ResultatFormatif: '', Etayage: mode === 'etayee' ? r.etayage.trim() : '' } });
      }
      if (!todo.length && !errs.length) errs.push('Aucun résultat saisi.');
      if (errs.length) { errBox.replaceChildren(notice(errs.join(' '), 'danger')); return; }
      const ensId = moi()?.ID ?? c.EnseignantID;
      for (const { i, e, rec } of todo) {
        await S.store.add('RS_Evaluations', {
          Title: `${e.Prenom} ${e.Nom} · ${c.Title} · ${common.sujet.trim()}`, EleveID: e.ID, InscriptionID: i.ID, CoursID: c.ID,
          EnseignantID: ensId, DateEval: state.date, Phase: phase, Sujet: common.sujet.trim(), Coefficient: coef, Etayage: '', ...rec,
        });
      }
      if (travail?.Type === 'Évaluation') await changeStatut('Contrôlé');
      toast(`${todo.length} résultat${todo.length > 1 ? 's' : ''} enregistré${todo.length > 1 ? 's' : ''}`);
      rows = {}; common.sujet = '';
      draw();
    }
    // résultats déjà enregistrés ce jour dans ce cours, par sujet ; même règle que l'écran Évaluation : l'auteur ou la coordination corrige
    const existantes = sortBy(S.store.where('RS_Evaluations', x => x.CoursID === c.ID && x.DateEval === state.date), 'Sujet');
    const modifiable = x => isCoord() || moi()?.ID === x.EnseignantID;
    const resultat = x => x.ResultatFormatif || fmtNote(x.Note);
    const ligneExistante = x => {
      const el = eleve(x.EleveID);
      const m = evalMode(x.Phase);
      if (evalEdit?.id !== x.ID) {
        return h('div', { class: 'grp-eval saved' },
          h('div', { class: 'who' }, el ? nomEleve(el) : '—'),
          h('span', { class: 'note' }, resultat(x)),
          h('div', { class: 'et' }, x.Etayage && h('span', { class: 'muted small' }, `Étayage : ${x.Etayage}`),
            modifiable(x) && btn('Modifier', () => {
              evalEdit = { id: x.ID, note: x.Note != null ? fmtNote(x.Note) : '', etayage: x.Etayage || '', formatif: x.ResultatFormatif || '', err: '' };
              draw();
              root.querySelector(`[data-eval="${x.ID}"] input, [data-eval="${x.ID}"] .seg button`)?.focus();
            }, 'ghost small', { 'aria-label': `Modifier le résultat de ${el?.Prenom || ''}` })));
      }
      const r = evalEdit;
      const enregistrer = async () => {
        let patch;
        if (m === 'formatif') {
          if (!r.formatif) { r.err = 'Choisissez un résultat.'; draw(); return; }
          patch = { ResultatFormatif: r.formatif, Note: null };
        } else {
          const n = parseNote(r.note);
          if (n == null || Number.isNaN(n)) { r.err = 'Note invalide : entre 1 et 6, au dixième.'; draw(); return; }
          patch = { Note: n, Etayage: m === 'etayee' ? r.etayage.trim() : '' };
        }
        await S.store.update('RS_Evaluations', x.ID, patch);
        toast('Résultat modifié');
        evalEdit = null;
        draw();
      };
      const annuler = () => { evalEdit = null; draw(); };
      return h('div', { class: 'grp-eval saved editing', 'data-eval': x.ID },
        h('div', { class: 'who' }, el ? nomEleve(el) : '—', h('small', null, 'modification en cours')),
        m === 'formatif'
          ? seg(FORMATIF, r.formatif, val => { r.formatif = val; draw(); }, `Résultat ${el?.Prenom || ''}`)
          : input('text', r.note, { inputmode: 'decimal', 'aria-label': `Note ${el?.Prenom || ''}`, onInput: ev => { r.note = ev.target.value; } }),
        h('div', { class: 'et' },
          m === 'etayee' && input('text', r.etayage, { placeholder: 'Étayage (aide apportée)', 'aria-label': `Étayage ${el?.Prenom || ''}`, onInput: ev => { r.etayage = ev.target.value; } }),
          btn('Enregistrer', enregistrer, 'small'), btn('Annuler', annuler, 'ghost small')),
        r.err && h('div', { class: 'err-msg', role: 'alert' }, r.err));
    };
    const sujets = [...new Set(existantes.map(x => x.Sujet))];
    const dejaSaisi = existantes.length > 0 && card(`Déjà enregistré le ${fmtDate(state.date, { day: true })}`, { hint: 'Pour corriger une note mal saisie, touchez « Modifier » sur la ligne de l\'élève.' },
      sujets.map(sj => {
        const du = sortBy(existantes.filter(x => x.Sujet === sj).map(x => ({ x, nom: eleve(x.EleveID)?.Nom || '' })), 'nom').map(o => o.x);
        return h('div', { class: 'grp-sujet' },
          h('h3', null, `« ${sj} »`, h('span', { class: 'muted small' }, ` · coef. ${String(du[0].Coefficient ?? 1).replace('.', ',')}`)),
          du.map(ligneExistante));
      }));
    const hint = {
      formatif: 'Décompression : évaluation formative uniquement (réussi seul / avec aide / pas encore). Aucune note.',
      etayee: 'Remobilisation : note sur une tâche de niveau classe, avec l\'étayage apporté.',
      normale: 'Ré-exposition : note en conditions normales.',
    }[mode];
    return [card(`Évaluation · ${c.Title}`, { hint },
      h('div', { class: 'form', style: { marginBottom: '8px' } },
        h('div', { class: 'row' },
          field('Sujet', input('text', common.sujet, { placeholder: 'ex. Fractions', onInput: ev => { common.sujet = ev.target.value; } })),
          mode !== 'formatif' && field('Coefficient', input('text', common.coef, { inputmode: 'decimal', style: 'max-width:120px', onInput: ev => { common.coef = ev.target.value; } })))),
      mode !== 'formatif' && h('p', { class: 'hint' }, 'Notes de 1 à 6 au dixième (4,5 ou 4.5). Case vide = absent, rien n\'est enregistré.'),
      list,
      errBox,
      h('div', { class: 'btn-row', style: { marginTop: '12px' } }, btn('Enregistrer', save))), dejaSaisi];
  }

  draw();
  void textarea;
  return root;
}
