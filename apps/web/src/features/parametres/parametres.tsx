import { Building2, ClipboardList, FolderTree, MapPin, Ruler, Settings, Users, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { usePermissions } from '@/app/session/contexte-session'
import { TitrePage } from '@/shared/components/titre-page'
import { REFLET, VERRE } from '@/shared/lib/effets'

interface Onglet {
  chemin: string // sous /parametres
  cle: 'entreprise' | 'emplacements' | 'categories' | 'unites' | 'motifs' | 'utilisateurs' // parametres.onglets.*
  icone: LucideIcon
  /** Action exigée pour voir l'onglet ; absente : visible par qui ouvre « Paramètres ». */
  action?: string
}

// Un onglet par partie.
const ONGLETS: Onglet[] = [
  { chemin: 'entreprise', cle: 'entreprise', icone: Building2 },
  { chemin: 'utilisateurs', cle: 'utilisateurs', icone: Users, action: 'utilisateurs.gerer' },
  { chemin: 'emplacements', cle: 'emplacements', icone: MapPin },
  { chemin: 'categories', cle: 'categories', icone: FolderTree },
  { chemin: 'unites', cle: 'unites', icone: Ruler },
  { chemin: 'motifs', cle: 'motifs', icone: ClipboardList },
]

/** « Paramètres » : un onglet par partie. Chaque onglet n'autorise que les modifications permises au rôle. */
export function Parametres() {
  const { t } = useTranslation()
  const peut = usePermissions()

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <TitrePage icone={Settings}>{t('parametres.titre')}</TitrePage>
      {/* Sous-menu en verre ; sur téléphone, il défile de côté. */}
      <nav
        aria-label={t('parametres.sousMenu')}
        className={cn(VERRE, REFLET, 'flex gap-1 overflow-x-auto rounded-xl border border-border/60 p-1')}
      >
        {ONGLETS.filter((o) => !o.action || peut(o.action)).map(({ chemin, cle, icone: Icone }) => (
          <NavLink
            key={chemin}
            to={chemin}
            className={({ isActive }) =>
              cn(
                'flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                // Onglet en cours : plein Océan, bien visible sur le verre.
                isActive &&
                  'bg-primary text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground',
              )
            }
          >
            <Icone aria-hidden="true" className="size-4" />
            {t(`parametres.onglets.${cle}`)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
