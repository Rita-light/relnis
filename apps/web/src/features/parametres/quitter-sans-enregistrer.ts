import { useEffect } from 'react'
import { useBlocker } from 'react-router'

/**
 * Tant qu'une saisie n'est pas enregistrée : quitter l'écran (menu, onglet, bouton Retour) attend
 * une confirmation (ConfirmationQuitter), et le navigateur avertit avant de recharger ou de fermer l'onglet.
 */
export function useQuitterSansEnregistrer(modifie: boolean) {
  // Changer de page seulement (pas un simple changement de paramètre dans l'adresse).
  const blocage = useBlocker(
    ({ currentLocation, nextLocation }) => modifie && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!modifie) return
    // Le navigateur affiche son propre message : les navigateurs ne laissent pas choisir le texte.
    const avertir = (evenement: BeforeUnloadEvent) => evenement.preventDefault()
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [modifie])

  return {
    /** Une navigation attend la réponse de la personne. */
    enAttente: blocage.state === 'blocked',
    rester: () => blocage.reset?.(),
    partir: () => blocage.proceed?.(),
  }
}
