import type { Role } from '@/app/session/contexte-session'

/** Une personne de l'équipe, telle que la renvoie GET /utilisateurs. */
export interface Personne {
  id: string
  prenom: string
  nom: string
  courriel: string
  role: Role
  actif: boolean
  derniereConnexion: string | null
  creeLe: string
}

/** Une invitation en attente ou expirée, telle que la renvoie GET /invitations. */
export interface Invitation {
  id: string
  courriel: string
  role: Role
  statut: 'EN_ATTENTE' | 'EXPIREE'
  expireLe: string
  envoyeeLe: string
  invitePar: { prenom: string; nom: string }
}

/** Les rôles proposés, du plus restreint au plus large ; le comptable (lecture seule) à part. */
export const ROLES: Role[] = ['EMPLOYE', 'GESTIONNAIRE', 'ADMINISTRATEUR', 'COMPTABLE']

export const nomComplet = (p: { prenom: string; nom: string }) => `${p.prenom} ${p.nom}`

/** Une date de l'API, courte, dans la langue de l'interface (« 2 déc. 2026 »). */
export const dateCourte = (iso: string, langue: string) =>
  new Intl.DateTimeFormat(langue, { dateStyle: 'medium' }).format(new Date(iso))
