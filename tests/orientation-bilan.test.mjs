// Bilan CR : section Orientation (stages et documents, agrégés et anonymes).
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { S, setDateCourante } = await import('../js/state.js');
const { Store } = await import('../js/data/store.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { bilanCR } = await import('../js/queries.js');
const { csvBilan } = await import('../js/screens/bilan-cr.js');

test('orientation : élèves concernés, stages situés par rapport à la volée, stage prévu passé à vérifier', async () => {
  S.store = new Store(new LocalAdapter({ memoryOnly: true }));
  await S.store.init();
  setDateCourante('2026-12-22');
  const v = S.store.all('RS_Volees').find(x => x.Title === '2026-27 V2');
  const el = [];
  for (const p of ['A', 'B', 'C']) {
    const e = await S.store.add('RS_Eleves', { Nom: 'Test', Prenom: p, Statut: 'Actif' });
    await S.store.add('RS_Inscriptions', { EleveID: e.ID, VoleeID: v.ID, StatutInscription: 'En cours' });
    el.push(e.ID);
  }
  const stage = (EleveID, Statut, DateDebut = null, DateFin = null) => S.store.add('RS_Stages', { EleveID, Metier: 'x', Statut, DateDebut, DateFin });
  await stage(el[0], 'Prévu', '2026-12-14', '2026-12-18'); // pendant, passé
  await stage(el[0], 'Prévu', '2027-01-04', '2027-01-08'); // après
  await stage(el[0], 'Demandé');                           // sans date
  await stage(el[1], 'Effectué', '2026-11-09', '2026-11-13');
  await stage(el[1], 'Annulé', '2026-11-16', '2026-11-20'); // ignoré
  await S.store.add('RS_DocsOrientation', { EleveID: el[0], TypeDoc: 'CV', Statut: 'Terminé' });
  await S.store.add('RS_DocsOrientation', { EleveID: el[1], TypeDoc: 'Lettre de motivation', Statut: 'En cours' });

  const o = bilanCR([v.ID]).orientation;
  assert.equal(o.n, 3);
  assert.deepEqual(o.lignes.map(x => x.n), [2, 1, 1, 0, 1]);
  assert.deepEqual(o.stages, { total: 4, effectues: 1, prevus: 2, demandes: 1, avant: 0, pendant: 2, apres: 1, sansDate: 1, aVerifier: 1 });

  const csv = csvBilan(bilanCR([v.ID]), [v], '2026-12-22');
  assert.match(csv, /Orientation;Au moins un stage;;;2;3/);
  assert.match(csv, /Orientation;Stages;sans date;1;;/);
  setDateCourante(null);
});
