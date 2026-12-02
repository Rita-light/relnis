import { useState } from 'react'
import { KeyRound, LoaderCircle } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { Utilisateur } from '@/app/session/contexte-session'
import { InputMotDePasse } from '@/shared/components/input-mot-de-passe'
import { JaugeSolidite } from '@/shared/components/jauge-solidite'
import { prechargerSolidite, regleSolidite } from '@/shared/lib/solidite-mot-de-passe'
import { MOT_DE_PASSE_MAX, MOT_DE_PASSE_MIN } from '@/shared/lib/validation'
import { Carte } from '@/shared/components/carte'
import { ErreurChamp, ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { appelerApi } from '@/shared/lib/api'
import { aLeCode } from '@/shared/lib/erreurs'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'

interface Valeurs {
  motDePasseActuel: string
  nouveauMotDePasse: string
}

/** Changer son mot de passe : l'actuel le prouve ; l'API ferme les autres sessions. */
export function ChangerMotDePasse({ utilisateur }: { utilisateur: Utilisateur }) {
  const { t } = useTranslation()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [autresFermees, setAutresFermees] = useState<number | null>(null) // null : rien d'envoyé encore
  const [refuseParApi, setRefuseParApi] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Valeurs>()
  const nouveau = useWatch({ control, name: 'nouveauMotDePasse' }) // suivi pour la jauge
  // Ce que la personne pourrait réutiliser : la jauge le décourage.
  const indices = [utilisateur.prenom, utilisateur.nom, utilisateur.courriel, utilisateur.entreprise.nom]

  const enregistrer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    setAutresFermees(null)
    try {
      const { autresSessionsFermees } = await appelerApi<{ autresSessionsFermees: number }>('/auth/moi/mot-de-passe', {
        methode: 'POST',
        corps: valeurs,
      })
      reset() // champs vidés : un mot de passe ne reste pas affiché
      setAutresFermees(autresSessionsFermees)
    } catch (erreur) {
      // Les erreurs liées à un champ s'affichent sous ce champ.
      if (aLeCode(erreur, 'MOT_DE_PASSE_ACTUEL_INCORRECT')) {
        setError('motDePasseActuel', { type: 'MOT_DE_PASSE_ACTUEL_INCORRECT' }, { shouldFocus: true })
      } else if (aLeCode(erreur, 'MOT_DE_PASSE_IDENTIQUE')) {
        setError('nouveauMotDePasse', { type: 'MOT_DE_PASSE_IDENTIQUE' }, { shouldFocus: true })
      } else if (aLeCode(erreur, 'MOT_DE_PASSE_TROP_FAIBLE')) {
        setRefuseParApi(valeurs.nouveauMotDePasse)
        setError('nouveauMotDePasse', { type: 'MOT_DE_PASSE_TROP_FAIBLE' }, { shouldFocus: true })
      } else {
        setErreurApi(erreur)
      }
    }
  })

  return (
    <Carte titre={t('profil.motDePasse.titre')} icone={KeyRound}>
      <form noValidate onSubmit={(e) => void enregistrer(e)}>
        <FieldGroup>
          <ErreurFormulaire erreur={erreurApi} />
          {autresFermees !== null && (
            <SuccesFormulaire>
              {autresFermees > 0
                ? t('profil.motDePasse.reussiAvecSessions', { nombre: autresFermees })
                : t('profil.motDePasse.reussi')}
            </SuccesFormulaire>
          )}
          <Field data-invalid={!!errors.motDePasseActuel}>
            <FieldLabel htmlFor="motDePasseActuel">{t('profil.motDePasse.actuel')}</FieldLabel>
            <InputMotDePasse
              id="motDePasseActuel"
              autoComplete="current-password"
              aria-invalid={!!errors.motDePasseActuel}
              {...register('motDePasseActuel', { required: true, maxLength: MOT_DE_PASSE_MAX })}
            />
            <ErreurChamp erreur={errors.motDePasseActuel} />
          </Field>
          <Field data-invalid={!!errors.nouveauMotDePasse}>
            <FieldLabel htmlFor="nouveauMotDePasse">{t('profil.motDePasse.nouveau')}</FieldLabel>
            <InputMotDePasse
              id="nouveauMotDePasse"
              autoComplete="new-password"
              aria-invalid={!!errors.nouveauMotDePasse}
              aria-describedby="aide-nouveau-mot-de-passe"
              onFocus={prechargerSolidite} // dictionnaires de la jauge téléchargés au besoin seulement
              {...register('nouveauMotDePasse', {
                required: true,
                minLength: MOT_DE_PASSE_MIN,
                maxLength: MOT_DE_PASSE_MAX,
                validate: regleSolidite(
                  () => indices,
                  () => refuseParApi,
                ),
              })}
            />
            <JaugeSolidite
              motDePasse={nouveau ?? ''}
              indices={indices}
              refuseParApi={!!nouveau && nouveau === refuseParApi}
            />
            <FieldDescription id="aide-nouveau-mot-de-passe">
              {t('champs.aideMotDePasse', { min: MOT_DE_PASSE_MIN })}
            </FieldDescription>
            <ErreurChamp erreur={errors.nouveauMotDePasse} min={MOT_DE_PASSE_MIN} />
          </Field>
          <Button type="submit" disabled={isSubmitting} className="self-start">
            {isSubmitting && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
            {t('profil.motDePasse.changer')}
          </Button>
        </FieldGroup>
      </form>
    </Carte>
  )
}
