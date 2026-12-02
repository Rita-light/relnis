import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** Pour qui peut consulter une partie des paramètres sans pouvoir la modifier. */
export function NoteLectureSeule() {
  const { t } = useTranslation()
  return (
    <p className="flex items-start gap-2 rounded-lg bg-info px-3 py-2 text-sm text-info-foreground">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {t('parametres.lectureSeule')}
    </p>
  )
}
