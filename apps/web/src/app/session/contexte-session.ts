import { createContext, use } from 'react'

export type Role = 'ADMINISTRATEUR' | 'GESTIONNAIRE' | 'EMPLOYE' | 'COMPTABLE'

/** Profil renvoyé par GET /auth/moi. */
export interface Utilisateur {
  id: string
  prenom: string
  nom: string
  courriel: string
  role: Role
  langue: string
  theme: 'CLAIR' | 'SOMBRE' | 'SYSTEME'
  entreprise: { id: string; nom: string }
  /** Actions permises à son rôle (grille de l'API, écarts de l'entreprise compris). */
  permissions: string[]
}

export type EtatSession =
  | { statut: 'chargement' }
  | { statut: 'anonyme' }
  | { statut: 'connecte'; utilisateur: Utilisateur }
  // Session inconnue : l'API n'a pas pu répondre (réseau, 503…), ce n'est pas une déconnexion.
  | { statut: 'indisponible'; erreur: unknown }

export interface Session {
  etat: EtatSession
  connecter: (courriel: string, motDePasse: string) => Promise<void>
  deconnecter: () => Promise<void>
  actualiser: () => void // relit la session auprès de l'API
  mettreAJour: (utilisateur: Utilisateur) => void // profil renvoyé par l'API après une modification
}

export const ContexteSession = createContext<Session | null>(null)

/** La session en cours, depuis n'importe quel composant sous <FournisseurSession>. */
export function useSession(): Session {
  const session = use(ContexteSession)
  if (!session) throw new Error('useSession doit être utilisé sous <FournisseurSession>')
  return session
}

/**
 * Une fonction peut(action) pour la personne connectée (ex. peut('articles.gerer')).
 * Pour l'affichage seulement (cacher un bouton, un menu) : le serveur vérifie toujours.
 */
export function usePermissions(): (action: string) => boolean {
  const { etat } = useSession()
  const permises = etat.statut === 'connecte' ? etat.utilisateur.permissions : []
  return (action) => permises.includes(action)
}

/** La personne connectée peut-elle faire cette action ? (raccourci de usePermissions) */
export function usePeut(action: string): boolean {
  return usePermissions()(action)
}
