import { useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/input'
import { CODES_MAX, FORMAT_CODE_BARRES } from './regles'

interface Proprietes {
  id: string
  codes: string[]
  onChange: (codes: string[]) => void
  /** Pour que le formulaire puisse y mettre le curseur (code refusé par l'API). */
  refChamp: (element: HTMLInputElement | null) => void
  invalide: boolean
  /** Identifiants de l'aide et de l'erreur affichées sous le champ. */
  descriptionIds?: string
}

/**
 * Codes en étiquettes : Entrée ajoute (sans enregistrer : une douchette envoie Entrée), ✕ retire.
 * Un code tapé sans Entrée est ajouté en quittant le champ.
 */
export function ChampCodesBarres({ id, codes, onChange, refChamp, invalide, descriptionIds }: Proprietes) {
  const { t } = useTranslation()
  const [saisie, setSaisie] = useState('')
  const [refus, setRefus] = useState<string | null>(null)
  const champ = useRef<HTMLInputElement | null>(null)
  const idRefus = `${id}-refus`

  const ajouter = () => {
    const code = saisie.trim()
    if (!code) return
    const raison = /\s/.test(code)
      ? 'codeEspace'
      : !FORMAT_CODE_BARRES.test(code)
        ? 'codeLong'
        : codes.includes(code)
          ? 'codeDouble'
          : codes.length >= CODES_MAX
            ? 'codeMaximum'
            : null
    if (raison) {
      setRefus(t(`articles.formulaire.${raison}`, { max: CODES_MAX }))
      return
    }
    onChange([...codes, code])
    setSaisie('')
    setRefus(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input
          id={id}
          ref={(element) => {
            champ.current = element
            refChamp(element)
          }}
          value={saisie}
          autoComplete="off"
          aria-invalid={invalide || refus !== null}
          aria-describedby={[descriptionIds, refus && idRefus].filter(Boolean).join(' ') || undefined}
          className="font-mono"
          onChange={(e) => {
            setSaisie(e.target.value)
            setRefus(null)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault() // Entrée ajoute le code ; elle n'envoie pas le formulaire
            ajouter()
          }}
          onBlur={ajouter}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            ajouter()
            champ.current?.focus()
          }}
        >
          <Plus aria-hidden="true" />
          {t('articles.formulaire.ajouterCode')}
        </Button>
      </div>
      {refus && (
        <p id={idRefus} role="alert" className="text-sm text-destructive">
          {refus}
        </p>
      )}
      {codes.length > 0 && (
        <ul aria-label={t('articles.formulaire.codesAjoutes')} className="flex flex-wrap gap-2">
          {codes.map((code) => (
            <li
              key={code}
              className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-2.5 font-mono text-xs"
            >
              {code}
              <button
                type="button"
                aria-label={t('articles.formulaire.retirerCode', { code })}
                className="rounded-full p-0.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                onClick={() => onChange(codes.filter((c) => c !== code))}
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
