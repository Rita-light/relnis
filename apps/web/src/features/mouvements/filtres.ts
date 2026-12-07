// Filtres de la liste des mouvements, gardés dans l'adresse (/mouvements?type=SORTIE&du=2026-12-01).
import { lirePage, lireParPage, sansDefauts, UUID, type ParPage } from '@/shared/lib/filtres-adresse'
import { TYPES_MOUVEMENT, type TypeMouvement } from './types'

export interface Filtres {
  article: string // identifiant, ou '' : tous
  emplacement: string
  type: TypeMouvement | ''
  du: string // jour « 2026-12-01 », compté dans le fuseau de l'entreprise (par l'API)
  au: string
  page: number
  parPage: ParPage
}

export const FILTRES_PAR_DEFAUT: Filtres = {
  article: '',
  emplacement: '',
  type: '',
  du: '',
  au: '',
  page: 1,
  parPage: 25,
}

/** Un jour qui existe, au format AAAA-MM-JJ (le 31 février est refusé). */
export function jourValide(jour: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false
  const [a, m, j] = jour.split('-').map(Number)
  const date = new Date(Date.UTC(a, m - 1, j))
  return date.getUTCFullYear() === a && date.getUTCMonth() === m - 1 && date.getUTCDate() === j
}

/** Filtres lus dans l'adresse ; une valeur invalide est ignorée, et « au » avant « du » aussi. */
export function lireFiltres(parametres: URLSearchParams): Filtres {
  const id = (cle: string) => {
    const valeur = parametres.get(cle) ?? ''
    return UUID.test(valeur) ? valeur : ''
  }
  const jour = (cle: string) => {
    const valeur = parametres.get(cle) ?? ''
    return jourValide(valeur) ? valeur : ''
  }
  const type = parametres.get('type') ?? ''
  const du = jour('du')
  const au = jour('au')
  return {
    article: id('article'),
    emplacement: id('emplacement'),
    type: TYPES_MOUVEMENT.find((t) => t === type) ?? '',
    du,
    au: du && au && au < du ? '' : au,
    page: lirePage(parametres),
    parPage: lireParPage(parametres),
  }
}

export const versAdresse = (filtres: Filtres) => sansDefauts(filtres, FILTRES_PAR_DEFAUT)

/** Chemin de GET /mouvements pour ces filtres. */
export function cheminApi(filtres: Filtres): string {
  const parametres = new URLSearchParams({ page: String(filtres.page), parPage: String(filtres.parPage) })
  if (filtres.article) parametres.set('articleId', filtres.article)
  if (filtres.emplacement) parametres.set('emplacementId', filtres.emplacement)
  if (filtres.type) parametres.set('type', filtres.type)
  if (filtres.du) parametres.set('du', filtres.du)
  if (filtres.au) parametres.set('au', filtres.au)
  return `/mouvements?${parametres.toString()}`
}

/** Un filtre qui réduit la liste est actif (la page et sa taille n'en sont pas). */
export const filtreActif = (f: Filtres) => f.article !== '' || f.emplacement !== '' || f.type !== '' || !!f.du || !!f.au
