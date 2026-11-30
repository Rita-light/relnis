// Mode clair ou sombre : choisi dans « Mon profil » (CLAIR, SOMBRE) ou celui de l'appareil (SYSTEME).
// Le choix est aussi gardé dans le navigateur : la page s'ouvre dans le bon mode, avant même la session.
import type { Utilisateur } from './session/contexte-session'

export type ChoixTheme = Utilisateur['theme']

const CLE = 'relnis-theme'
// matchMedia n'existe pas dans l'environnement des tests (jsdom).
const sombreSysteme = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

const lire = (): ChoixTheme => {
  const garde = localStorage.getItem(CLE)
  return garde === 'CLAIR' || garde === 'SOMBRE' ? garde : 'SYSTEME'
}

let choix = lire()

function appliquer() {
  const sombre = choix === 'SOMBRE' || (choix === 'SYSTEME' && !!sombreSysteme?.matches)
  document.documentElement.classList.toggle('dark', sombre)
  // Barres de défilement et champs natifs du navigateur dans le même mode.
  document.documentElement.style.colorScheme = sombre ? 'dark' : 'light'
}

/** Applique un mode tout de suite et le garde dans le navigateur. */
export function choisirTheme(nouveau: ChoixTheme) {
  choix = nouveau
  localStorage.setItem(CLE, nouveau)
  appliquer()
}

appliquer()
sombreSysteme?.addEventListener('change', appliquer) // « Système » suit l'appareil en direct
