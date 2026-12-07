import { useRef } from 'react'
import { suiteApresEchec } from '@/shared/lib/idempotence'

/**
 * La clé Idempotency-Key d'une saisie : la même tant que l'envoi peut être un doublon du précédent,
 * une neuve après un succès, ou après un refus suivi d'une correction (voir suiteApresEchec).
 */
export function useCleIdempotence() {
  const cle = useRef<string | null>(null)
  const suite = useRef<ReturnType<typeof suiteApresEchec>>('garder')
  const dernierCorps = useRef('')

  return {
    /** La clé à envoyer avec ce corps. */
    pour(corps: unknown): string {
      const texte = JSON.stringify(corps)
      const renouveler =
        cle.current === null ||
        suite.current === 'renouveler' ||
        (suite.current === 'renouvelerSiModifie' && texte !== dernierCorps.current)
      if (renouveler) cle.current = crypto.randomUUID()
      suite.current = 'garder'
      dernierCorps.current = texte
      return cle.current as string
    },
    echec(erreur: unknown) {
      suite.current = suiteApresEchec(erreur)
    },
    reussite() {
      suite.current = 'renouveler'
    },
  }
}
