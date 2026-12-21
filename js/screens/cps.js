import { S, nav, back, eleve, insc, volee, volees, voleeAt, refDate, nomEleve, inscriptionsEnCours, inscriptionCourante, refresh } from '../state.js';
import { h, card, btn, badge, field, select, seg, empty, notice, esc, checkbox } from '../ui.js';
import { wireTooltips } from './notes-chart.js';
import { enteteEleve } from '../voisins.js';
import { DOMAINES, DOMAINES_COURTS, REGARDS, cpsKey, scaleBoussole, SEUIL_ECART, fmtDate, sortBy } from '../domain.js';

const state = { moyenne: false };
const fmt2 = v => v == null ? '—' : Number(v).toFixed(2).replace('.', ',');

export function radarSVG(p, { moyenne = false } = {}) {
  const W = 560, H = 390, cx = W / 2, cy = 200, R = 155;
  const ang = k => (-90 + k * 72) * Math.PI / 180;
  const pt = (k, v) => [cx + R * (v / 5) * Math.cos(ang(k)), cy + R * (v / 5) * Math.sin(ang(k))];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar des compétences psychosociales : 5 domaines, 4 regards">`;
  for (let n = 1; n <= 5; n++) {
    const poly = [0, 1, 2, 3, 4].map(k => pt(k, n).map(x => x.toFixed(1)).join(',')).join(' ');
    s += `<polygon points="${poly}" fill="none" stroke="var(--line)" stroke-width="1"/>`;
  }
  for (let k = 0; k < 5; k++) {
    const [x, y] = pt(k, 5);
    s += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
    const [lx, ly] = pt(k, 6.1);
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end';
    s += `<text x="${lx}" y="${ly + 4}" text-anchor="${anchor}" font-size="13" fill="var(--ink)">${esc(DOMAINES_COURTS[k])}</text>`;
  }
  const series = REGARDS.map(r => {
    const vals = [1, 2, 3, 4, 5].map(d => p[cpsKey(d, r.key)]);
    if (vals.some(v => v == null || v === '')) return null; // regard incomplet : non tracé
    return { r, vals: r.key === 'Boussole' ? vals.map(scaleBoussole) : vals };
  }).filter(Boolean);
  for (const { r, vals } of series) {
    const poly = vals.map((v, k) => pt(k, v).map(x => x.toFixed(1)).join(',')).join(' ');
    s += `<polygon points="${poly}" fill="${r.color}" fill-opacity="0.08" stroke="${r.color}" stroke-width="2.2"/>`;
    vals.forEach((v, k) => { const [x, y] = pt(k, v); s += `<circle cx="${x}" cy="${y}" r="3.5" fill="${r.color}"/>`; });
  }
  if (moyenne) {
    const q = REGARDS.filter(r => r.key !== 'Boussole');
    const vals = [1, 2, 3, 4, 5].map(d => {
      const xs = q.map(r => p[cpsKey(d, r.key)]).filter(v => v != null && v !== '');
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    });
    if (vals.every(v => v != null)) {
      const poly = vals.map((v, k) => pt(k, v).map(x => x.toFixed(1)).join(',')).join(' ');
      s += `<polygon points="${poly}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4"/>`;
    }
  }
  s += '</svg>';
  return { svg: s, drawn: series.map(x => x.r.key) };
}

/** Avancement d'une passation (la plus récente de ce moment) : regards complets et regards manquants. */
export function avancementCPS(inscId, moment) {
  const p = sortBy(S.store.where('RS_CPS', c => c.InscriptionID === inscId && c.Moment === moment), 'DatePassation').at(-1) || null;
  const complet = r => p != null && [1, 2, 3, 4, 5].every(d => p[cpsKey(d, r.key)] != null && p[cpsKey(d, r.key)] !== '');
  return { p, faits: REGARDS.filter(complet).length, manquants: REGARDS.filter(r => !complet(r)).map(r => r.label) };
}

/* ---------- Radar de la volée : un tracé par élève, pour un regard et un moment ---------- */
const radarVolee = { regard: 'Eleve', moment: 'Entrée', masques: new Set() }; // masques : identifiants d'inscription

/** Un tracé par élève. La couleur suit le rang dans la volée, jamais l'affichage ; au-delà de 8, la teinte reprend en pointillés. */
export function seriesRadarVolee(inscs, regard, moment) {
  const rang = new Map([...inscs].map(x => x.i.ID).sort((a, b) => a - b).map((id, k) => [id, k]));
  return inscs.map(({ i, nom }) => {
    const { p } = avancementCPS(i.ID, moment);
    const brut = [1, 2, 3, 4, 5].map(d => p?.[cpsKey(d, regard)]);
    const complet = brut.every(x => x != null && x !== '');
    const k = rang.get(i.ID);
    return { id: i.ID, nom, brut: complet ? brut.map(Number) : null, couleur: `var(--cat${k % 8 + 1})`, tirets: k >= 8 };
  });
}

function radarVoleeSVG(series, regard, lookup) {
  const cx = 280, cy = 195, R = 155;
  const pt = (k, v) => { const a = (-90 + k * 72) * Math.PI / 180; return [cx + R * (v / 5) * Math.cos(a), cy + R * (v / 5) * Math.sin(a)]; };
  const xy = (k, v) => pt(k, v).map(n => n.toFixed(1)).join(',');
  const ech = regard === 'Boussole' ? scaleBoussole : Number;
  let s = '<svg class="radar-volee" viewBox="-20 0 600 385" role="group" aria-label="Radar des compétences psychosociales, un tracé par élève ; valeurs dans le tableau dessous">';
  for (let n = 1; n <= 5; n++) s += `<polygon points="${[0, 1, 2, 3, 4].map(k => xy(k, n)).join(' ')}" fill="none" stroke="var(--line)"/>`;
  const etiquettes = [
    [280, 24, 'middle', ['Problème / décision']], [438, 145, 'start', ['Communication']], [352, 346, 'start', ['Stress /', 'émotions']],
    [208, 346, 'end', ['Conscience', 'de soi']], [122, 135, 'end', ['Pensée', 'critique']],
  ];
  etiquettes.forEach(([x, y, ancre, lignes], k) => {
    const [ex, ey] = pt(k, 5);
    s += `<line x1="${cx}" y1="${cy}" x2="${ex}" y2="${ey}" stroke="var(--line)"/>`;
    s += `<text text-anchor="${ancre}" fill="var(--ink)">${lignes.map((l, j) => `<tspan x="${x}" y="${y + j * 20}">${esc(l)}</tspan>`).join('')}</text>`;
  });
  for (const se of series) s += `<polygon points="${se.brut.map((v, k) => xy(k, ech(v))).join(' ')}" fill="none" stroke="${se.couleur}" stroke-width="2.5" stroke-linejoin="round"${se.tirets ? ' stroke-dasharray="7 4"' : ''}/>`;
  for (const se of series) se.brut.forEach((v, k) => {
    const cle = `r${k}-${v}`; // points superposés : la bulle nomme tous les élèves qui ont cette valeur
    lookup[cle] = [`${DOMAINES_COURTS[k]} · ${fmt2(v)}`, ...series.filter(x => x.brut[k] === v).map(x => x.nom)];
    const [x, y] = pt(k, ech(v));
    s += `<circle data-k="${cle}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${se.couleur}" stroke="var(--card)" stroke-width="1.5"/>`;
  });
  return s + '</svg>';
}

function carteRadarVolee(inscs) {
  const st = radarVolee;
  const regard = REGARDS.find(r => r.key === st.regard);
  const toutes = seriesRadarVolee(inscs, st.regard, st.moment);
  const series = toutes.filter(x => x.brut), sans = toutes.filter(x => !x.brut);
  const visibles = series.filter(x => !st.masques.has(x.id));
  const lookup = {};
  const zone = h('div', { class: 'radar-wrap', svg: radarVoleeSVG(visibles, st.regard, lookup) });
  wireTooltips(zone, lookup);
  const tousVisibles = visibles.length === series.length;
  const basculer = id => { if (st.masques.has(id)) st.masques.delete(id); else st.masques.add(id); refresh(); };
  const toutBasculer = () => { for (const x of series) { if (tousVisibles) st.masques.add(x.id); else st.masques.delete(x.id); } refresh(); };
  return card('Radar de la volée', {
    hint: `Un tracé par élève, de 1 à ${regard.max}${st.regard === 'Boussole' ? ' (ramené sur 1–5 pour le tracé)' : ''}. Cliquez sur un nom pour l'afficher ou le masquer.`,
  },
  h('div', { class: 'radar-choix' },
    seg(REGARDS.map(r => ({ value: r.key, label: r.key === 'Boussole' ? 'Coach' : r.label })), st.regard, v => { st.regard = v; refresh(); }, 'Regard affiché'),
    seg(['Entrée', 'Sortie'], st.moment, v => { st.moment = v; refresh(); }, 'Moment de la passation')),
  !series.length ? empty(`Aucune réponse complète pour ce regard (${regard.label}, ${st.moment.toLowerCase()}).`) : [
    h('div', { class: 'legend', role: 'group', 'aria-label': 'Élèves affichés sur le radar' },
      series.map(x => h('button', { type: 'button', class: 'legend-item bascule', 'aria-pressed': String(!st.masques.has(x.id)), onClick: () => basculer(x.id) },
        h('span', { class: `trait${x.tirets ? ' tirets' : ''}`, style: { borderColor: x.couleur } }), x.nom)),
      series.length > 1 && h('button', { type: 'button', class: 'legend-item ghost', onClick: toutBasculer }, tousVisibles ? 'Tout masquer' : 'Tout afficher')),
    zone,
    h('details', null, h('summary', null, 'Voir les valeurs'),
      h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Élève'), DOMAINES_COURTS.map(d => h('th', { scope: 'col', class: 'num' }, d)))),
        h('tbody', null, visibles.map(x => h('tr', null, h('th', { scope: 'row' }, x.nom), x.brut.map(v => h('td', { class: 'num' }, fmt2(v)))))))))],
  series.length > 0 && sans.length > 0 && h('p', { class: 'hint' }, `Sans réponse complète : ${sans.map(x => x.nom).join(', ')}.`));
}

/** Volée montrée d'abord : celle en cours, sinon la dernière commencée, sinon la suivante (parmi celles qui ont des élèves). */
function voleeInitiale(liste) {
  const ref = refDate(), v = voleeAt(ref);
  return liste.find(x => x.ID === v?.ID) || liste.filter(x => x.DateDebut <= ref).at(-1) || liste[0] || null;
}

/** Vue de la volée (menu CPS) : où en est chaque élève à l'entrée et à la sortie. */
function vueVolee(params) {
  const ids = new Set(S.store.all('RS_Inscriptions').map(i => i.VoleeID));
  const liste = volees().filter(v => ids.has(v.ID));
  const v = liste.find(x => x.ID === Number(params.volee)) || voleeInitiale(liste);
  const head = h('div', { class: 'page-head' },
    h('div', null, h('h1', null, 'CPS'), h('div', { class: 'sub' }, 'Compétences psychosociales : où en est chaque élève de la volée.')),
    h('div', { class: 'btn-row' }, btn('Réponses Forms', () => nav('cpsforms'), 'secondary')));
  if (!v) return h('div', { class: 'page' }, head, card(null, {}, empty('Aucun élève inscrit dans une volée.')));

  const inscs = sortBy(inscriptionsEnCours(v.ID).filter(i => eleve(i.EleveID)).map(i => ({ i, nom: nomEleve(eleve(i.EleveID)), tri: eleve(i.EleveID).Nom || '' })), 'tri');
  const cellule = (a, label) => h('td', { 'data-label': label },
    !a.p ? badge('À faire', 'neutral') : a.manquants.length ? badge(`${a.faits} sur ${REGARDS.length}`, 'warn') : badge('Complète', 'ok'),
    a.p && a.manquants.length > 0 && h('div', { class: 'small muted' }, `Manque : ${a.manquants.join(', ').replace(' (boussole)', '')}`));
  const lignes = inscs.map(({ i, nom }) => {
    const entree = avancementCPS(i.ID, 'Entrée'), sortie = avancementCPS(i.ID, 'Sortie');
    return h('tr', null,
      h('th', { scope: 'row' }, nom), cellule(entree, 'Entrée'), cellule(sortie, 'Sortie'),
      h('td', null, h('div', { class: 'btn-row' },
        btn('Ouvrir', () => nav('cps', { eleve: i.EleveID, insc: i.ID }), 'secondary small', { 'aria-label': `Ouvrir les CPS de ${nom}` }),
        btn('QR codes', () => nav('cpsqr', { insc: i.ID, moment: entree.p && !entree.manquants.length ? 'Sortie' : 'Entrée' }), 'ghost small', { 'aria-label': `QR codes de ${nom}` }))));
  });
  return h('div', { class: 'page' }, head,
    h('div', { style: { maxWidth: '280px' } }, field('Volée', select(liste.map(x => ({ value: x.ID, label: x.Title })), v.ID, { onChange: ev => nav('cps', { volee: ev.target.value }) }))),
    card(v.Title, { hint: `${fmtDate(v.DateDebut)} – ${fmtDate(v.DateFin)}. Une passation est complète avec ses ${REGARDS.length} regards : ${REGARDS.map(r => r.label).join(', ')}.` },
      lignes.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'tbl cps-volee' },
        h('thead', null, h('tr', null, ['Élève', 'Entrée', 'Sortie'].map(t => h('th', { scope: 'col' }, t)), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Actions')))),
        h('tbody', null, lignes))) : empty('Aucun élève dans cette volée.')),
    inscs.length > 0 && carteRadarVolee(inscs));
}

export function render(params) {
  if (!params.eleve) return vueVolee(params);
  const e = eleve(params.eleve);
  if (!e) return h('div', { class: 'page' }, notice('Élève introuvable.', 'danger'), btn('Retour à la liste', () => nav('eleves'), 'secondary'));
  const passations = sortBy(S.store.where('RS_CPS', c => c.EleveID === e.ID), 'DatePassation');
  const cur = (params.id && passations.find(p => p.ID === Number(params.id))) || passations.at(-1);
  const i = params.insc ? insc(params.insc) : inscriptionCourante(e.ID);

  const head = [
    enteteEleve({ route: 'cps', eleveId: e.ID, inscId: i?.ID, params: (x, xi) => ({ eleve: x.ID, insc: xi.ID }), retour: { label: '‹ Retour', onClick: () => back('dossier', { eleve: e.ID }) } }),
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, `CPS · ${nomEleve(e)}`), h('div', { class: 'sub' }, 'Compétences psychosociales : 5 domaines, 4 regards côte à côte, sans moyenne globale.')),
      h('div', { class: 'btn-row' },
        i && btn('QR codes Forms', () => nav('cpsqr', { insc: i.ID }), 'secondary'),
        btn('Réponses Forms', () => nav('cpsforms'), 'secondary'),
        i && btn('+ Saisir une passation', () => nav('cpssaisie', { eleve: e.ID, insc: i.ID }))))];
  if (!cur) return h('div', { class: 'page' }, head, card(null, {}, empty('Aucune passation enregistrée. Imprimez les QR codes Forms, puis intégrez les réponses depuis « Réponses Forms ».')));

  const idx = passations.indexOf(cur);
  const prev = idx > 0 ? passations[idx - 1] : null;

  const chips = h('div', { class: 'chips' }, passations.map(p => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(p.ID === cur.ID), onClick: () => nav('cps', { eleve: e.ID, id: p.ID }),
  }, `${p.Moment} · ${fmtDate(p.DatePassation)}`, h('span', { class: 'meta' }, volee(insc(p.InscriptionID)?.VoleeID)?.Title || ''))));

  const rows = DOMAINES.map((dm, k) => {
    const d = k + 1;
    const q = ['Eleve', 'Titulaire', 'Parents'].map(r => cur[cpsKey(d, r)]).filter(v => v != null && v !== '');
    const ecart = q.length >= 2 ? Math.max(...q) - Math.min(...q) : null;
    return h('tr', null,
      h('th', { scope: 'row' }, dm),
      REGARDS.map(r => {
        const v = cur[cpsKey(d, r.key)];
        const pv = prev?.[cpsKey(d, r.key)];
        const delta = v != null && pv != null ? v - pv : null;
        return h('td', { class: 'num' },
          r.key === 'Boussole' ? (v ?? '—') : fmt2(v),
          delta != null && Math.abs(delta) >= 0.01 && h('span', { class: 'delta' }, `${delta > 0 ? '▲ +' : '▼ '}${r.key === 'Boussole' ? delta : fmt2(delta)}`));
      }),
      h('td', { class: 'num' }, ecart == null ? '—' : ecart >= SEUIL_ECART ? h('span', { class: 'ecart', title: `Écart ≥ ${String(SEUIL_ECART).replace('.', ',')} point entre questionnaires` }, `⚠ ${fmt2(ecart)}`) : fmt2(ecart)));
  });

  const table = h('div', { class: 'scroll-x' }, h('table', { class: 'tbl cps-tbl' },
    h('thead', null, h('tr', null, h('th', null, 'Domaine'), REGARDS.map(r => h('th', { class: 'num' }, r.label, h('br'), h('span', { style: { fontWeight: 400 } }, `1–${r.max}`))), h('th', { class: 'num' }, 'Écart entre', h('br'), 'questionnaires'))),
    h('tbody', null, rows)));

  // Un radar par passation, côte à côte (dans l'ordre chronologique) ; celle du tableau est encadrée.
  const radars = passations.map(p => {
    const { svg, drawn } = radarSVG(p, { moyenne: state.moyenne });
    const missing = REGARDS.filter(r => !drawn.includes(r.key)).map(r => r.label);
    return h('figure', { class: `radar-item ${p.ID === cur.ID ? 'current' : ''}` },
      h('figcaption', null,
        h('button', { type: 'button', class: 'back', style: { fontWeight: 700, color: 'var(--ink)' }, onClick: () => nav('cps', { eleve: e.ID, id: p.ID }) }, `${p.Moment} · ${fmtDate(p.DatePassation)}`),
        h('span', { class: 'small muted' }, ` ${volee(insc(p.InscriptionID)?.VoleeID)?.Title || ''}`)),
      h('div', { class: 'radar-wrap', svg }),
      missing.length ? h('p', { class: 'hint' }, `Non tracé : ${missing.join(', ')}.`) : null);
  });

  return h('div', { class: 'page' },
    head,
    chips,
    card(`${cur.Moment} · ${fmtDate(cur.DatePassation)}`, {
      hint: prev ? `Flèches : évolution depuis la passation précédente (${prev.Moment}, ${fmtDate(prev.DatePassation)}).` : 'Première passation : pas de comparaison.',
      actions: [h('span', { class: 'badge warn', title: 'Seuil provisoire, à valider en équipe' }, `écart signalé dès ${String(SEUIL_ECART).replace('.', ',')}`)],
    }, table),
    card('Les regards en un coup d\'œil', { hint: 'La boussole du coach (1–4) est ramenée sur 1–5 pour le tracé.' },
      h('div', { style: { marginBottom: '8px' } }, REGARDS.map(r => h('span', { class: 'regard-key' }, h('span', { class: 'dot', style: { background: r.color, width: '14px', height: '4px', borderRadius: '2px' } }), r.label))),
      h('div', { class: `radar-grid n${Math.min(radars.length, 3)}` }, radars),
      checkbox('Afficher la moyenne des 3 questionnaires (pointillés) — à lire avec prudence', state.moyenne, on => { state.moyenne = on; refresh(); })));
}
