import { jourExiste } from './parametres.js';

describe('jourExiste (fin d’exercice)', () => {
  it.each([
    [12, 31],
    [2, 28],
    [4, 30],
    [6, 1],
  ])('accepte le %i/%i', (mois, jour) => {
    expect(jourExiste(mois, jour)).toBe(true);
  });

  it.each([
    [2, 29], // n'existe pas chaque année
    [2, 31],
    [4, 31],
    [1, 0],
    [13, 1],
    [0, 1],
    [6, 1.5],
  ])('refuse le %s/%s', (mois, jour) => {
    expect(jourExiste(mois, jour)).toBe(false);
  });
});
