import type { ReactNode } from 'react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { ConfirmationQuitter } from '@/shared/components/confirmation-quitter'
import { VERRE_MENU } from '@/shared/lib/effets'
import type { Panneau } from '@/shared/lib/panneau'
import { Sheet, SheetContent } from '@/shared/ui/sheet'

/**
 * Le panneau en verre, à droite (toute la largeur sur téléphone), avec sa confirmation.
 * large : long formulaire, qui gère lui-même son défilement et sa barre du bas (sans marge ici).
 */
export function PanneauLateral<T>({
  panneau,
  large = false,
  children,
}: {
  panneau: Panneau<T>
  large?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()

  return (
    // ✕ et Échap passent par fermer() ; un clic à côté ne ferme pas (une saisie se perdrait par mégarde).
    <Sheet
      open={panneau.ouvert}
      onOpenChange={(ouvrir) => {
        if (!ouvrir) panneau.fermer()
      }}
      disablePointerDismissal
    >
      <SheetContent
        cote="droite"
        libelleFermer={t('commun.fermerPanneau')}
        className={cn(
          VERRE_MENU,
          'w-full border-l border-border/60 text-popover-foreground',
          large ? 'overflow-hidden sm:max-w-xl' : 'gap-5 overflow-y-auto p-6 sm:max-w-md',
        )}
      >
        {children}
        {/* Dans le panneau : la confirmation s'ouvre par-dessus. */}
        <ConfirmationQuitter {...panneau.confirmation} />
      </SheetContent>
    </Sheet>
  )
}
