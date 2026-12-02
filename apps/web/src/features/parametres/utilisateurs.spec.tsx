import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'
import type { Invitation, Personne } from './equipe'

const CREE_LE = '2026-11-20T12:00:00.000Z'
// Dans l'ordre de l'API : nom de famille, puis prénom.
const LUC: Personne = {
  id: 'u-2',
  prenom: 'Luc',
  nom: 'Gagnon',
  courriel: 'luc@plomberie-tremblay.ca',
  role: 'EMPLOYE',
  actif: true,
  derniereConnexion: null,
  creeLe: CREE_LE,
}
const EVE: Personne = { ...LUC, id: 'u-3', prenom: 'Ève', nom: 'Roy', courriel: 'eve@exemple.ca', actif: false }
const MOI: Personne = {
  ...LUC,
  id: MARIE.id,
  prenom: 'Marie',
  nom: 'Tremblay',
  courriel: MARIE.courriel,
  role: 'ADMINISTRATEUR',
  derniereConnexion: '2026-12-01T12:00:00.000Z',
}
// Midi UTC : la même date dans tous les fuseaux du Canada.
const PAUL: Invitation = {
  id: 'i-1',
  courriel: 'paul@exemple.ca',
  role: 'EMPLOYE',
  statut: 'EN_ATTENTE',
  expireLe: '2026-12-05T12:00:00.000Z',
  envoyeeLe: '2026-12-02T12:00:00.000Z',
  invitePar: { prenom: 'Marie', nom: 'Tremblay' },
}
const ZOE: Invitation = { ...PAUL, id: 'i-2', courriel: 'zoe@exemple.ca', statut: 'EXPIREE' }

/** Fausse API de l'équipe ; les invitations sont gardées en mémoire (relues après chaque action). */
const avecEquipe = (permissions = MARIE.permissions, autres: Parameters<typeof simulerApi>[0] = {}) => {
  let invitations = [PAUL, ZOE]
  return simulerApi({
    'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }),
    'GET /utilisateurs': () => repondre(200, [LUC, EVE, MOI]),
    'GET /invitations': () => repondre(200, invitations),
    'POST /invitations': (corps) => {
      const nouvelle = { ...PAUL, id: 'i-3', ...(corps as object) } as Invitation
      invitations = [nouvelle, ...invitations.filter((i) => i.courriel !== nouvelle.courriel)]
      return repondre(201, nouvelle)
    },
    ...autres,
  })
}

const sousMenu = () => screen.getByRole('navigation', { name: 'Parties des paramètres' })
const nomsEquipe = () =>
  within(screen.getAllByRole('table')[0])
    .getAllByRole('rowheader')
    .map((c) => c.textContent)

describe('Paramètres, onglet Utilisateurs', () => {
  it('visible par l’administrateur seulement ; ailleurs, « Accès refusé »', async () => {
    avecEquipe(['stock.voir', 'articles.gerer'], { 'GET /categories': () => repondre(200, []) })
    afficherApp('/parametres/utilisateurs')

    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument()
    expect(within(sousMenu()).queryByRole('link', { name: 'Utilisateurs' })).not.toBeInTheDocument()
  })

  it('l’équipe : « (vous) » sans bouton Modifier, désactivés sur demande ; les invitations et leur statut', async () => {
    avecEquipe()
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await screen.findByRole('rowheader', { name: /Luc Gagnon/ })
    expect(within(sousMenu()).getByRole('link', { name: 'Utilisateurs' })).toHaveAttribute('aria-current', 'page')
    expect(nomsEquipe()).toEqual(['Luc Gagnon', 'Marie Tremblay(vous)'])
    expect(screen.getByRole('button', { name: "Modifier l'accès de Luc Gagnon" })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Modifier l'accès de Marie/ })).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Jamais' })).toBeInTheDocument()

    await utilisateur.click(screen.getByRole('checkbox', { name: 'Afficher les comptes désactivés (1)' }))
    expect(within(screen.getByRole('rowheader', { name: /Ève Roy/ })).getByText('Désactivé')).toBeInTheDocument()

    const invitations = screen.getAllByRole('table')[1]
    expect(within(invitations).getByRole('rowheader', { name: 'paul@exemple.ca' })).toBeInTheDocument()
    expect(within(invitations).getByText('Expire le 5 déc. 2026')).toBeInTheDocument()
    expect(within(invitations).getByText('Expirée')).toBeInTheDocument()
  })

  it('inviter : le rôle choisi est expliqué ; envoi, panneau fermé, invitation ajoutée', async () => {
    const api = avecEquipe()
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: 'Inviter une personne' }))
    const panneau = await screen.findByRole('dialog', { name: 'Inviter une personne' })
    await utilisateur.type(within(panneau).getByLabelText('Courriel'), ' nina@exemple.ca ')
    await utilisateur.selectOptions(within(panneau).getByLabelText('Rôle'), 'Gestionnaire')
    expect(within(panneau).getByText(/Gère aussi les articles/)).toBeInTheDocument()
    await utilisateur.click(within(panneau).getByRole('button', { name: "Envoyer l'invitation" }))

    expect(await screen.findByText('Invitation envoyée à nina@exemple.ca.')).toBeInTheDocument()
    expect(api.dernierCorps('POST /invitations')).toEqual({ courriel: 'nina@exemple.ca', role: 'GESTIONNAIRE' })
    expect(await screen.findByRole('rowheader', { name: 'nina@exemple.ca' })).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('un courriel qui a déjà un compte : le message va sous le champ, le panneau reste ouvert', async () => {
    avecEquipe(MARIE.permissions, {
      'POST /invitations': () => repondre(409, { code: 'COURRIEL_DEJA_UTILISE' }),
    })
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: 'Inviter une personne' }))
    const panneau = await screen.findByRole('dialog', { name: 'Inviter une personne' })
    await utilisateur.type(within(panneau).getByLabelText('Courriel'), 'luc@plomberie-tremblay.ca')
    await utilisateur.click(within(panneau).getByRole('button', { name: "Envoyer l'invitation" }))

    expect(await within(panneau).findByText('Ce courriel est déjà utilisé par un compte.')).toBeInTheDocument()
    expect(within(panneau).getByLabelText('Courriel')).toHaveFocus()
  })

  it('renvoyer une invitation ; en annuler une autre après confirmation', async () => {
    const api = avecEquipe(MARIE.permissions, { 'POST /invitations/i-2/annuler': () => repondre(204) })
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: "Renvoyer l'invitation à paul@exemple.ca" }))
    expect(
      await screen.findByText('Invitation renvoyée à paul@exemple.ca : le lien précédent ne fonctionne plus.'),
    ).toBeInTheDocument()
    expect(api.dernierCorps('POST /invitations')).toEqual({ courriel: 'paul@exemple.ca', role: 'EMPLOYE' })

    await utilisateur.click(screen.getByRole('button', { name: "Annuler l'invitation de zoe@exemple.ca" }))
    expect(api.nombre('POST /invitations/i-2/annuler')).toBe(0) // rien avant la confirmation
    await utilisateur.click(screen.getByRole('button', { name: 'Oui, annuler' }))
    expect(await screen.findByText('Invitation annulée : zoe@exemple.ca.')).toBeInTheDocument()
    expect(api.nombre('POST /invitations/i-2/annuler')).toBe(1)
  })

  it('changer le rôle : la personne sera déconnectée (avertissement) ; envoi et message', async () => {
    const api = avecEquipe(MARIE.permissions, {
      'PATCH /utilisateurs/u-2': (corps) => repondre(200, { ...LUC, ...(corps as object) }),
    })
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: "Modifier l'accès de Luc Gagnon" }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'accès de Luc Gagnon" })
    expect(within(panneau).getByText(/déconnecte la personne/)).toBeInTheDocument()
    // Même rôle qu'avant : rien à enregistrer.
    expect(within(panneau).getByRole('button', { name: 'Enregistrer le rôle' })).toBeDisabled()
    await utilisateur.selectOptions(within(panneau).getByLabelText('Rôle'), 'Gestionnaire')
    // Rôle pas encore enregistré : le statut attend (sinon la saisie serait jetée).
    expect(within(panneau).getByRole('button', { name: 'Désactiver le compte' })).toBeDisabled()
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Enregistrer le rôle' }))

    expect(await screen.findByText('Nouveau rôle pour Luc Gagnon : Gestionnaire.')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /utilisateurs/u-2')).toEqual({ role: 'GESTIONNAIRE' })
  })

  it('renvoyer une invitation acceptée entre-temps : l’erreur, et la personne apparaît dans l’équipe', async () => {
    let acceptee = false
    const PAUL_INSCRIT: Personne = { ...LUC, id: 'u-4', prenom: 'Paul', nom: 'Martin', courriel: PAUL.courriel }
    avecEquipe(MARIE.permissions, {
      'GET /utilisateurs': () => repondre(200, acceptee ? [LUC, PAUL_INSCRIT, EVE, MOI] : [LUC, EVE, MOI]),
      'POST /invitations': () => {
        acceptee = true // Paul a accepté juste avant le renvoi
        return repondre(409, { code: 'INVITATION_ACCEPTEE' })
      },
    })
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: "Renvoyer l'invitation à paul@exemple.ca" }))

    expect(await screen.findByText('Cette invitation a déjà été acceptée.')).toHaveAttribute('role', 'alert')
    expect(await screen.findByRole('rowheader', { name: 'Paul Martin' })).toBeInTheDocument()
  })

  it('désactiver après confirmation ; un refus de l’API s’affiche dans le panneau', async () => {
    let refuser = true
    const api = avecEquipe(MARIE.permissions, {
      'PATCH /utilisateurs/u-2': (corps) =>
        refuser ? repondre(409, { code: 'DERNIER_ADMINISTRATEUR' }) : repondre(200, { ...LUC, ...(corps as object) }),
    })
    const { utilisateur } = afficherApp('/parametres/utilisateurs')

    await utilisateur.click(await screen.findByRole('button', { name: "Modifier l'accès de Luc Gagnon" }))
    const panneau = await screen.findByRole('dialog', { name: "Modifier l'accès de Luc Gagnon" })
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Désactiver le compte' }))
    expect(api.nombre('PATCH /utilisateurs/u-2')).toBe(0) // rien avant la confirmation
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Oui, désactiver' }))
    expect(await within(panneau).findByText(/au moins un administrateur actif/)).toHaveAttribute('role', 'alert')

    refuser = false
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Désactiver le compte' }))
    await utilisateur.click(within(panneau).getByRole('button', { name: 'Oui, désactiver' }))
    expect(await screen.findByText('Compte désactivé : Luc Gagnon.')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /utilisateurs/u-2')).toEqual({ actif: false })
  })
})
