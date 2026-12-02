import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { FicheArticle, PageArticles } from './types'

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
    },
  ],
  total: 1,
  page: 1,
  parPage: 25,
}

/** Fausse API : la fiche (modifiable en mémoire par PATCH), la liste, les listes de base. */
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
})
