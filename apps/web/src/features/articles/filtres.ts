// Filtres de la liste des articles, gardés dans l'adresse (/articles?recherche=vis&page=2) :
// le retour arrière, l'actualisation et un lien partagé retrouvent la même liste.
import { lirePage, lireParPage, sansDefauts, UUID, type ParPage } from '@/shared/lib/filtres-adresse'

export interface Filtres {
  recherche: string
  /** '' : toutes ; 'aucune' : sans catégorie ; sinon l'identifiant d'une catégorie. */
  categorie: string
  archives: boolean
  /** Seulement les articles dont le stock total est sous leur seuil. */
  stockBas: boolean
  tri: 'nom' | 'sku'
  ordre: 'asc' | 'desc'
  page: number
  parPage: ParPage
}

export const FILTRES_PAR_DEFAUT: Filtres = {
  recherche: '',
  categorie: '',
  archives: false,
  stockBas: false,
  tri: 'nom',
  ordre: 'asc',
  page: 1,
  parPage: 25,
}

/** Recherche : 100 caractères au plus, comme l'API. */
export const RECHERCHE_MAX = 100

/** Filtres lus dans l'adresse ; une valeur invalide (?page=abc, ?parPage=7) prend celle par défaut. */
export function lireFiltres(parametres: URLSearchParams): Filtres {
  const categorie = parametres.get('categorie') ?? ''
  return {
    recherche: (parametres.get('recherche') ?? '').trim().slice(0, RECHERCHE_MAX),
    categorie: categorie === 'aucune' || UUID.test(categorie) ? categorie : '',
    archives: parametres.get('archives') === 'true',
    stockBas: parametres.get('stockBas') === 'true',
    tri: parametres.get('tri') === 'sku' ? 'sku' : 'nom',
    ordre: parametres.get('ordre') === 'desc' ? 'desc' : 'asc',
    page: lirePage(parametres),
    parPage: lireParPage(parametres),
  }
}

export const versAdresse = (filtres: Filtres) => sansDefauts(filtres, FILTRES_PAR_DEFAUT)

/** Chemin de GET /articles pour ces filtres. */
export function cheminApi(filtres: Filtres): string {
  const parametres = new URLSearchParams({
    page: String(filtres.page),
    parPage: String(filtres.parPage),
    tri: filtres.tri,
    ordre: filtres.ordre,
  })
  if (filtres.recherche) parametres.set('recherche', filtres.recherche)
  if (filtres.categorie === 'aucune') parametres.set('sansCategorie', 'true')
  else if (filtres.categorie) parametres.set('categorieId', filtres.categorie)
  if (filtres.archives) parametres.set('archives', 'true')
  if (filtres.stockBas) parametres.set('stockBas', 'true')
  return `/articles?${parametres.toString()}`
}

/** Un filtre qui réduit la liste est actif (le tri et la taille de page n'en sont pas). */
export const filtreActif = (filtres: Filtres) =>
  filtres.recherche !== '' || filtres.categorie !== '' || filtres.archives || filtres.stockBas
