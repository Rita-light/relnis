import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from 'cn'

/**
 * Liste déroulante du navigateur, à l'allure des champs : clavier, téléphone et lecteurs d'écran
 * fonctionnent d'office. Désactivée avec le fieldset qui l'entoure.
 */
export function SelectNatif({ className, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        className={cn(
          'h-8 w-full min-w-0 appearance-none rounded-lg border border-input bg-transparent py-1 pr-8 pl-2.5 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30',
          // La liste ouverte prend les couleurs des menus, dans les deux modes.
          '*:bg-popover *:text-popover-foreground',
          className,
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}
