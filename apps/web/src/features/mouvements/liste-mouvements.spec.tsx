import { fireEvent, screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { Mouvement, PageMouvements } from './types'

const ARTICLE = '0193a1b2-0000-7000-8000-000000000001'
const ENTREPOT = '0193a1b2-0000-7000-8000-0000000000e1'
const CAMION = '0193a1b2-0000-7000-8000-0000000000e2'

const mouvement = (n: number, autres: Partial<Mouvement> = {}): Mouvement => ({
  id: `m-${n}`,
  numero: `MVT-2026-${String(n).padStart(6, '0')}`,
  type: 'SORTIE',
  quantite: '-2',
  quantiteSaisie: '2',
  facteurSaisie: '1',
  commentaire: null,
  creeLe: '2026-12-03T19:05:00.000Z', // 14 h 05 à Toronto
  article: { id: ARTICLE, sku: 'ECR-12', nom: 'Écrou', uniteBase: { symbole: 'pc' } },
  emplacement: { id: ENTREPOT, nom: 'Entrepôt' },
  uniteSaisie: { id: 'u-1', nom: 'Pièce', symbole: 'pc' },
  motif: null,
  auteur: { id: 'u-1', prenom: 'Marie', nom: 'Tremblay' },
  ...autres,
})
const page = (mouvements: Mouvement[], total = mouvements.length): PageMouvements => ({
  mouvements,
  total,
  page: 1,
  parPage: 25,
})
/** Ce qu'un employé reçoit : sans coût ni valeur. */
const sansCouts = ({ coutUnitaire: _c, valeur: _v, ecartRegularisation: _e, ...m }: Mouvement): Mouvement => m

const avecMouvements = (permissions = MARIE.permissions, autres = {}) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /mouvements': () => repondre(200, page([mouvement(1)])),
    'GET /emplacements': () =>
      repondre(200, [
        { id: CAMION, nom: 'Camion 1', archive: true },
        { id: ENTREPOT, nom: 'Entrepôt', archive: false },
      ]),
    [`GET /articles/${ARTICLE}`]: () => repondre(200, { id: ARTICLE, sku: 'ECR-12', nom: 'Écrou' }),
    ...autres,
  })

const tableau = () => screen.findByRole('table')

describe('Mouvements', () => {
  it('« Mouvements » dans le menu, pour qui voit le stock (employé compris)', async () => {
    avecMouvements(['stock.voir'])
    const { utilisateur, routeur } = afficherApp('/')

    const menu = (await screen.findAllByRole('navigation', { name: 'Menu principal' }))[0]
    await utilisateur.click(within(menu).getByRole('link', { name: 'Mouvements' }))

    expect(await screen.findByRole('heading', { name: 'Mouvements', level: 1 })).toBeInTheDocument()
    expect(routeur.state.location.pathname).toBe('/mouvements')
  })

  it('une ligne : numéro, heure de l’entreprise, type et motif, article, saisie d’origine, auteur', async () => {
    avecMouvements(MARIE.permissions, {
      'GET /mouvements': () =>
        repondre(
          200,
          page([
            mouvement(2, {
              type: 'ENTREE',
              quantite: '75',
              quantiteSaisie: '3',
              facteurSaisie: '25',
              uniteSaisie: { id: 'u-2', nom: 'Boîte', symbole: 'bte' },
              motif: { id: 'mo-1', nom: 'Achat fournisseur' },
            }),
          ]),
        ),
    })
    afficherApp('/mouvements')

    const ligne = within(await tableau()).getByRole('row', { name: /MVT-2026-000002/ })
    expect(ligne).toHaveTextContent(/3 déc\. 2026, 14\sh\s05/)
    expect(ligne).toHaveTextContent('EntréeAchat fournisseur')
    expect(within(ligne).getByRole('link', { name: 'Écrou' })).toHaveAttribute('href', `/articles/${ARTICLE}`)
    expect(ligne).toHaveTextContent('+75 pc (3 bte)')
    expect(ligne).toHaveTextContent('Marie Tremblay')
  })

  it('valeurs seulement si l’API les envoie (couts.voir) ; l’employé ne voit aucun montant', async () => {
    const avecValeur = mouvement(1, { coutUnitaire: '6.25', valeur: '-12.50', ecartRegularisation: '0.00' })
    avecMouvements(MARIE.permissions, { 'GET /mouvements': () => repondre(200, page([avecValeur])) })
    afficherApp('/mouvements')
    expect(within(await tableau()).getByRole('columnheader', { name: 'Valeur' })).toBeInTheDocument()
    expect(within(await tableau()).getByRole('row', { name: /MVT-2026-000001/ })).toHaveTextContent(/[-−]12,50\s\$/)
  })

  it('l’employé : pas de colonne Valeur, aucun $', async () => {
    avecMouvements(['stock.voir'], { 'GET /mouvements': () => repondre(200, page([sansCouts(mouvement(1))])) })
    afficherApp('/mouvements')

    const table = await tableau()
    expect(within(table).queryByRole('columnheader', { name: 'Valeur' })).not.toBeInTheDocument()
    expect(within(table).queryByText(/\$/)).not.toBeInTheDocument()
  })

  it('filtres type, emplacement et période : dans l’adresse et envoyés à l’API ; page remise à 1', async () => {
    const api = avecMouvements()
    const { utilisateur, routeur } = afficherApp('/mouvements?page=2')
    await tableau()

    await utilisateur.selectOptions(screen.getByLabelText('Type'), 'Sortie')
    const emplacement = screen.getByLabelText('Emplacement')
    expect(within(emplacement).getByRole('option', { name: 'Camion 1 (archivé)' })).toBeInTheDocument()
    await utilisateur.selectOptions(emplacement, 'Entrepôt')
    fireEvent.change(screen.getByLabelText('Du'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('Au'), { target: { value: '2026-12-31' } })

    expect(routeur.state.location.search).toBe(`?emplacement=${ENTREPOT}&type=SORTIE&du=2026-12-01&au=2026-12-31`)
    expect(screen.getByLabelText('Au')).toHaveAttribute('min', '2026-12-01')
    await vi.waitFor(() =>
      expect(api.derniersParametres('GET /mouvements')).toEqual({
        page: '1',
        parPage: '25',
        emplacementId: ENTREPOT,
        type: 'SORTIE',
        du: '2026-12-01',
        au: '2026-12-31',
      }),
    )
  })

  it('l’article de l’adresse : son nom affiché, envoyé à l’API ; on peut retirer ce filtre', async () => {
    const api = avecMouvements()
    const { utilisateur, routeur } = afficherApp(`/mouvements?article=${ARTICLE}`)

    expect(await screen.findByText('Article : Écrou (ECR-12)')).toBeInTheDocument()
    await tableau()
    expect(api.derniersParametres('GET /mouvements')).toMatchObject({ articleId: ARTICLE })

    await utilisateur.click(screen.getByRole('button', { name: "Retirer le filtre d'article" }))
    expect(routeur.state.location.search).toBe('')
    expect(screen.queryByText(/Article :/)).not.toBeInTheDocument()
  })

  it('aucun résultat avec des filtres : « Effacer les filtres » revient à toute la liste', async () => {
    avecMouvements(MARIE.permissions, {
      'GET /mouvements': (_corps: unknown, parametres: URLSearchParams) =>
        repondre(200, parametres.has('type') ? page([]) : page([mouvement(1)])),
    })
    const { utilisateur, routeur } = afficherApp('/mouvements?type=AJUSTEMENT&parPage=50')

    expect(await screen.findByText('Aucun mouvement ne correspond à ces filtres.')).toBeInTheDocument()
    await utilisateur.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    expect(routeur.state.location.search).toBe('?parPage=50') // la taille de page reste
    expect(await tableau()).toBeInTheDocument()
  })

  it('sans aucun mouvement : un message, pas de bouton', async () => {
    avecMouvements(MARIE.permissions, { 'GET /mouvements': () => repondre(200, page([])) })
    afficherApp('/mouvements')

    expect(await screen.findByText("Aucun mouvement pour l'instant.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).not.toBeInTheDocument()
  })

  it('page au-delà de la dernière (adresse ancienne) : la dernière page, sans entrée d’historique', async () => {
    avecMouvements(MARIE.permissions, {
      'GET /mouvements': (_corps: unknown, parametres: URLSearchParams) =>
        repondre(200, { ...page(parametres.get('page') === '9' ? [] : [mouvement(26)], 30), page: 1 }),
    })
    const { routeur } = afficherApp('/mouvements?page=9&type=SORTIE')

    await vi.waitFor(() => expect(routeur.state.location.search).toBe('?type=SORTIE&page=2'))
    expect(await screen.findByText('26 à 30 sur 30')).toBeInTheDocument()
    expect(routeur.state.historyAction).toBe('REPLACE')
  })

  it('pages : « suivante » change l’adresse et l’appel', async () => {
    const api = avecMouvements(MARIE.permissions, {
      'GET /mouvements': () => repondre(200, page([mouvement(1)], 60)),
    })
    const { utilisateur, routeur } = afficherApp('/mouvements')

    expect(await screen.findByText('1 à 25 sur 60')).toBeInTheDocument()
    await utilisateur.click(screen.getByRole('button', { name: 'Page suivante' }))
    expect(routeur.state.location.search).toBe('?page=2')
    await vi.waitFor(() => expect(api.derniersParametres('GET /mouvements')).toMatchObject({ page: '2' }))
  })
})
