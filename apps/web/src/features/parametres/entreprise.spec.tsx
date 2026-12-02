import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { ParametresEntreprise } from './entreprise-choix'

const PARAMETRES: ParametresEntreprise = {
  id: 'e-1',
  nom: 'Plomberie Tremblay',
  adresse: null,
  pays: 'CA',
  region: 'QC',
  langue: 'fr',
  fuseauHoraire: 'America/Toronto',
  devise: 'CAD',
  methodeValorisation: 'COUT_MOYEN',
  seuilApprobation: '100.00',
  stockNegatifAutorise: false,
  finExerciceMois: 12,
  finExerciceJour: 31,
}

// Fausse API : comme la vraie, PATCH renvoie tous les paramètres, montant avec 2 décimales.
const avecEntreprise = (permissions = MARIE.permissions, autres = {}) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /entreprise': () => repondre(200, PARAMETRES),
    'PATCH /entreprise': (corps) => {
      const recu = corps as Partial<ParametresEntreprise>
      return repondre(200, { ...PARAMETRES, ...recu, seuilApprobation: Number(recu.seuilApprobation).toFixed(2) })
    },
    ...autres,
  })

const menuPrincipal = async () => (await screen.findAllByRole('navigation', { name: 'Menu principal' }))[0]

describe('Paramètres, onglet Entreprise', () => {
  it('« Paramètres » dans le menu ouvre l’onglet Entreprise', async () => {
    avecEntreprise()
    const { routeur, utilisateur } = afficherApp('/')

    await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Paramètres' }))

    expect(await screen.findByRole('heading', { name: 'Paramètres', level: 1 })).toBeInTheDocument()
    expect(await screen.findByLabelText("Nom de l'entreprise")).toHaveValue('Plomberie Tremblay')
    expect(routeur.state.location.pathname).toBe('/parametres/entreprise')
    expect(within(await menuPrincipal()).getByRole('link', { name: 'Paramètres' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('l’employé ne voit pas « Paramètres » ; l’adresse tapée affiche « Accès refusé »', async () => {
    avecEntreprise(['stock.voir', 'mouvements.creer'])
    afficherApp('/parametres')

    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument()
    expect(within(await menuPrincipal()).queryByRole('link', { name: 'Paramètres' })).not.toBeInTheDocument()
  })

  it('l’administrateur enregistre ; virgule acceptée ; la barre du haut suit le nouveau nom', async () => {
    const api = avecEntreprise()
    const { utilisateur } = afficherApp('/parametres/entreprise')

    const nom = await screen.findByLabelText("Nom de l'entreprise")
    await utilisateur.clear(nom)
    await utilisateur.type(nom, 'Plomberie Tremblay inc.')
    await utilisateur.selectOptions(screen.getByLabelText('Province ou territoire'), 'Ontario')
    const seuil = screen.getByLabelText("Seuil d'approbation")
    expect(seuil).toHaveValue('100,00')
    await utilisateur.clear(seuil)
    await utilisateur.type(seuil, '250,5')
    await utilisateur.click(screen.getByRole('radio', { name: 'Premier entré, premier sorti (PEPS)' }))
    await utilisateur.click(screen.getByRole('checkbox', { name: 'Permettre le stock négatif' }))
    await utilisateur.selectOptions(screen.getByLabelText('Mois'), 'mars')
    await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }))

    expect(await screen.findByText('Les paramètres sont enregistrés.')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /entreprise')).toEqual({
      nom: 'Plomberie Tremblay inc.',
      adresse: null, // vide : effacée
      region: 'ON',
      langue: 'fr',
      fuseauHoraire: 'America/Toronto',
      devise: 'CAD',
      methodeValorisation: 'PEPS',
      seuilApprobation: '250.5', // le point, comme l'attend l'API
      stockNegatifAutorise: true,
      finExerciceMois: 3,
      finExerciceJour: 31,
    })
    expect(seuil).toHaveValue('250,50') // tel que renvoyé par l'API
    expect(screen.getByText('Plomberie Tremblay inc.')).toBeInTheDocument() // barre du haut
  })

  it('une nouvelle devise suit tout de suite dans les prix affichés (articles)', async () => {
    const article = {
      id: 'a-1',
      sku: 'ECR-12',
      nom: 'Écrou',
      categorie: null,
      uniteBase: { id: 'u-1', nom: 'Pièce', symbole: 'pc' },
      prixVente: '1.50',
      archive: false,
    }
    avecEntreprise(MARIE.permissions, {
      'GET /categories': () => repondre(200, []),
      'GET /articles': () => repondre(200, { articles: [article], total: 1, page: 1, parPage: 25 }),
    })
    const { utilisateur } = afficherApp('/parametres/entreprise')

    await utilisateur.selectOptions(await screen.findByLabelText('Devise'), 'Dollar américain (USD)')
    await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }))
    expect(await screen.findByText('Les paramètres sont enregistrés.')).toBeInTheDocument()
    await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Articles' }))

    expect(await screen.findByText('1,50 $ US')).toBeInTheDocument()
  })

  it('février : 28 jours au plus ; le 31 devient le 28', async () => {
    avecEntreprise()
    const { utilisateur } = afficherApp('/parametres/entreprise')

    await utilisateur.selectOptions(await screen.findByLabelText('Mois'), 'février')

    const jour = screen.getByLabelText('Jour')
    expect(jour).toHaveValue('28')
    expect(within(jour).getAllByRole('option')).toHaveLength(28)
  })

  it('un montant mal écrit est refusé avant l’envoi', async () => {
    const api = avecEntreprise()
    const { utilisateur } = afficherApp('/parametres/entreprise')

    const seuil = await screen.findByLabelText("Seuil d'approbation")
    await utilisateur.clear(seuil)
    await utilisateur.type(seuil, '12,345')
    await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }))

    expect(await screen.findByText(/Entrez un montant de 0 ou plus/)).toBeInTheDocument()
    expect(seuil).toHaveFocus()
    expect(api.nombre('PATCH /entreprise')).toBe(0)
  })

  it('pendant l’envoi, le formulaire est bloqué : la réponse ne peut pas effacer une frappe', async () => {
    let repondreEnvoi = () => {} // la fausse API répond quand le test le décide
    avecEntreprise(MARIE.permissions, {
      'PATCH /entreprise': () =>
        new Promise<Response>((resoudre) => {
          repondreEnvoi = () => resoudre(repondre(200, PARAMETRES))
        }),
    })
    const { utilisateur } = afficherApp('/parametres/entreprise')

    const nom = await screen.findByLabelText("Nom de l'entreprise")
    await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }))

    await vi.waitFor(() => expect(nom).toBeDisabled())
    expect(screen.getByLabelText('Devise')).toBeDisabled()
    repondreEnvoi()
    expect(await screen.findByText('Les paramètres sont enregistrés.')).toBeInTheDocument()
    expect(nom).toBeEnabled()
  })

  it('le gestionnaire consulte sans pouvoir modifier', async () => {
    avecEntreprise(['stock.voir', 'articles.gerer'])
    afficherApp('/parametres/entreprise')

    expect(await screen.findByText(/seul un administrateur peut la modifier/)).toBeInTheDocument()
    expect(screen.getByLabelText("Nom de l'entreprise")).toBeDisabled()
    expect(screen.getByLabelText('Devise')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Enregistrer les paramètres' })).not.toBeInTheDocument()
  })

  describe('saisie non enregistrée', () => {
    /** Ce que fait le navigateur avant de fermer l'onglet : vrai s'il doit avertir. */
    const navigateurAvertit = () => {
      const evenement = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(evenement)
      return evenement.defaultPrevented
    }

    it('quitter l’écran demande confirmation ; « Continuer la saisie » garde les changements', async () => {
      avecEntreprise()
      const { routeur, utilisateur } = afficherApp('/parametres/entreprise')

      const nom = await screen.findByLabelText("Nom de l'entreprise")
      await utilisateur.type(nom, ' inc.')
      await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Accueil' }))

      const confirmation = await screen.findByRole('alertdialog', { name: 'Modifications non enregistrées' })
      await utilisateur.click(within(confirmation).getByRole('button', { name: 'Continuer la saisie' }))
      await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(routeur.state.location.pathname).toBe('/parametres/entreprise')
      expect(nom).toHaveValue('Plomberie Tremblay inc.')

      await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Accueil' }))
      await utilisateur.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitter sans enregistrer' }),
      )
      await vi.waitFor(() => expect(routeur.state.location.pathname).toBe('/'))
    })

    it('sans changement, ou une fois enregistré, on quitte sans question', async () => {
      avecEntreprise()
      const { routeur, utilisateur } = afficherApp('/parametres/entreprise')

      await utilisateur.type(await screen.findByLabelText("Nom de l'entreprise"), ' inc.')
      await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }))
      await screen.findByText('Les paramètres sont enregistrés.')
      await utilisateur.click(within(await menuPrincipal()).getByRole('link', { name: 'Accueil' }))

      await vi.waitFor(() => expect(routeur.state.location.pathname).toBe('/'))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('le navigateur avertit avant de fermer l’onglet, seulement s’il y a des changements', async () => {
      avecEntreprise()
      const { utilisateur } = afficherApp('/parametres/entreprise')

      const nom = await screen.findByLabelText("Nom de l'entreprise")
      expect(navigateurAvertit()).toBe(false)
      await utilisateur.type(nom, ' inc.')
      expect(navigateurAvertit()).toBe(true)
    })
  })

  it('si la lecture échoue : le message, puis « Réessayer » relit', async () => {
    let enPanne = true
    avecEntreprise(MARIE.permissions, {
      'GET /entreprise': () => (enPanne ? repondre(503, { code: 'SERVICE_INDISPONIBLE' }) : repondre(200, PARAMETRES)),
    })
    const { utilisateur } = afficherApp('/parametres/entreprise')

    expect(await screen.findByText(/Le service est momentanément indisponible/)).toBeInTheDocument()
    enPanne = false
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(await screen.findByLabelText("Nom de l'entreprise")).toHaveValue('Plomberie Tremblay')
  })
})
