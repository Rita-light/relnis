// Règles de saisie d'un mouvement, les mêmes que l'API (creer-mouvement.dto.ts). Les formats sont dans shared/lib/montants.ts.

export const COMMENTAIRE_MAX = 500

const enEntier = (nombre: string) => {
  const [entier, fraction = ''] = nombre.split('.')
  return { valeur: BigInt(entier + fraction), echelle: fraction.length }
}

/** Produit exact de deux nombres écrits avec un point (« 3 » × « 0.25 » = « 0.75 »), sans zéros inutiles. */
export function multiplier(a: string, b: string): string {
  const x = enEntier(a)
  const y = enEntier(b)
  const echelle = x.echelle + y.echelle
  const chiffres = (x.valeur * y.valeur).toString().padStart(echelle + 1, '0')
  const entier = chiffres.slice(0, chiffres.length - echelle)
  const fraction = chiffres.slice(chiffres.length - echelle).replace(/0+$/, '')
  return fraction ? `${entier}.${fraction}` : entier
}

/** Une quantité en unité de base doit tomber juste à 3 décimales (sinon l'API refuse : CONVERSION_INEXACTE). */
export const tombeJuste = (quantite: string) => (quantite.split('.')[1] ?? '').length <= 3
