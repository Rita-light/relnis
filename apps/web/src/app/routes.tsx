import { Navigate, Outlet, ScrollRestoration, type RouteObject } from 'react-router'
import type { NomDocument } from '@/features/legal/documents'
import { ACTIONS_PARAMETRES } from '@/features/parametres/acces'
import { Chargement } from './chargement'
import { ErreurApplication } from './erreur-application'
import { PageIntrouvable } from './page-introuvable'
import { RoutePermise, RoutePrivee, RouteVisiteur } from './session/routes-gardees'

// Chaque page est un fichier à part, téléchargé à sa première ouverture (et non au démarrage).
// lazy en forme fonction : la forme objet est vidée après usage et ne servirait qu'au premier routeur.
const miseEnPageAuth = async () => ({ Component: (await import('@/features/auth/mise-en-page-auth')).MiseEnPageAuth })
const pageLegale = (document: NomDocument) => async () => {
  const { PageLegale } = await import('@/features/legal/page-legale')
  return { element: <PageLegale document={document} /> }
}
const listeDeBase = (nom: 'Emplacements' | 'Categories' | 'Unites' | 'Motifs') => async () => ({
  Component: (await import('@/features/parametres/listes'))[nom],
})

// Chaque page est rangée sous la garde qui la protège (main.tsx et les tests montent ces routes).
export const routes: RouteObject[] = [
  {
    // Racine : une nouvelle page s'ouvre en haut ; le retour arrière retrouve la position d'avant.
    element: (
      <>
        <Outlet />
        <ScrollRestoration />
      </>
    ),
    hydrateFallbackElement: <Chargement />, // pendant le téléchargement de la première page
    errorElement: <ErreurApplication />, // page qui plante ou fichier introuvable
    children: [
      {
        element: <RouteVisiteur />,
        children: [
          {
            lazy: miseEnPageAuth,
            children: [
              {
                path: '/connexion',
                lazy: async () => ({ Component: (await import('@/features/auth/connexion')).Connexion }),
              },
              {
                path: '/inscription',
                lazy: async () => ({ Component: (await import('@/features/auth/inscription')).Inscription }),
              },
              {
                path: '/courriel-envoye',
                lazy: async () => ({ Component: (await import('@/features/auth/courriel-envoye')).CourrielEnvoye }),
              },
              {
                path: '/mot-de-passe-oublie',
                lazy: async () => ({
                  Component: (await import('@/features/auth/mot-de-passe-oublie')).MotDePasseOublie,
                }),
              },
            ],
          },
        ],
      },
      // Liens reçus par courriel : ouverts qu'on soit connecté ou non.
      {
        lazy: miseEnPageAuth,
        children: [
          {
            path: '/verifier-courriel',
            lazy: async () => ({ Component: (await import('@/features/auth/verifier-courriel')).VerifierCourriel }),
          },
          {
            path: '/invitation',
            lazy: async () => ({
              Component: (await import('@/features/auth/accepter-invitation')).AccepterInvitation,
            }),
          },
          {
            path: '/nouveau-mot-de-passe',
            lazy: async () => ({
              Component: (await import('@/features/auth/nouveau-mot-de-passe')).NouveauMotDePasse,
            }),
          },
        ],
      },
      // Pages légales : publiques (on doit pouvoir les lire avant de créer un compte).
      { path: '/conditions', lazy: pageLegale('conditions') },
      { path: '/confidentialite', lazy: pageLegale('confidentialite') },
      {
        element: <RoutePrivee />,
        children: [
          {
            // Cadre commun (menu, barre du haut) de tous les écrans connectés.
            lazy: async () => ({ Component: (await import('./cadre/cadre-application')).CadreApplication }),
            children: [
              { path: '/', lazy: async () => ({ Component: (await import('@/features/accueil/accueil')).Accueil }) },
              // Pour tout le monde : chacun ne modifie que son propre profil.
              { path: '/profil', lazy: async () => ({ Component: (await import('@/features/profil/profil')).Profil }) },
              // Écran réservé à une action : { element: <RoutePermise action="…" />, children: [ … ] }.
              {
                element: <RoutePermise action="stock.voir" />,
                children: [
                  {
                    path: '/articles',
                    lazy: async () => ({
                      Component: (await import('@/features/articles/liste-articles')).ListeArticles,
                    }),
                  },
                  {
                    path: '/articles/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/articles/fiche-article')).FicheArticle,
                    }),
                  },
                  {
                    path: '/mouvements',
                    lazy: async () => ({
                      Component: (await import('@/features/mouvements/liste-mouvements')).ListeMouvements,
                    }),
                  },
                ],
              },
              {
                element: <RoutePermise action={ACTIONS_PARAMETRES} />,
                children: [
                  {
                    path: '/parametres',
                    lazy: async () => ({ Component: (await import('@/features/parametres/parametres')).Parametres }),
                    children: [
                      { index: true, element: <Navigate to="entreprise" replace /> },
                      {
                        path: 'entreprise',
                        lazy: async () => ({
                          Component: (await import('@/features/parametres/entreprise')).Entreprise,
                        }),
                      },
                      // L'équipe : administrateur seulement (verrou de la grille, côté API).
                      {
                        element: <RoutePermise action="utilisateurs.gerer" />,
                        children: [
                          {
                            path: 'utilisateurs',
                            lazy: async () => ({
                              Component: (await import('@/features/parametres/utilisateurs')).Utilisateurs,
                            }),
                          },
                        ],
                      },
                      // Les 4 listes de base : un seul fichier, téléchargé à la première ouverture de l'une d'elles.
                      { path: 'emplacements', lazy: listeDeBase('Emplacements') },
                      { path: 'categories', lazy: listeDeBase('Categories') },
                      { path: 'unites', lazy: listeDeBase('Unites') },
                      { path: 'motifs', lazy: listeDeBase('Motifs') },
                    ],
                  },
                ],
              },
              // Adresse inconnue : dans le cadre (sans session, RoutePrivee renvoie d'abord à la connexion).
              { path: '*', element: <PageIntrouvable /> },
            ],
          },
        ],
      },
    ],
  },
]
