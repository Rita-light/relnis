import { useEffect, useState } from 'react'

/** Attente après la dernière touche avant de chercher : une recherche par mot, pas par lettre. */
export const DELAI_RECHERCHE = 300

/**
 * Le champ de recherche et la recherche de l'adresse : le champ affiche la saisie tout de suite,
 * ecrire() n'est appelé que DELAI_RECHERCHE ms après la dernière touche.
 * L'adresse peut suivre avec un temps de retard (le routeur la change dans une transition) :
 * on retient ce que le champ a envoyé, pour ne jamais écraser une lettre tapée entre-temps.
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
