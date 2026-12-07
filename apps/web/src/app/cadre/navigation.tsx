import { ArrowLeftRight, House, Package, Settings, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { usePermissions, type ActionsRequises } from '@/app/session/contexte-session'
import { ACTIONS_PARAMETRES } from '@/features/parametres/acces'

interface Section {
  chemin: string
  cle: 'accueil' | 'articles' | 'mouvements' | 'parametres' // clé de cadre.menu.* (une par section)
  icone: LucideIcon
  /** Action exigée pour voir la section (ou l'une de plusieurs) ; absente : visible par tous. */
  action?: ActionsRequises
}

// Une section s'ajoute quand son écran existe.
const SECTIONS: Section[] = [
  { chemin: '/', cle: 'accueil', icone: House },
  { chemin: '/articles', cle: 'articles', icone: Package, action: 'stock.voir' },
  { chemin: '/mouvements', cle: 'mouvements', icone: ArrowLeftRight, action: 'stock.voir' },
  { chemin: '/parametres', cle: 'parametres', icone: Settings, action: ACTIONS_PARAMETRES },
]

/** Menu principal : seulement les sections permises au rôle (le serveur vérifie toujours). */
export function Navigation({ onNaviguer }: { onNaviguer?: () => void }) {
  const { t } = useTranslation()
  const peut = usePermissions()

  return (
    <nav aria-label={t('cadre.menu.titre')} className="flex flex-col gap-1 p-3">
      {SECTIONS.filter((s) => !s.action || peut(s.action)).map(({ chemin, cle, icone: Icone }) => (
        <NavLink
          key={chemin}
          to={chemin}
          end={chemin === '/'} // une section reste active sur ses sous-pages (ex. /parametres/entreprise)
          onClick={onNaviguer}
          className={({ isActive }) =>
            cn(
              'relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none',
              // Écran en cours : barre et icône Océan clair, bien visibles sur le Nuit.
              isActive &&
                'bg-sidebar-accent font-semibold text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-sidebar-primary',
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icone aria-hidden="true" className={cn('size-4', isActive && 'text-sidebar-primary')} />
              {t(`cadre.menu.${cle}`)}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
