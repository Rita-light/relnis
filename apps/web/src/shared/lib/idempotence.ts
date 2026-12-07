import { ErreurApi } from './api'

/**
 * Après un échec d'un envoi avec Idempotency-Key, que devient la clé ?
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
