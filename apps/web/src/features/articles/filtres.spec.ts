import { cheminApi, FILTRES_PAR_DEFAUT, filtreActif, lireFiltres, versAdresse } from './filtres'

const UUID = '0190a1b2-0000-7000-8000-000000000001'
const lire = (adresse: string) => lireFiltres(new URLSearchParams(adresse))

describe('filtres de la liste des articles', () => {
  it('sans paramètre : les valeurs par défaut', () => {
    expect(lire('')).toEqual(FILTRES_PAR_DEFAUT)
  })

  it('lit des valeurs valides', () => {
    expect(
      lire(`recherche=+vis+&categorie=${UUID}&archives=true&stockBas=true&tri=sku&ordre=desc&page=3&parPage=100`),
    ).toEqual({
      recherche: 'vis',
      categorie: UUID,
      archives: true,
      stockBas: true,
      tri: 'sku',
      ordre: 'desc',
      page: 3,
      parPage: 100,
    })
    expect(lire('categorie=aucune').categorie).toBe('aucune')
  })

  it.each([
    ['page=abc', { page: 1 }],
    ['page=0', { page: 1 }],
    ['page=2.5', { page: 1 }],
    ['parPage=7', { parPage: 25 }],
    ['tri=prix', { tri: 'nom' }],
    ['ordre=haut', { ordre: 'asc' }],
    ['categorie=pas-un-uuid', { categorie: '' }],
    ['archives=oui', { archives: false }],
  ])('une valeur invalide (%s) prend celle par défaut, sans erreur', (adresse, attendu) => {
    expect(lire(adresse)).toEqual({ ...FILTRES_PAR_DEFAUT, ...attendu })
  })

  it('coupe une recherche trop longue à 100 caractères, comme l’API', () => {
    expect(lire(`recherche=${'a'.repeat(150)}`).recherche).toHaveLength(100)
  })

  it('l’adresse ne garde que ce qui diffère des valeurs par défaut', () => {
    expect(versAdresse(FILTRES_PAR_DEFAUT).toString()).toBe('')
    const filtres = { ...FILTRES_PAR_DEFAUT, recherche: 'vis 1/2', page: 2 }
    expect(versAdresse(filtres).toString()).toBe('recherche=vis+1%2F2&page=2')
    expect(lireFiltres(versAdresse(filtres))).toEqual(filtres)
  })

  it('traduit la catégorie pour l’API : sansCategorie ou categorieId', () => {
    expect(cheminApi(FILTRES_PAR_DEFAUT)).toBe('/articles?page=1&parPage=25&tri=nom&ordre=asc')
    expect(cheminApi({ ...FILTRES_PAR_DEFAUT, categorie: 'aucune' })).toContain('sansCategorie=true')
    expect(cheminApi({ ...FILTRES_PAR_DEFAUT, categorie: UUID, archives: true })).toContain(
      `categorieId=${UUID}&archives=true`,
    )
  })

  it('le tri et la taille de page ne comptent pas comme des filtres', () => {
    expect(filtreActif({ ...FILTRES_PAR_DEFAUT, tri: 'sku', parPage: 50 })).toBe(false)
    expect(filtreActif({ ...FILTRES_PAR_DEFAUT, archives: true })).toBe(true)
  })
})
