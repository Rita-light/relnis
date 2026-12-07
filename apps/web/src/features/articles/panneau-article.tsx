import { useEffect, useState, type ReactNode } from 'react'
import { LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { Controller, useFieldArray, useForm, useWatch, type FieldError, type FieldPath } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { usePeut, useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { ErreurChamp, ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi, ErreurApi } from '@/shared/lib/api'
import { useLecture } from '@/shared/lib/lecture'
import {
  FORMAT_COUT,
  FORMAT_MONTANT,
  FORMAT_QUANTITE_SAISIE,
  formaterQuantite,
  nombreAffiche,
  nombreSaisi,
} from '@/shared/lib/montants'
import type { Emplacement } from '@/shared/types'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { SheetTitle } from '@/shared/ui/sheet'
import { Textarea } from '@/shared/ui/textarea'
import { RETRAIT, rangerCategories } from './categories'
import { ChampCodesBarres } from './champ-codes-barres'
import {
  CONVERSIONS_MAX,
  DESCRIPTION_MAX,
  FORMAT_FACTEUR,
  FORMAT_QUANTITE,
  FORMAT_SKU,
  NOM_MAX,
  SKU_MAX,
} from './regles'
import type { Categorie, FicheArticle, Unite } from './types'

/** Le formulaire, tel que tapé (nombres avec la virgule en français, champs vides : ''). */
interface Valeurs {
  sku: string
  nom: string
  description: string
  categorieId: string // '' : aucune
  uniteBaseId: string
  prixVente: string
  seuilAlerte: string
  codesBarres: string[]
  conversions: { uniteId: string; facteur: string }[]
  // Stock de départ, à la création seulement : facultatif, mais complet s'il est commencé.
  stockEmplacementId: string
  stockQuantite: string
  stockCout: string
}

/** Résultat du stock de départ : enregistré (pour le message), ou refusé (l'article, lui, est créé). */
export type ResultatStock = { quantite: string; emplacement: string } | { erreur: unknown }

/** Un champ du stock de départ est rempli : les trois deviennent obligatoires. */
const stockCommence = (v: Valeurs) => v.stockEmplacementId !== '' || !!v.stockQuantite.trim() || !!v.stockCout.trim()

const valeursInitiales = (article: FicheArticle | undefined, langue: string): Valeurs => ({
  sku: article?.sku ?? '',
  nom: article?.nom ?? '',
  description: article?.description ?? '',
  categorieId: article?.categorie?.id ?? '',
  uniteBaseId: article?.uniteBase.id ?? '',
  prixVente: article?.prixVente ? nombreAffiche(article.prixVente, langue) : '',
  seuilAlerte: article?.seuilAlerte ? nombreAffiche(article.seuilAlerte, langue) : '',
  codesBarres: article?.codesBarres ?? [],
  conversions: (article?.conversions ?? []).map((c) => ({
    uniteId: c.unite.id,
    facteur: nombreAffiche(c.facteur, langue),
  })),
  stockEmplacementId: '',
  stockQuantite: '',
  stockCout: '',
})

/** Ce qui part à l'API : champs vides à null, nombres avec un point ; l'unité de base, à la création seulement. */
const corpsDe = (v: Valeurs, creation: boolean) => ({
  sku: v.sku,
  nom: v.nom,
  description: v.description || null,
  categorieId: v.categorieId || null,
  ...(creation && { uniteBaseId: v.uniteBaseId }),
  prixVente: v.prixVente ? nombreSaisi(v.prixVente) : null,
  seuilAlerte: v.seuilAlerte ? nombreSaisi(v.seuilAlerte) : null,
  codesBarres: v.codesBarres,
  conversions: v.conversions.map((c) => ({ uniteId: c.uniteId, facteur: nombreSaisi(c.facteur) })),
})

/** Le champ qui reçoit un refus de l'API, d'après son code. */
const CHAMP_DU_CODE: Partial<Record<string, FieldPath<Valeurs>>> = {
  SKU_DEJA_UTILISE: 'sku',
  CODE_BARRES_DEJA_UTILISE: 'codesBarres',
  CATEGORIE_INVALIDE: 'categorieId',
  UNITE_INVALIDE: 'uniteBaseId',
}

/** Relie le bouton Enregistrer, hors de la zone qui défile, au formulaire. */
const ID_FORMULAIRE = 'formulaire-article'

interface Proprietes {
  article?: FicheArticle // absent : création
  fermer: () => void // demande de fermeture (confirmée si la saisie n'est pas enregistrée)
  /** Enregistré : la fiche renvoyée par l'API, et le stock de départ s'il y en avait un. */
  termine: (fiche: FicheArticle, stock?: ResultatStock) => void
  /** Prévient le panneau quand la saisie diffère de ce qui est enregistré. */
  signalerModification: (modifie: boolean) => void
}

/** Contenu du panneau d'un article : lit les catégories et les unités (et les emplacements), puis le formulaire. */
export function PanneauArticle(proprietes: Proprietes) {
  const { t } = useTranslation()
  // Stock de départ : à la création, pour qui peut saisir un mouvement.
  const avecStock = usePeut('mouvements.creer') && !proprietes.article
  const categories = useLecture<Categorie[]>('/categories')
  const unites = useLecture<Unite[]>('/unites')
  const emplacements = useLecture<Emplacement[]>(avecStock ? '/emplacements' : null)

  const titre = (
    <SheetTitle className="pr-8 text-lg font-semibold">
      {t(proprietes.article ? 'articles.formulaire.modifier' : 'articles.formulaire.nouveau')}
    </SheetTitle>
  )
  const enAttente = [categories, unites, ...(avecStock ? [emplacements] : [])].find((l) => l.lecture.statut !== 'pret')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {categories.lecture.statut === 'pret' && unites.lecture.statut === 'pret' && !enAttente ? (
        <FormulaireArticle
          {...proprietes}
          titre={titre}
          categories={categories.lecture.donnees}
          unites={unites.lecture.donnees}
          emplacements={
            avecStock && emplacements.lecture.statut === 'pret'
              ? emplacements.lecture.donnees.filter((e) => !e.archive)
              : null
          }
        />
      ) : (
        <div className="flex flex-col gap-5 p-6">
          {titre}
          {enAttente && <AttenteLecture lecture={enAttente.lecture} relire={enAttente.relire} />}
        </div>
      )}
    </div>
  )
}

function FormulaireArticle({
  article,
  categories,
  unites,
  emplacements,
  fermer,
  termine,
  signalerModification,
  titre,
}: Proprietes & {
  categories: Categorie[]
  unites: Unite[]
  emplacements: Emplacement[] | null // null : pas de stock de départ (modification, ou sans le droit)
  titre: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const langue = i18n.resolvedLanguage ?? 'fr'
  const { etat } = useSession()
  const devise = etat.statut === 'connecte' ? etat.utilisateur.entreprise.devise : 'CAD'
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [skuArchive, setSkuArchive] = useState<string | null>(null) // l'article archivé qui a déjà ce SKU
  const [champRefuse, setChampRefuse] = useState<FieldPath<Valeurs> | null>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    getValues,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Valeurs>({ defaultValues: valeursInitiales(article, langue) })
  const conversions = useFieldArray({ control, name: 'conversions' })
  const uniteBaseId = useWatch({ control, name: 'uniteBaseId' })
  const uniteBase = unites.find((u) => u.id === uniteBaseId)

  useEffect(() => signalerModification(isDirty), [isDirty, signalerModification])
  // Champ refusé par l'API : le curseur y va une fois l'envoi fini (un champ désactivé ne prend pas le focus).
  useEffect(() => {
    if (champRefuse && !isSubmitting) setFocus(champRefuse)
  }, [champRefuse, isSubmitting, setFocus])

  // Proposés : ce qui est actif, plus ce que l'article a déjà (même archivé depuis : il le garde).
  const categoriesProposees = rangerCategories(categories).filter((c) => !c.archive || c.id === article?.categorie?.id)
  const dejaSecondaires = new Set(article?.conversions.map((c) => c.unite.id))
  const unitesSecondaires = unites.filter((u) => u.id !== uniteBaseId && (!u.archive || dejaSecondaires.has(u.id)))
  const libelleUnite = (u: Unite) => `${u.nom} (${u.symbole})`

  /** Le stock de départ, une fois l'article créé : un mouvement « stock initial ». */
  const creerStockDeDepart = async (fiche: FicheArticle, v: Valeurs): Promise<ResultatStock> => {
    try {
      const mouvement = await appelerApi<{ quantite: string; emplacement: { nom: string } }>('/mouvements', {
        methode: 'POST',
        corps: {
          type: 'STOCK_INITIAL',
          articleId: fiche.id,
          emplacementId: v.stockEmplacementId,
          quantite: nombreSaisi(v.stockQuantite),
          coutUnitaire: nombreSaisi(v.stockCout),
        },
        entetes: { 'Idempotency-Key': crypto.randomUUID() },
      })
      return {
        quantite: `${formaterQuantite(mouvement.quantite, langue)} ${fiche.uniteBase.symbole}`,
        emplacement: mouvement.emplacement.nom,
      }
    } catch (erreur) {
      return { erreur }
    }
  }

  const enregistrer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    setSkuArchive(null)
    setChampRefuse(null)
    try {
      const fiche = await appelerApi<FicheArticle>(article ? `/articles/${article.id}` : '/articles', {
        methode: article ? 'PATCH' : 'POST',
        corps: corpsDe(valeurs, !article),
      })
      // Article créé : son stock de départ ne peut plus faire échouer le formulaire (sinon un nouvel
      // envoi recréerait l'article) ; un refus est transmis, et la liste ouvre alors la fiche.
      if (emplacements && stockCommence(valeurs)) termine(fiche, await creerStockDeDepart(fiche, valeurs))
      else termine(fiche)
    } catch (erreur) {
      if (!(erreur instanceof ErreurApi)) {
        setErreurApi(erreur)
        return
      }
      const { code, details } = erreur
      let champ = CHAMP_DU_CODE[code]
      let message: string | undefined
      if (code === 'CONVERSION_INVALIDE') {
        const ligne = valeurs.conversions.findIndex((c) => c.uniteId === details.uniteId)
        if (ligne >= 0) champ = `conversions.${ligne}.uniteId`
      }
      if (code === 'CODE_BARRES_DEJA_UTILISE') {
        message = t('articles.formulaire.codePris', { code: details.code, sku: details.sku })
      }
      if (code === 'SKU_DEJA_UTILISE' && details.archive === true) {
        setSkuArchive(String(details.id))
        message = t('articles.formulaire.skuArchive')
      }
      if (!champ) {
        setErreurApi(erreur)
        return
      }
      setError(champ, { type: code, message })
      setChampRefuse(champ)
    }
  })

  /** Message d'un champ : celui de l'API d'abord, sinon celui de la règle non respectée. */
  const message = (erreur: FieldError | undefined, regles: Record<string, string>) =>
    erreur?.message || (erreur ? regles[erreur.type] : undefined)

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
        {titre}
        <ErreurFormulaire erreur={erreurApi} />
        {/* Pendant l'envoi, tout est bloqué : la réponse ne peut pas effacer une frappe. */}
        <fieldset disabled={isSubmitting} className="flex min-w-0 flex-col">
          <form id={ID_FORMULAIRE} noValidate onSubmit={(e) => void enregistrer(e)} className="flex flex-col gap-5">
            <FieldGroup>
              <Field data-invalid={!!errors.sku}>
                <FieldLabel htmlFor="article-sku">{t('articles.formulaire.sku')}</FieldLabel>
                <Input
                  id="article-sku"
                  autoComplete="off"
                  className="font-mono uppercase"
                  aria-invalid={!!errors.sku}
                  aria-describedby="article-sku-aide"
                  {...register('sku', {
                    setValueAs: (v: string) => v.trim().toUpperCase(),
                    validate: {
                      requis: (v) => v !== '',
                      long: (v) => v.length <= SKU_MAX,
                      format: (v) => FORMAT_SKU.test(v),
                    },
                  })}
                />
                <FieldDescription id="article-sku-aide">{t('articles.formulaire.skuAide')}</FieldDescription>
                <ErreurChamp
                  erreur={errors.sku}
                  message={message(errors.sku, {
                    requis: t('validation.requis'),
                    long: t('validation.tropLong'),
                    format: t('articles.formulaire.skuInvalide'),
                  })}
                />
                {skuArchive && (
                  <Link to={`/articles/${skuArchive}`} className="self-start text-sm text-lien underline">
                    {t('articles.formulaire.voirArticle')}
                  </Link>
                )}
              </Field>

              <Field data-invalid={!!errors.nom}>
                <FieldLabel htmlFor="article-nom">{t('articles.formulaire.nom')}</FieldLabel>
                <Input
                  id="article-nom"
                  aria-invalid={!!errors.nom}
                  {...register('nom', {
                    setValueAs: (v: string) => v.trim(),
                    validate: { requis: (v) => v !== '', long: (v) => v.length <= NOM_MAX },
                  })}
                />
                <ErreurChamp
                  erreur={errors.nom}
                  message={message(errors.nom, { requis: t('validation.requis'), long: t('validation.tropLong') })}
                />
              </Field>

              <Field data-invalid={!!errors.description}>
                <FieldLabel htmlFor="article-description">{t('articles.formulaire.description')}</FieldLabel>
                <Textarea
                  id="article-description"
                  rows={2}
                  aria-invalid={!!errors.description}
                  {...register('description', {
                    setValueAs: (v: string) => v.trim(),
                    validate: { long: (v) => v.length <= DESCRIPTION_MAX },
                  })}
                />
                <ErreurChamp
                  erreur={errors.description}
                  message={message(errors.description, { long: t('validation.tropLong') })}
                />
              </Field>

              <Field data-invalid={!!errors.categorieId}>
                <FieldLabel htmlFor="article-categorie">{t('articles.formulaire.categorie')}</FieldLabel>
                <SelectNatif id="article-categorie" aria-invalid={!!errors.categorieId} {...register('categorieId')}>
                  <option value="">{t('articles.formulaire.aucuneCategorie')}</option>
                  {categoriesProposees.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? RETRAIT : ''}
                      {c.archive ? t('articles.liste.categorieArchivee', { nom: c.nom }) : c.nom}
                    </option>
                  ))}
                </SelectNatif>
                <ErreurChamp erreur={errors.categorieId} message={errors.categorieId?.message || undefined} />
              </Field>

              {article ? (
                // Verrouillée : les quantités y sont comptées (la base refuse de la changer).
                <div className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t('articles.formulaire.uniteBase')}</span>
                  <span className="text-muted-foreground">
                    {t('articles.formulaire.uniteBaseVerrouillee', { unite: libelleUnite(article.uniteBase) })}
                  </span>
                </div>
              ) : (
                <Field data-invalid={!!errors.uniteBaseId}>
                  <FieldLabel htmlFor="article-unite">{t('articles.formulaire.uniteBase')}</FieldLabel>
                  <SelectNatif
                    id="article-unite"
                    aria-invalid={!!errors.uniteBaseId}
                    aria-describedby="article-unite-aide"
                    {...register('uniteBaseId', { required: true })}
                  >
                    <option value="">{t('articles.formulaire.choisir')}</option>
                    {unites
                      .filter((u) => !u.archive)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {libelleUnite(u)}
                        </option>
                      ))}
                  </SelectNatif>
                  <FieldDescription id="article-unite-aide">{t('articles.formulaire.uniteBaseAide')}</FieldDescription>
                  <ErreurChamp erreur={errors.uniteBaseId} message={errors.uniteBaseId?.message || undefined} />
                </Field>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={!!errors.prixVente}>
                  <FieldLabel htmlFor="article-prix">{t('articles.formulaire.prixVente')}</FieldLabel>
                  <Input
                    id="article-prix"
                    inputMode="decimal"
                    aria-invalid={!!errors.prixVente}
                    aria-describedby="article-prix-aide"
                    {...register('prixVente', {
                      validate: { montant: (v) => !v.trim() || FORMAT_MONTANT.test(nombreSaisi(v)) },
                    })}
                  />
                  <FieldDescription id="article-prix-aide">
                    {t('articles.formulaire.prixAide', { devise })}
                  </FieldDescription>
                  <ErreurChamp
                    erreur={errors.prixVente}
                    message={message(errors.prixVente, { montant: t('articles.formulaire.montantInvalide') })}
                  />
                </Field>
                <Field data-invalid={!!errors.seuilAlerte}>
                  <FieldLabel htmlFor="article-seuil">{t('articles.formulaire.seuilAlerte')}</FieldLabel>
                  <Input
                    id="article-seuil"
                    inputMode="decimal"
                    aria-invalid={!!errors.seuilAlerte}
                    aria-describedby="article-seuil-aide"
                    {...register('seuilAlerte', {
                      validate: { quantite: (v) => !v.trim() || FORMAT_QUANTITE.test(nombreSaisi(v)) },
                    })}
                  />
                  <FieldDescription id="article-seuil-aide">
                    {t('articles.formulaire.seuilAide', { unite: uniteBase?.symbole ?? '' })}
                  </FieldDescription>
                  <ErreurChamp
                    erreur={errors.seuilAlerte}
                    message={message(errors.seuilAlerte, { quantite: t('articles.formulaire.quantiteInvalide') })}
                  />
                </Field>
              </div>

              <Field data-invalid={!!errors.codesBarres}>
                <FieldLabel htmlFor="article-codes">{t('articles.formulaire.codesBarres')}</FieldLabel>
                <Controller
                  control={control}
                  name="codesBarres"
                  render={({ field }) => (
                    <ChampCodesBarres
                      id="article-codes"
                      codes={field.value}
                      onChange={field.onChange}
                      refChamp={field.ref}
                      invalide={!!errors.codesBarres}
                      descriptionIds="article-codes-aide"
                    />
                  )}
                />
                <FieldDescription id="article-codes-aide">{t('articles.formulaire.codesAide')}</FieldDescription>
                <ErreurChamp
                  erreur={errors.codesBarres as FieldError | undefined}
                  message={errors.codesBarres?.message || undefined}
                />
              </Field>

              <FieldSet>
                <FieldLegend>{t('articles.formulaire.conversions')}</FieldLegend>
                <FieldDescription>
                  {t('articles.formulaire.conversionsAide', { max: CONVERSIONS_MAX })}
                </FieldDescription>
                {conversions.fields.length > 0 && (
                  <ul className="flex flex-col gap-3">
                    {conversions.fields.map((ligne, i) => {
                      const erreur = errors.conversions?.[i]
                      const numero = i + 1
                      return (
                        <li key={ligne.id} className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span aria-hidden="true">1</span>
                            <SelectNatif
                              className="w-40"
                              aria-label={t('articles.formulaire.uniteSecondaire', { numero })}
                              aria-invalid={!!erreur?.uniteId}
                              {...register(`conversions.${i}.uniteId`, {
                                validate: {
                                  requis: (v) => v !== '',
                                  base: (v) => v !== getValues('uniteBaseId'),
                                  double: (v, tout) => tout.conversions.filter((c) => c.uniteId === v).length === 1,
                                },
                              })}
                            >
                              <option value="">{t('articles.formulaire.choisir')}</option>
                              {unitesSecondaires.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.nom}
                                </option>
                              ))}
                            </SelectNatif>
                            <span aria-hidden="true">=</span>
                            <Input
                              className="w-28"
                              inputMode="decimal"
                              aria-label={t('articles.formulaire.facteur', {
                                numero,
                                unite: uniteBase?.symbole ?? '',
                              })}
                              aria-invalid={!!erreur?.facteur}
                              {...register(`conversions.${i}.facteur`, {
                                validate: { facteur: (v) => FORMAT_FACTEUR.test(nombreSaisi(v)) },
                              })}
                            />
                            <span aria-hidden="true">{uniteBase?.symbole}</span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t('articles.formulaire.retirerConversion', { numero })}
                              onClick={() => conversions.remove(i)}
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                          <ErreurChamp
                            erreur={erreur?.uniteId}
                            message={message(erreur?.uniteId, {
                              requis: t('validation.requis'),
                              base: t('articles.formulaire.conversionBase'),
                              double: t('articles.formulaire.conversionDouble'),
                            })}
                          />
                          <ErreurChamp
                            erreur={erreur?.facteur}
                            message={message(erreur?.facteur, { facteur: t('articles.formulaire.facteurInvalide') })}
                          />
                        </li>
                      )
                    })}
                  </ul>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  disabled={conversions.fields.length >= CONVERSIONS_MAX}
                  onClick={() => conversions.append({ uniteId: '', facteur: '' })}
                >
                  <Plus aria-hidden="true" />
                  {t('articles.formulaire.ajouterConversion')}
                </Button>
              </FieldSet>

              {emplacements && (
                <FieldSet>
                  <FieldLegend>{t('articles.formulaire.stockDepart')}</FieldLegend>
                  <FieldDescription>{t('articles.formulaire.stockDepartAide')}</FieldDescription>
                  <Field data-invalid={!!errors.stockEmplacementId}>
                    <FieldLabel htmlFor="article-stock-emplacement">
                      {t('articles.formulaire.stockEmplacement')}
                    </FieldLabel>
                    <SelectNatif
                      id="article-stock-emplacement"
                      aria-invalid={!!errors.stockEmplacementId}
                      {...register('stockEmplacementId', {
                        validate: { requis: (e, tout) => !stockCommence(tout) || e !== '' },
                      })}
                    >
                      <option value="">{t('articles.formulaire.choisir')}</option>
                      {emplacements.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.nom}
                        </option>
                      ))}
                    </SelectNatif>
                    <ErreurChamp
                      erreur={errors.stockEmplacementId}
                      message={message(errors.stockEmplacementId, { requis: t('articles.formulaire.stockComplet') })}
                    />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field data-invalid={!!errors.stockQuantite}>
                      <FieldLabel htmlFor="article-stock-quantite">
                        {t('articles.formulaire.stockQuantite', { unite: uniteBase?.symbole ?? '' })}
                      </FieldLabel>
                      <Input
                        id="article-stock-quantite"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-invalid={!!errors.stockQuantite}
                        {...register('stockQuantite', {
                          validate: {
                            requis: (q, tout) => !stockCommence(tout) || q.trim() !== '',
                            format: (q) => !q.trim() || FORMAT_QUANTITE_SAISIE.test(nombreSaisi(q)),
                          },
                        })}
                      />
                      <ErreurChamp
                        erreur={errors.stockQuantite}
                        message={message(errors.stockQuantite, {
                          requis: t('articles.formulaire.stockComplet'),
                          format: t('articles.formulaire.stockQuantiteInvalide'),
                        })}
                      />
                    </Field>
                    <Field data-invalid={!!errors.stockCout}>
                      <FieldLabel htmlFor="article-stock-cout">
                        {t('articles.formulaire.stockCout', { unite: uniteBase?.symbole ?? '', devise })}
                      </FieldLabel>
                      <Input
                        id="article-stock-cout"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-invalid={!!errors.stockCout}
                        {...register('stockCout', {
                          validate: {
                            requis: (c, tout) => !stockCommence(tout) || c.trim() !== '',
                            format: (c) => !c.trim() || FORMAT_COUT.test(nombreSaisi(c)),
                          },
                        })}
                      />
                      <ErreurChamp
                        erreur={errors.stockCout}
                        message={message(errors.stockCout, {
                          requis: t('articles.formulaire.stockComplet'),
                          format: t('articles.formulaire.stockCoutInvalide'),
                        })}
                      />
                    </Field>
                  </div>
                </FieldSet>
              )}
            </FieldGroup>
          </form>
        </fieldset>
      </div>

      {/* Hors de la zone qui défile : toujours au bas du panneau. */}
      <div className="flex gap-2 border-t border-border/60 px-6 py-3">
        <Button type="submit" form={ID_FORMULAIRE} disabled={isSubmitting}>
          {isSubmitting && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
          {t('articles.formulaire.enregistrer')}
        </Button>
        <Button type="button" variant="ghost" onClick={fermer} disabled={isSubmitting}>
          {t('articles.formulaire.annuler')}
        </Button>
      </div>
    </>
  )
}
