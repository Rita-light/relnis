import { Navigate, Outlet, useLocation } from 'react-router'
import { AccesRefuse } from '@/app/acces-refuse'
import { Chargement } from '@/app/chargement'
import { ServiceIndisponible } from '@/app/service-indisponible'
import { usePeut, useSession, type ActionsRequises } from './contexte-session'

/** Pages réservées aux personnes connectées ; sinon, direction la connexion. */
export function RoutePrivee() {
  const { etat, actualiser } = useSession()
  const { pathname } = useLocation()

  if (etat.statut === 'chargement') return <Chargement />
  if (etat.statut === 'indisponible') {
    return <ServiceIndisponible erreur={etat.erreur} reessayer={actualiser} />
  }
  if (etat.statut === 'anonyme') {
    return <Navigate to="/connexion" replace state={{ depuis: pathname }} />
  }
  return <Outlet />
}

/** Écrans réservés à une action, ou à l'une de plusieurs (à placer sous RoutePrivee) ; sinon, « Accès refusé ». */
export function RoutePermise({ action }: { action: ActionsRequises }) {
  return usePeut(action) ? <Outlet /> : <AccesRefuse />
}

/** Pages pour les visiteurs (connexion, inscription…) ; une personne connectée repart où elle allait. */
export function RouteVisiteur() {
  const { etat, actualiser } = useSession()
  const { state } = useLocation()

  if (etat.statut === 'chargement') return <Chargement />
  if (etat.statut === 'indisponible') {
    return <ServiceIndisponible erreur={etat.erreur} reessayer={actualiser} />
  }
  if (etat.statut === 'connecte') {
    const depuis = (state as { depuis?: string } | null)?.depuis
    return <Navigate to={depuis ?? '/'} replace />
  }
  return <Outlet />
}
