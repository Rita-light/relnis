import { useEffect, useState } from 'react'
import { LoaderCircle, Send } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { Role } from '@/app/session/contexte-session'
import { ErreurChamp, ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi } from '@/shared/lib/api'
import { aLeCode } from '@/shared/lib/erreurs'
import { reglesCourriel } from '@/shared/lib/validation'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { SheetTitle } from '@/shared/ui/sheet'
import { ROLES, type Invitation } from './equipe'

interface Valeurs {
  courriel: string
  role: Role
}

/** Inviter une personne : un courriel part avec un lien pour créer son compte. */
export function PanneauInvitation({
  fermer,
  termine,
  signalerModification,
}: {
  fermer: () => void
  termine: (message: string) => void
  signalerModification: (modifie: boolean) => void
}) {
  const { t } = useTranslation()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Valeurs>({ defaultValues: { courriel: '', role: 'EMPLOYE' } })
  const role = useWatch({ control, name: 'role' })

  useEffect(() => signalerModification(isDirty), [isDirty, signalerModification])
  // Courriel refusé par l'API : le curseur y va une fois l'envoi fini (un champ désactivé ne prend pas le focus).
  const courrielRefuse = errors.courriel?.type === 'COURRIEL_DEJA_UTILISE'
  useEffect(() => {
    if (courrielRefuse && !isSubmitting) setFocus('courriel')
  }, [courrielRefuse, isSubmitting, setFocus])

  const envoyer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    try {
      const invitation = await appelerApi<Invitation>('/invitations', { methode: 'POST', corps: valeurs })
      termine(t('parametres.utilisateurs.invitations.envoyee', { courriel: invitation.courriel }))
    } catch (erreur) {
      // Un compte existe déjà pour cette adresse : le dire sous le champ.
      if (aLeCode(erreur, 'COURRIEL_DEJA_UTILISE')) {
        setError('courriel', { type: 'COURRIEL_DEJA_UTILISE' })
      } else {
        setErreurApi(erreur)
      }
    }
  })

  return (
    <>
      <SheetTitle className="pr-8 text-lg font-semibold">
        {t('parametres.utilisateurs.invitations.titreFormulaire')}
      </SheetTitle>
      <p className="text-sm text-muted-foreground">{t('parametres.utilisateurs.invitations.aide')}</p>
      <ErreurFormulaire erreur={erreurApi} />

      <form noValidate onSubmit={(e) => void envoyer(e)}>
        {/* Pendant l'envoi, tout est bloqué : la réponse ne peut pas effacer une frappe. */}
        <fieldset disabled={isSubmitting} className="min-w-0">
          <FieldGroup>
            <Field data-invalid={!!errors.courriel}>
              <FieldLabel htmlFor="invitation-courriel">{t('champs.courriel')}</FieldLabel>
              <Input
                id="invitation-courriel"
                type="email"
                autoComplete="off"
                aria-invalid={!!errors.courriel}
                {...register('courriel', reglesCourriel)}
              />
              <ErreurChamp erreur={errors.courriel} />
            </Field>
            <Field>
              <FieldLabel htmlFor="invitation-role">{t('parametres.utilisateurs.role')}</FieldLabel>
              <SelectNatif id="invitation-role" aria-describedby="invitation-role-aide" {...register('role')}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </SelectNatif>
              <FieldDescription id="invitation-role-aide">
                {t(`parametres.utilisateurs.rolesAide.${role}`)}
              </FieldDescription>
            </Field>
            <div className="flex gap-2">
              <Button type="submit">
                {isSubmitting ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <Send aria-hidden="true" />
                )}
                {t('parametres.utilisateurs.invitations.envoyer')}
              </Button>
              <Button type="button" variant="ghost" onClick={fermer}>
                {t('parametres.listes.annuler')}
              </Button>
            </div>
          </FieldGroup>
        </fieldset>
      </form>
    </>
  )
}
