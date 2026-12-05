import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { usePeut, useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { PanneauLateral } from '@/shared/components/panneau-lateral'
import { SelectNatif } from '@/shared/components/select-natif'
import { TitrePage } from '@/shared/components/titre-page'
import { REFLET, VERRE } from '@/shared/lib/effets'
import { useLecture } from '@/shared/lib/lecture'
import { formaterPrix, formaterQuantite } from '@/shared/lib/montants'
import { usePanneau } from '@/shared/lib/panneau'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Input } from '@/shared/ui/input'
import { cheminCategorie, RETRAIT, rangerCategories } from './categories'
import { cheminApi, filtreActif, lireFiltres, PAR_PAGE, RECHERCHE_MAX, versAdresse, type Filtres } from './filtres'
import { PanneauArticle } from './panneau-article'
import { useRechercheDifferee } from './recherche-differee'
import type { Categorie, EtatNavigation, PageArticles } from './types'

/** Une case vide : un tiret à l'écran, une phrase pour les lecteurs d'écran. */
function Vide({ texte }: { texte: string }) {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{texte}</span>
    </>
  )
}

/** En-tête de colonne triable : un vrai bouton, et aria-sort sur la colonne qui trie. */
function EnteteTriable({
  colonne,
  filtres,
  trier,
  children,
}: {
  colonne: Filtres['tri']
  filtres: Filtres
  trier: (colonne: Filtres['tri']) => void
  children: ReactNode
}) {
  const actif = filtres.tri === colonne
  const Icone = !actif ? ArrowUpDown : filtres.ordre === 'asc' ? ArrowUp : ArrowDown
  return (
    <th
      scope="col"
      aria-sort={actif ? (filtres.ordre === 'asc' ? 'ascending' : 'descending') : undefined}
      className="py-2 pr-3 font-medium"
    >
      <button
        type="button"
        onClick={() => trier(colonne)}
        className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {children}
        <Icone aria-hidden="true" className={cn('size-3.5', !actif && 'opacity-50')} />
      </button>
    </th>
  )
}

/**
 * Liste des articles : recherche, catégorie, archivés, tri et pages. Les filtres vivent dans
 * l'adresse ; chaque changement remplace l'entrée d'historique (le retour arrière quitte la liste).
 */
export function ListeArticles() {
  const { t, i18n } = useTranslation()
  const { etat } = useSession()
  const location = useLocation()
  const [parametres, setParametres] = useSearchParams()
  const filtres = lireFiltres(parametres)
  const { lecture, relire, perime } = useLecture<PageArticles>(cheminApi(filtres))
  const { lecture: lectureCategories, relire: relireCategories } = useLecture<Categorie[]>('/categories')
  const peutGerer = usePeut('articles.gerer')
  const panneau = usePanneau(null)
  // Message d'une action : un ajout ici, ou une suppression faite depuis la fiche (transmise en revenant).
  const [message, setMessage] = useState<ReactNode>(() => (location.state as EtatNavigation | null)?.message ?? null)
  // Lu une fois : retiré de l'historique, pour ne pas revenir au rechargement.
  const naviguer = useNavigate()
  useEffect(() => {
    if ((location.state as EtatNavigation | null)?.message) {
      void naviguer({ search: location.search }, { replace: true, state: null })
    }
  }, [location, naviguer])
  /** Lien vers une fiche : elle garde la recherche, les filtres et la page, pour y revenir. */
  const etatVersFiche: EtatNavigation = { retour: location.search }

  /** Change des filtres ; la page revient à 1, sauf quand on change la page elle-même. */
  const changer = useCallback(
    (modifs: Partial<Filtres>) =>
      setParametres((avant) => versAdresse({ ...lireFiltres(avant), page: 1, ...modifs }), { replace: true }),
    [setParametres],
  )
  const trier = (colonne: Filtres['tri']) =>
    changer({ tri: colonne, ordre: filtres.tri === colonne && filtres.ordre === 'asc' ? 'desc' : 'asc' })

  // Le champ affiche la saisie ; l'adresse ne suit qu'une fois la frappe finie.
  const ecrireRecherche = useCallback((recherche: string) => changer({ recherche }), [changer])
  const [saisie, setSaisie] = useRechercheDifferee(filtres.recherche, ecrireRecherche)

  const donnees = lecture.statut === 'pret' ? lecture.donnees : null
  // Page vide au-delà de la dernière (adresse ancienne, articles archivés entre-temps) : la dernière page.
  useEffect(() => {
    if (donnees && !perime && donnees.articles.length === 0 && donnees.total > 0) {
      changer({ page: Math.ceil(donnees.total / donnees.parPage) })
    }
  }, [donnees, perime, changer])

  const langue = i18n.resolvedLanguage ?? 'fr'
  const devise = etat.statut === 'connecte' ? etat.utilisateur.entreprise.devise : 'CAD'
  const categories = lectureCategories.statut === 'pret' ? lectureCategories.donnees : []
  const optionsCategories = rangerCategories(categories)
  // Catégorie de l'adresse pas (encore) dans la liste : le sélecteur le dit, au lieu d'afficher « Toutes ».
  const categorieAbsente =
    filtres.categorie !== '' && filtres.categorie !== 'aucune' && !categories.some((c) => c.id === filtres.categorie)
  const libelleCategorieAbsente = {
    chargement: t('commun.chargement'),
    pret: t('articles.liste.categorieIntrouvable'),
    erreur: t('articles.liste.categorieChoisie'),
  }[lectureCategories.statut]

  const total = donnees?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / filtres.parPage))
  const debut = total === 0 ? 0 : (filtres.page - 1) * filtres.parPage + 1
  const fin = Math.min(filtres.page * filtres.parPage, total)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <title>{`${t('articles.titre')} · Relnis`}</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TitrePage icone={Package}>{t('articles.titre')}</TitrePage>
        {peutGerer && (
          <Button
            variant="action"
            onClick={() => {
              setMessage(null)
              panneau.ouvrir(null)
            }}
          >
            <Plus aria-hidden="true" />
            {t('articles.liste.nouvel')}
          </Button>
        )}
      </div>
      {message && <SuccesFormulaire>{message}</SuccesFormulaire>}

      <div className={cn(VERRE, REFLET, 'flex flex-col gap-4 rounded-xl border border-border/60 p-4 sm:p-6')}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <label htmlFor="recherche-articles" className="text-sm font-medium">
              {t('articles.liste.rechercher')}
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="recherche-articles"
                type="search"
                maxLength={RECHERCHE_MAX}
                placeholder={t('articles.liste.rechercheAide')}
                className="pl-8"
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
              />
            </div>
          </div>
          <div className="flex min-w-48 flex-col gap-1.5">
            <label htmlFor="categorie-articles" className="text-sm font-medium">
              {t('articles.liste.categorie')}
            </label>
            <SelectNatif
              id="categorie-articles"
              value={filtres.categorie}
              aria-describedby={lectureCategories.statut === 'erreur' ? 'categories-indisponibles' : undefined}
              onChange={(e) => changer({ categorie: e.target.value })}
            >
              <option value="">{t('articles.liste.toutesCategories')}</option>
              <option value="aucune">{t('articles.liste.sansCategorie')}</option>
              {categorieAbsente && <option value={filtres.categorie}>{libelleCategorieAbsente}</option>}
              {optionsCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parentId ? RETRAIT : ''}
                  {c.archive ? t('articles.liste.categorieArchivee', { nom: c.nom }) : c.nom}
                </option>
              ))}
            </SelectNatif>
            {/* Sans les catégories, la liste marche quand même : on le dit, et on peut réessayer. */}
            {lectureCategories.statut === 'erreur' && (
              <p id="categories-indisponibles" className="text-xs text-muted-foreground">
                {t('articles.liste.categoriesIndisponibles')}{' '}
                <button
                  type="button"
                  className="text-lien underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  onClick={relireCategories}
                >
                  {t('commun.reessayer')}
                </button>
              </p>
            )}
          </div>
          <div className="flex h-8 items-center gap-2">
            <Checkbox
              id="archives-articles"
              checked={filtres.archives}
              onCheckedChange={(coche) => changer({ archives: coche })}
            />
            <label htmlFor="archives-articles" className="text-sm">
              {t('articles.liste.afficherArchives')}
            </label>
          </div>
          <div className="flex h-8 items-center gap-2">
            <Checkbox
              id="stock-bas-articles"
              checked={filtres.stockBas}
              onCheckedChange={(coche) => changer({ stockBas: coche })}
            />
            <label htmlFor="stock-bas-articles" className="text-sm">
              {t('articles.liste.stockBasSeulement')}
            </label>
          </div>
        </div>

        {!donnees ? (
          <AttenteLecture lecture={lecture} relire={relire} />
        ) : total === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground">
            <Package aria-hidden="true" className="size-8 text-primary/60" />
            <p role="status">{t(filtreActif(filtres) ? 'articles.liste.aucunResultat' : 'articles.liste.vide')}</p>
            {filtreActif(filtres) && (
              <Button
                variant="outline"
                onClick={() => changer({ recherche: '', categorie: '', archives: false, stockBas: false })}
              >
                {t('articles.liste.effacerFiltres')}
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Pendant la lecture d'une autre page ou recherche : l'ancienne reste affichée, estompée. */}
            <div
              aria-busy={perime}
              className={cn('overflow-x-auto transition-opacity', perime && 'opacity-60 motion-reduce:transition-none')}
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-muted-foreground">
                    <EnteteTriable colonne="sku" filtres={filtres} trier={trier}>
                      {t('articles.liste.sku')}
                    </EnteteTriable>
                    <EnteteTriable colonne="nom" filtres={filtres} trier={trier}>
                      {t('articles.liste.nom')}
                    </EnteteTriable>
                    <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">
                      {t('articles.liste.categorie')}
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">
                      {t('articles.liste.stock')}
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      {t('articles.liste.prixVente')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.articles.map((article) => (
                    <tr
                      key={article.id}
                      className={cn(
                        'border-b border-border/40 transition-colors last:border-0 hover:bg-accent/40',
                        article.archive && 'text-muted-foreground',
                      )}
                    >
                      <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap">{article.sku}</td>
                      <th scope="row" className="py-2 pr-3 text-left font-medium">
                        <span className="flex flex-wrap items-center gap-2">
                          {/* La fiche garde l'adresse de la liste : « Retour aux articles » y ramène. */}
                          <Link
                            to={`/articles/${article.id}`}
                            state={etatVersFiche}
                            className="text-lien hover:underline"
                          >
                            {article.nom}
                          </Link>
                          {article.archive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                              <Archive aria-hidden="true" className="size-3" />
                              {t('articles.liste.archive')}
                            </span>
                          )}
                        </span>
                      </th>
                      <td className="hidden py-2 pr-3 sm:table-cell">
                        {article.categorie ? (
                          cheminCategorie(article.categorie)
                        ) : (
                          <Vide texte={t('articles.liste.sansCategorie')} />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center justify-end gap-2">
                          {article.stockBas && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-alerte px-2 py-0.5 text-xs text-alerte-foreground">
                              <TriangleAlert aria-hidden="true" className="size-3" />
                              {t('articles.liste.stockBas')}
                            </span>
                          )}
                          {`${formaterQuantite(article.stock, langue)} ${article.uniteBase.symbole}`}
                        </span>
                      </td>
                      <td className="py-2 text-right whitespace-nowrap tabular-nums">
                        {article.prixVente ? (
                          formaterPrix(article.prixVente, devise, langue)
                        ) : (
                          <Vide texte={t('articles.liste.sansPrix')} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <nav
              aria-label={t('articles.liste.pagination')}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 text-sm"
            >
              <p aria-live="polite" className="text-muted-foreground">
                {t('articles.liste.plage', { debut, fin, total })}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="par-page-articles">{t('articles.liste.parPage')}</label>
                  <SelectNatif
                    id="par-page-articles"
                    className="w-20"
                    value={filtres.parPage}
                    onChange={(e) => changer({ parPage: Number(e.target.value) as Filtres['parPage'] })}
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
                    aria-label={t('articles.liste.precedente')}
                    disabled={filtres.page <= 1}
                    onClick={() => changer({ page: filtres.page - 1 })}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <span className="px-2 whitespace-nowrap">
                    {t('articles.liste.pageSur', { page: filtres.page, pages })}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t('articles.liste.suivante')}
                    disabled={filtres.page >= pages}
                    onClick={() => changer({ page: filtres.page + 1 })}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </nav>
          </>
        )}
      </div>

      {peutGerer && (
        <PanneauLateral panneau={panneau} large>
          <PanneauArticle
            fermer={panneau.fermer}
            signalerModification={panneau.signalerModification}
            termine={(fiche) => {
              panneau.termine()
              setMessage(
                <>
                  {t('articles.liste.ajoute', { nom: fiche.nom })}{' '}
                  <Link to={`/articles/${fiche.id}`} state={etatVersFiche} className="font-medium underline">
                    {t('articles.liste.voirFiche')}
                  </Link>
                </>,
              )
              relire()
            }}
          />
        </PanneauLateral>
      )}
    </div>
  )
}
