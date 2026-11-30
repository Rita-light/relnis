import { useTranslation } from 'react-i18next'
import { useSession } from '@/app/session/contexte-session'

/** Accueil provisoire, dans le cadre : le vrai accueil (actions rapides, alertes) vient à l'étape 8. */
export function Accueil() {
  const { t } = useTranslation()
  const { etat } = useSession()
  if (etat.statut !== 'connecte') return null // RoutePrivee garantit déjà la connexion

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <title>{`${t('accueil.titre')} · Relnis`}</title>
      <h1 className="text-2xl font-semibold">{t('accueil.bonjour', { prenom: etat.utilisateur.prenom })}</h1>
      <p className="text-muted-foreground">{t('accueil.bientot')}</p>
    </div>
  )
}
