import { useState } from 'react'
import { Building2, CalendarDays, Calculator, Globe, LoaderCircle, Lock } from 'lucide-react'
import { cn } from 'cn'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { usePeut, useSession } from '@/app/session/contexte-session'
import { LANGUES } from '@/i18n/langues'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { Carte } from '@/shared/components/carte'
import { ChoixOptions } from '@/shared/components/choix-options'
import { ConfirmationQuitter } from '@/shared/components/confirmation-quitter'
import { ErreurChamp, ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi } from '@/shared/lib/api'
import { REFLET, VERRE } from '@/shared/lib/effets'
import { aLeCode } from '@/shared/lib/erreurs'
import { useLecture } from '@/shared/lib/lecture'
import { FORMAT_MONTANT, nombreAffiche, nombreSaisi } from '@/shared/lib/montants'
import { useQuitterSansEnregistrer } from '@/shared/lib/quitter-sans-enregistrer'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import {
  DEVISES,
  FUSEAUX_HORAIRES,
  joursDuMois,
  METHODES,
  nomsDesMois,
  REGIONS,
  type ParametresEntreprise,
} from './entreprise-choix'
import { NoteLectureSeule } from './note-lecture-seule'

/** Ce que le formulaire envoie : tout, sauf l'identifiant et le pays (fixe). */
type Valeurs = Omit<ParametresEntreprise, 'id' | 'pays' | 'adresse' | 'verrouille'> & { adresse: string }

/** Champs du formulaire, depuis la réponse de l'API (montant avec la virgule en français). */
const valeursDe = (p: ParametresEntreprise, langue: string): Valeurs => ({
  nom: p.nom,
  adresse: p.adresse ?? '',
  region: p.region,
  langue: p.langue,
  fuseauHoraire: p.fuseauHoraire,
  devise: p.devise,
  methodeValorisation: p.methodeValorisation,
  seuilApprobation: nombreAffiche(p.seuilApprobation, langue),
  stockNegatifAutorise: p.stockNegatifAutorise,
  finExerciceMois: p.finExerciceMois,
  finExerciceJour: p.finExerciceJour,
})

/** Onglet « Entreprise » : l'administrateur modifie ; les autres consultent. */
export function Entreprise() {
  const { t } = useTranslation()
  const { lecture, relire } = useLecture<ParametresEntreprise>('/entreprise')

  return (
    <>
      <title>{`${t('parametres.onglets.entreprise')} · ${t('parametres.titre')} · Relnis`}</title>
      {lecture.statut === 'pret' ? (
        <FormulaireEntreprise parametres={lecture.donnees} />
      ) : (
        <AttenteLecture lecture={lecture} relire={relire} />
      )}
    </>
  )
}

function FormulaireEntreprise({ parametres }: { parametres: ParametresEntreprise }) {
  const { t, i18n } = useTranslation()
  const { etat, mettreAJour } = useSession()
  const peutModifier = usePeut('entreprise.parametrer')
  const langueInterface = i18n.resolvedLanguage ?? 'fr'
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [enregistre, setEnregistre] = useState(false)
  const {
    register,
    control,
    handleSubmit,
    reset,
    getValues,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Valeurs>({ defaultValues: valeursDe(parametres, langueInterface) })
  const [devise, mois] = useWatch({ control, name: ['devise', 'finExerciceMois'] })
  // Des mouvements existent (au chargement, ou apparus depuis : 409) : méthode de coût et devise ne changent plus.
  const [verrouilleDepuis, setVerrouilleDepuis] = useState(false)
  const verrouille = parametres.verrouille || verrouilleDepuis
  // Modifié et pas encore enregistré : quitter l'écran demande confirmation.
  const quitter = useQuitterSansEnregistrer(isDirty)
  // Sans le droit, ou pendant l'envoi (la réponse remplacerait une frappe faite entre-temps).
  const bloque = !peutModifier || isSubmitting

  const ordre = new Intl.Collator(langueInterface)
  const regions = REGIONS.map((code) => ({ code, nom: t(`parametres.regions.${code}`) })).toSorted((a, b) =>
    ordre.compare(a.nom, b.nom),
  )
  const nomsMois = nomsDesMois(langueInterface)

  const enregistrer = handleSubmit(async (tout) => {
    setErreurApi(null)
    setEnregistre(false)
    // Verrouillées : on ne les envoie pas du tout.
    const { devise: _devise, methodeValorisation: _methode, ...modifiables } = tout
    const valeurs = verrouille ? modifiables : tout
    try {
      const recus = await appelerApi<ParametresEntreprise>('/entreprise', {
        methode: 'PATCH',
        corps: {
          ...valeurs,
          adresse: valeurs.adresse || null,
          seuilApprobation: nombreSaisi(valeurs.seuilApprobation),
        },
      })
      reset(valeursDe(recus, langueInterface)) // valeurs mises en forme par l'API (ex. « 250,50 »)
      setEnregistre(true)
      // Le nom (barre du haut) et la devise (montants affichés) sont aussi dans la session : elle suit tout de suite.
      if (etat.statut === 'connecte') {
        const { entreprise } = etat.utilisateur
        const { nom, devise, fuseauHoraire } = recus
        if (nom !== entreprise.nom || devise !== entreprise.devise || fuseauHoraire !== entreprise.fuseauHoraire) {
          mettreAJour({ ...etat.utilisateur, entreprise: { ...entreprise, nom, devise, fuseauHoraire } })
        }
      }
    } catch (erreur) {
      setErreurApi(erreur)
      if (aLeCode(erreur, 'VALORISATION_VERROUILLEE')) {
        // Valeurs d'origine remises et grisées ; le reste de la saisie est gardé.
        setVerrouilleDepuis(true)
        setValue('devise', parametres.devise, { shouldDirty: true })
        setValue('methodeValorisation', parametres.methodeValorisation, { shouldDirty: true })
      }
    }
  })

  return (
    <>
      <ConfirmationQuitter ouverte={quitter.enAttente} rester={quitter.rester} quitter={quitter.partir} />
      <form noValidate onSubmit={(e) => void enregistrer(e)}>
        {/* Tous les champs désactivés d'un coup. */}
        <fieldset disabled={bloque} className="flex min-w-0 flex-col gap-6">
          {!peutModifier && <NoteLectureSeule />}

          <Carte titre={t('parametres.entreprise.identite')} icone={Building2}>
            <FieldGroup>
              <Field data-invalid={!!errors.nom}>
                <FieldLabel htmlFor="nom">{t('champs.nomEntreprise')}</FieldLabel>
                <Input
                  id="nom"
                  autoComplete="organization"
                  aria-invalid={!!errors.nom}
                  {...register('nom', { required: true, maxLength: 200, setValueAs: (v: string) => v.trim() })}
                />
                <ErreurChamp erreur={errors.nom} />
              </Field>
              <Field data-invalid={!!errors.adresse}>
                <FieldLabel htmlFor="adresse">{t('parametres.entreprise.adresse')}</FieldLabel>
                <Input
                  id="adresse"
                  autoComplete="street-address"
                  aria-invalid={!!errors.adresse}
                  {...register('adresse', { maxLength: 300, setValueAs: (v: string) => v.trim() })}
                />
                <ErreurChamp erreur={errors.adresse} />
              </Field>
            </FieldGroup>
          </Carte>

          <Carte titre={t('parametres.entreprise.regionLangue')} icone={Globe}>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="region">{t('parametres.entreprise.region')}</FieldLabel>
                <SelectNatif id="region" aria-describedby="aide-region" {...register('region')}>
                  {regions.map(({ code, nom }) => (
                    <option key={code} value={code}>
                      {nom}
                    </option>
                  ))}
                </SelectNatif>
                <FieldDescription id="aide-region">{t('parametres.entreprise.regionAide')}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="fuseauHoraire">{t('parametres.entreprise.fuseauHoraire')}</FieldLabel>
                <SelectNatif id="fuseauHoraire" aria-describedby="aide-fuseau" {...register('fuseauHoraire')}>
                  {FUSEAUX_HORAIRES.map((fuseau) => (
                    <option key={fuseau} value={fuseau}>
                      {t(`parametres.fuseaux.${fuseau}`)}
                    </option>
                  ))}
                </SelectNatif>
                <FieldDescription id="aide-fuseau">{t('parametres.entreprise.fuseauAide')}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="langue">{t('parametres.entreprise.langue')}</FieldLabel>
                <SelectNatif id="langue" aria-describedby="aide-langue" {...register('langue')}>
                  {LANGUES.map(({ code, nom }) => (
                    <option key={code} value={code} lang={code}>
                      {nom}
                    </option>
                  ))}
                </SelectNatif>
                <FieldDescription id="aide-langue">{t('parametres.entreprise.langueAide')}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="devise">{t('parametres.entreprise.devise')}</FieldLabel>
                <SelectNatif
                  id="devise"
                  disabled={verrouille}
                  aria-describedby={verrouille ? 'note-verrouille' : undefined}
                  {...register('devise')}
                >
                  {DEVISES.map((code) => (
                    <option key={code} value={code}>
                      {t(`parametres.devises.${code}`)}
                    </option>
                  ))}
                </SelectNatif>
              </Field>
            </div>
          </Carte>

          <Carte titre={t('parametres.entreprise.stockCouts')} icone={Calculator}>
            <FieldGroup>
              <div className="flex flex-col gap-2">
                <Controller
                  control={control}
                  name="methodeValorisation"
                  render={({ field }) => (
                    <ChoixOptions
                      legende={t('parametres.entreprise.methode')}
                      nom={field.name}
                      valeur={field.value}
                      options={METHODES.map((methode) => ({
                        valeur: methode,
                        libelle: t(`parametres.entreprise.methodes.${methode}`),
                      }))}
                      onChange={field.onChange}
                      desactive={verrouille}
                      descriptionId={verrouille ? 'note-verrouille' : undefined}
                    />
                  )}
                />
                <FieldDescription>{t('parametres.entreprise.methodeAide')}</FieldDescription>
                {verrouille && (
                  <p id="note-verrouille" className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {t('parametres.entreprise.verrouillees')}
                  </p>
                )}
              </div>
              <Field data-invalid={!!errors.seuilApprobation} className="sm:max-w-xs">
                <FieldLabel htmlFor="seuilApprobation">{t('parametres.entreprise.seuil')}</FieldLabel>
                <div className="relative">
                  <Input
                    id="seuilApprobation"
                    inputMode="decimal"
                    className="pr-12"
                    aria-invalid={!!errors.seuilApprobation}
                    aria-describedby="aide-seuil"
                    {...register('seuilApprobation', {
                      required: true,
                      validate: (saisie) => FORMAT_MONTANT.test(nombreSaisi(saisie)),
                    })}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground"
                  >
                    {devise}
                  </span>
                </div>
                <FieldDescription id="aide-seuil">{t('parametres.entreprise.seuilAide', { devise })}</FieldDescription>
                <ErreurChamp
                  erreur={errors.seuilApprobation}
                  message={
                    errors.seuilApprobation?.type === 'validate' ? t('parametres.entreprise.seuilInvalide') : undefined
                  }
                />
              </Field>
              <Controller
                control={control}
                name="stockNegatifAutorise"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id="stockNegatifAutorise"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      inputRef={field.ref}
                      disabled={bloque} // case de Base UI : le fieldset ne la désactive pas
                      aria-describedby="aide-stock-negatif"
                    />
                    <FieldContent>
                      <label htmlFor="stockNegatifAutorise" className="text-sm leading-snug font-medium">
                        {t('parametres.entreprise.stockNegatif')}
                      </label>
                      <FieldDescription id="aide-stock-negatif">
                        {t('parametres.entreprise.stockNegatifAide')}
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                )}
              />
            </FieldGroup>
          </Carte>

          <Carte titre={t('parametres.entreprise.exercice')} icone={CalendarDays}>
            <FieldSet>
              <FieldLegend variant="label">{t('parametres.entreprise.finExercice')}</FieldLegend>
              <div className="grid max-w-md grid-cols-[2fr_1fr] gap-3">
                <Field>
                  <FieldLabel htmlFor="finExerciceMois">{t('parametres.entreprise.mois')}</FieldLabel>
                  <SelectNatif
                    id="finExerciceMois"
                    {...register('finExerciceMois', {
                      valueAsNumber: true,
                      // Le 31 n'existe pas en avril : le jour passe au dernier jour du mois choisi.
                      onChange: () => {
                        const max = joursDuMois(getValues('finExerciceMois'))
                        if (getValues('finExerciceJour') > max) setValue('finExerciceJour', max, { shouldDirty: true })
                      },
                    })}
                  >
                    {nomsMois.map((nom, i) => (
                      <option key={nom} value={i + 1}>
                        {nom}
                      </option>
                    ))}
                  </SelectNatif>
                </Field>
                <Field>
                  <FieldLabel htmlFor="finExerciceJour">{t('parametres.entreprise.jour')}</FieldLabel>
                  <SelectNatif id="finExerciceJour" {...register('finExerciceJour', { valueAsNumber: true })}>
                    {Array.from({ length: joursDuMois(mois) }, (_, i) => i + 1).map((jour) => (
                      <option key={jour} value={jour}>
                        {jour}
                      </option>
                    ))}
                  </SelectNatif>
                </Field>
              </div>
              <FieldDescription>{t('parametres.entreprise.exerciceAide')}</FieldDescription>
            </FieldSet>
          </Carte>

          {/* Barre en verre, toujours visible en bas pendant qu'on fait défiler le formulaire. */}
          {peutModifier && (
            <div
              className={cn(
                VERRE,
                REFLET,
                'sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border border-border/60 p-3 sm:flex-row sm:items-center',
              )}
            >
              <Button type="submit" variant="action" size="lg" disabled={isSubmitting} className="self-start">
                {isSubmitting && (
                  <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                )}
                {t('parametres.entreprise.enregistrer')}
              </Button>
              <ErreurFormulaire erreur={erreurApi} />
              {enregistre && <SuccesFormulaire>{t('parametres.entreprise.enregistre')}</SuccesFormulaire>}
            </div>
          )}
        </fieldset>
      </form>
    </>
  )
}
