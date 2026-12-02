import { useEffect, useState } from 'react'
import { Info, LoaderCircle, UserCheck, UserX } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { Role } from '@/app/session/contexte-session'
import { ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi } from '@/shared/lib/api'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { SheetTitle } from '@/shared/ui/sheet'
import { nomComplet, ROLES, type Personne } from './equipe'

/**
 * L'accès d'une personne : son rôle, et son statut (désactiver, réactiver). Un changement la déconnecte
 * aussitôt (l'API ferme ses sessions) : elle se reconnecte avec ses nouveaux droits.
 */
export function PanneauPersonne({
  personne,
  fermer,
  termine,
  signalerModification,
}: {
  personne: Personne
  fermer: () => void
  termine: (message: string) => void
  signalerModification: (modifie: boolean) => void
}) {
  const { t } = useTranslation()
  const nom = nomComplet(personne)
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [confirmerDesactivation, setConfirmerDesactivation] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const {
    register,
    control,
    handleSubmit,
    formState: { isSubmitting, isDirty },
  } = useForm<{ role: Role }>({ defaultValues: { role: personne.role } })
  const role = useWatch({ control, name: 'role' })
  const enCours = occupe || isSubmitting // une opération à la fois

  useEffect(() => signalerModification(isDirty), [isDirty, signalerModification])

  const modifier = (corps: { role?: Role; actif?: boolean }) =>
    appelerApi<Personne>(`/utilisateurs/${personne.id}`, { methode: 'PATCH', corps })

  const enregistrerRole = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    try {
      await modifier(valeurs)
      termine(t('parametres.utilisateurs.roleModifie', { nom, role: t(`roles.${valeurs.role}`) }))
    } catch (erreur) {
      setErreurApi(erreur) // ex. PROPRE_COMPTE, DERNIER_ADMINISTRATEUR
    }
  })

  const changerStatut = async (actif: boolean) => {
    setErreurApi(null)
    setOccupe(true)
    try {
      await modifier({ actif })
      termine(t(actif ? 'parametres.utilisateurs.reactive' : 'parametres.utilisateurs.desactive', { nom }))
    } catch (erreur) {
      setErreurApi(erreur)
      setConfirmerDesactivation(false)
    } finally {
      setOccupe(false)
    }
  }

  return (
    <>
      <SheetTitle className="pr-8 text-lg font-semibold">
        {t('parametres.utilisateurs.modifierAcces', { nom })}
      </SheetTitle>
      <p className="-mt-3 text-sm text-muted-foreground">{personne.courriel}</p>
      <ErreurFormulaire erreur={erreurApi} />

      <fieldset disabled={enCours} className="flex min-w-0 flex-col gap-5">
        <form noValidate onSubmit={(e) => void enregistrerRole(e)}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="personne-role">{t('parametres.utilisateurs.role')}</FieldLabel>
              <SelectNatif id="personne-role" aria-describedby="personne-role-aide" {...register('role')}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </SelectNatif>
              <FieldDescription id="personne-role-aide">
                {t(`parametres.utilisateurs.rolesAide.${role}`)}
              </FieldDescription>
            </Field>
            <p className="flex items-start gap-2 rounded-lg bg-info px-3 py-2 text-sm text-info-foreground">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t('parametres.utilisateurs.deconnexionAvertissement')}
            </p>
            <div className="flex gap-2">
              {/* Même rôle qu'avant : rien à enregistrer (sinon le message annoncerait un changement inexistant). */}
              <Button type="submit" disabled={!isDirty}>
                {isSubmitting && (
                  <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                )}
                {t('parametres.utilisateurs.enregistrerRole')}
              </Button>
              <Button type="button" variant="ghost" onClick={fermer}>
                {t('parametres.listes.annuler')}
              </Button>
            </div>
          </FieldGroup>
        </form>

        <div className="flex flex-col gap-3 border-t border-border/60 pt-5">
          <h3 className="text-sm font-semibold">{t('parametres.utilisateurs.statut')}</h3>
          <p className="text-sm text-muted-foreground">
            {t(personne.actif ? 'parametres.utilisateurs.desactiverAide' : 'parametres.utilisateurs.reactiverAide')}
          </p>
          {/* Rôle changé mais pas enregistré : changer le statut fermerait le panneau et le jetterait. */}
          {isDirty && (
            <p id="note-statut" className="text-sm font-medium">
              {t('parametres.listes.enregistrerDabord')}
            </p>
          )}
          {personne.actif ? (
            <Button
              variant="destructive"
              className="self-start"
              disabled={isDirty}
              aria-describedby={isDirty ? 'note-statut' : undefined}
              onClick={() => setConfirmerDesactivation(true)}
            >
              <UserX aria-hidden="true" />
              {t('parametres.utilisateurs.desactiver')}
            </Button>
          ) : (
            <Button
              variant="outline"
              className="self-start"
              disabled={isDirty}
              aria-describedby={isDirty ? 'note-statut' : undefined}
              onClick={() => void changerStatut(true)}
            >
              <UserCheck aria-hidden="true" />
              {t('parametres.utilisateurs.reactiver')}
            </Button>
          )}
          {confirmerDesactivation && !isDirty && (
            <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm">{t('parametres.utilisateurs.confirmerDesactivation', { nom })}</p>
              <div className="flex gap-2">
                <Button variant="destructive" autoFocus onClick={() => void changerStatut(false)}>
                  {t('parametres.utilisateurs.ouiDesactiver')}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmerDesactivation(false)}>
                  {t('parametres.listes.garder')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </fieldset>
    </>
  )
}
