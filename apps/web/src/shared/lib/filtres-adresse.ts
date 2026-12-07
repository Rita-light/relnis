// Outils communs aux listes dont les filtres vivent dans l'adresse (/articles?page=2, /mouvements?type=SORTIE).

export const PAR_PAGE = [25, 50, 100] as const
export type ParPage = (typeof PAR_PAGE)[number]

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Page lue dans l'adresse : 1 si invalide (?page=abc). */
export function lirePage(parametres: URLSearchParams): number {
  const page = Number(parametres.get('page'))
  return Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1
}

/** Taille de page lue dans l'adresse : 25 si invalide (?parPage=7). */
export function lireParPage(parametres: URLSearchParams): ParPage {
  const parPage = Number(parametres.get('parPage'))
  return PAR_PAGE.find((n) => n === parPage) ?? 25
}

/** Pour l'adresse : seulement ce qui diffère des valeurs par défaut (une adresse courte et lisible). */
export function sansDefauts<T extends object>(filtres: T, defauts: T): URLSearchParams {
  const parametres = new URLSearchParams()
  for (const cle of Object.keys(defauts) as (keyof T)[]) {
    if (filtres[cle] !== defauts[cle]) parametres.set(String(cle), String(filtres[cle]))
  }
  return parametres
}
