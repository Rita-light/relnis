import { joursDuMois, nomsDesMois } from './entreprise-choix'

// Montants (saisie, affichage) : @/shared/lib/montants.spec.ts.
describe('choix des paramètres de l’entreprise', () => {
  it('février a 28 jours (le 29 n’existe pas chaque année), avril 30, décembre 31', () => {
    expect([joursDuMois(2), joursDuMois(4), joursDuMois(12)]).toEqual([28, 30, 31])
  })

  it('écrit les mois dans la langue de l’interface', () => {
    expect(nomsDesMois('fr')[0]).toBe('janvier')
    expect(nomsDesMois('en')[11]).toBe('December')
  })
})
