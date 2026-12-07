import { useCallback, useEffect, useState } from 'react'
import { ArrowLeftRight, Plus, X } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { usePeut, useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { Pagination } from '@/shared/components/pagination'
import { PanneauLateral } from '@/shared/components/panneau-lateral'
import { SelectNatif } from '@/shared/components/select-natif'
import { TitrePage } from '@/shared/components/titre-page'
import { formaterDateHeure } from '@/shared/lib/dates'
import { REFLET, VERRE } from '@/shared/lib/effets'
import { useLecture } from '@/shared/lib/lecture'
import { formaterPrix } from '@/shared/lib/montants'
import { usePanneau } from '@/shared/lib/panneau'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/input'
import { cheminApi, filtreActif, FILTRES_PAR_DEFAUT, lireFiltres, versAdresse, type Filtres } from './filtres'
import { PanneauMouvement } from './panneau-mouvement'
import { texteQuantite } from './quantite'
import { TYPES_MOUVEMENT, type Emplacement, type PageMouvements } from './types'

/** L'article choisi par l'adresse (?article=…), avec de quoi retirer ce filtre. */
function FiltreArticle({ id, retirer }: { id: string; retirer: () => void }) {
  const { t } = useTranslation()
  const { lecture } = useLecture<{ nom: string; sku: string }>(`/articles/${id}`)
  const article = {
    chargement: t('commun.chargement'),
    erreur: t('mouvements.liste.articleIntrouvable'),
    pret: lecture.statut === 'pret' ? `${lecture.donnees.nom} (${lecture.donnees.sku})` : '',
  }[lecture.statut]

  return (
    <p className="inline-flex items-center gap-1 self-start rounded-full border border-border/60 bg-accent/40 py-1 pr-1 pl-3 text-sm">
      {t('mouvements.liste.articleFiltre', { article })}
      <button
        type="button"
        aria-label={t('mouvements.liste.retirerArticle')}
        onClick={retirer}
        className="rounded-full p-1 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </p>
  )
}

/**
 * Liste des mouvements, du plus récent au plus ancien : type, emplacement, article et période.
 * Les filtres vivent dans l'adresse ; heures et jours dans le fuseau de l'entreprise.
 */
export function ListeMouvements() {
  const { t, i18n } = useTranslation()
  const { etat } = useSession()
  const [parametres, setParametres] = useSearchParams()
  const filtres = lireFiltres(parametres)
  const { lecture, relire, perime } = useLecture<PageMouvements>(cheminApi(filtres))
  const { lecture: lectureEmplacements } = useLecture<Emplacement[]>('/emplacements')
  const peutSaisir = usePeut('mouvements.creer')
  const saisie = usePanneau(0) // numéro d'ouverture : un formulaire neuf à chaque fois
  const [message, setMessage] = useState<string | null>(null)

  /** Change des filtres ; la page revient à 1, sauf quand on change la page elle-même. */
  const changer = useCallback(
    (modifs: Partial<Filtres>) =>
      setParametres((avant) => versAdresse({ ...lireFiltres(avant), page: 1, ...modifs }), { replace: true }),
    [setParametres],
  )

  const donnees = lecture.statut === 'pret' ? lecture.donnees : null
  // Page vide au-delà de la dernière (adresse ancienne) : la dernière page.
  useEffect(() => {
    if (donnees && !perime && donnees.mouvements.length === 0 && donnees.total > 0) {
      changer({ page: Math.ceil(donnees.total / donnees.parPage) })
    }
  }, [donnees, perime, changer])

  const langue = i18n.resolvedLanguage ?? 'fr'
  const { devise, fuseauHoraire } =
    etat.statut === 'connecte' ? etat.utilisateur.entreprise : { devise: 'CAD', fuseauHoraire: 'America/Toronto' }
  const emplacements = lectureEmplacements.statut === 'pret' ? lectureEmplacements.donnees : []
  const total = donnees?.total ?? 0
  // L'API n'envoie les valeurs qu'à qui a couts.voir : la colonne n'existe que si elles sont là.
  const avecValeurs = !!donnees?.mouvements.some((m) => m.valeur !== undefined)

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <title>{`${t('mouvements.titre')} · Relnis`}</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TitrePage icone={ArrowLeftRight}>{t('mouvements.titre')}</TitrePage>
        {peutSaisir && (
          <Button
            variant="action"
            onClick={() => {
              setMessage(null)
              saisie.ouvrir(saisie.contenu + 1)
            }}
          >
            <Plus aria-hidden="true" />
            {t('mouvements.saisie.nouveau')}
          </Button>
        )}
      </div>
      {message && <SuccesFormulaire>{message}</SuccesFormulaire>}

      <div className={cn(VERRE, REFLET, 'flex flex-col gap-4 rounded-xl border border-border/60 p-4 sm:p-6')}>
        {filtres.article && <FiltreArticle id={filtres.article} retirer={() => changer({ article: '' })} />}
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-44 flex-col gap-1.5">
            <label htmlFor="type-mouvements" className="text-sm font-medium">
              {t('mouvements.liste.type')}
            </label>
            <SelectNatif
              id="type-mouvements"
              value={filtres.type}
              onChange={(e) => changer({ type: e.target.value as Filtres['type'] })}
            >
              <option value="">{t('mouvements.liste.tousTypes')}</option>
              {TYPES_MOUVEMENT.map((type) => (
                <option key={type} value={type}>
                  {t(`mouvements.types.${type}`)}
                </option>
              ))}
            </SelectNatif>
          </div>
          <div className="flex min-w-48 flex-col gap-1.5">
            <label htmlFor="emplacement-mouvements" className="text-sm font-medium">
              {t('mouvements.liste.emplacement')}
            </label>
            <SelectNatif
              id="emplacement-mouvements"
              value={filtres.emplacement}
              onChange={(e) => changer({ emplacement: e.target.value })}
            >
              <option value="">{t('mouvements.liste.tousEmplacements')}</option>
              {/* Emplacement de l'adresse pas (encore) dans la liste : le sélecteur ne ment pas. */}
              {filtres.emplacement && !emplacements.some((e) => e.id === filtres.emplacement) && (
                <option value={filtres.emplacement}>{t('mouvements.liste.emplacementChoisi')}</option>
              )}
              {emplacements.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.archive ? t('mouvements.liste.emplacementArchive', { nom: e.nom }) : e.nom}
                </option>
              ))}
            </SelectNatif>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="du-mouvements" className="text-sm font-medium">
              {t('mouvements.liste.du')}
            </label>
            <Input
              id="du-mouvements"
              type="date"
              className="w-40"
              value={filtres.du}
              max={filtres.au || undefined}
              onChange={(e) => changer({ du: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="au-mouvements" className="text-sm font-medium">
              {t('mouvements.liste.au')}
            </label>
            <Input
              id="au-mouvements"
              type="date"
              className="w-40"
              value={filtres.au}
              min={filtres.du || undefined}
              onChange={(e) => changer({ au: e.target.value })}
            />
          </div>
        </div>

        {!donnees ? (
          <AttenteLecture lecture={lecture} relire={relire} />
        ) : total === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground">
            <ArrowLeftRight aria-hidden="true" className="size-8 text-primary/60" />
            <p role="status">{t(filtreActif(filtres) ? 'mouvements.liste.aucunResultat' : 'mouvements.liste.vide')}</p>
            {filtreActif(filtres) && (
              <Button variant="outline" onClick={() => changer({ ...FILTRES_PAR_DEFAUT, parPage: filtres.parPage })}>
                {t('mouvements.liste.effacerFiltres')}
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Pendant la lecture d'une autre page ou d'autres filtres : l'ancienne reste affichée, estompée. */}
            <div
              aria-busy={perime}
              className={cn('overflow-x-auto transition-opacity', perime && 'opacity-60 motion-reduce:transition-none')}
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('mouvements.liste.numero')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('mouvements.liste.date')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('mouvements.liste.type')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('mouvements.liste.article')}
                    </th>
                    <th scope="col" className="hidden py-2 pr-3 font-medium md:table-cell">
                      {t('mouvements.liste.emplacement')}
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">
                      {t('mouvements.liste.quantite')}
                    </th>
                    {avecValeurs && (
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        {t('mouvements.liste.valeur')}
                      </th>
                    )}
                    <th scope="col" className="hidden py-2 font-medium lg:table-cell">
                      {t('mouvements.liste.auteur')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.mouvements.map((m) => (
                    <tr key={m.id} className="border-b border-border/40 align-top last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-mono text-xs font-normal whitespace-nowrap">
                        {m.numero}
                      </th>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {formaterDateHeure(m.creeLe, fuseauHoraire, langue)}
                      </td>
                      <td className="py-2 pr-3">
                        {t(`mouvements.types.${m.type}`)}
                        {m.motif && <span className="block text-xs text-muted-foreground">{m.motif.nom}</span>}
                      </td>
                      <td className="py-2 pr-3">
                        <Link to={`/articles/${m.article.id}`} className="text-lien hover:underline">
                          {m.article.nom}
                        </Link>
                        <span className="block font-mono text-xs text-muted-foreground">{m.article.sku}</span>
                      </td>
                      <td className="hidden py-2 pr-3 md:table-cell">{m.emplacement.nom}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                        {texteQuantite(m, m.article.uniteBase.symbole, langue)}
                      </td>
                      {avecValeurs && (
                        <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                          {m.valeur !== undefined && formaterPrix(m.valeur, devise, langue)}
                        </td>
                      )}
                      <td className="hidden py-2 lg:table-cell">{`${m.auteur.prenom} ${m.auteur.nom}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={filtres.page} parPage={filtres.parPage} total={total} changer={changer} />
          </>
        )}
      </div>

      {peutSaisir && (
        <PanneauLateral panneau={saisie} large>
          <PanneauMouvement
            key={saisie.contenu} // formulaire neuf à chaque ouverture
            fermer={saisie.fermer}
            signalerModification={saisie.signalerModification}
            enregistre={(mouvement, continuer) => {
              if (!continuer) saisie.termine()
              setMessage(t('mouvements.saisie.enregistre', { numero: mouvement.numero }))
              relire()
            }}
          />
        </PanneauLateral>
      )}
    </div>
  )
}
