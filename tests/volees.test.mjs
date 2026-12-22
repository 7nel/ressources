// Dates des volées de départ : planification 2026-27, et reprise des nouvelles dates par les anciennes copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalAdapter } from '../js/data/local-adapter.js';
import { buildSeed } from '../js/data/seed.js';
import { voleeOf, phaseOf, nextVolee } from '../js/domain.js';

const F = ['DateDebut', 'DateDebutRemob', 'DateDebutReexpo', 'DateFin'];
const dates = (lists, t) => F.map(k => lists.RS_Volees.find(v => v.Title === t)[k]);
const V3 = ['2027-01-11', '2027-01-20', '2027-03-08', '2027-03-25'];
const V4 = ['2027-04-05', '2027-04-12', '2027-05-03', '2027-05-21'];

/** Export d'avant le changement de planification. */
const ancien = () => {
  const { lists } = buildSeed();
  const pose = (t, d) => F.forEach((k, i) => { lists.RS_Volees.find(v => v.Title === t)[k] = d[i]; });
  pose('2026-27 V3', ['2027-01-11', '2027-01-20', '2027-03-01', '2027-03-18']);
  pose('2026-27 V4', ['2027-03-22', '2027-03-29', '2027-05-03', '2027-05-14']);
  lists.RS_Eleves = []; lists.RS_Inscriptions = [];
  return { format: 'RessourceS-bac-a-sable', version: 1, lists };
};

test('volées dans l\'ordre, sans chevauchement, phases ordonnées', () => {
  const v = buildSeed().lists.RS_Volees;
  v.forEach((x, i) => {
    assert.ok(x.DateDebut < x.DateDebutRemob && x.DateDebutRemob < x.DateDebutReexpo && x.DateDebutReexpo <= x.DateFin, x.Title);
    if (i) assert.ok(v[i - 1].DateFin < x.DateDebut, x.Title);
  });
});

test('V2 de la reprise d\'automne au dernier jour avant Noël (Valais romand)', () => {
  const v = buildSeed().lists.RS_Volees;
  assert.deepEqual(dates({ RS_Volees: v }, '2026-27 V2'), ['2026-10-26', '2026-11-04', '2026-12-07', '2026-12-23']);
  assert.equal(voleeOf('2026-10-23', v), null);
  assert.equal(phaseOf('2026-12-23', voleeOf('2026-12-23', v)), 'Ré-exposition');
  assert.equal(voleeOf('2026-12-24', v), null);
});

test('V3 jusqu\'au 25 mars, vacances, V4 dès le 5 avril', () => {
  const v = buildSeed().lists.RS_Volees;
  assert.equal(voleeOf('2027-03-25', v).Title, '2026-27 V3');
  assert.equal(phaseOf('2027-03-25', voleeOf('2027-03-25', v)), 'Ré-exposition');
  assert.equal(voleeOf('2027-03-26', v), null);
  assert.equal(voleeOf('2027-04-04', v), null);
  assert.equal(nextVolee('2027-03-26', v).Title, '2026-27 V4');
  assert.equal(phaseOf('2027-04-05', voleeOf('2027-04-05', v)), 'Décompression');
});

test('V4 jusqu\'au 21 mai, V5 dès le 24 mai', () => {
  const v = buildSeed().lists.RS_Volees;
  assert.equal(voleeOf('2027-05-21', v).Title, '2026-27 V4');
  assert.equal(phaseOf('2027-05-21', voleeOf('2027-05-21', v)), 'Ré-exposition');
  assert.equal(voleeOf('2027-05-22', v), null);
  assert.equal(nextVolee('2027-05-22', v).Title, '2026-27 V5');
  assert.equal(phaseOf('2027-05-24', voleeOf('2027-05-24', v)), 'Décompression');
});

test('V5 jusqu\'au dernier jour de l\'année scolaire, le 25 juin 2027 (Valais romand)', () => {
  const v = buildSeed().lists.RS_Volees;
  assert.deepEqual(dates({ RS_Volees: v }, '2026-27 V5'), ['2027-05-24', '2027-05-31', '2027-06-07', '2027-06-25']);
  assert.equal(phaseOf('2027-06-25', voleeOf('2027-06-25', v)), 'Ré-exposition');
  assert.equal(voleeOf('2027-06-26', v), null);
});

test('un ancien fichier importé reprend les nouvelles dates', async () => {
  const a = new LocalAdapter({ memoryOnly: true }); await a.init();
  await a.importJSON(JSON.stringify(ancien()));
  assert.deepEqual(dates(a.db.lists, '2026-27 V3'), V3);
  assert.deepEqual(dates(a.db.lists, '2026-27 V4'), V4);
});

test('une ancienne copie locale reprend les nouvelles dates, sauf une volée modifiée à la main', async () => {
  const vieux = ancien();
  const v4 = vieux.lists.RS_Volees.find(v => v.Title === '2026-27 V4');
  v4.DateDebut = '2027-04-06'; v4.DateDebutRemob = '2027-04-13'; v4.Modified = '2026-12-01T08:00:00.000Z';
  globalThis.localStorage = { getItem: () => JSON.stringify(vieux), setItem() {}, removeItem() {} };
  const a = new LocalAdapter({ memoryOnly: false }); await a.init();
  assert.deepEqual(dates(a.db.lists, '2026-27 V3'), V3);
  assert.deepEqual(dates(a.db.lists, '2026-27 V4'), ['2027-04-06', '2027-04-13', '2027-05-03', '2027-05-14']);
});
