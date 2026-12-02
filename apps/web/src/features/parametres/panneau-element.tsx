import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, LoaderCircle, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ErreurChamp, ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi, type ErreurApi } from '@/shared/lib/api'
import { aLeCode } from '@/shared/lib/erreurs'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { SheetTitle } from '@/shared/ui/sheet'
import type { Champ, ConfigListe, Ligne } from './types-liste'

type Valeurs = Record<string, string>

/** Modification : les valeurs de l'élément. Ajout : vide, ou le premier choix proposé. */
const valeursInitiales = <T extends Ligne>(champs: Champ<T>[], lignes: T[], ligne?: T): Valeurs =>
  Object.fromEntries(
    champs.map((champ) => [
      champ.cle,
      ligne ? String(ligne[champ.cle] ?? '') : champ.type === 'choix' ? (champ.options(lignes)[0]?.valeur ?? '') : '',
    ]),
  )

/** Ce qui part à l'API : un champ laissé vide (adresse, « aucune » parente) devient null. */
const corpsDe = <T extends Ligne>(champs: Champ<T>[], valeurs: Valeurs) =>
  Object.fromEntries(champs.map(({ cle }) => [cle, valeurs[cle] || null]))

interface Proprietes<T extends Ligne> {
  config: ConfigListe<T>
  lignes: T[] // toute la liste, archivés compris
  ligne?: T // absente : ajout
  fermer: () => void // demande de fermeture (confirmée si la saisie n'est pas enregistrée)
  /** Réussi : panneau fermé, liste relue, message affiché. */
  termine: (message: string) => void
  /** Prévient la liste quand la saisie diffère de ce qui est enregistré. */
  signalerModification: (modifie: boolean) => void
}

/** Contenu du panneau latéral : formulaire, puis archiver, restaurer ou supprimer. */
export function PanneauElement<T extends Ligne>({
  config,
  lignes,
  ligne,
  fermer,
  termine,
  signalerModification,
}: Proprietes<T>) {
  const { t } = useTranslation()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [doublonArchive, setDoublonArchive] = useState<Ligne | null>(null)
  const [confirmerSuppression, setConfirmerSuppression] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Valeurs>({ defaultValues: valeursInitiales(config.champs, lignes, ligne) })
  const adresse = (id: string) => `${config.chemin}/${id}`

  useEffect(() => signalerModification(isDirty), [isDirty, signalerModification])
  // Une seule opération à la fois : pendant un envoi, tout le panneau est bloqué (champs et boutons).
  const enCours = occupe || isSubmitting
  // Nom refusé par l'API : le curseur y va une fois l'envoi fini (un champ désactivé ne prend pas le focus).
  const nomRefuse = errors.nom?.type === 'NOM_DEJA_UTILISE'
  useEffect(() => {
    if (nomRefuse && !enCours) setFocus('nom')
  }, [nomRefuse, enCours, setFocus])

  const enregistrer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    setDoublonArchive(null)
    try {
      const recue = await appelerApi<T>(ligne ? adresse(ligne.id) : config.chemin, {
        methode: ligne ? 'PATCH' : 'POST',
        corps: corpsDe(config.champs, valeurs),
      })
      termine(t(ligne ? 'parametres.listes.enregistre' : 'parametres.listes.ajoute', { nom: recue.nom }))
    } catch (erreur) {
      if (!aLeCode(erreur, 'NOM_DEJA_UTILISE')) {
        setErreurApi(erreur)
        return
      }
      // Le nom appartient peut-être à un élément archivé : on propose de le restaurer.
      const { id, archive } = (erreur as ErreurApi).details
      const archivee = archive === true ? lignes.find((l) => l.id === id) : undefined
      setDoublonArchive(archivee ?? null)
      setError('nom', { type: 'NOM_DEJA_UTILISE', message: archivee ? t('parametres.listes.nomArchive') : '' })
    }
  })

  /** Archiver, restaurer ou supprimer : si l'API accepte, le panneau se ferme. */
  const agir = async (appel: () => Promise<unknown>, message: string) => {
    setErreurApi(null)
    setOccupe(true)
    try {
      await appel()
      termine(message)
    } catch (erreur) {
      setErreurApi(erreur) // ex. ELEMENT_UTILISE : l'élément a servi, l'archiver plutôt
      setConfirmerSuppression(false)
    } finally {
      setOccupe(false)
    }
  }
  const changerArchive = (cible: Ligne, archive: boolean) =>
    agir(
      () => appelerApi(adresse(cible.id), { methode: 'PATCH', corps: { archive } }),
      t(archive ? 'parametres.listes.archive' : 'parametres.listes.restaure', { nom: cible.nom }),
    )

  return (
    <>
      <SheetTitle className="pr-8 text-lg font-semibold">
        {ligne ? config.textes.modifier : config.textes.nouveau}
      </SheetTitle>
      <ErreurFormulaire erreur={erreurApi} />

      <fieldset disabled={enCours} className="flex min-w-0 flex-col gap-5">
        <form noValidate onSubmit={(e) => void enregistrer(e)}>
          <FieldGroup>
            {config.champs.map((champ) => {
              const id = `element-${champ.cle}`
              const erreur = errors[champ.cle]
              return (
                <Field key={champ.cle} data-invalid={!!erreur}>
                  <FieldLabel htmlFor={id}>{champ.libelle}</FieldLabel>
                  {champ.type === 'texte' ? (
                    <Input
                      id={id}
                      aria-invalid={!!erreur}
                      aria-describedby={champ.aide && `${id}-aide`}
                      {...register(champ.cle, {
                        required: !champ.facultatif,
                        maxLength: champ.max,
                        setValueAs: (v: string) => v.trim(),
                      })}
                    />
                  ) : (
                    <SelectNatif id={id} aria-describedby={champ.aide && `${id}-aide`} {...register(champ.cle)}>
                      {champ.options(lignes, ligne).map(({ valeur, libelle }) => (
                        <option key={valeur} value={valeur}>
                          {libelle}
                        </option>
                      ))}
                    </SelectNatif>
                  )}
                  {champ.aide && <FieldDescription id={`${id}-aide`}>{champ.aide}</FieldDescription>}
                  <ErreurChamp erreur={erreur} message={erreur?.message || undefined} />
                </Field>
              )
            })}
            {doublonArchive && (
              <Button
                type="button"
                variant="outline"
                className="self-start"
                onClick={() => void changerArchive(doublonArchive, false)}
              >
                <ArchiveRestore aria-hidden="true" />
                {t('parametres.listes.restaurerDoublon', { nom: doublonArchive.nom })}
              </Button>
            )}
            <div className="flex gap-2">
              <Button type="submit">
                {isSubmitting && (
                  <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                )}
                {t('parametres.listes.enregistrer')}
              </Button>
              <Button type="button" variant="ghost" onClick={fermer}>
                {t('parametres.listes.annuler')}
              </Button>
            </div>
          </FieldGroup>
        </form>

        {ligne && (
          <div className="flex flex-col gap-3 border-t border-border/60 pt-5">
            <p className="text-sm text-muted-foreground">{t('parametres.listes.archivageAide')}</p>
            {/* Saisie en cours : archiver ou supprimer fermerait le panneau et la jetterait. */}
            {isDirty && (
              <p id="note-actions" className="text-sm font-medium">
                {t('parametres.listes.enregistrerDabord')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={isDirty}
                aria-describedby={isDirty ? 'note-actions' : undefined}
                onClick={() => void changerArchive(ligne, !ligne.archive)}
              >
                {ligne.archive ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
                {t(ligne.archive ? 'parametres.listes.restaurer' : 'parametres.listes.archiver')}
              </Button>
              <Button
                variant="destructive"
                disabled={isDirty}
                aria-describedby={isDirty ? 'note-actions' : undefined}
                onClick={() => setConfirmerSuppression(true)}
              >
                <Trash2 aria-hidden="true" />
                {t('parametres.listes.supprimer')}
              </Button>
            </div>
            {confirmerSuppression && !isDirty && (
              <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm">{t('parametres.listes.confirmerSuppression', { nom: ligne.nom })}</p>
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    autoFocus
                    onClick={() =>
                      void agir(
                        () => appelerApi(adresse(ligne.id), { methode: 'DELETE' }),
                        t('parametres.listes.supprime', { nom: ligne.nom }),
                      )
                    }
                  >
                    {t('parametres.listes.ouiSupprimer')}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmerSuppression(false)}>
                    {t('parametres.listes.garder')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </fieldset>
    </>
  )
}
