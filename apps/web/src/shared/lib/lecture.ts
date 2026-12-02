import { useCallback, useEffect, useState } from 'react'
import { appelerApi } from '@/shared/lib/api'

/** Une lecture prête garde le chemin qui a donné ses données. */
export type Lecture<T> =
  { statut: 'chargement' } | { statut: 'erreur'; erreur: unknown } | { statut: 'pret'; donnees: T; chemin: string }

/**
 * Lit une route de l'API à l'ouverture de l'écran. relire() la relit (ex. après une modification) :
 * les données d'avant restent affichées en attendant. Le chemin change (ex. une recherche) : même chose,
 * et perime vaut true jusqu'à la nouvelle réponse. Une réponse arrivée en retard est ignorée.
 */
export function useLecture<T>(chemin: string) {
  const [lecture, setLecture] = useState<Lecture<T>>({ statut: 'chargement' })
  const [tour, setTour] = useState(0) // change à chaque relecture demandée

  useEffect(() => {
    let abandonnee = false // écran quitté, ou relecture partie entre-temps : réponse ignorée
    void appelerApi<T>(chemin).then(
      (donnees) => {
        if (!abandonnee) setLecture({ statut: 'pret', donnees, chemin })
      },
      (erreur: unknown) => {
        if (!abandonnee) setLecture({ statut: 'erreur', erreur })
      },
    )
    return () => {
      abandonnee = true
    }
  }, [chemin, tour])

  const relire = useCallback(() => {
    setLecture((avant) => (avant.statut === 'erreur' ? { statut: 'chargement' } : avant))
    setTour((n) => n + 1)
  }, [])

  const perime = lecture.statut === 'pret' && lecture.chemin !== chemin
  return { lecture, relire, perime }
}
