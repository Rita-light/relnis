import { useId, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { REFLET, VERRE } from '@/shared/lib/effets'

/**
 * Bloc titré d'une page (ex. « Identité » dans « Mon profil ») : verre, reflet, icône en Océan.
 * Nommé par son titre : les lecteurs d'écran l'annoncent comme une région (ex. « Informations »).
 */
export function Carte({ titre, icone: Icone, children }: { titre: string; icone?: LucideIcon; children: ReactNode }) {
  const idTitre = useId()
  return (
    <section
      aria-labelledby={idTitre}
      className={cn(
        VERRE,
        REFLET,
        'flex flex-col gap-4 rounded-xl border border-border/60 p-4 text-card-foreground sm:p-6',
      )}
    >
      <h2 id={idTitre} className="flex items-center gap-2 text-lg font-semibold">
        {Icone && <Icone aria-hidden="true" className="size-5 text-primary" />}
        {titre}
      </h2>
      {children}
    </section>
  )
}
