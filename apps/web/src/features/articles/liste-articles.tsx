import { useCallback, useEffect, type ReactNode } from 'react'
import { Archive, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Package, Search } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { SelectNatif } from '@/shared/components/select-natif'
import { TitrePage } from '@/shared/components/titre-page'
import { REFLET, VERRE } from '@/shared/lib/effets'
import { useLecture } from '@/shared/lib/lecture'
import { formaterPrix } from '@/shared/lib/montants'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Input } from '@/shared/ui/input'
import { cheminApi, filtreActif, lireFiltres, PAR_PAGE, RECHERCHE_MAX, versAdresse, type Filtres } from './filtres'
import { useRechercheDifferee } from './recherche-differee'
import type { Categorie, PageArticles } from './types'

/** Espace large devant une sous-catégorie : une <option> n'accepte pas de marge. */
const RETRAIT = String.fromCodePoint(0x2003)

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
  // Chaque catégorie principale, suivie de ses sous-catégories (décalées).
  const optionsCategories = categories
    .filter((c) => c.parentId === null)
    .flatMap((principale) => [principale, ...categories.filter((c) => c.parentId === principale.id)])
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
      <TitrePage icone={Package}>{t('articles.titre')}</TitrePage>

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
        </div>

        {!donnees ? (
          <AttenteLecture lecture={lecture} relire={relire} />
        ) : total === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground">
            <Package aria-hidden="true" className="size-8 text-primary/60" />
            <p role="status">{t(filtreActif(filtres) ? 'articles.liste.aucunResultat' : 'articles.liste.vide')}</p>
            {filtreActif(filtres) && (
              <Button variant="outline" onClick={() => changer({ recherche: '', categorie: '', archives: false })}>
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
                    <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">
                      {t('articles.liste.unite')}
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
                            state={{ retour: location.search }}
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
                        {article.categorie?.nom ?? <Vide texte={t('articles.liste.sansCategorie')} />}
                      </td>
                      <td className="hidden py-2 pr-3 sm:table-cell">{article.uniteBase.nom}</td>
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
    </div>
  )
}
