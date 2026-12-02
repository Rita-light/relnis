import { useState } from 'react'
import { useQuitterSansEnregistrer } from '@/shared/lib/quitter-sans-enregistrer'

/**
 * Un panneau latéral de formulaire : ce qu'il montre, s'il est ouvert, et la saisie en cours.
 * Fermer (✕, Échap, Annuler) ou quitter l'écran avec une saisie non enregistrée demande confirmation.
 * S'affiche avec <PanneauLateral panneau={…}>.
 */
export function usePanneau<T>(initial: T) {
  // Le contenu reste en place pendant que le panneau se referme (animation).
  const [contenu, setContenu] = useState<T>(initial)
  const [ouvert, setOuvert] = useState(false)
  const [modifie, setModifie] = useState(false)
  const [confirmerFermeture, setConfirmerFermeture] = useState(false)
  const navigation = useQuitterSansEnregistrer(ouvert && modifie)

  return {
    contenu,
    ouvert,
    ouvrir: (nouveau: T) => {
      setModifie(false)
      setContenu(nouveau)
      setOuvert(true)
    },
    /** Demande de fermeture : confirmée d'abord si la saisie n'est pas enregistrée. */
    fermer: () => (modifie ? setConfirmerFermeture(true) : setOuvert(false)),
    /** Enregistré : on ferme sans rien demander. */
    termine: () => {
      setModifie(false)
      setOuvert(false)
    },
    /** Le formulaire du panneau prévient quand sa saisie diffère de ce qui est enregistré. */
    signalerModification: setModifie,
    confirmation: {
      ouverte: confirmerFermeture || navigation.enAttente,
      rester: () => {
        setConfirmerFermeture(false)
        navigation.rester()
      },
      quitter: () => {
        setConfirmerFermeture(false)
        setModifie(false)
        setOuvert(false)
        navigation.partir() // si c'était un changement de page, il a lieu
      },
    },
  }
}

export type Panneau<T> = ReturnType<typeof usePanneau<T>>
