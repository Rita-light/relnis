// Décor : taches de couleur floues derrière le verre (ignorées des lecteurs d'écran et de la souris).

/** Derrière le menu Nuit : Océan en haut, Orange en bas (comme le panneau de connexion). */
export function TachesMenu() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-20 -right-24 size-64 rounded-full bg-primary/40 blur-3xl" />
      <div className="absolute -bottom-24 -left-20 size-56 rounded-full bg-action/25 blur-3xl" />
    </div>
  )
}

/** Derrière le contenu des pages : lueurs pâles Océan et Violet, sur le fond Brume. */
export function LueursPage() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-32 right-[-10%] size-[28rem] rounded-full bg-primary/15 blur-3xl dark:bg-primary/10" />
      <div className="absolute top-[45%] -left-40 size-[24rem] rounded-full bg-ia/12 blur-3xl dark:bg-ia/30" />
    </div>
  )
}
