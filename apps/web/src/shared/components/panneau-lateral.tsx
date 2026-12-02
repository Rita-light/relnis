import type { ReactNode } from 'react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { ConfirmationQuitter } from '@/shared/components/confirmation-quitter'
import { VERRE_MENU } from '@/shared/lib/effets'
import type { Panneau } from '@/shared/lib/panneau'
import { Sheet, SheetContent } from '@/shared/ui/sheet'

/** Le panneau en verre, à droite (presque toute la largeur sur téléphone), avec sa confirmation. */
export function PanneauLateral<T>({ panneau, children }: { panneau: Panneau<T>; children: ReactNode }) {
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
          'w-full gap-5 overflow-y-auto border-l border-border/60 p-6 text-popover-foreground sm:max-w-md',
        )}
      >
        {children}
        {/* Dans le panneau : la confirmation s'ouvre par-dessus. */}
        <ConfirmationQuitter {...panneau.confirmation} />
      </SheetContent>
    </Sheet>
  )
}
