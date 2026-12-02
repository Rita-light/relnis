import { LoaderCircle, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ErreurFormulaire } from '@/shared/components/messages-formulaire'
import type { Lecture } from '@/shared/lib/lecture'
import { Button } from '@/shared/ui/button'

/** Pendant la lecture : un indicateur. Si elle échoue : l'erreur et « Réessayer ». */
export function AttenteLecture({ lecture, relire }: { lecture: Lecture<unknown>; relire: () => void }) {
  const { t } = useTranslation()

  if (lecture.statut === 'erreur') {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErreurFormulaire erreur={lecture.erreur} />
        <Button variant="outline" onClick={relire}>
          <RotateCw aria-hidden="true" />
          {t('commun.reessayer')}
        </Button>
      </div>
    )
  }
  return (
    <div role="status" className="flex justify-center py-12 text-muted-foreground">
      <LoaderCircle aria-hidden="true" className="size-6 animate-spin motion-reduce:animate-none" />
      <span className="sr-only">{t('commun.chargement')}</span>
    </div>
  )
}
