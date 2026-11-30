import { ChevronDown, LogOut, UserRound } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { Utilisateur } from '@/app/session/contexte-session'
import { buttonVariants } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'

/** Menu de la personne connectée : son nom, son rôle, « Mon profil » et la déconnexion. */
export function MenuProfil({ utilisateur, deconnecter }: { utilisateur: Utilisateur; deconnecter: () => void }) {
  const { t } = useTranslation()
  const naviguer = useNavigate()
  const initiales = `${utilisateur.prenom[0] ?? ''}${utilisateur.nom[0] ?? ''}`.toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('cadre.profil.ouvrir', { nom: `${utilisateur.prenom} ${utilisateur.nom}` })}
        className={cn(buttonVariants({ variant: 'ghost' }), 'gap-2 px-2')}
      >
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
        >
          {initiales}
        </span>
        <span className="hidden sm:inline">{utilisateur.prenom}</span>
        <ChevronDown aria-hidden="true" className="opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col">
            <span className="font-medium text-foreground">{`${utilisateur.prenom} ${utilisateur.nom}`}</span>
            <span className="text-xs font-normal">{t(`roles.${utilisateur.role}`)}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void naviguer('/profil')}>
          <UserRound aria-hidden="true" />
          {t('cadre.profil.monProfil')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={deconnecter}>
          <LogOut aria-hidden="true" />
          {t('cadre.profil.seDeconnecter')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
