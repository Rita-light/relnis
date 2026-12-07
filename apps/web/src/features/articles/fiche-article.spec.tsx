import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { FicheArticle, MouvementRecent, PageArticles, StockArticle } from './types'

const PIECE = { id: 'u-1', nom: 'Pièce', symbole: 'pc', archive: false }
const BOITE = { id: 'u-2', nom: 'Boîte', symbole: 'bte', archive: false }
const FICHE: FicheArticle = {
  id: 'a-1',
  sku: 'RAC-CU-12',
  nom: 'Coude cuivre 1/2 po',
  description: 'Soudé.\nPour l’eau chaude.',
  categorie: { id: 'c-1', nom: 'Raccords', archive: false, parent: { id: 'c-0', nom: 'Plomberie' } },
  uniteBase: PIECE,
  prixVente: '12.50',
  seuilAlerte: '10.5',
  archive: false,
  codesBarres: ['0629999000011', 'FRN-88412'],
  conversions: [{ unite: BOITE, facteur: '25' }],
  creeLe: '2026-12-01T15:00:00.000Z',
  modifieLe: '2026-12-02T15:00:00.000Z',
}
const PAGE: PageArticles = {
  articles: [
    {
      id: FICHE.id,
      sku: FICHE.sku,
      nom: FICHE.nom,
      categorie: { id: 'c-1', nom: 'Raccords', parent: { id: 'c-0', nom: 'Plomberie' } },
      uniteBase: PIECE,
      prixVente: FICHE.prixVente,
      archive: false,
      stock: '0',
      stockBas: false,
    },
  ],
  total: 1,
  page: 1,
  parPage: 25,
}

/** Fausse API : la fiche (modifiable en mémoire par PATCH), la liste, les listes de base. */
/** Stock vu par qui a couts.voir (coût et valeurs) ; un employé reçoit le même sans ces champs. */
const STOCK: StockArticle = {
  total: '1234.5',
  seuilAlerte: '2000',
  stockBas: true,
  coutUnitaire: '0.5',
  valeur: '617.25',
  emplacements: [
    { emplacement: { id: 'em-1', nom: 'Camion 1', archive: false }, quantite: '34.5', valeur: '17.25' },
    { emplacement: { id: 'em-2', nom: 'Entrepôt', archive: false }, quantite: '1200', valeur: '600.00' },
    { emplacement: { id: 'em-3', nom: 'Camion 2', archive: false }, quantite: '0', valeur: '0.00' },
    { emplacement: { id: 'em-4', nom: 'Vieux local', archive: true }, quantite: '0', valeur: '0.00' },
  ],
}
const sansCouts = ({ coutUnitaire: _c, valeur: _v, emplacements, ...reste }: StockArticle): StockArticle => ({
  ...reste,
  emplacements: emplacements.map(({ valeur: _valeur, ...e }) => e),
})
const mouvement = (n: number, autres: Partial<MouvementRecent> = {}): MouvementRecent => ({
  id: `m-${n}`,
  numero: `MVT-2026-${String(n).padStart(6, '0')}`,
  type: 'SORTIE',
  quantite: '-1',
  quantiteSaisie: '1',
  uniteSaisie: { symbole: 'pc' },
  emplacement: { nom: 'Entrepôt' },
  creeLe: '2026-12-03T19:05:00.000Z',
  ...autres,
})

const avecFiche = (permissions = MARIE.permissions, autres: Parameters<typeof simulerApi>[0] = {}) => {
  let fiche = FICHE
  return simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /articles': () => repondre(200, PAGE),
    'GET /articles/a-1': () => repondre(200, fiche),
    'PATCH /articles/a-1': (corps) => {
      fiche = { ...fiche, ...(corps as object) }
      return repondre(200, fiche)
    },
    'GET /categories': () => repondre(200, []),
    'GET /unites': () => repondre(200, [PIECE, BOITE]),
    'GET /articles/a-1/stock': () => repondre(200, STOCK),
    'GET /mouvements': () => repondre(200, { mouvements: [], total: 0, page: 1, parPage: 25 }),
    ...autres,
  })
}

describe('Articles, fiche', () => {
  it('montre l’article : informations, codes-barres, unités secondaires', async () => {
    avecFiche()
    afficherApp('/articles/a-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Coude cuivre 1/2 po' })).toBeInTheDocument()
    expect(screen.getByText('RAC-CU-12')).toBeInTheDocument()
    const informations = screen.getByRole('region', { name: 'Informations' })
    expect(within(informations).getByText('Plomberie › Raccords')).toBeInTheDocument()
    expect(within(informations).getByText('Pièce (pc)')).toBeInTheDocument()
    expect(within(informations).getByText('12,50 $')).toBeInTheDocument()
    expect(within(informations).getByText('10,5 pc')).toBeInTheDocument()
    expect(screen.getByText('FRN-88412')).toBeInTheDocument()
    expect(screen.getByText('1 Boîte = 25 pc')).toBeInTheDocument()
  })

  it('« Retour aux articles » ramène à la même recherche et à la même page', async () => {
    avecFiche()
    const { utilisateur, routeur } = afficherApp('/articles?recherche=coude&page=1&tri=sku')

    await utilisateur.click(await screen.findByRole('link', { name: 'Coude cuivre 1/2 po' }))
    await screen.findByRole('heading', { level: 1, name: 'Coude cuivre 1/2 po' })
    await utilisateur.click(screen.getByRole('link', { name: 'Retour aux articles' }))

    await vi.waitFor(() => expect(routeur.state.location.pathname).toBe('/articles'))
    expect(routeur.state.location.search).toBe('?recherche=coude&page=1&tri=sku')
  })

  it('l’employé consulte sans pouvoir modifier, archiver ni supprimer', async () => {
    avecFiche(['stock.voir'])
    afficherApp('/articles/a-1')

    await screen.findByRole('heading', { level: 1, name: 'Coude cuivre 1/2 po' })
    for (const nom of ['Modifier', 'Archiver', 'Supprimer']) {
      expect(screen.queryByRole('button', { name: nom })).not.toBeInTheDocument()
    }
  })

  it('un article inconnu (ou d’une autre entreprise) : la page introuvable', async () => {
    avecFiche(MARIE.permissions, { 'GET /articles/a-9': () => repondre(404, { code: 'INTROUVABLE' }) })
    afficherApp('/articles/a-9')

    expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeInTheDocument()
  })

  it('archive puis restaure, avec un message', async () => {
    const api = avecFiche()
    const { utilisateur } = afficherApp('/articles/a-1')

    await utilisateur.click(await screen.findByRole('button', { name: 'Archiver' }))
    expect(await screen.findByText('Article archivé.')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /articles/a-1')).toEqual({ archive: true })
    await utilisateur.click(await screen.findByRole('button', { name: 'Restaurer' }))
    expect(await screen.findByText('Article restauré.')).toBeInTheDocument()
  })

  it('supprimer demande une confirmation, puis revient à la liste avec un message', async () => {
    const api = avecFiche(MARIE.permissions, { 'DELETE /articles/a-1': () => repondre(204) })
    const { utilisateur, routeur } = afficherApp('/articles/a-1')

    await utilisateur.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(api.nombre('DELETE /articles/a-1')).toBe(0)
    await utilisateur.click(screen.getByRole('button', { name: 'Oui, supprimer' }))

    expect(await screen.findByText('Article supprimé : « Coude cuivre 1/2 po ».')).toBeInTheDocument()
    expect(routeur.state.location.pathname).toBe('/articles')
    // Retiré de l'historique : un rechargement ne le réaffiche pas.
    await vi.waitFor(() => expect(routeur.state.location.state).toBeNull())
    expect(screen.getByText('Article supprimé : « Coude cuivre 1/2 po ».')).toBeInTheDocument()
  })

  it('un article qui a servi ne se supprime pas : le message propose de l’archiver', async () => {
    avecFiche(MARIE.permissions, { 'DELETE /articles/a-1': () => repondre(409, { code: 'ELEMENT_UTILISE' }) })
    const { utilisateur, routeur } = afficherApp('/articles/a-1')

    await utilisateur.click(await screen.findByRole('button', { name: 'Supprimer' }))
    await utilisateur.click(screen.getByRole('button', { name: 'Oui, supprimer' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Archivez-le plutôt')
    expect(routeur.state.location.pathname).toBe('/articles/a-1')
  })

  it('passer à un autre article : rien de l’ancien ne reste, le panneau se ferme', async () => {
    let repondreAutre: (reponse: Response) => void = () => {}
    avecFiche(MARIE.permissions, {
      'GET /articles/a-2': () => new Promise<Response>((resoudre) => (repondreAutre = resoudre)),
    })
    const { utilisateur, routeur } = afficherApp('/articles/a-1')
    await utilisateur.click(await screen.findByRole('button', { name: 'Modifier' }))
    await screen.findByRole('dialog', { name: "Modifier l'article" })

    await routeur.navigate('/articles/a-2')

    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { level: 1, name: 'Coude cuivre 1/2 po' })).not.toBeInTheDocument(),
    )
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    repondreAutre(repondre(200, { ...FICHE, id: 'a-2', nom: 'Té cuivre 1/2 po' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Té cuivre 1/2 po' })).toBeInTheDocument()
  })

  it('carte Stock : « Rupture » quand il n’en reste plus, même sans seuil', async () => {
    avecFiche(MARIE.permissions, {
      'GET /articles/a-1/stock': () =>
        repondre(200, { total: '0', seuilAlerte: null, stockBas: false, emplacements: [] }),
    })
    afficherApp('/articles/a-1')

    const carte = await screen.findByRole('region', { name: 'Stock' })
    expect(await within(carte).findByText('Rupture')).toBeInTheDocument()
    expect(within(carte).queryByText('Stock bas')).not.toBeInTheDocument()
  })

  it('carte Stock d’un article archivé : pas de « Rupture » (comme dans la liste)', async () => {
    avecFiche(MARIE.permissions, {
      'GET /articles/a-1': () => repondre(200, { ...FICHE, archive: true }),
      'GET /articles/a-1/stock': () =>
        repondre(200, { total: '0', seuilAlerte: null, stockBas: false, emplacements: [] }),
    })
    afficherApp('/articles/a-1')

    const carte = await screen.findByRole('region', { name: 'Stock' })
    await within(carte).findByText('0 pc')
    expect(within(carte).queryByText('Rupture')).not.toBeInTheDocument()
  })

  it('carte Stock : total, seuil, stock bas, emplacements utiles ; les vides et archivés sur demande', async () => {
    avecFiche()
    const { utilisateur } = afficherApp('/articles/a-1')

    const carte = await screen.findByRole('region', { name: 'Stock' })
    expect(await within(carte).findByText('1 234,5 pc')).toBeInTheDocument()
    expect(within(carte).getByText('Stock bas')).toBeInTheDocument()
    expect(within(carte).getByText("Seuil d'alerte : 2 000 pc")).toBeInTheDocument()
    expect(within(carte).getByText('Coût unitaire moyen : 0,50 $ · Valeur : 617,25 $')).toBeInTheDocument()
    const lignes = () =>
      within(carte)
        .getAllByRole('rowheader')
        .map((c) => c.textContent)
    expect(lignes()).toEqual(['Camion 1', 'Entrepôt'])

    await utilisateur.click(within(carte).getByRole('checkbox', { name: /Afficher tous les emplacements \(2/ }))
    expect(lignes()).toEqual(['Camion 1', 'Entrepôt', 'Camion 2', 'Vieux local (archivé)'])
  })

  it('l’employé ne voit ni coût ni valeur (l’API ne les envoie pas)', async () => {
    avecFiche(['stock.voir'], { 'GET /articles/a-1/stock': () => repondre(200, sansCouts(STOCK)) })
    afficherApp('/articles/a-1')

    const carte = await screen.findByRole('region', { name: 'Stock' })
    await within(carte).findByText('1 234,5 pc')
    expect(within(carte).queryByText(/Coût unitaire|Valeur/)).not.toBeInTheDocument()
    expect(within(carte).queryByText(/\$/)).not.toBeInTheDocument()
  })

  it('derniers mouvements : les 10 plus récents, saisie d’origine, heure dans le fuseau de l’entreprise', async () => {
    const api = avecFiche(MARIE.permissions, {
      'GET /mouvements': () =>
        repondre(200, {
          mouvements: [
            mouvement(12, { type: 'ENTREE', quantite: '75', quantiteSaisie: '3', uniteSaisie: { symbole: 'bte' } }),
            ...Array.from({ length: 11 }, (_, i) => mouvement(11 - i)),
          ],
          total: 12,
          page: 1,
          parPage: 25,
        }),
    })
    afficherApp('/articles/a-1')

    const carte = await screen.findByRole('region', { name: 'Derniers mouvements' })
    const elements = await within(carte).findAllByRole('listitem')
    expect(elements).toHaveLength(10)
    expect(elements[0]).toHaveTextContent('Entrée')
    expect(elements[0]).toHaveTextContent('+75 pc (3 bte)')
    expect(elements[0]).toHaveTextContent(/MVT-2026-000012 · 3 déc\. 2026, 14\sh\s05 · Entrepôt/)
    expect(elements[1]).toHaveTextContent('−1 pc')
    expect(within(carte).getByRole('link', { name: 'Voir tous ses mouvements (12)' })).toHaveAttribute(
      'href',
      '/mouvements?article=a-1',
    )
    expect(api.derniersParametres('GET /mouvements')).toMatchObject({ articleId: 'a-1', parPage: '25' })
  })
})
