import { render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { MARIE, repondre, simulerApi } from '@/test/outils'
import { usePeut } from './contexte-session'
import { FournisseurSession } from './fournisseur-session'
import { RoutePermise, RoutePrivee } from './routes-gardees'

// Un bouton affiché seulement si l'action est permise.
function BoutonArticles() {
  return usePeut('articles.gerer') ? <button type="button">Ajouter un article</button> : null
}

// Vraie session et vraies gardes : un écran réservé à 'articles.gerer', un autre libre.
const afficher = (adresse: string, permissions: string[]) => {
  simulerApi({ 'GET /auth/moi': () => repondre(200, { ...MARIE, permissions }) })
  const routeur = createMemoryRouter(
    [
      {
        element: <RoutePrivee />,
        children: [
          { path: '/', element: <BoutonArticles /> },
          {
            element: <RoutePermise action="articles.gerer" />,
            children: [{ path: '/articles', element: <h1>Articles</h1> }],
          },
        ],
      },
    ],
    { initialEntries: [adresse] },
  )
  render(
    <FournisseurSession>
      <RouterProvider router={routeur} />
    </FournisseurSession>,
  )
}

describe('permissions dans l’interface', () => {
  it('usePeut montre ce qui est permis…', async () => {
    afficher('/', ['articles.gerer'])
    expect(await screen.findByRole('button', { name: 'Ajouter un article' })).toBeInTheDocument()
  })

  it('… et cache ce qui ne l’est pas', async () => {
    afficher('/', ['stock.voir'])
    // Attend la fin du chargement de la session (l'écran se vide une fois connectée).
    await vi.waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Ajouter un article' })).not.toBeInTheDocument()
  })

  it('un écran permis s’affiche', async () => {
    afficher('/articles', ['articles.gerer'])
    expect(await screen.findByRole('heading', { name: 'Articles' })).toBeInTheDocument()
  })

  it('un écran interdit affiche « Accès refusé », avec un lien vers l’accueil', async () => {
    afficher('/articles', ['stock.voir'])

    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Articles' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Retour à l'accueil" })).toHaveAttribute('href', '/')
  })
})
