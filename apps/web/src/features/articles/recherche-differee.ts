import { useEffect, useState } from 'react'

/** Attente après la dernière touche avant de chercher : une recherche par mot, pas par lettre. */
export const DELAI_RECHERCHE = 300

/**
 * Saisie affichée tout de suite ; ecrire() DELAI_RECHERCHE ms après la dernière touche.
 * Retient ce que le champ a envoyé : l'adresse qui suit en retard n'efface pas une lettre tapée entre-temps.
 */
export function useRechercheDifferee(recherche: string, ecrire: (recherche: string) => void) {
  const [saisie, setSaisie] = useState(recherche)
  const [rechercheSuivie, setRechercheSuivie] = useState(recherche)
  const [envoyee, setEnvoyee] = useState(recherche) // dernière recherche venue du champ
  if (recherche !== rechercheSuivie) {
    setRechercheSuivie(recherche)
    // Venue d'ailleurs que du champ (retour arrière, « Effacer les filtres ») : le champ suit.
    if (recherche !== envoyee) {
      setSaisie(recherche)
      setEnvoyee(recherche)
    }
  }

  useEffect(() => {
    const nettoyee = saisie.trim()
    if (nettoyee === recherche) return
    const minuterie = setTimeout(() => {
      setEnvoyee(nettoyee)
      ecrire(nettoyee)
    }, DELAI_RECHERCHE)
    return () => clearTimeout(minuterie)
  }, [saisie, recherche, ecrire])

  return [saisie, setSaisie] as const
}
