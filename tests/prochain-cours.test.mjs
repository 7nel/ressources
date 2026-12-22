// Saisie de groupe : date proposée pour le devoir ou l'évaluation à venir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prochainCours } from '../js/domain.js';

test('prochain cours selon la grille, jours sans classe écartés', () => {
  assert.equal(prochainCours('Mathématiques', '2026-11-05'), '2026-11-09'); // jeudi → lundi
  assert.equal(prochainCours('Allemand', '2026-11-09'), '2026-11-16');      // une fois par semaine
  assert.equal(prochainCours('Arts visuels', '2026-11-02'), '2026-11-04');  // « Dessin » dans la grille
  assert.equal(prochainCours('Mathématiques', '2026-12-22', d => d >= '2027-01-11'), '2027-01-11');
  assert.equal(prochainCours('Cours hors grille', '2026-11-05'), '2026-11-12');
});
