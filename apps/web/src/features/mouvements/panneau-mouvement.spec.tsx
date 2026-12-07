import { act, screen, within } from '@testing-library/react'
import type { FicheArticle, LigneArticle } from '@/features/articles/types'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { Mouvement } from './types'

// Gestionnaire : tous les types de mouvements, et les coûts.
const GESTION = ['stock.voir', 'mouvements.creer', 'mouvements.ajuster', 'articles.gerer', 'couts.voir']
const EMPLOYE = ['stock.voir', 'mouvements.creer', 'mouvements.ajuster']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const LIGNE: LigneArticle = {
  id: 'a-1',
  sku: 'ECR-12',
  nom: 'Écrou',
  categorie: null,
  uniteBase: { id: 'u-pc', nom: 'Pièce', symbole: 'pc' },
  prixVente: null,
  archive: false,
  stock: '12',
  stockBas: false,
}
const FICHE: FicheArticle = {
  id: 'a-1',
  sku: 'ECR-12',
  nom: 'Écrou',
  description: null,
  categorie: null,
  uniteBase: { id: 'u-pc', nom: 'Pièce', symbole: 'pc', archive: false },
  prixVente: null,
  seuilAlerte: null,
  archive: false,
  codesBarres: ['0123456789012'],
  conversions: [
    { unite: { id: 'u-bte', nom: 'Boîte', symbole: 'bte', archive: false }, facteur: '25' },
    { unite: { id: 'u-gr', nom: 'Gramme', symbole: 'g', archive: false }, facteur: '0.0125' },
  ],
  creeLe: '2026-12-01T15:00:00.000Z',
  modifieLe: '2026-12-01T15:00:00.000Z',
}
/** Un article archivé : la recherche exacte le trouve (archives=true), la liste de propositions non. */
const ANCIEN: LigneArticle = { ...LIGNE, id: 'a-9', sku: 'ANC-1', nom: 'Ancien écrou', archive: true }
const CODE_ANCIEN = '9990000000001'
const ENREGISTRE = (numero = 'MVT-2026-000007'): Partial<Mouvement> => ({ id: 'm-7', numero })

/** La fausse API : recherche, code-barres exact, fiche, stock, référentiels ; POST au choix. */
const avecSaisie = (
  permissions: string[] = GESTION,
  poster: (corps: unknown) => Response | Promise<Response> = () => repondre(201, ENREGISTRE()),
  autres = {},
) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /mouvements': () => repondre(200, { mouvements: [], total: 0, page: 1, parPage: 25 }),
    'GET /emplacements': () =>
      repondre(200, [
        { id: 'em-1', nom: 'Camion 1', archive: false },
        { id: 'em-2', nom: 'Entrepôt', archive: false },
        { id: 'em-3', nom: 'Vieux local', archive: true },
      ]),
    'GET /motifs': () =>
      repondre(200, [
        { id: 'mo-1', nom: 'Achat fournisseur', type: 'ENTREE', archive: false },
        { id: 'mo-2', nom: 'Bris', type: 'SORTIE', archive: false },
        { id: 'mo-3', nom: 'Vente', type: 'SORTIE', archive: false },
        { id: 'mo-4', nom: 'Ancien motif', type: 'SORTIE', archive: true },
        { id: 'mo-5', nom: 'Inventaire', type: 'AJUSTEMENT', archive: false },
      ]),
    'GET /articles': (_corps: unknown, parametres: URLSearchParams) => {
      const code = parametres.get('codeBarres')
      const recherche = parametres.get('recherche')?.toLowerCase() ?? ''
      const archives = parametres.get('archives') === 'true'
      const trouves =
        code !== null
          ? FICHE.codesBarres.includes(code)
            ? [LIGNE]
            : code === CODE_ANCIEN && archives
              ? [ANCIEN]
              : []
          : 'écrou ecr-12'.includes(recherche)
            ? [LIGNE]
            : []
      return repondre(200, { articles: trouves, total: trouves.length, page: 1, parPage: 25 })
    },
    'GET /articles/a-1': () => repondre(200, FICHE),
    'GET /articles/a-1/stock': () =>
      repondre(200, {
        total: '12',
        seuilAlerte: null,
        stockBas: false,
        emplacements: [{ emplacement: { id: 'em-2', nom: 'Entrepôt', archive: false }, quantite: '12' }],
      }),
    'POST /mouvements': poster,
    ...autres,
  })

/** Ouvre le panneau depuis l'écran Mouvements. */
const ouvrir = async (adresse = '/mouvements') => {
  const app = afficherApp(adresse)
  await app.utilisateur.click(await screen.findByRole('button', { name: 'Nouveau mouvement' }))
  const panneau = await screen.findByRole('dialog', { name: 'Nouveau mouvement' })
  await within(panneau).findByRole('combobox', { name: 'Article' })
  return { ...app, panneau }
}

/** Tape dans « Article » puis choisit l'option proposée. */
const choisirEcrou = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur'], panneau: HTMLElement) => {
  await utilisateur.type(within(panneau).getByRole('combobox', { name: 'Article' }), 'écr')
  await utilisateur.click(await within(panneau).findByRole('option', { name: /Écrou/ }))
}

describe('Saisie d’un mouvement', () => {
  it('entrée en boîtes : conversion affichée, corps exact, une clé UUID ; la liste est relue', async () => {
    const api = avecSaisie()
    const { utilisateur, panneau } = await ouvrir()
    const lecturesAvant = api.nombre('GET /mouvements')

    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    const unite = within(panneau).getByLabelText('Unité')
    await vi.waitFor(() => expect(unite).toBeEnabled())
    await utilisateur.selectOptions(unite, 'Boîte (bte) = 25 pc')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '3')
    expect(within(panneau).getByText('Soit 75 pc')).toBeInTheDocument()
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par bte)'), '20,5')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Motif (facultatif)'), 'Achat fournisseur')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Mouvement MVT-2026-000007 enregistré.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.dernierCorps('POST /mouvements')).toEqual({
      type: 'ENTREE',
      articleId: 'a-1',
      emplacementId: 'em-2',
      quantite: '3',
      uniteId: 'u-bte',
      coutUnitaire: '20.5',
      motifId: 'mo-1',
    })
    expect(api.entetes('POST /mouvements', 'Idempotency-Key')[0]).toMatch(UUID)
    expect(api.nombre('GET /mouvements')).toBeGreaterThan(lecturesAvant)
  })

  it('douchette : le code-barres puis Entrée choisit l’article et passe à la quantité', async () => {
    const api = avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    const article = within(panneau).getByRole('combobox', { name: 'Article' })
    await utilisateur.type(article, '0123456789012{Enter}')

    await vi.waitFor(() => expect(article).toHaveValue('Écrou (ECR-12)'))
    expect(api.derniersParametres('GET /articles')).toEqual({ codeBarres: '0123456789012', archives: 'true' })
    await vi.waitFor(() => expect(within(panneau).getByLabelText('Quantité')).toHaveFocus())
    expect(api.nombre('POST /mouvements')).toBe(0) // Entrée n'envoie jamais le formulaire
  })

  it('Entrée sur un début de nom ne prend pas « le premier qui ressemble »', async () => {
    avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    const article = within(panneau).getByRole('combobox', { name: 'Article' })
    await utilisateur.type(article, 'écr')
    await within(panneau).findByRole('option', { name: /Écrou/ })
    await utilisateur.keyboard('{Enter}')

    expect(
      await within(panneau).findByText("Aucun article n'a exactement ce code-barres ou ce SKU : « écr »."),
    ).toBeInTheDocument()
    expect(article).toHaveValue('écr')
    // Aux flèches, l'option est bien choisie.
    await utilisateur.keyboard('{ArrowDown}{Enter}')
    expect(article).toHaveValue('Écrou (ECR-12)')
  })

  it('article archivé scanné : dit qu’il est archivé, rien n’est choisi, le curseur reste ; l’envoi est refusé', async () => {
    const api = avecSaisie(EMPLOYE)
    const { utilisateur, panneau } = await ouvrir()

    const article = within(panneau).getByRole('combobox', { name: 'Article' })
    await utilisateur.type(article, `${CODE_ANCIEN}{Enter}`)

    // L'employé ne peut pas restaurer : on ne le lui propose pas.
    expect(
      await within(panneau).findByText('Ancien écrou (ANC-1) est archivé : on ne peut plus y saisir de mouvement.'),
    ).toBeInTheDocument()
    expect(article).toHaveValue(CODE_ANCIEN)
    expect(article).toHaveFocus()
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(panneau).findByText('Choisissez un article dans la liste.')).toBeInTheDocument()
    expect(api.nombre('POST /mouvements')).toBe(0)
  })

  it('article archivé, pour qui peut restaurer : le message le propose', async () => {
    avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    await utilisateur.type(within(panneau).getByRole('combobox', { name: 'Article' }), `${CODE_ANCIEN}{Enter}`)
    expect(
      await within(panneau).findByText(
        /est archivé : on ne peut plus y saisir de mouvement\. Restaurez-le depuis sa fiche/,
      ),
    ).toBeInTheDocument()
  })

  it('on retape pendant la recherche exacte : sa réponse, périmée, ne choisit rien et ne déplace pas le curseur', async () => {
    let repondreCode = () => {}
    avecSaisie(GESTION, undefined, {
      'GET /articles': (_corps: unknown, parametres: URLSearchParams) =>
        parametres.has('codeBarres')
          ? new Promise<Response>((fin) => {
              repondreCode = () => fin(repondre(200, { articles: [LIGNE], total: 1, page: 1, parPage: 25 }))
            })
          : repondre(200, { articles: [], total: 0, page: 1, parPage: 25 }),
    })
    const { utilisateur, panneau } = await ouvrir()

    const article = within(panneau).getByRole('combobox', { name: 'Article' })
    await utilisateur.type(article, '0123456789012{Enter}')
    await utilisateur.type(article, '9') // la frappe continue avant la réponse
    repondreCode()

    await vi.waitFor(() => expect(within(panneau).queryByText('Recherche…')).not.toBeInTheDocument())
    expect(article).toHaveValue('01234567890129')
    expect(article).toHaveFocus()
    expect(within(panneau).getByLabelText('Quantité')).not.toHaveFocus()
  })

  it('un article déjà choisi : les flèches ne relancent pas de recherche', async () => {
    const api = avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    await choisirEcrou(utilisateur, panneau)
    const lectures = api.nombre('GET /articles')
    await utilisateur.keyboard('{ArrowDown}')
    await new Promise((fin) => setTimeout(fin, 400)) // plus que le délai de recherche

    expect(api.nombre('GET /articles')).toBe(lectures)
    expect(within(panneau).queryByRole('option', { name: /Écrou/ })).not.toBeInTheDocument()
  })

  it('aucun emplacement ni motif actif : on le dit ; le lien vers Paramètres selon les droits', async () => {
    const vides = {
      'GET /emplacements': () => repondre(200, [{ id: 'em-3', nom: 'Vieux local', archive: true }]),
      'GET /motifs': () => repondre(200, [{ id: 'mo-4', nom: 'Ancien motif', type: 'SORTIE', archive: true }]),
    }
    avecSaisie([...GESTION, 'emplacements.gerer', 'entreprise.parametrer'], undefined, vides)
    const { utilisateur, panneau } = await ouvrir()

    expect(within(panneau).getByText('Aucun emplacement actif : la saisie est impossible.')).toBeInTheDocument()
    expect(within(panneau).getByRole('link', { name: 'Créer un emplacement' })).toHaveAttribute(
      'href',
      '/parametres/emplacements',
    )
    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Sortie' }))
    expect(
      within(panneau).getByText('Aucun motif actif pour ce type : la saisie est impossible sans motif.'),
    ).toBeInTheDocument()
    expect(within(panneau).getByRole('link', { name: 'Créer un motif' })).toHaveAttribute('href', '/parametres/motifs')
  })

  it('aucun emplacement actif, pour un employé : demander à un administrateur', async () => {
    avecSaisie(EMPLOYE, undefined, { 'GET /emplacements': () => repondre(200, []) })
    const { panneau } = await ouvrir()

    expect(within(panneau).getByText("Demandez à un administrateur d'en créer un.")).toBeInTheDocument()
    expect(within(panneau).queryByRole('link', { name: 'Créer un emplacement' })).not.toBeInTheDocument()
  })

  it('sortie : motif obligatoire (seulement les motifs de sortie actifs), stock disponible affiché', async () => {
    const api = avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Sortie' }))
    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    expect(await within(panneau).findByText('Disponible à cet emplacement : 12 pc')).toBeInTheDocument()
    const motif = within(panneau).getByLabelText('Motif')
    expect(
      within(motif)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Choisir…', 'Bris', 'Vente'])
    expect(within(panneau).queryByLabelText(/Coût unitaire/)).not.toBeInTheDocument()

    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '2')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(panneau).findByText('Ce champ est obligatoire.')).toBeInTheDocument()
    expect(api.nombre('POST /mouvements')).toBe(0)

    // Changer de type vide le motif (il ne sert qu'à un type) : « Vente » ne part pas avec un ajustement.
    await utilisateur.selectOptions(motif, 'Vente')
    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Ajustement' }))
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(panneau).findByText('Ce champ est obligatoire.')).toBeInTheDocument()
    expect(api.nombre('POST /mouvements')).toBe(0)
  })

  it('conversion inexacte : signalée avant l’envoi', async () => {
    const api = avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    await choisirEcrou(utilisateur, panneau)
    const unite = within(panneau).getByLabelText('Unité')
    await vi.waitFor(() => expect(unite).toBeEnabled())
    await utilisateur.selectOptions(unite, 'Gramme (g) = 0,0125 pc')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '0,5')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(
      await within(panneau).findByText(/Ne tombe pas juste dans l'unité de base \(0,00625 pc\)/),
    ).toBeInTheDocument()
    expect(api.nombre('POST /mouvements')).toBe(0)
  })

  it('double clic sur Enregistrer : un seul envoi', async () => {
    let terminer = () => {}
    const api = avecSaisie(GESTION, () => new Promise((fin) => (terminer = () => fin(repondre(201, ENREGISTRE())))))
    const { utilisateur, panneau } = await ouvrir()

    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '1')
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par pc)'), '2')
    const bouton = within(panneau).getByRole('button', { name: 'Enregistrer' })
    // Le pire cas : deux envois avant que l'écran ait pu griser le bouton (ex. Entrée puis clic).
    act(() => {
      bouton.click()
      bouton.click()
    })
    await vi.waitFor(() => expect(api.nombre('POST /mouvements')).toBeGreaterThan(0))
    terminer()

    expect(await screen.findByText('Mouvement MVT-2026-000007 enregistré.')).toBeInTheDocument()
    expect(api.nombre('POST /mouvements')).toBe(1)
  })

  it('clé : gardée après une panne réseau (même corrigée), neuve après un refus puis une correction', async () => {
    const reponses = [
      () => Promise.reject(new TypeError('réseau coupé')),
      () => repondre(409, { code: 'STOCK_INSUFFISANT', details: { disponible: '2' } }),
      () => repondre(409, { code: 'STOCK_INSUFFISANT', details: { disponible: '2' } }),
      () => repondre(201, ENREGISTRE()),
    ]
    const api = avecSaisie(GESTION, () => (reponses.shift() ?? reponses[0])())
    const { utilisateur, panneau } = await ouvrir()
    const enregistrer = () => utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Sortie' }))
    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Motif'), 'Vente')
    const quantite = within(panneau).getByLabelText('Quantité')
    await utilisateur.type(quantite, '5')
    await enregistrer() // 1. panne réseau : on ne sait pas si c'est passé
    await within(panneau).findByRole('alert')
    await utilisateur.clear(quantite)
    await utilisateur.type(quantite, '4')
    await enregistrer() // 2. même clé, malgré la correction : refus définitif
    expect(
      await within(panneau).findByText('Stock insuffisant : 2 pc disponible à cet emplacement.'),
    ).toBeInTheDocument()
    await enregistrer() // 3. renvoyé sans changement : même clé
    await vi.waitFor(() => expect(api.nombre('POST /mouvements')).toBe(3))
    await utilisateur.clear(quantite)
    await utilisateur.type(quantite, '2')
    await enregistrer() // 4. corrigé après un refus : clé neuve

    expect(await screen.findByText('Mouvement MVT-2026-000007 enregistré.')).toBeInTheDocument()
    const [k1, k2, k3, k4] = api.entetes('POST /mouvements', 'Idempotency-Key')
    expect(k2).toBe(k1)
    expect(k3).toBe(k1)
    expect(k4).not.toBe(k1)
  })

  it('CLE_DEJA_UTILISEE : on prévient de vérifier la liste ; un nouvel envoi prend une clé neuve', async () => {
    const reponses = [() => repondre(409, { code: 'CLE_DEJA_UTILISEE' }), () => repondre(201, ENREGISTRE())]
    const api = avecSaisie(GESTION, () => (reponses.shift() ?? reponses[0])())
    const { utilisateur, panneau } = await ouvrir()

    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '1')
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par pc)'), '2')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await within(panneau).findByRole('alert')).toHaveTextContent(
      'Ce mouvement a peut-être déjà été enregistré : vérifiez la liste des mouvements avant de recommencer.',
    )
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Mouvement MVT-2026-000007 enregistré.')
    const [k1, k2] = api.entetes('POST /mouvements', 'Idempotency-Key')
    expect(k2).not.toBe(k1)
  })

  it('« Enregistrer et saisir un autre » : panneau ouvert, message annoncé, champs du suivant prêts', async () => {
    const numeros = ['MVT-2026-000007', 'MVT-2026-000008']
    const api = avecSaisie(GESTION, () => repondre(201, ENREGISTRE(numeros.shift())))
    const { utilisateur, panneau } = await ouvrir()

    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '1')
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par pc)'), '2')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer et saisir un autre' }))

    expect(await within(panneau).findByRole('status')).toHaveTextContent('Mouvement MVT-2026-000007 enregistré.')
    const article = within(panneau).getByRole('combobox', { name: 'Article' })
    await vi.waitFor(() => expect(article).toHaveFocus())
    expect(article).toHaveValue('')
    expect(within(panneau).getByLabelText('Quantité')).toHaveValue('')
    expect(within(panneau).getByLabelText('Emplacement')).toHaveValue('em-2') // gardé pour le suivant
    expect(within(panneau).getByRole('radio', { name: 'Entrée' })).toBeChecked()

    await choisirEcrou(utilisateur, panneau)
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '1')
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par pc)'), '2')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer et saisir un autre' }))
    expect(await within(panneau).findByText('Mouvement MVT-2026-000008 enregistré.')).toBeInTheDocument()
    const [k1, k2] = api.entetes('POST /mouvements', 'Idempotency-Key')
    expect(k2).not.toBe(k1)
  })

  it('l’employé : ses types seulement, et aucun montant affiché en sortie', async () => {
    avecSaisie(EMPLOYE)
    const { utilisateur, panneau } = await ouvrir()

    const types = within(panneau)
      .getAllByRole('radio')
      .map((r) => r.closest('label')?.textContent)
    expect(types).toEqual(['Entrée', 'Sortie', 'Ajustement'])
    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Sortie' }))
    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await within(panneau).findByText('Disponible à cet emplacement : 12 pc')
    expect(within(panneau).queryByText(/\$|CAD/)).not.toBeInTheDocument()
  })

  it('ajustement à la hausse d’un article sans coût : l’API le demande, le champ apparaît', async () => {
    const reponses = [() => repondre(400, { code: 'COUT_REQUIS' }), () => repondre(201, ENREGISTRE())]
    const api = avecSaisie(GESTION, () => (reponses.shift() ?? reponses[0])())
    const { utilisateur, panneau } = await ouvrir()

    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Ajustement' }))
    await choisirEcrou(utilisateur, panneau)
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Motif'), 'Inventaire')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '3')
    expect(within(panneau).queryByLabelText(/Coût unitaire/)).not.toBeInTheDocument()
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    const cout = await within(panneau).findByLabelText('Coût unitaire (par pc)')
    expect(
      within(panneau).getByText("Cet article n'a pas encore de coût : indiquez-le pour cette hausse."),
    ).toBeInTheDocument()
    await vi.waitFor(() => expect(cout).toHaveFocus())
    await utilisateur.type(cout, '4')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Mouvement MVT-2026-000007 enregistré.')
    expect(api.dernierCorps('POST /mouvements')).toMatchObject({
      type: 'AJUSTEMENT',
      sens: 'HAUSSE',
      coutUnitaire: '4',
    })
  })

  it('stock initial : l’avertissement s’affiche ; pas de motif', async () => {
    avecSaisie()
    const { utilisateur, panneau } = await ouvrir()

    await utilisateur.click(within(panneau).getByRole('radio', { name: 'Stock initial' }))
    expect(within(panneau).getByText(/une seule fois par article et par emplacement/)).toBeInTheDocument()
    expect(within(panneau).queryByLabelText(/Motif/)).not.toBeInTheDocument()
  })

  it('depuis la fiche d’un article : déjà choisi ; après l’envoi, le stock de la fiche est relu', async () => {
    const api = avecSaisie()
    const { utilisateur } = afficherApp('/articles/a-1')

    await utilisateur.click(await screen.findByRole('button', { name: 'Nouveau mouvement' }))
    const panneau = await screen.findByRole('dialog', { name: 'Nouveau mouvement' })
    expect(await within(panneau).findByRole('combobox', { name: 'Article' })).toHaveValue('Écrou (ECR-12)')
    const lecturesStock = api.nombre('GET /articles/a-1/stock')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Emplacement'), 'Entrepôt')
    await utilisateur.type(within(panneau).getByLabelText('Quantité'), '1')
    await utilisateur.type(within(panneau).getByLabelText('Coût unitaire (par pc)'), '2')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Mouvement MVT-2026-000007 enregistré.')).toBeInTheDocument()
    await vi.waitFor(() => expect(api.nombre('GET /articles/a-1/stock')).toBeGreaterThan(lecturesStock))
  })

  it('sans mouvements.creer : pas de bouton « Nouveau mouvement »', async () => {
    avecSaisie(['stock.voir'])
    afficherApp('/mouvements')

    await screen.findByRole('heading', { name: 'Mouvements', level: 1 })
    expect(screen.queryByRole('button', { name: 'Nouveau mouvement' })).not.toBeInTheDocument()
  })
})
