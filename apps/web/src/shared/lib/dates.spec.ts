import { formaterDateHeure } from './dates'

describe('dates', () => {
  it('écrit l’heure dans le fuseau de l’entreprise, pas celui du navigateur', () => {
    const instant = '2026-12-03T19:05:00.000Z'
    expect(formaterDateHeure(instant, 'America/Toronto', 'fr')).toMatch(/14\sh\s05/)
    // Regina ne change jamais d'heure (UTC−6) : un repère stable.
    expect(formaterDateHeure(instant, 'America/Regina', 'fr')).toMatch(/13\sh\s05/)
  })
})
