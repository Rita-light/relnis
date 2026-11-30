import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Titre d'un écran, précédé de son icône en Océan (couleur de marque) sur un fond teinté. */
export function TitrePage({ icone: Icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return (
    <h1 className="flex items-center gap-3 text-2xl font-semibold">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
      >
        <Icone className="size-5" />
      </span>
      {children}
    </h1>
  )
}
