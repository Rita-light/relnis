// Règles d'un article, les mêmes que l'API (apps/api/src/articles/dto/article.dto.ts, src/commun/quantites.ts) :
// une erreur s'affiche avant même l'envoi.

export const SKU_MAX = 50
export const NOM_MAX = 200
export const DESCRIPTION_MAX = 1000
export const CODES_MAX = 20
export const CONVERSIONS_MAX = 10

/** SKU : commence par une lettre ou un chiffre ; puis lettres, chiffres, point, barre oblique, tiret. */
export const FORMAT_SKU = /^[A-Z0-9][A-Z0-9./-]*$/
/** Code-barres : 64 caractères au plus, sans espace. */
export const FORMAT_CODE_BARRES = /^\S{1,64}$/
/** Quantité (seuil d'alerte) : positive, 3 décimales au plus, avec un point. */
export const FORMAT_QUANTITE = /^\d{1,11}(\.\d{1,3})?$/
/** Facteur d'une unité secondaire : plus grand que 0, 4 décimales au plus, avec un point. */
export const FORMAT_FACTEUR = /^(?=.*[1-9])\d{1,10}(\.\d{1,4})?$/
