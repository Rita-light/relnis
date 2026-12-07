import { cheminApi, FILTRES_PAR_DEFAUT, filtreActif, jourValide, lireFiltres, versAdresse } from './filtres'

const ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'

describe('filtres des mouvements', () => {
  it('lit l’adresse ; les valeurs invalides prennent celles par défaut', () => {
    expect(lireFiltres(new URLSearchParams())).toEqual(FILTRES_PAR_DEFAUT)
    expect(
      lireFiltres(new URLSearchParams('article=a-1&emplacement=x&type=VOL&du=2026-02-31&au=hier&page=0&parPage=7')),
    ).toEqual(FILTRES_PAR_DEFAUT)
    expect(
      lireFiltres(new URLSearchParams(`article=${ID}&type=SORTIE&du=2026-12-01&au=2026-12-31&page=3&parPage=50`)),
    ).toEqual({
      ...FILTRES_PAR_DEFAUT,
      article: ID,
      type: 'SORTIE',
      du: '2026-12-01',
      au: '2026-12-31',
      page: 3,
      parPage: 50,
    })
  })

  it('« au » avant « du » est ignoré (l’API le refuserait)', () => {
    expect(lireFiltres(new URLSearchParams('du=2026-12-10&au=2026-12-01'))).toMatchObject({ du: '2026-12-10', au: '' })
    expect(lireFiltres(new URLSearchParams('du=2026-12-10&au=2026-12-10'))).toMatchObject({ au: '2026-12-10' })
  })

  it('un jour qui existe seulement', () => {
    expect(jourValide('2028-02-29')).toBe(true)
    expect(jourValide('2026-02-29')).toBe(false)
    expect(jourValide('2026-13-01')).toBe(false)
    expect(jourValide('2026-1-01')).toBe(false)
  })

  it('adresse courte ; chemin de l’API avec ses propres noms', () => {
    const filtres = { ...FILTRES_PAR_DEFAUT, article: ID, emplacement: ID, type: 'ENTREE' as const, du: '2026-12-01' }
    expect(versAdresse(filtres).toString()).toBe(`article=${ID}&emplacement=${ID}&type=ENTREE&du=2026-12-01`)
    expect(cheminApi(filtres)).toBe(
      `/mouvements?page=1&parPage=25&articleId=${ID}&emplacementId=${ID}&type=ENTREE&du=2026-12-01`,
    )
    expect(filtreActif(FILTRES_PAR_DEFAUT)).toBe(false)
    expect(filtreActif({ ...FILTRES_PAR_DEFAUT, au: '2026-12-31' })).toBe(true)
    expect(filtreActif({ ...FILTRES_PAR_DEFAUT, page: 4 })).toBe(false)
  })
})
