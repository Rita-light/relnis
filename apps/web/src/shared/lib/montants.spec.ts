import { FORMAT_MONTANT, formaterPrix, nombreAffiche, nombreSaisi } from './montants'

describe('montants et quantités', () => {
  it.each([
    ['250,5', '250.5'],
    [' 100 ', '100'],
    ['0.99', '0.99'],
  ])('le montant « %s » est envoyé « %s »', (saisie, envoye) => {
    expect(nombreSaisi(saisie)).toBe(envoye)
    expect(FORMAT_MONTANT.test(envoye)).toBe(true)
  })

  it.each(['-1', '1,234', 'abc', '', '12345678901'])('refuse le montant « %s »', (saisie) => {
    expect(FORMAT_MONTANT.test(nombreSaisi(saisie))).toBe(false)
  })

  it('affiche la virgule en français seulement', () => {
    expect(nombreAffiche('250.50', 'fr')).toBe('250,50')
    expect(nombreAffiche('250.50', 'en')).toBe('250.50')
  })

  it('écrit un prix avec la devise de l’entreprise, dans la langue de l’interface', () => {
    // Intl met une espace insécable avant « $ ».
    expect(formaterPrix('1.50', 'CAD', 'fr')).toBe('1,50 $')
    expect(formaterPrix('1.50', 'USD', 'fr')).toBe('1,50 $ US')
    expect(formaterPrix('1.50', 'CAD', 'en')).toBe('$1.50')
  })
})
