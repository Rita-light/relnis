import { useState } from 'react'
import { History, TriangleAlert, Warehouse } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { Carte } from '@/shared/components/carte'
import { formaterDateHeure } from '@/shared/lib/dates'
import { useLecture } from '@/shared/lib/lecture'
import { formaterPrix, formaterQuantite } from '@/shared/lib/montants'
import { Checkbox } from '@/shared/ui/checkbox'
import type { MouvementRecent, StockArticle } from './types'

/** Combien de mouvements récents la fiche montre (pris dans une page de 25, la plus petite de l'API). */
const RECENTS = 10

/** Le stock de l'article : total, seuil, par emplacement ; coût et valeur si l'API les envoie (couts.voir). */
export function CarteStock({ articleId, symbole }: { articleId: string; symbole: string }) {
  const { t, i18n } = useTranslation()
  const { etat } = useSession()
  const { lecture, relire } = useLecture<StockArticle>(`/articles/${articleId}/stock`)
  const [tous, setTous] = useState(false)
  const langue = i18n.resolvedLanguage ?? 'fr'
  const devise = etat.statut === 'connecte' ? etat.utilisateur.entreprise.devise : 'CAD'
  const quantite = (q: string) => `${formaterQuantite(q, langue)} ${symbole}`
  const prix = (montant: string) => formaterPrix(montant, devise, langue)

  if (lecture.statut !== 'pret') {
    return (
      <Carte titre={t('articles.stock.titre')} icone={Warehouse}>
        <AttenteLecture lecture={lecture} relire={relire} />
      </Carte>
    )
  }
  const stock = lecture.donnees
  // Par défaut, seulement les emplacements où il reste quelque chose et qui sont actifs.
  const utiles = stock.emplacements.filter((e) => Number(e.quantite) !== 0 && !e.emplacement.archive)
  const caches = stock.emplacements.length - utiles.length
  const visibles = tous ? stock.emplacements : utiles

  return (
    <Carte titre={t('articles.stock.titre')} icone={Warehouse}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="text-2xl font-semibold tabular-nums">{quantite(stock.total)}</p>
        {stock.stockBas && (
          <span className="inline-flex items-center gap-1 rounded-full bg-alerte px-2 py-0.5 text-xs text-alerte-foreground">
            <TriangleAlert aria-hidden="true" className="size-3" />
            {t('articles.liste.stockBas')}
          </span>
        )}
        {stock.seuilAlerte && (
          <p className="text-sm text-muted-foreground">
            {t('articles.stock.seuil', { quantite: quantite(stock.seuilAlerte) })}
          </p>
        )}
        {stock.coutUnitaire !== undefined && stock.valeur !== undefined && (
          <p className="text-sm text-muted-foreground">
            {t('articles.stock.cout', { cout: prix(stock.coutUnitaire), valeur: prix(stock.valeur) })}
          </p>
        )}
      </div>

      {visibles.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('articles.stock.aucun')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/60 text-left text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">
                {t('articles.stock.emplacement')}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {t('articles.stock.quantite')}
              </th>
              {stock.valeur !== undefined && (
                <th scope="col" className="py-2 text-right font-medium">
                  {t('articles.stock.valeur')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visibles.map(({ emplacement, quantite: q, valeur }) => (
              <tr key={emplacement.id} className="border-b border-border/40 last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  {emplacement.archive
                    ? t('articles.stock.emplacementArchive', { nom: emplacement.nom })
                    : emplacement.nom}
                </th>
                <td className="py-2 pr-3 text-right tabular-nums">{quantite(q)}</td>
                {valeur !== undefined && <td className="py-2 text-right tabular-nums">{prix(valeur)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {caches > 0 && (
        <div className="flex items-center gap-2">
          <Checkbox id="tous-emplacements" checked={tous} onCheckedChange={(coche) => setTous(coche)} />
          <label htmlFor="tous-emplacements" className="text-sm">
            {t('articles.stock.tous', { nombre: caches })}
          </label>
        </div>
      )}
    </Carte>
  )
}

/** Les derniers mouvements de l'article, du plus récent au plus ancien ; heures dans le fuseau de l'entreprise. */
export function DerniersMouvements({ articleId, symbole }: { articleId: string; symbole: string }) {
  const { t, i18n } = useTranslation()
  const { etat } = useSession()
  const { lecture, relire } = useLecture<{ mouvements: MouvementRecent[] }>(
    `/mouvements?articleId=${articleId}&parPage=25`,
  )
  const langue = i18n.resolvedLanguage ?? 'fr'
  const fuseau = etat.statut === 'connecte' ? etat.utilisateur.entreprise.fuseauHoraire : 'America/Toronto'

  return (
    <Carte titre={t('articles.mouvements.titre')} icone={History}>
      {lecture.statut !== 'pret' ? (
        <AttenteLecture lecture={lecture} relire={relire} />
      ) : lecture.donnees.mouvements.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('articles.mouvements.aucun')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/40 text-sm">
          {lecture.donnees.mouvements.slice(0, RECENTS).map((m) => {
            const signe = Number(m.quantite) > 0 ? '+' : '−'
            const enBase = `${signe}${formaterQuantite(m.quantite.replace('-', ''), langue)} ${symbole}`
            // Saisi dans une autre unité : ce qui a été tapé, entre parenthèses (« +75 pc (3 bte) »).
            const saisie =
              m.uniteSaisie.symbole === symbole
                ? ''
                : ` (${formaterQuantite(m.quantiteSaisie, langue)} ${m.uniteSaisie.symbole})`
            return (
              <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">{t(`mouvements.types.${m.type}`)}</span>
                  <span className="text-xs text-muted-foreground">
                    {m.numero} · {formaterDateHeure(m.creeLe, fuseau, langue)} · {m.emplacement.nom}
                  </span>
                </span>
                <span className="tabular-nums">
                  {enBase}
                  {saisie}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Carte>
  )
}
