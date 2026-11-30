import { screen, within } from '@testing-library/react'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'

const connectee = (autres = {}) => simulerApi({ 'GET /auth/moi': () => repondre(200, MARIE), ...autres })

describe('cadre de l’application', () => {
  it('montre l’entreprise, le menu principal et le contenu de la page', async () => {
    connectee()
    afficherApp('/')

    expect(await screen.findByRole('heading', { name: 'Bonjour Marie' })).toBeInTheDocument()
    expect(screen.getByText('Plomberie Tremblay')).toBeInTheDocument()
    const [menu] = screen.getAllByRole('navigation', { name: 'Menu principal' })
    expect(within(menu).getByRole('link', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', '#contenu')
  })

  it('menu du profil : nom, rôle, puis déconnexion', async () => {
    const api = connectee({ 'POST /auth/deconnexion': () => repondre(204) })
    const { routeur, utilisateur } = afficherApp('/')

    await utilisateur.click(await screen.findByRole('button', { name: 'Compte de Marie Tremblay' }))
    expect(await screen.findByText('Administrateur')).toBeInTheDocument()
    await utilisateur.click(screen.getByRole('menuitem', { name: 'Se déconnecter' }))

    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
    expect(routeur.state.location.pathname).toBe('/connexion')
    expect(api.nombre('POST /auth/deconnexion')).toBe(1)
  })

  it('sur téléphone, le menu s’ouvre dans un panneau et se ferme en naviguant', async () => {
    connectee()
    const { utilisateur } = afficherApp('/')

    await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le menu' }))
    const panneau = await screen.findByRole('dialog', { name: 'Menu principal' })
    await utilisateur.click(within(panneau).getByRole('link', { name: 'Accueil' }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('adresse inconnue : « Page introuvable », dans le cadre', async () => {
    connectee()
    afficherApp('/cette-page-n-existe-pas')

    expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeInTheDocument()
    expect(screen.getByText('Plomberie Tremblay')).toBeInTheDocument() // le menu reste là
  })
})
