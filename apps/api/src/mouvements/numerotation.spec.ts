import { anneeDans } from './numerotation.js';

describe('numérotation', () => {
  it('l’année suit le fuseau de l’entreprise, pas UTC', () => {
    // 31 décembre 2026 à 22 h à Montréal = 1er janvier 2027 à 3 h UTC.
    const soir = new Date('2027-01-01T03:00:00Z');
    expect(anneeDans('America/Toronto', soir)).toBe(2026);
    expect(anneeDans('UTC', soir)).toBe(2027);
  });
});
