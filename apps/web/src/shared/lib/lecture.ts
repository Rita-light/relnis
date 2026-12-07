import { useCallback, useEffect, useState } from 'react'
import { appelerApi } from '@/shared/lib/api'

/** Une lecture prête garde le chemin qui a donné ses données. */
export type Lecture<T> =
  { statut: 'chargement' } | { statut: 'erreur'; erreur: unknown } | { statut: 'pret'; donnees: T; chemin: string }

/**
 * Lit une route de l'API ; relire() ou un nouveau chemin gardent l'ancienne réponse affichée en attendant
 * (perime vaut alors true). Une réponse arrivée en retard est ignorée. chemin null : rien à lire pour l'instant.
 */
export function useLecture<T>(chemin: string | null) {
  const [lecture, setLecture] = useState<Lecture<T>>({ statut: 'chargement' })
  const [tour, setTour] = useState(0) // change à chaque relecture demandée

  useEffect(() => {
    if (chemin === null) return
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
