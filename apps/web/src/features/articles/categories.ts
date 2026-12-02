import type { Categorie, CategorieArticle } from './types'

/** Espace large devant une sous-catégorie : une <option> n'accepte pas de marge. */
export const RETRAIT = String.fromCodePoint(0x2003)

/** Chaque catégorie principale, suivie de ses sous-catégories (pour une liste déroulante). */
export const rangerCategories = (categories: Categorie[]) =>
  categories
    .filter((c) => c.parentId === null)
    .flatMap((principale) => [principale, ...categories.filter((c) => c.parentId === principale.id)])

/** Catégorie d'un article avec sa principale : « Plomberie › Raccords » (ou « Plomberie » seule). */
export const cheminCategorie = (categorie: CategorieArticle) =>
  categorie.parent ? `${categorie.parent.nom} › ${categorie.nom}` : categorie.nom
