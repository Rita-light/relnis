// Règles de saisie d'un mouvement, les mêmes que l'API (creer-mouvement.dto.ts).
import { ErreurApi } from '@/shared/lib/api'

/** Quantité saisie : plus grande que 0, 3 décimales au plus. */
export const FORMAT_QUANTITE_SAISIE = /^(?=.*[1-9])\d{1,11}(\.\d{1,3})?$/
/** Coût pour l'unité saisie : 6 décimales au plus. */
export const FORMAT_COUT = /^\d{1,12}(\.\d{1,6})?$/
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

/**
 * Après un échec, que devient la clé d'idempotence ?
 * - renouveler : CLE_DEJA_UTILISEE (l'autre saisie est peut-être passée : celle-ci repart à neuf) ;
 * - renouvelerSiModifie : refus définitif (4xx), rien n'est enregistré ; une saisie corrigée prend une clé neuve ;
 * - garder : résultat inconnu (réseau, 5xx) ; un nouvel envoi, même modifié, garde la clé (pas de doublon).
 */
export function suiteApresEchec(erreur: unknown): 'renouveler' | 'renouvelerSiModifie' | 'garder' {
  if (!(erreur instanceof ErreurApi)) return 'garder'
  if (erreur.code === 'CLE_DEJA_UTILISEE') return 'renouveler'
  const definitif = erreur.statut >= 400 && erreur.statut < 500 && ![408, 429].includes(erreur.statut)
  return definitif ? 'renouvelerSiModifie' : 'garder'
}
