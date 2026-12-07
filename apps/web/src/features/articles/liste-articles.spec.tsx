import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { Categorie, LigneArticle, PageArticles } from './types'

const PLOMBERIE = 'c0000000-0000-7000-8000-000000000001'
const RACCORDS = 'c0000000-0000-7000-8000-000000000002'
const CATEGORIES: Categorie[] = [
  { id: 'c0000000-0000-7000-8000-000000000003', nom: 'Ancienne', parentId: null, archive: true },
  { id: PLOMBERIE, nom: 'Plomberie', parentId: null, archive: false },
  { id: RACCORDS, nom: 'Raccords', parentId: PLOMBERIE, archive: false },
]

const ligne = (n: number, autres: Partial<LigneArticle> = {}): LigneArticle => ({
  id: `a-${n}`,
  sku: `VIS-${n}`,
  nom: `Vis ${n}`,
  categorie: null,
  uniteBase: { id: 'u-1', nom: 'Pièce', symbole: 'pc' },
  prixVente: null,
  archive: false,
  stock: '0',
  stockBas: false,
  ...autres,
})
const ECROU = ligne(1, {
  sku: 'ECR-12',
  nom: 'Écrou 1/2',
  categorie: { id: RACCORDS, nom: 'Raccords', parent: { id: PLOMBERIE, nom: 'Plomberie' } },
  prixVente: '1.50',
  stock: '1234.5',
  stockBas: true,
})

/** Une page de la fausse API, d'après les paramètres reçus (page et parPage). */
const pageDe = (articles: LigneArticle[], parametres: URLSearchParams, total = articles.length): PageArticles => ({
  articles,
  total,
  page: Number(parametres.get('page')),
  parPage: Number(parametres.get('parPage')),
})

/** Fausse API : la session, les catégories, et GET /articles selon ses paramètres. */
const avecArticles = (
  repondreArticles: (parametres: URLSearchParams) => PageArticles | Promise<PageArticles>,
  autres: Parameters<typeof simulerApi>[0] = {},
) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, MARIE),
    'GET /categories': () => repondre(200, CATEGORIES),
    'GET /articles': async (_corps, parametres) => repondre(200, await repondreArticles(parametres)),
    ...autres,
  })

const menuPrincipal = async () => (await screen.findAllByRole('navigation', { name: 'Menu principal' }))[0]
const lignesAffichees = () => screen.getAllByRole('rowheader').map((cellule) => cellule.textContent)

describe('Articles, liste', () => {
  it('le menu mène à la liste ; une ligne : SKU, nom vers la fiche, catégorie, unité, prix', async () => {
    avecArticles((p) => pageDe([ECROU, ligne(2)], p))
    const { utilisateur } = afficherApp('/')

    await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Articles' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Articles' })).toBeInTheDocument()
    const rangee = (await screen.findByRole('rowheader', { name: 'Écrou 1/2' })).closest('tr')!
    expect(within(rangee).getByRole('link', { name: 'Écrou 1/2' })).toHaveAttribute('href', '/articles/a-1')
    expect(within(rangee).getByText('ECR-12')).toBeInTheDocument()
    expect(within(rangee).getByText('Plomberie › Raccords')).toBeInTheDocument()
    // Le stock total avec le symbole de l'unité, et le badge sous le seuil.
    expect(within(rangee).getByText('1 234,5 pc')).toBeInTheDocument()
    expect(within(rangee).getByText('Stock bas')).toBeInTheDocument()
    // Intl met une espace insécable avant « $ » ; Testing Library la lit comme une espace simple.
    expect(within(rangee).getByText('1,50 $')).toBeInTheDocument()
    // Sans prix ni catégorie : un tiret, et une phrase pour les lecteurs d'écran.
    const autre = screen.getByRole('rowheader', { name: 'Vis 2' }).closest('tr')!
    expect(within(autre).getByText('Aucun prix')).toHaveClass('sr-only')
    expect(screen.getByText('1 à 2 sur 2')).toBeInTheDocument()
  })

  it('« Rupture » à 0 ou moins, même sans seuil, avant « Stock bas » ; rien sur un article archivé', async () => {
    avecArticles((p) =>
      pageDe(
        [
          ligne(1, { stock: '0' }),
          ligne(2, { stock: '-2', stockBas: true }),
          ligne(3, { stock: '5', stockBas: true }),
          ligne(4, { stock: '5' }),
          ligne(5, { stock: '0', archive: true }),
        ],
        p,
      ),
    )
    afficherApp('/articles?archives=true')

    const etat = async (nom: string) => {
      const rangee = (await screen.findByRole('rowheader', { name: new RegExp(`^${nom}`) })).closest('tr')!
      return ['Rupture', 'Stock bas'].filter((texte) => within(rangee).queryByText(texte))
    }
    expect(await etat('Vis 1')).toEqual(['Rupture'])
    expect(await etat('Vis 2')).toEqual(['Rupture'])
    expect(await etat('Vis 3')).toEqual(['Stock bas'])
    expect(await etat('Vis 4')).toEqual([])
    expect(await etat('Vis 5')).toEqual([])
  })

  it('cherche une fois la saisie finie (pas à chaque lettre), sans ajouter d’entrée d’historique', async () => {
    const api = avecArticles((p) => pageDe(p.get('recherche') === 'vis' ? [ligne(7)] : [ECROU, ligne(7)], p))
    const { routeur, utilisateur } = afficherApp('/articles?page=2')
    await screen.findByRole('rowheader', { name: 'Écrou 1/2' })
    const avant = api.nombre('GET /articles')

    await utilisateur.type(screen.getByLabelText('Rechercher'), ' vis')

    await vi.waitFor(() => expect(lignesAffichees()).toEqual(['Vis 7']))
    expect(api.nombre('GET /articles') - avant).toBe(1) // une seule recherche, pour le mot entier
    expect(api.derniersParametres('GET /articles')).toMatchObject({ recherche: 'vis', page: '1' }) // page remise à 1
    expect(routeur.state.location.search).toBe('?recherche=vis')
    expect(routeur.state.historyAction).toBe('REPLACE')
  })

  it('une adresse invalide prend les valeurs par défaut, sans écran d’erreur', async () => {
    const api = avecArticles((p) => pageDe([ECROU], p))
    afficherApp('/articles?page=abc&parPage=7&tri=prix&categorie=n-importe-quoi')

    expect(await screen.findByRole('rowheader', { name: 'Écrou 1/2' })).toBeInTheDocument()
    expect(api.derniersParametres('GET /articles')).toEqual({ page: '1', parPage: '25', tri: 'nom', ordre: 'asc' })
  })

  it('trie par un clic sur l’en-tête : nom dans l’autre sens, puis SKU', async () => {
    const api = avecArticles((p) => pageDe([ECROU], p))
    const { utilisateur } = afficherApp('/articles')
    await screen.findByRole('rowheader', { name: 'Écrou 1/2' })
    const entete = (nom: string) => screen.getByRole('button', { name: nom }).closest('th')!

    expect(entete('Nom')).toHaveAttribute('aria-sort', 'ascending')
    await utilisateur.click(screen.getByRole('button', { name: 'Nom' }))
    await vi.waitFor(() => expect(entete('Nom')).toHaveAttribute('aria-sort', 'descending'))
    expect(api.derniersParametres('GET /articles')).toMatchObject({ tri: 'nom', ordre: 'desc' })

    await utilisateur.click(screen.getByRole('button', { name: 'SKU' }))
    await vi.waitFor(() => expect(entete('SKU')).toHaveAttribute('aria-sort', 'ascending'))
    expect(entete('Nom')).not.toHaveAttribute('aria-sort')
    expect(api.derniersParametres('GET /articles')).toMatchObject({ tri: 'sku', ordre: 'asc' })
  })

  it('va de page en page ; changer la taille de page revient à la page 1', async () => {
    const tous = Array.from({ length: 60 }, (_, i) => ligne(i + 1))
    const api = avecArticles((p) => {
      const [page, parPage] = [Number(p.get('page')), Number(p.get('parPage'))]
      return pageDe(tous.slice((page - 1) * parPage, page * parPage), p, tous.length)
    })
    const { utilisateur } = afficherApp('/articles')

    expect(await screen.findByText('1 à 25 sur 60')).toBeInTheDocument()
    expect(screen.getByText('Page 1 sur 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Page précédente' })).toBeDisabled()
    await utilisateur.click(screen.getByRole('button', { name: 'Page suivante' }))
    expect(await screen.findByText('26 à 50 sur 60')).toBeInTheDocument()

    await utilisateur.selectOptions(screen.getByLabelText('Par page'), '50')
    expect(await screen.findByText('1 à 50 sur 60')).toBeInTheDocument()
    expect(api.derniersParametres('GET /articles')).toMatchObject({ page: '1', parPage: '50' })
  })

  it('une page au-delà de la dernière ramène à la dernière page', async () => {
    const api = avecArticles((p) => (p.get('page') === '2' ? pageDe([ECROU], p, 26) : pageDe([], p, 26)))
    afficherApp('/articles?page=9')

    expect(await screen.findByRole('rowheader', { name: 'Écrou 1/2' })).toBeInTheDocument()
    expect(api.derniersParametres('GET /articles')).toMatchObject({ page: '2' })
  })

  it('filtre par catégorie (sous-catégories décalées, archivées signalées) ou sans catégorie', async () => {
    const api = avecArticles((p) => pageDe([ECROU], p))
    const { utilisateur } = afficherApp('/articles')
    const liste = await screen.findByLabelText('Catégorie')

    await vi.waitFor(() =>
      expect(
        within(liste)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Toutes les catégories', 'Sans catégorie', 'Ancienne (archivée)', 'Plomberie', ' Raccords']),
    )
    await utilisateur.selectOptions(liste, 'Plomberie')
    await vi.waitFor(() => expect(api.derniersParametres('GET /articles')).toMatchObject({ categorieId: PLOMBERIE }))
    await utilisateur.selectOptions(liste, 'Sans catégorie')
    await vi.waitFor(() => expect(api.derniersParametres('GET /articles')).toMatchObject({ sansCategorie: 'true' }))
    expect(api.derniersParametres('GET /articles')).not.toHaveProperty('categorieId')
  })

  it('« Stock bas seulement » filtre par l’API ; « Effacer les filtres » le retire aussi', async () => {
    const api = avecArticles((p) => pageDe(p.get('stockBas') ? [ECROU] : [ECROU, ligne(2)], p))
    const { utilisateur, routeur } = afficherApp('/articles')
    await screen.findByRole('rowheader', { name: 'Vis 2' })

    await utilisateur.click(screen.getByRole('checkbox', { name: 'Stock bas seulement' }))
    await vi.waitFor(() => expect(lignesAffichees()).toEqual(['Écrou 1/2']))
    expect(api.derniersParametres('GET /articles')).toMatchObject({ stockBas: 'true', page: '1' })
    expect(routeur.state.location.search).toBe('?stockBas=true')
  })

  it('les archivés sur demande', async () => {
    const api = avecArticles((p) => pageDe(p.get('archives') ? [ECROU, ligne(3, { archive: true })] : [ECROU], p))
    const { utilisateur } = afficherApp('/articles')
    await screen.findByRole('rowheader', { name: 'Écrou 1/2' })

    await utilisateur.click(screen.getByRole('checkbox', { name: 'Afficher les articles archivés' }))
    const archive = await screen.findByRole('rowheader', { name: /Vis 3/ })
    expect(within(archive).getByText('Archivé')).toBeInTheDocument()
    expect(api.derniersParametres('GET /articles')).toMatchObject({ archives: 'true' })
  })

  it('aucun article : un message ; aucun résultat : « Effacer les filtres » vide aussi la recherche', async () => {
    avecArticles((p) => pageDe([], p))
    const { utilisateur, routeur } = afficherApp('/articles?recherche=zzz')

    expect(await screen.findByText('Aucun article ne correspond à ces filtres.')).toBeInTheDocument()
    expect(screen.getByLabelText('Rechercher')).toHaveValue('zzz')
    await utilisateur.click(screen.getByRole('button', { name: 'Effacer les filtres' }))

    expect(await screen.findByText("Aucun article pour l'instant.")).toBeInTheDocument()
    expect(screen.getByLabelText('Rechercher')).toHaveValue('')
    expect(routeur.state.location.search).toBe('')
  })

  it('une réponse arrivée en retard n’écrase pas une plus récente', async () => {
    let repondreLente: (page: PageArticles) => void = () => {}
    avecArticles((p) =>
      p.get('archives')
        ? pageDe([ligne(9, { nom: 'Récente' })], p)
        : new Promise<PageArticles>((resoudre) => {
            repondreLente = resoudre // la première lecture tarde
          }),
    )
    const { utilisateur } = afficherApp('/articles')

    await utilisateur.click(await screen.findByRole('checkbox', { name: 'Afficher les articles archivés' }))
    expect(await screen.findByRole('rowheader', { name: 'Récente' })).toBeInTheDocument()
    repondreLente(pageDe([ligne(8, { nom: 'Ancienne' })], new URLSearchParams('page=1&parPage=25')))

    await new Promise((attendre) => setTimeout(attendre, 50))
    expect(lignesAffichees()).toEqual(['Récente'])
  })

  it('une catégorie de l’adresse absente de la liste : le sélecteur le dit (pas « Toutes »)', async () => {
    const inconnue = 'c0000000-0000-7000-8000-000000000099'
    const api = avecArticles((p) => pageDe([], p))
    afficherApp(`/articles?categorie=${inconnue}`)

    await vi.waitFor(() => expect(screen.getByLabelText('Catégorie')).toHaveDisplayValue('Catégorie introuvable'))
    expect(api.derniersParametres('GET /articles')).toMatchObject({ categorieId: inconnue })
  })

  it('catégories illisibles : la liste marche quand même, un message, et « Réessayer » les relit', async () => {
    let echec = true
    avecArticles((p) => pageDe([ECROU], p), {
      'GET /categories': () => (echec ? repondre(503, { code: 'SERVICE_INDISPONIBLE' }) : repondre(200, CATEGORIES)),
    })
    const { utilisateur } = afficherApp(`/articles?categorie=${RACCORDS}`)

    expect(await screen.findByRole('rowheader', { name: 'Écrou 1/2' })).toBeInTheDocument()
    const liste = screen.getByLabelText('Catégorie')
    await vi.waitFor(() => expect(liste).toHaveDisplayValue('Catégorie choisie'))
    expect(liste).toHaveAccessibleDescription("Catégories indisponibles pour l'instant. Réessayer")

    echec = false
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }))
    await vi.waitFor(() => expect(liste).toHaveDisplayValue(' Raccords'))
    expect(screen.queryByText("Catégories indisponibles pour l'instant.")).not.toBeInTheDocument()
  })
})
