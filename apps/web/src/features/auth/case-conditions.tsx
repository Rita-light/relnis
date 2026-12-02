import type { FieldError, RefCallBack } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ErreurChamp } from '@/shared/components/messages-formulaire'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldContent } from '@/shared/ui/field'

// Les pages légales s'ouvrent dans un nouvel onglet : le formulaire rempli reste intact.
const lienLegal = 'text-lien underline underline-offset-4'

/**
 * « J'accepte les conditions d'utilisation et la politique de confidentialité » (consentement
 * obligatoire, Loi 25). À placer dans un Controller : la case de Base UI n'est pas un <input> natif.
 */
export function CaseConditions({
  field,
  erreur,
}: {
  /** Le field du Controller de « accepteConditions ». */
  field: { value: boolean; onChange: (coche: boolean) => void; ref: RefCallBack; disabled?: boolean }
  erreur?: FieldError
}) {
  const { t } = useTranslation()

  return (
    <Field orientation="horizontal" data-invalid={!!erreur}>
      <Checkbox
        id="accepteConditions"
        checked={field.value}
        onCheckedChange={field.onChange}
        inputRef={field.ref}
        disabled={field.disabled} // case de Base UI : un fieldset désactivé ne l'atteint pas
        aria-invalid={!!erreur}
      />
      <FieldContent>
        <label htmlFor="accepteConditions" className="text-sm leading-snug">
          <Trans
            i18nKey="inscription.accepte"
            components={{
              conditions: <Link to="/conditions" target="_blank" rel="noreferrer" className={lienLegal} />,
              confidentialite: <Link to="/confidentialite" target="_blank" rel="noreferrer" className={lienLegal} />,
            }}
          />
          <span className="sr-only"> {t('commun.nouvelOnglet')}</span>
        </label>
        <ErreurChamp erreur={erreur} message={t('validation.accepter')} />
      </FieldContent>
    </Field>
  )
}
