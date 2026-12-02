import { FORMAT_MONTANT, joursDuMois, montantAffiche, montantSaisi, nomsDesMois } from './entreprise-choix'

describe('choix des paramètres de l’entreprise', () => {
  it.each([
    ['250,5', '250.5'],
    [' 100 ', '100'],
    ['0.99', '0.99'],
  ])('le montant « %s » est envoyé « %s »', (saisie, envoye) => {
    expect(montantSaisi(saisie)).toBe(envoye)
    expect(FORMAT_MONTANT.test(envoye)).toBe(true)
  })

  it.each(['-1', '1,234', 'abc', '', '12345678901'])('refuse le montant « %s »', (saisie) => {
    expect(FORMAT_MONTANT.test(montantSaisi(saisie))).toBe(false)
  })

  it('affiche la virgule en français seulement', () => {
    expect(montantAffiche('250.50', 'fr')).toBe('250,50')
    expect(montantAffiche('250.50', 'en')).toBe('250.50')
  })

  it('février a 28 jours (le 29 n’existe pas chaque année), avril 30, décembre 31', () => {
    expect([joursDuMois(2), joursDuMois(4), joursDuMois(12)]).toEqual([28, 30, 31])
  })

  it('écrit les mois dans la langue de l’interface', () => {
    expect(nomsDesMois('fr')[0]).toBe('janvier')
    expect(nomsDesMois('en')[11]).toBe('December')
  })
})
