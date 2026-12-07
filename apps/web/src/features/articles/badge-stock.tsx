import { CircleX, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * L'état du stock total : « Rupture » à 0 ou moins (même sans seuil), sinon « Stock bas » sous le seuil.
 * Rien quand tout va bien.
 */
export function BadgeStock({ stock, stockBas }: { stock: string; stockBas: boolean }) {
  const { t } = useTranslation()
  if (Number(stock) <= 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-erreur px-2 py-0.5 text-xs text-erreur-foreground">
        <CircleX aria-hidden="true" className="size-3" />
        {t('articles.liste.rupture')}
      </span>
    )
  }
  if (!stockBas) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-alerte px-2 py-0.5 text-xs text-alerte-foreground">
      <TriangleAlert aria-hidden="true" className="size-3" />
      {t('articles.liste.stockBas')}
    </span>
  )
}
