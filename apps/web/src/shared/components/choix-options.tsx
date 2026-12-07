import type { LucideIcon } from 'lucide-react'

interface Option<T extends string> {
  valeur: T
  libelle: string
  icone?: LucideIcon
  lang?: string // libellé écrit dans une autre langue (ex. « English »)
}

/** Choix unique présenté en cartes : de vrais boutons radio (clavier, lecteurs d'écran). desactive : grisé, non modifiable. */
export function ChoixOptions<T extends string>({
  legende,
  nom,
  valeur,
  options,
  onChange,
  desactive = false,
  descriptionId,
}: {
  legende: string
  nom: string
  valeur: T
  options: Option<T>[]
  onChange: (valeur: T) => void
  desactive?: boolean
  descriptionId?: string
}) {
  return (
    <fieldset disabled={desactive} aria-describedby={descriptionId} className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legende}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(({ valeur: choix, libelle, icone: Icone, lang }) => (
          <label
            key={choix}
            lang={lang}
            // Choix sélectionné : contour Océan doublé (bordure + anneau) et icône Océan.
            className="group flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-accent has-checked:font-medium has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              type="radio"
              name={nom}
              value={choix}
              checked={valeur === choix}
              onChange={() => onChange(choix)}
              className="size-4 accent-primary"
            />
            {Icone && (
              <Icone aria-hidden="true" className="size-4 text-muted-foreground group-has-checked:text-primary" />
            )}
            {libelle}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
