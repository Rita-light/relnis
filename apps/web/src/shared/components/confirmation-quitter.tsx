import { AlertDialog } from '@base-ui/react/alert-dialog'
import { TriangleAlert } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { REFLET, VERRE_MENU } from '@/shared/lib/effets'
import { Button } from '@/shared/ui/button'

/**
 * « Modifications non enregistrées » : continuer la saisie (choix sûr, qui reçoit le focus) ou partir.
 * Dans un panneau, à placer à l'intérieur de celui-ci : elle s'ouvre alors par-dessus.
 */
export function ConfirmationQuitter({
  ouverte,
  rester,
  quitter,
}: {
  ouverte: boolean
  rester: () => void
  quitter: () => void
}) {
  const { t } = useTranslation()

  return (
    // Échap ferme la boîte : c'est « continuer la saisie ».
    <AlertDialog.Root
      open={ouverte}
      onOpenChange={(ouvrir) => {
        if (!ouvrir) rester()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 data-open:animate-in data-open:fade-in-0 motion-reduce:animate-none" />
        <AlertDialog.Popup
          className={cn(
            VERRE_MENU,
            REFLET,
            'fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl border border-border/60 p-6 text-popover-foreground outline-none',
          )}
        >
          <AlertDialog.Title className="flex items-center gap-2 text-lg font-semibold">
            <TriangleAlert aria-hidden="true" className="size-5 text-action" />
            {t('nonEnregistre.titre')}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            {t('nonEnregistre.texte')}
          </AlertDialog.Description>
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={rester}>
              {t('nonEnregistre.rester')}
            </Button>
            <Button variant="destructive" onClick={quitter}>
              {t('nonEnregistre.quitter')}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
