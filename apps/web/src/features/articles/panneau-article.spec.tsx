import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { Categorie, FicheArticle, PageArticles, Unite } from './types'

const PIECE: Unite = { id: 'u-1', nom: 'Pièce', symbole: 'pc', archive: false }
const BOITE: Unite = { id: 'u-2', nom: 'Boîte', symbole: 'bte', archive: false }
const ROULEAU: Unite = { id: 'u-3', nom: 'Rouleau', symbole: 'rl', archive: true }
const CATEGORIES: Categorie[] = [
  { id: 'c-1', nom: 'Plomberie', parentId: null, archive: false },
  { id: 'c-2', nom: 'Raccords', parentId: 'c-1', archive: false },
]
const VIDE: PageArticles = { articles: [], total: 0, page: 1, parPage: 25 }
const FICHE: FicheArticle = {
  id: 'a-1',
  sku: 'RAC-CU-12',
  nom: 'Coude cuivre 1/2 po',
  description: null,
  categorie: { id: 'c-2', nom: 'Raccords', archive: false, parent: { id: 'c-1', nom: 'Plomberie' } },
  uniteBase: PIECE,
  prixVente: '12.50',
  seuilAlerte: null,
  archive: false,
  codesBarres: ['0629999000011'],
  conversions: [{ unite: BOITE, facteur: '2.5' }],
  creeLe: '2026-12-01T15:00:00.000Z',
  modifieLe: '2026-12-02T15:00:00.000Z',
}

const avecApi = (autres: Parameters<typeof simulerApi>[0] = {}) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, MARIE),
    'GET /articles': () => repondre(200, VIDE),
    'GET /articles/a-1': () => repondre(200, FICHE),
    'GET /categories': () => repondre(200, CATEGORIES),
    'GET /unites': () => repondre(200, [PIECE, BOITE, ROULEAU]),
    'POST /articles': (corps) => repondre(201, { ...FICHE, ...(corps as object), id: 'a-2' }),
    'PATCH /articles/a-1': (corps) => repondre(200, { ...FICHE, ...(corps as object) }),
    ...autres,
  })

/** Ouvre « Nouvel article » depuis la liste ; renvoie le panneau. */
const ouvrirCreation = async () => {
  const app = afficherApp('/articles')
  await app.utilisateur.click(await screen.findByRole('button', { name: 'Nouvel article' }))
  const panneau = await screen.findByRole('dialog', { name: 'Nouvel article' })
  await within(panneau).findByLabelText('SKU') // listes de base lues
  return { ...app, panneau }
}

describe('Articles, formulaire', () => {
  it('crée un article complet : SKU en majuscules, virgule acceptée, codes et unité secondaire', async () => {
    const api = avecApi()
    const { utilisateur, panneau } = await ouvrirCreation()
    const champ = (nom: string) => within(panneau).getByLabelText(nom)

    await utilisateur.type(champ('SKU'), ' rac-cu-34 ')
    await utilisateur.type(champ('Nom'), 'Coude cuivre 3/4 po')
    await utilisateur.selectOptions(champ('Catégorie'), 'c-2')
    await utilisateur.selectOptions(champ('Unité de base'), 'Pièce (pc)')
    await utilisateur.type(champ('Prix de vente'), '3,5')
    await utilisateur.type(champ('Codes-barres'), '0629999000028{Enter}')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Ajouter une unité' }))
    await utilisateur.selectOptions(champ('Unité secondaire 1'), 'Boîte')
    await utilisateur.type(champ("Nombre de pc dans l'unité secondaire 1"), '25')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText(/Article ajouté : « Coude cuivre 3\/4 po »/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir sa fiche' })).toHaveAttribute('href', '/articles/a-2')
    expect(api.dernierCorps('POST /articles')).toEqual({
      sku: 'RAC-CU-34',
      nom: 'Coude cuivre 3/4 po',
      description: null,
      categorieId: 'c-2',
      uniteBaseId: 'u-1',
      prixVente: '3.5',
      seuilAlerte: null,
      codesBarres: ['0629999000028'],
      conversions: [{ uniteId: 'u-2', facteur: '25' }],
    })
  })

  it('codes-barres : Entrée ajoute sans enregistrer, le curseur reste ; espaces, doublons refusés ; ✕ retire', async () => {
    const api = avecApi()
    const { utilisateur, panneau } = await ouvrirCreation()
    const champ = within(panneau).getByLabelText('Codes-barres')
    const codes = () =>
      within(panneau)
        .queryAllByRole('listitem')
        .map((li) => li.textContent)

    // Une douchette tape le code puis Entrée, deux fois de suite.
    await utilisateur.type(champ, '111{Enter}222{Enter}')
    expect(codes()).toEqual(['111', '222'])
    expect(champ).toHaveFocus()
    expect(api.nombre('POST /articles')).toBe(0) // Entrée n'a pas envoyé le formulaire
    expect(within(panneau).queryByText('Ce champ est obligatoire.')).not.toBeInTheDocument() // ni tenté de l'envoyer

    await utilisateur.type(champ, '111{Enter}')
    expect(within(panneau).getByRole('alert')).toHaveTextContent('Ce code est déjà dans la liste.')
    await utilisateur.clear(champ)
    await utilisateur.type(champ, '12 34{Enter}')
    expect(within(panneau).getByRole('alert')).toHaveTextContent("Un code-barres ne contient pas d'espace.")
    expect(codes()).toEqual(['111', '222'])

    await utilisateur.click(within(panneau).getByRole('button', { name: 'Retirer le code 111' }))
    expect(codes()).toEqual(['222'])
    // Un code tapé sans Entrée est gardé en quittant le champ.
    await utilisateur.clear(champ)
    await utilisateur.type(champ, '333')
    await utilisateur.tab()
    expect(codes()).toEqual(['222', '333'])
  })

  it('refuse avant l’envoi : SKU mal formé, unité secondaire en double, facteur nul', async () => {
    const api = avecApi()
    const { utilisateur, panneau } = await ouvrirCreation()
    const champ = (nom: string) => within(panneau).getByLabelText(nom)

    await utilisateur.type(champ('SKU'), 'PIÈCE 1')
    await utilisateur.type(champ('Nom'), 'Essai')
    await utilisateur.selectOptions(champ('Unité de base'), 'Pièce (pc)')
    for (const numero of [1, 2]) {
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Ajouter une unité' }))
      await utilisateur.selectOptions(champ(`Unité secondaire ${numero}`), 'Boîte')
      await utilisateur.type(champ(`Nombre de pc dans l'unité secondaire ${numero}`), numero === 1 ? '0' : '10')
    }
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(
      await within(panneau).findByText(
        'Lettres, chiffres, point, barre oblique et tiret seulement ; commence par une lettre ou un chiffre.',
      ),
    ).toBeInTheDocument()
    expect(within(panneau).getAllByText('Cette unité est déjà choisie.')).toHaveLength(2)
    expect(within(panneau).getByText('Un nombre plus grand que 0, 4 décimales au plus.')).toBeInTheDocument()
    expect(api.nombre('POST /articles')).toBe(0)
  })

  it('SKU déjà pris par un article archivé : le message, un lien vers lui, le curseur sur le SKU', async () => {
    avecApi({
      'POST /articles': () => repondre(409, { code: 'SKU_DEJA_UTILISE', details: { id: 'a-7', archive: true } }),
    })
    const { utilisateur, panneau } = await ouvrirCreation()

    await utilisateur.type(within(panneau).getByLabelText('SKU'), 'RAC-CU-12')
    await utilisateur.type(within(panneau).getByLabelText('Nom'), 'Doublon')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Unité de base'), 'Pièce (pc)')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await within(panneau).findByText('Ce SKU appartient à un article archivé.')).toBeInTheDocument()
    expect(within(panneau).getByRole('link', { name: 'Voir cet article' })).toHaveAttribute('href', '/articles/a-7')
    await vi.waitFor(() => expect(within(panneau).getByLabelText('SKU')).toHaveFocus())
  })

  it('SKU déjà pris par un article actif : le message simple, sans lien', async () => {
    avecApi({
      'POST /articles': () => repondre(409, { code: 'SKU_DEJA_UTILISE', details: { id: 'a-7', archive: false } }),
    })
    const { utilisateur, panneau } = await ouvrirCreation()

    await utilisateur.type(within(panneau).getByLabelText('SKU'), 'RAC-CU-12')
    await utilisateur.type(within(panneau).getByLabelText('Nom'), 'Doublon')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Unité de base'), 'Pièce (pc)')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await within(panneau).findByText('Ce SKU est déjà utilisé par un autre article.')).toBeInTheDocument()
    expect(within(panneau).queryByRole('link', { name: 'Voir cet article' })).not.toBeInTheDocument()
  })

  it('code-barres déjà pris : dit par quel article, le curseur dans le champ des codes', async () => {
    avecApi({
      'PATCH /articles/a-1': () =>
        repondre(409, {
          code: 'CODE_BARRES_DEJA_UTILISE',
          details: { code: '0629999000011', id: 'a-3', sku: 'TUY-PEX-12', archive: false },
        }),
    })
    const { utilisateur } = afficherApp('/articles/a-1')
    await utilisateur.click(await screen.findByRole('button', { name: 'Modifier' }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'article" })
    await utilisateur.type(await within(panneau).findByLabelText('Nom'), ' (modèle 2)')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(
      await within(panneau).findByText("Le code 0629999000011 est déjà utilisé par l'article TUY-PEX-12."),
    ).toBeInTheDocument()
    await vi.waitFor(() => expect(within(panneau).getByLabelText('Codes-barres')).toHaveFocus())
  })

  it('modifier : unité de base verrouillée et jamais envoyée, nombres avec la virgule, message sur la fiche', async () => {
    const api = avecApi()
    const { utilisateur } = afficherApp('/articles/a-1')
    await utilisateur.click(await screen.findByRole('button', { name: 'Modifier' }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'article" })

    expect(
      await within(panneau).findByText('Pièce (pc) : ne change plus (les quantités y sont comptées).'),
    ).toBeInTheDocument()
    expect(within(panneau).queryByLabelText('Unité de base')).not.toBeInTheDocument()
    expect(within(panneau).getByLabelText('Prix de vente')).toHaveValue('12,50')
    expect(within(panneau).getByLabelText("Nombre de pc dans l'unité secondaire 1")).toHaveValue('2,5')
    await utilisateur.clear(within(panneau).getByLabelText('Prix de vente'))
    await utilisateur.type(within(panneau).getByLabelText('Prix de vente'), '13')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Article enregistré.')).toBeInTheDocument()
    const corps = api.dernierCorps('PATCH /articles/a-1') as Record<string, unknown>
    expect(corps).not.toHaveProperty('uniteBaseId')
    expect(corps).toMatchObject({ prixVente: '13', conversions: [{ uniteId: 'u-2', facteur: '2.5' }] })
  })

  it('une unité archivée n’est pas proposée, sauf si l’article l’a déjà', async () => {
    avecApi({
      'GET /articles/a-1': () =>
        repondre(200, { ...FICHE, conversions: [{ unite: ROULEAU, facteur: '100' }] } satisfies FicheArticle),
    })
    const { utilisateur } = afficherApp('/articles/a-1')
    await utilisateur.click(await screen.findByRole('button', { name: 'Modifier' }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'article" })
    const options = (liste: HTMLElement) =>
      within(liste)
        .getAllByRole('option')
        .map((o) => o.textContent)

    expect(options(await within(panneau).findByLabelText('Unité secondaire 1'))).toEqual([
      'Choisir…',
      'Boîte',
      'Rouleau',
    ])
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Ajouter une unité' }))
    expect(options(within(panneau).getByLabelText('Unité secondaire 2'))).toEqual(['Choisir…', 'Boîte', 'Rouleau'])
  })

  describe('stock de départ (création, pour qui peut saisir un mouvement)', () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    /** Fausse API d'une personne qui peut saisir ; l'ordre des envois est gardé. */
    const avecStock = (poster: () => Response | Promise<Response>) => {
      const ordre: string[] = []
      const api = avecApi({
        'GET /auth/moi': () => repondre(200, { ...MARIE, permissions: [...MARIE.permissions, 'mouvements.creer'] }),
        'GET /emplacements': () =>
          repondre(200, [
            { id: 'em-1', nom: 'Entrepôt', archive: false },
            { id: 'em-9', nom: 'Vieux local', archive: true },
          ]),
        'POST /articles': (corps) => {
          ordre.push('article')
          return repondre(201, { ...FICHE, ...(corps as object), id: 'a-2' })
        },
        'POST /mouvements': () => {
          ordre.push('mouvement')
          return poster()
        },
        'GET /articles/a-2': () => repondre(200, { ...FICHE, id: 'a-2' }),
        'GET /articles/a-2/stock': () =>
          repondre(200, { total: '0', seuilAlerte: null, stockBas: false, emplacements: [] }),
        'GET /mouvements': () => repondre(200, { mouvements: [], total: 0, page: 1, parPage: 25 }),
      })
      return { api, ordre }
    }
    /** Le minimum d'un article valide. */
    const remplirArticle = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur'], panneau: HTMLElement) => {
      await utilisateur.type(within(panneau).getByLabelText('SKU'), 'VIS-8')
      await utilisateur.type(within(panneau).getByLabelText('Nom'), 'Vis 8')
      await utilisateur.selectOptions(within(panneau).getByLabelText('Unité de base'), 'Pièce (pc)')
    }

    it('l’article, puis son stock initial : corps, clé UUID, message sur la liste', async () => {
      const { api, ordre } = avecStock(() =>
        repondre(201, { id: 'm-1', numero: 'MVT-2026-000001', quantite: '12', emplacement: { nom: 'Entrepôt' } }),
      )
      const { utilisateur, panneau } = await ouvrirCreation()

      await remplirArticle(utilisateur, panneau)
      const emplacement = within(panneau).getByLabelText('Emplacement')
      expect(within(emplacement).queryByRole('option', { name: 'Vieux local' })).not.toBeInTheDocument()
      await utilisateur.selectOptions(emplacement, 'Entrepôt')
      await utilisateur.type(within(panneau).getByLabelText('Quantité (en pc)'), '12')
      await utilisateur.type(within(panneau).getByLabelText('Coût par pc (CAD)'), '2,5')
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

      expect(await screen.findByText(/Article ajouté : « Vis 8 », avec 12 pc à Entrepôt\./)).toBeInTheDocument()
      expect(ordre).toEqual(['article', 'mouvement'])
      expect(api.dernierCorps('POST /articles')).not.toHaveProperty('stockQuantite')
      expect(api.dernierCorps('POST /mouvements')).toEqual({
        type: 'STOCK_INITIAL',
        articleId: 'a-2',
        emplacementId: 'em-1',
        quantite: '12',
        coutUnitaire: '2.5',
      })
      expect(api.entetes('POST /mouvements', 'Idempotency-Key')[0]).toMatch(UUID)
    })

    it('stock refusé : l’article reste créé une seule fois, et sa fiche s’ouvre avec la raison', async () => {
      const { api } = avecStock(() => repondre(400, { code: 'EMPLACEMENT_INVALIDE' }))
      const { utilisateur, panneau, routeur } = await ouvrirCreation()

      await remplirArticle(utilisateur, panneau)
      await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
      await utilisateur.type(within(panneau).getByLabelText('Quantité (en pc)'), '12')
      await utilisateur.type(within(panneau).getByLabelText('Coût par pc (CAD)'), '2')
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Article ajouté : « Vis 8 ». Le stock de départ n'a pas été enregistré (Cet emplacement n'existe plus ou est archivé.)",
      )
      expect(routeur.state.location.pathname).toBe('/articles/a-2')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.nombre('POST /articles')).toBe(1)
      // Lu une fois : retiré de l'historique (une actualisation ne le remontre pas), le retour vers la liste gardé.
      await vi.waitFor(() => expect(routeur.state.location.state).toEqual({ retour: '' }))
      expect(screen.getByRole('link', { name: 'Retour aux articles' })).toHaveAttribute('href', '/articles')
    })

    it('pas de réponse pour le stock : on ne sait pas s’il est passé, on le dit', async () => {
      avecStock(() => Promise.reject(new TypeError('réseau coupé')))
      const { utilisateur, panneau } = await ouvrirCreation()

      await remplirArticle(utilisateur, panneau)
      await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
      await utilisateur.type(within(panneau).getByLabelText('Quantité (en pc)'), '12')
      await utilisateur.type(within(panneau).getByLabelText('Coût par pc (CAD)'), '2')
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Le stock de départ n'a peut-être pas été enregistré (pas de réponse du serveur) : vérifiez la carte Stock",
      )
    })

    it('commencé mais incomplet : refusé avant tout envoi ; vide : l’article seul', async () => {
      const { api } = avecStock(() => repondre(201, {}))
      const { utilisateur, panneau } = await ouvrirCreation()

      await remplirArticle(utilisateur, panneau)
      await utilisateur.type(within(panneau).getByLabelText('Quantité (en pc)'), '12')
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
      expect(
        await within(panneau).findAllByText(
          'Le stock de départ est commencé : remplissez aussi ce champ, ou videz les trois.',
        ),
      ).toHaveLength(2)
      expect(api.nombre('POST /articles')).toBe(0)

      await utilisateur.clear(within(panneau).getByLabelText('Quantité (en pc)'))
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
      expect(await screen.findByText(/Article ajouté : « Vis 8 »\./)).toBeInTheDocument()
      expect(api.nombre('POST /mouvements')).toBe(0)
    })

    it('sans le droit de saisir, ou en modification : pas de stock de départ', async () => {
      avecApi()
      const { panneau } = await ouvrirCreation()
      expect(within(panneau).queryByText('Stock de départ (facultatif)')).not.toBeInTheDocument()
    })
  })

  it('fermer avec une saisie en cours demande confirmation', async () => {
    avecApi()
    const { utilisateur, panneau } = await ouvrirCreation()

    await utilisateur.type(within(panneau).getByLabelText('Nom'), 'Brouillon')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Annuler' }))

    expect(await screen.findByRole('alertdialog', { name: 'Modifications non enregistrées' })).toBeInTheDocument()
  })
})
