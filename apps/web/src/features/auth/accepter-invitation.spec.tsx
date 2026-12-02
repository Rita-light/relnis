import { screen } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'

const APERCU = {
  courriel: 'luc@plomberie-tremblay.ca',
  role: 'GESTIONNAIRE',
  entreprise: { nom: 'Plomberie Tremblay' },
  invitePar: { prenom: 'Marie', nom: 'Tremblay' },
  expireLe: '2026-12-05T12:00:00.000Z',
}
const LUC = { ...MARIE, id: 'u-9', prenom: 'Luc', nom: 'Gagnon', courriel: APERCU.courriel, role: 'GESTIONNAIRE' }
const MOT_DE_PASSE = 'une phrase vraiment solide pour 2027'

/**
 * Fausse API : personne n'est connecté, jusqu'à l'acceptation (qui connecte Luc).
 * « autres » remplace ou ajoute des routes.
 */
const avecInvitation = (autres: Parameters<typeof simulerApi>[0] = {}) => {
  let connecte = false
  return simulerApi({
    'GET /auth/moi': () => (connecte ? repondre(200, LUC) : repondre(401, { code: 'NON_AUTHENTIFIE' })),
    'POST /auth/apercu-invitation': () => repondre(200, APERCU),
    'POST /auth/accepter-invitation': () => {
      connecte = true
      return repondre(200, { utilisateur: { id: LUC.id } })
    },
    ...autres,
  })
}

// Collé d'un coup plutôt que tapé : la jauge ne se recalcule qu'une fois (plus rapide, même résultat).
const saisirMotDePasse = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur']) => {
  await utilisateur.click(screen.getByLabelText('Mot de passe'))
  await utilisateur.paste(MOT_DE_PASSE)
}

const remplir = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur']) => {
  await utilisateur.type(await screen.findByLabelText('Prénom'), 'Luc')
  await utilisateur.type(screen.getByLabelText('Nom'), 'Gagnon')
  await saisirMotDePasse(utilisateur)
  await utilisateur.click(screen.getByRole('checkbox'))
  await utilisateur.click(screen.getByRole('button', { name: 'Créer mon compte' }))
}

describe('Accepter une invitation', () => {
  it('montre l’entreprise, qui invite et le rôle ; crée le compte, connecte et ouvre l’accueil', async () => {
    const api = avecInvitation()
    const { routeur, utilisateur } = afficherApp('/invitation?jeton=abc')

    expect(await screen.findByRole('heading', { name: 'Rejoindre Plomberie Tremblay' })).toBeInTheDocument()
    expect(screen.getByText(/Marie Tremblay vous invite .* avec le rôle Gestionnaire/)).toBeInTheDocument()
    expect(screen.getByLabelText('Courriel')).toHaveValue(APERCU.courriel)
    await remplir(utilisateur)

    expect(await screen.findByRole('heading', { name: 'Bonjour Luc' })).toBeInTheDocument()
    expect(routeur.state.location.pathname).toBe('/')
    expect(api.dernierCorps('POST /auth/accepter-invitation')).toEqual({
      jeton: 'abc',
      prenom: 'Luc',
      nom: 'Gagnon',
      motDePasse: MOT_DE_PASSE,
      accepteConditions: true,
    })
  })

  it('les conditions non cochées : refusé avant l’envoi', async () => {
    const api = avecInvitation()
    const { utilisateur } = afficherApp('/invitation?jeton=abc')

    await utilisateur.type(await screen.findByLabelText('Prénom'), 'Luc')
    await utilisateur.type(screen.getByLabelText('Nom'), 'Gagnon')
    await saisirMotDePasse(utilisateur)
    await utilisateur.click(screen.getByRole('button', { name: 'Créer mon compte' }))

    expect(await screen.findByText('Vous devez accepter pour créer votre compte.')).toBeInTheDocument()
    expect(api.nombre('POST /auth/accepter-invitation')).toBe(0)
  })

  it('mot de passe refusé par l’API : le message va sous le champ, le curseur dessus', async () => {
    avecInvitation({
      'POST /auth/accepter-invitation': () => repondre(400, { code: 'MOT_DE_PASSE_TROP_FAIBLE' }),
    })
    const { utilisateur } = afficherApp('/invitation?jeton=abc')

    await remplir(utilisateur)

    expect(await screen.findByText(/trop facile à deviner/)).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByLabelText('Mot de passe')).toHaveFocus())
  })

  it.each([
    ['expiré', 400, 'JETON_EXPIRE', 'Ce lien a expiré. Demandez-en un nouveau.'],
    ['déjà utilisé', 400, 'JETON_INVALIDE', "Ce lien n'est pas valide ou a déjà servi."],
  ])('lien %s : l’explication, sans formulaire', async (_, statut, code, message) => {
    avecInvitation({ 'POST /auth/apercu-invitation': () => repondre(statut, { code }) })
    afficherApp('/invitation?jeton=abc')

    expect(await screen.findByRole('heading', { name: 'Invitation non valable' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByText(/Demandez une nouvelle invitation/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Créer mon compte' })).not.toBeInTheDocument()
  })

  it('le courriel a déjà un compte : propose de se connecter', async () => {
    avecInvitation({
      'POST /auth/apercu-invitation': () => repondre(409, { code: 'COURRIEL_DEJA_UTILISE' }),
    })
    afficherApp('/invitation?jeton=abc')

    expect(await screen.findByText(/a déjà un compte Relnis/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/connexion')
  })

  it('le lien devient invalide à l’envoi (déjà accepté ailleurs) : l’explication remplace le formulaire', async () => {
    avecInvitation({
      'POST /auth/accepter-invitation': () => repondre(400, { code: 'JETON_INVALIDE' }),
    })
    const { utilisateur } = afficherApp('/invitation?jeton=abc')

    await remplir(utilisateur)

    expect(await screen.findByRole('heading', { name: 'Invitation non valable' })).toBeInTheDocument()
  })

  it('sans jeton dans l’adresse : lien invalide, sans appeler l’API', async () => {
    const api = avecInvitation()
    afficherApp('/invitation')

    expect(await screen.findByRole('heading', { name: 'Invitation non valable' })).toBeInTheDocument()
    expect(api.nombre('POST /auth/apercu-invitation')).toBe(0)
  })

  it('quelqu’un est déjà connecté : propose de se déconnecter, puis le formulaire apparaît', async () => {
    let connecte = true
    const api = simulerApi({
      'GET /auth/moi': () => (connecte ? repondre(200, MARIE) : repondre(401, { code: 'NON_AUTHENTIFIE' })),
      'POST /auth/deconnexion': () => {
        connecte = false
        return repondre(204)
      },
      'POST /auth/apercu-invitation': () => repondre(200, APERCU),
    })
    const { utilisateur } = afficherApp('/invitation?jeton=abc')

    expect(await screen.findByRole('heading', { name: 'Une session est déjà ouverte' })).toBeInTheDocument()
    expect(screen.getByText(/connecté au compte de Marie Tremblay/)).toBeInTheDocument()
    await utilisateur.click(screen.getByRole('button', { name: 'Se déconnecter' }))

    expect(await screen.findByRole('heading', { name: 'Rejoindre Plomberie Tremblay' })).toBeInTheDocument()
    expect(api.nombre('POST /auth/deconnexion')).toBe(1)
  })
})
