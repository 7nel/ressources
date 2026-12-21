// Vue CPS d'une volée : une passation est complète quand les 4 regards ont leurs 5 domaines.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { S } = await import('../js/state.js');
const { Store } = await import('../js/data/store.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { REGARDS, cpsKey } = await import('../js/domain.js');
const { avancementCPS } = await import('../js/screens/cps.js');
S.store = new Store(new LocalAdapter({ memoryOnly: true }));
await S.store.init();
const scores = keys => Object.fromEntries(keys.flatMap(k => [1, 2, 3, 4, 5].map(d => [cpsKey(d, k), 3])));
const tous = REGARDS.map(r => r.key);

test('aucune passation : à faire', () => {
  const a = avancementCPS(1, 'Entrée');
  assert.equal(a.p, null); assert.equal(a.faits, 0);
});
test('regard partiel compté comme manquant, moments séparés', async () => {
  await S.store.add('RS_CPS', { InscriptionID: 1, EleveID: 1, Moment: 'Entrée', DatePassation: '2026-11-02', ...scores(['Eleve', 'Titulaire']), [cpsKey(1, 'Parents')]: 4 });
  const a = avancementCPS(1, 'Entrée');
  assert.equal(a.faits, 2); assert.deepEqual(a.manquants, ['Parents', 'Coach (boussole)']);
  assert.equal(avancementCPS(1, 'Sortie').p, null);
});
test('quatre regards : complète', async () => {
  await S.store.add('RS_CPS', { InscriptionID: 2, EleveID: 2, Moment: 'Sortie', DatePassation: '2026-12-20', ...scores(tous) });
  assert.deepEqual(avancementCPS(2, 'Sortie').manquants, []);
});
test('radar de la volée : couleur stable par élève, regard incomplet non tracé', async () => {
  const { seriesRadarVolee } = await import('../js/screens/cps.js');
  const inscs = [2, 1, 3, 4, 5, 6, 7, 8, 9].map(ID => ({ i: { ID }, nom: `E${ID}` }));
  const s = seriesRadarVolee(inscs, 'Eleve', 'Entrée');
  assert.deepEqual(s.find(x => x.id === 1).brut, [3, 3, 3, 3, 3]);
  assert.equal(s.find(x => x.id === 2).brut, null);
  assert.equal(seriesRadarVolee(inscs, 'Parents', 'Entrée').find(x => x.id === 1).brut, null);
  assert.equal(s.find(x => x.id === 1).couleur, 'var(--cat1)');
  assert.equal(s.find(x => x.id === 9).couleur, 'var(--cat1)');
  assert.equal(s.find(x => x.id === 9).tirets, true);
});
