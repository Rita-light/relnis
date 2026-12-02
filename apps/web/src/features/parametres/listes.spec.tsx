import { act, screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'

const CAMION = { id: 'em-1', nom: 'Camion 1', type: 'VEHICULE', adresse: null, archive: false }
const ENTREPOT = { id: 'em-2', nom: 'Entrepôt principal', type: 'ENTREPOT', adresse: '12, rue du Port', archive: false }
const VIEUX_LOCAL = { id: 'em-3', nom: 'Vieux local', type: 'MAGASIN', adresse: null, archive: true }

// MARIE n'a qu'un extrait des droits : on ajoute celui de gérer les emplacements (administrateur).
const ADMINISTRATEUR = [...MARIE.permissions, 'emplacements.gerer']

/** Fausse API des emplacements : une petite liste en mémoire, que GET relit après un ajout. */
const avecEmplacements = (permissions = ADMINISTRATEUR, autres: Parameters<typeof simulerApi>[0] = {}) => {
  let lignes: object[] = [CAMION, ENTREPOT, VIEUX_LOCAL]
  return simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /emplacements': () => repondre(200, lignes),
    'POST /emplacements': (corps) => {
      const ligne = { id: 'em-4', archive: false, ...(corps as object) }
      lignes = [...lignes, ligne]
      return repondre(201, ligne)
    },
    ...autres,
  })
}

const nomsAffiches = () => screen.getAllByRole('rowheader').map((cellule) => cellule.textContent)
const options = (liste: HTMLElement) =>
  within(liste)
    .getAllByRole('option')
    .map((option) => option.textContent)

describe('Paramètres, listes de base', () => {
  it('affiche les emplacements actifs, et les archivés sur demande', async () => {
    avecEmplacements()
    const { utilisateur } = afficherApp('/parametres/emplacements')

    expect(await screen.findByRole('rowheader', { name: 'Camion 1' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Véhicule' })).toBeInTheDocument()
    expect(nomsAffiches()).toEqual(['Camion 1', 'Entrepôt principal'])

    await utilisateur.click(screen.getByRole('checkbox', { name: 'Afficher les éléments archivés (1)' }))
    const archive = screen.getByRole('rowheader', { name: /Vieux local/ })
    expect(within(archive).getByText('Archivé')).toBeInTheDocument()
  })

  it('ajoute un emplacement : envoi, panneau fermé, liste relue, message', async () => {
    const api = avecEmplacements()
    const { utilisateur } = afficherApp('/parametres/emplacements')

    await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un emplacement' }))
    const panneau = await screen.findByRole('dialog', { name: 'Nouvel emplacement' })
    await utilisateur.type(within(panneau).getByLabelText('Nom'), '  Chantier Lévis ')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Type'), 'Chantier')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Élément ajouté : « Chantier Lévis ».')).toBeInTheDocument()
    expect(api.dernierCorps('POST /emplacements')).toEqual({ nom: 'Chantier Lévis', type: 'CHANTIER', adresse: null })
    expect(await screen.findByRole('rowheader', { name: 'Chantier Lévis' })).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('nom déjà pris par un élément archivé : propose de le restaurer', async () => {
    const api = avecEmplacements(ADMINISTRATEUR, {
      'POST /emplacements': () => repondre(409, { code: 'NOM_DEJA_UTILISE', details: { id: 'em-3', archive: true } }),
      'PATCH /emplacements/em-3': () => repondre(200, { ...VIEUX_LOCAL, archive: false }),
    })
    const { utilisateur } = afficherApp('/parametres/emplacements')

    await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un emplacement' }))
    const panneau = await screen.findByRole('dialog', { name: 'Nouvel emplacement' })
    await utilisateur.type(within(panneau).getByLabelText('Nom'), 'VIEUX LOCAL')
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer' }))

    expect(await within(panneau).findByText('Ce nom appartient à un élément archivé.')).toBeInTheDocument()
    await vi.waitFor(() => expect(within(panneau).getByLabelText('Nom')).toHaveFocus()) // le curseur sur le champ refusé
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Restaurer « Vieux local »' }))

    expect(await screen.findByText('Élément restauré : « Vieux local ».')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /emplacements/em-3')).toEqual({ archive: false })
  })

  it('supprimer demande une confirmation ; refusé s’il a servi, on l’archive plutôt', async () => {
    const api = avecEmplacements(ADMINISTRATEUR, {
      'DELETE /emplacements/em-1': () => repondre(409, { code: 'ELEMENT_UTILISE' }),
      'PATCH /emplacements/em-1': (corps) => repondre(200, { ...CAMION, ...(corps as object) }),
    })
    const { utilisateur } = afficherApp('/parametres/emplacements')

    await utilisateur.click(await screen.findByRole('button', { name: 'Modifier « Camion 1 »' }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'emplacement" })
    expect(within(panneau).getByLabelText('Nom')).toHaveValue('Camion 1')

    await utilisateur.click(within(panneau).getByRole('button', { name: 'Supprimer' }))
    expect(api.nombre('DELETE /emplacements/em-1')).toBe(0) // rien avant la confirmation
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Oui, supprimer' }))
    expect(await within(panneau).findByText(/a déjà servi/)).toHaveAttribute('role', 'alert')

    await utilisateur.click(within(panneau).getByRole('button', { name: 'Archiver' }))
    expect(await screen.findByText('Élément archivé : « Camion 1 ».')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /emplacements/em-1')).toEqual({ archive: true })
  })

  describe('panneau : saisie non enregistrée', () => {
    /** Ouvre le panneau d'ajout et y tape un nom. */
    const commencerAjout = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur']) => {
      await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un emplacement' }))
      const panneau = await screen.findByRole('dialog', { name: 'Nouvel emplacement' })
      await utilisateur.type(within(panneau).getByLabelText('Nom'), 'Brouillon')
      return panneau
    }
    const repondreConfirmation = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur'], choix: string) => {
      await utilisateur.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: choix }))
      await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    }

    it('un clic à côté ne ferme pas ; Annuler et Échap demandent confirmation', async () => {
      const api = avecEmplacements()
      const { utilisateur } = afficherApp('/parametres/emplacements')
      const panneau = await commencerAjout(utilisateur)

      await utilisateur.click(document.body) // à côté du panneau
      expect(screen.getByRole('dialog', { name: 'Nouvel emplacement' })).toBeInTheDocument()

      await utilisateur.click(within(panneau).getByRole('button', { name: 'Annuler' }))
      await repondreConfirmation(utilisateur, 'Continuer la saisie')
      expect(within(panneau).getByLabelText('Nom')).toHaveValue('Brouillon')

      await utilisateur.keyboard('{Escape}')
      await repondreConfirmation(utilisateur, 'Quitter sans enregistrer')
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(api.nombre('POST /emplacements')).toBe(0)
    })

    it('sans saisie, Annuler ferme tout de suite', async () => {
      avecEmplacements()
      const { utilisateur } = afficherApp('/parametres/emplacements')

      await utilisateur.click(await screen.findByRole('button', { name: 'Ajouter un emplacement' }))
      const panneau = await screen.findByRole('dialog', { name: 'Nouvel emplacement' })
      await utilisateur.click(within(panneau).getByRole('button', { name: 'Annuler' }))

      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('changer de page avec une saisie en cours (ex. bouton Retour) demande confirmation', async () => {
      avecEmplacements()
      const { routeur, utilisateur } = afficherApp('/parametres/emplacements')
      await commencerAjout(utilisateur)

      await act(() => routeur.navigate('/'))
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
      expect(routeur.state.location.pathname).toBe('/parametres/emplacements')

      await repondreConfirmation(utilisateur, 'Quitter sans enregistrer')
      await vi.waitFor(() => expect(routeur.state.location.pathname).toBe('/'))
    })
  })

  describe('panneau : une opération à la fois', () => {
    const ouvrirCamion = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur']) => {
      await utilisateur.click(await screen.findByRole('button', { name: 'Modifier « Camion 1 »' }))
      return screen.findByRole('dialog', { name: "Modifier l'emplacement" })
    }

    it('saisie en cours : Archiver et Supprimer attendent qu’elle soit enregistrée ou annulée', async () => {
      avecEmplacements()
      const { utilisateur } = afficherApp('/parametres/emplacements')
      const panneau = await ouvrirCamion(utilisateur)
      const nom = within(panneau).getByLabelText('Nom')

      await utilisateur.type(nom, ' bis')
      expect(within(panneau).getByText("Enregistrez ou annulez d'abord vos modifications.")).toBeInTheDocument()
      expect(within(panneau).getByRole('button', { name: 'Archiver' })).toBeDisabled()
      expect(within(panneau).getByRole('button', { name: 'Supprimer' })).toBeDisabled()

      // Revenu à la valeur enregistrée : plus rien à perdre.
      await utilisateur.clear(nom)
      await utilisateur.type(nom, 'Camion 1')
      expect(within(panneau).getByRole('button', { name: 'Archiver' })).toBeEnabled()
    })

    it.each([
      ['un enregistrement', 'Enregistrer', 'Élément enregistré : « Camion 1 ».'],
      ['un archivage', 'Archiver', 'Élément archivé : « Camion 1 ».'],
    ])('pendant %s, tout le panneau est bloqué', async (_, bouton, message) => {
      let repondreEnvoi = () => {} // la fausse API répond quand le test le décide
      avecEmplacements(ADMINISTRATEUR, {
        'PATCH /emplacements/em-1': (corps) =>
          new Promise<Response>((resoudre) => {
            repondreEnvoi = () => resoudre(repondre(200, { ...CAMION, ...(corps as object) }))
          }),
      })
      const { utilisateur } = afficherApp('/parametres/emplacements')
      const panneau = await ouvrirCamion(utilisateur)

      await utilisateur.click(within(panneau).getByRole('button', { name: bouton }))

      await vi.waitFor(() => expect(within(panneau).getByLabelText('Nom')).toBeDisabled())
      for (const autre of ['Enregistrer', 'Annuler', 'Archiver', 'Supprimer']) {
        expect(within(panneau).getByRole('button', { name: autre })).toBeDisabled()
      }
      repondreEnvoi()
      expect(await screen.findByText(message)).toBeInTheDocument()
    })
  })

  it('le gestionnaire consulte les emplacements, mais gère les catégories', async () => {
    avecEmplacements(['stock.voir', 'articles.gerer'], { 'GET /categories': () => repondre(200, []) })
    const { utilisateur } = afficherApp('/parametres/emplacements')

    expect(await screen.findByRole('rowheader', { name: 'Camion 1' })).toBeInTheDocument()
    expect(screen.getByText(/seul un administrateur peut la modifier/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter|Modifier/ })).not.toBeInTheDocument()

    await utilisateur.click(screen.getByRole('link', { name: 'Catégories' }))
    expect(await screen.findByRole('button', { name: 'Ajouter une catégorie' })).toBeInTheDocument()
    expect(await screen.findByText('Aucune catégorie à afficher.')).toBeInTheDocument()
  })

  it('catégories : sous-catégories sous leur parente ; seules les principales peuvent être parentes', async () => {
    // Ordre de l'API (alphabétique) : Accessoires, Peinture, Plomberie.
    const categories = [
      { id: 'c-1', nom: 'Accessoires', parentId: 'c-3', archive: false },
      { id: 'c-2', nom: 'Peinture', parentId: null, archive: false },
      { id: 'c-3', nom: 'Plomberie', parentId: null, archive: false },
    ]
    const api = simulerApi({
      'GET /auth/moi': () => repondre(200, MARIE),
      'GET /categories': () => repondre(200, categories),
      'POST /categories': (corps) => repondre(201, { id: 'c-4', archive: false, ...(corps as object) }),
    })
    const { utilisateur } = afficherApp('/parametres/categories')

    await screen.findByRole('rowheader', { name: 'Accessoires' })
    expect(nomsAffiches()).toEqual(['Peinture', 'Plomberie', 'Accessoires'])

    // Plomberie a une sous-catégorie : elle reste principale.
    await utilisateur.click(screen.getByRole('button', { name: 'Modifier « Plomberie »' }))
    const modification = await screen.findByRole('dialog', { name: 'Modifier la catégorie' })
    expect(options(within(modification).getByLabelText('Catégorie parente'))).toEqual(['Aucune (catégorie principale)'])
    await utilisateur.click(within(modification).getByRole('button', { name: 'Annuler' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // Une sous-catégorie ne peut pas être parente.
    await utilisateur.click(screen.getByRole('button', { name: 'Ajouter une catégorie' }))
    const ajout = await screen.findByRole('dialog', { name: 'Nouvelle catégorie' })
    const parente = within(ajout).getByLabelText('Catégorie parente')
    expect(options(parente)).toEqual(['Aucune (catégorie principale)', 'Peinture', 'Plomberie'])
    await utilisateur.type(within(ajout).getByLabelText('Nom'), 'Pinceaux')
    await utilisateur.selectOptions(parente, 'Peinture')
    await utilisateur.click(within(ajout).getByRole('button', { name: 'Enregistrer' }))

    await vi.waitFor(() => expect(api.dernierCorps('POST /categories')).toEqual({ nom: 'Pinceaux', parentId: 'c-2' }))
  })

  it('motifs : rangés par type (entrée, sortie, ajustement)', async () => {
    simulerApi({
      'GET /auth/moi': () => repondre(200, MARIE),
      'GET /motifs': () =>
        repondre(200, [
          { id: 'm-1', nom: 'Achat', type: 'ENTREE', archive: false },
          { id: 'm-2', nom: 'Casse', type: 'AJUSTEMENT', archive: false },
          { id: 'm-3', nom: 'Don', type: 'SORTIE', archive: false },
          { id: 'm-4', nom: 'Vente', type: 'SORTIE', archive: false },
        ]),
    })
    afficherApp('/parametres/motifs')

    await screen.findByRole('rowheader', { name: 'Achat' })
    expect(nomsAffiches()).toEqual(['Achat', 'Don', 'Vente', 'Casse'])
  })
})
