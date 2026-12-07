import { debutDuJour } from './fuseau.js';

describe('début d’un jour dans un fuseau', () => {
  it('à Montréal en hiver (UTC−5) et en été (UTC−4)', () => {
    expect(debutDuJour('2026-12-03', 'America/Toronto').toISOString()).toBe(
      '2026-12-03T05:00:00.000Z',
    );
    expect(debutDuJour('2026-07-01', 'America/Toronto').toISOString()).toBe(
      '2026-07-01T04:00:00.000Z',
    );
  });

  it('les jours de changement d’heure', () => {
    expect(debutDuJour('2026-03-08', 'America/Toronto').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
    expect(debutDuJour('2026-11-01', 'America/Toronto').toISOString()).toBe(
      '2026-11-01T04:00:00.000Z',
    );
  });

  it('ailleurs au Canada (Terre-Neuve, UTC−3 h 30)', () => {
    expect(debutDuJour('2026-12-03', 'America/St_Johns').toISOString()).toBe(
      '2026-12-03T03:30:00.000Z',
    );
  });
});
