import { useId } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PAR_PAGE, type ParPage } from '@/shared/lib/filtres-adresse'
import { Button } from '@/shared/ui/button'
import { SelectNatif } from './select-natif'

/** Bas d'une liste : « 26 à 50 sur 120 », taille de page, page précédente et suivante. */
export function Pagination({
  page,
  parPage,
  total,
  changer,
}: {
  page: number
  parPage: ParPage
  total: number
  changer: (modifs: { page?: number; parPage?: ParPage }) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const pages = Math.max(1, Math.ceil(total / parPage))
  const debut = total === 0 ? 0 : (page - 1) * parPage + 1
  const fin = Math.min(page * parPage, total)

  return (
    <nav
      aria-label={t('commun.pages.titre')}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 text-sm"
    >
      <p aria-live="polite" className="text-muted-foreground">
        {t('commun.pages.plage', { debut, fin, total })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor={id}>{t('commun.pages.parPage')}</label>
          <SelectNatif
            id={id}
            className="w-20"
            value={parPage}
            onChange={(e) => changer({ page: 1, parPage: Number(e.target.value) as ParPage })}
          >
            {PAR_PAGE.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SelectNatif>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label={t('commun.pages.precedente')}
            disabled={page <= 1}
            onClick={() => changer({ page: page - 1 })}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="px-2 whitespace-nowrap">{t('commun.pages.pageSur', { page, pages })}</span>
          <Button
            variant="outline"
            size="icon"
            aria-label={t('commun.pages.suivante')}
            disabled={page >= pages}
            onClick={() => changer({ page: page + 1 })}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </nav>
  )
}
