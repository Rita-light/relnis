import { ChevronDown, Languages } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { buttonVariants } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'
import { LANGUES } from '@/i18n/langues'
import { useSession, type Utilisateur } from '@/app/session/contexte-session'
import { appelerApi } from '@/shared/lib/api'

/** Menu des langues : gardée dans le navigateur, et dans le profil quand on est connecté. */
export function SelecteurLangue({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const { etat, mettreAJour } = useSession()
  const actuelle = LANGUES.find((l) => l.code === i18n.resolvedLanguage) ?? LANGUES[0]

  const choisir = (code: string) => {
    void i18n.changeLanguage(code)
    // Connectée : la langue du profil fait référence (même langue sur tous ses appareils).
    if (etat.statut === 'connecte' && etat.utilisateur.langue !== code) {
      appelerApi<Utilisateur>('/auth/moi', { methode: 'PATCH', corps: { langue: code } })
        .then(mettreAJour)
        .catch(() => {}) // non retenue : l'écran reste quand même dans la langue choisie
    }
  }

  return (
    <DropdownMenu>
      {/* Le nom accessible contient le texte visible (« Langue : Français ») */}
      <DropdownMenuTrigger
        aria-label={`${t('commun.langue')} : ${actuelle.nom}`}
        className={cn(buttonVariants({ variant: 'ghost' }), className)}
      >
        <Languages aria-hidden="true" />
        {actuelle.nom}
        <ChevronDown aria-hidden="true" className="opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('commun.langue')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={actuelle.code} onValueChange={choisir}>
            {LANGUES.map((langue) => (
              <DropdownMenuRadioItem key={langue.code} value={langue.code} lang={langue.code}>
                {langue.nom}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
