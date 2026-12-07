// Outils partagés par les tests de l'interface.
import { StrictMode } from 'react'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, type RouteObject } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { routes } from '@/app/routes'
import type { Utilisateur } from '@/app/session/contexte-session'
import { FournisseurSession } from '@/app/session/fournisseur-session'

// Pages chargées d'avance : sinon le 1er test de chaque fichier attend leur compilation (plus d'une seconde).
// Un échec est ignoré ici : le test qui ouvre cette page le verra par le routeur.
const precharger = (liste: RouteObject[]): Promise<unknown> =>
  Promise.all(
    liste.map(async (route) => {
      if (typeof route.lazy === 'function') await route.lazy().catch(() => {})
      await precharger(route.children ?? [])
    }),
  )
await precharger(routes)

/** Une réponse de l'API, avec un corps JSON (ou sans corps). */
export const repondre = (statut: number, corps?: unknown) =>
  new Response(corps === undefined ? null : JSON.stringify(corps), {
    status: statut,
    headers: corps === undefined ? undefined : { 'Content-Type': 'application/json' },
  })

/** Profil renvoyé par GET /auth/moi dans les tests. */
export const MARIE: Utilisateur = {
  id: 'u-1',
  prenom: 'Marie',
  nom: 'Tremblay',
  courriel: 'marie@plomberie-tremblay.ca',
  role: 'ADMINISTRATEUR',
  langue: 'fr',
  theme: 'SYSTEME',
  entreprise: { id: 'e-1', nom: 'Plomberie Tremblay', devise: 'CAD', fuseauHoraire: 'America/Toronto' },
  permissions: ['stock.voir', 'articles.gerer', 'utilisateurs.gerer', 'entreprise.parametrer'], // un extrait
}

/** Une route de la fausse API ; parametres : ceux de l'adresse (ex. ?page=2). */
type Gestionnaire = (corps: unknown, parametres: URLSearchParams) => Response | Promise<Response>

/**
 * Remplace fetch par une fausse API : clé « MÉTHODE /chemin » (sans /api/v1) → réponse.
 * La clé avec ses paramètres (« GET /articles?page=2 ») passe avant celle sans paramètres.
 * Par défaut : pas de session (GET /auth/moi et le renouvellement répondent 401).
 */
export function simulerApi(routesApi: Record<string, Gestionnaire> = {}) {
  const gestionnaires: Record<string, Gestionnaire> = {
    'GET /auth/moi': () => repondre(401, { code: 'NON_AUTHENTIFIE' }),
    'POST /auth/renouveler': () => repondre(401, { code: 'SESSION_INVALIDE' }),
    ...routesApi,
  }
  const appels: { cle: string; corps: unknown; parametres: URLSearchParams; entetes: Headers }[] = []

  const fetchSimule = vi.fn(async (url: string, init?: RequestInit) => {
    const [chemin = '', requete = ''] = url.replace('/api/v1', '').split('?')
    const methode = init?.method ?? 'GET'
    const cle = `${methode} ${chemin}`
    const parametres = new URLSearchParams(requete)
    const corps: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    appels.push({ cle, corps, parametres, entetes: new Headers(init?.headers) })
    const gestionnaire = (requete && gestionnaires[`${cle}?${requete}`]) || gestionnaires[cle]
    return gestionnaire ? gestionnaire(corps, parametres) : repondre(404, { code: 'INTROUVABLE' })
  })
  vi.stubGlobal('fetch', fetchSimule)

  return {
    /** Nombre d'appels à une route (sans ses paramètres), ex. nombre('POST /auth/inscription'). */
    nombre: (cle: string) => appels.filter((a) => a.cle === cle).length,
    /** Corps envoyé au dernier appel de cette route. */
    dernierCorps: (cle: string) => appels.findLast((a) => a.cle === cle)?.corps,
    /** Valeur d'un en-tête à chaque appel de cette route, dans l'ordre (ex. les Idempotency-Key). */
    entetes: (cle: string, nom: string) => appels.filter((a) => a.cle === cle).map((a) => a.entetes.get(nom)),
    /** Paramètres d'adresse du dernier appel de cette route (ex. { page: '2' }). */
    derniersParametres: (cle: string) =>
      Object.fromEntries(appels.findLast((a) => a.cle === cle)?.parametres ?? new URLSearchParams()),
  }
}

/** Monte toute l'application (session + vraies routes) à l'adresse donnée, en StrictMode comme main.tsx. */
export function afficherApp(adresse: string) {
  const routeur = createMemoryRouter(routes, { initialEntries: [adresse] })
  render(
    <StrictMode>
      <FournisseurSession>
        <RouterProvider router={routeur} />
      </FournisseurSession>
    </StrictMode>,
  )
  return { routeur, utilisateur: userEvent.setup() }
}
