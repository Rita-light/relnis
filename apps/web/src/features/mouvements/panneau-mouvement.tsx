import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  LoaderCircle,
  PackagePlus,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react'
import { Controller, useForm, useWatch, type FieldError, type FieldPath } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { usePermissions, useSession } from '@/app/session/contexte-session'
import type { FicheArticle, StockArticle } from '@/features/articles/types'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { ChoixOptions } from '@/shared/components/choix-options'
import { ErreurChamp, ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { appelerApi, ErreurApi } from '@/shared/lib/api'
import { useLecture } from '@/shared/lib/lecture'
import { formaterQuantite, nombreSaisi } from '@/shared/lib/montants'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { SheetTitle } from '@/shared/ui/sheet'
import { Textarea } from '@/shared/ui/textarea'
import { ChoixArticle, type ArticleChoisi } from './choix-article'
import { useCleIdempotence } from './cle-idempotence'
import { COMMENTAIRE_MAX, FORMAT_COUT, FORMAT_QUANTITE_SAISIE, multiplier, tombeJuste } from './regles'
import type { Emplacement, Motif, Mouvement, TypeMouvement } from './types'

type Sens = 'HAUSSE' | 'BAISSE'

/** Le formulaire, tel que tapé (nombres avec la virgule en français, champs vides : ''). */
interface Valeurs {
  type: TypeMouvement
  article: ArticleChoisi | null
  emplacementId: string
  sens: Sens
  quantite: string
  uniteId: string // '' : l'unité de base
  coutUnitaire: string
  motifId: string
  commentaire: string
}

/** L'action propre à chaque type (en plus de mouvements.creer, exigé pour tous). */
const ACTION_DU_TYPE: Record<TypeMouvement, string> = {
  ENTREE: 'mouvements.creer',
  SORTIE: 'mouvements.creer',
  AJUSTEMENT: 'mouvements.ajuster',
  STOCK_INITIAL: 'articles.gerer',
}
const ICONE_DU_TYPE = {
  ENTREE: ArrowDownToLine,
  SORTIE: ArrowUpFromLine,
  AJUSTEMENT: SlidersHorizontal,
  STOCK_INITIAL: PackagePlus,
}

/** Le champ qui reçoit un refus de l'API, d'après son code. */
const CHAMP_DU_CODE: Partial<Record<string, FieldPath<Valeurs>>> = {
  ARTICLE_INVALIDE: 'article',
  EMPLACEMENT_INVALIDE: 'emplacementId',
  UNITE_INVALIDE: 'uniteId',
  CONVERSION_INEXACTE: 'quantite',
  QUANTITE_TROP_GRANDE: 'quantite',
  STOCK_INSUFFISANT: 'quantite',
  MOTIF_REQUIS: 'motifId',
  MOTIF_INVALIDE: 'motifId',
  COUT_REQUIS: 'coutUnitaire',
  MONTANT_TROP_GRAND: 'coutUnitaire',
}

const ID_FORMULAIRE = 'formulaire-mouvement'

/** Une liste sans choix possible bloque la saisie : on le dit, avec le chemin pour la remplir si on en a le droit. */
function ListeVide({ texte, lien, libelleLien }: { texte: string; lien: string | null; libelleLien: string }) {
  const { t } = useTranslation()
  return (
    <p className="flex flex-wrap items-start gap-x-1 text-sm text-muted-foreground">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-alerte-foreground" />
      <span>{texte}</span>
      {lien ? (
        <Link to={lien} className="text-lien underline-offset-2 hover:underline">
          {libelleLien}
        </Link>
      ) : (
        <span>{t('mouvements.saisie.demanderAdministrateur')}</span>
      )}
    </p>
  )
}

interface Proprietes {
  /** Saisie ouverte depuis la fiche d'un article : il est déjà choisi, et le reste après chaque envoi. */
  article?: ArticleChoisi
  fermer: () => void
  /** Enregistré ; continuer : « Enregistrer et saisir un autre » (le panneau reste ouvert). */
  enregistre: (mouvement: Mouvement, continuer: boolean) => void
  signalerModification: (modifie: boolean) => void
}

/** Contenu du panneau « Nouveau mouvement » : lit emplacements et motifs, puis affiche le formulaire. */
export function PanneauMouvement(proprietes: Proprietes) {
  const { t } = useTranslation()
  const emplacements = useLecture<Emplacement[]>('/emplacements')
  const motifs = useLecture<Motif[]>('/motifs')
  const titre = <SheetTitle className="pr-8 text-lg font-semibold">{t('mouvements.saisie.titre')}</SheetTitle>
  const enAttente = emplacements.lecture.statut !== 'pret' ? emplacements : motifs

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {emplacements.lecture.statut === 'pret' && motifs.lecture.statut === 'pret' ? (
        <FormulaireMouvement
          {...proprietes}
          titre={titre}
          emplacements={emplacements.lecture.donnees.filter((e) => !e.archive)}
          motifs={motifs.lecture.donnees.filter((m) => !m.archive)}
        />
      ) : (
        <div className="flex flex-col gap-5 p-6">
          {titre}
          <AttenteLecture lecture={enAttente.lecture} relire={enAttente.relire} />
        </div>
      )}
    </div>
  )
}

function FormulaireMouvement({
  article: articleFixe,
  emplacements,
  motifs,
  fermer,
  enregistre,
  signalerModification,
  titre,
}: Proprietes & { emplacements: Emplacement[]; motifs: Motif[]; titre: ReactNode }) {
  const { t, i18n } = useTranslation()
  const langue = i18n.resolvedLanguage ?? 'fr'
  const { etat } = useSession()
  const devise = etat.statut === 'connecte' ? etat.utilisateur.entreprise.devise : 'CAD'
  const peut = usePermissions()
  const types = (Object.keys(ACTION_DU_TYPE) as TypeMouvement[]).filter((type) => peut(ACTION_DU_TYPE[type]))
  const cle = useCleIdempotence()
  const envoiEnCours = useRef(false) // un double clic n'envoie qu'une fois
  const continuer = useRef(false) // quel bouton a envoyé
  const champArticle = useRef<HTMLInputElement>(null)
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [succes, setSucces] = useState<string | null>(null)
  // Champ où mettre le curseur une fois l'envoi fini (refusé, ou le premier du suivant).
  const [champAFocaliser, setChampAFocaliser] = useState<FieldPath<Valeurs> | null>(null)
  const [enCoursAutre, setEnCoursAutre] = useState(false) // pour la roue d'attente du bon bouton
  // Ajustement à la hausse d'un article qui n'a pas encore de coût : l'API le demande (COUT_REQUIS).
  const [coutDemande, setCoutDemande] = useState(false)

  const initiales = (avant?: Valeurs): Valeurs => ({
    type: avant?.type ?? types[0] ?? 'ENTREE',
    article: articleFixe ?? null,
    emplacementId: avant?.emplacementId ?? (emplacements.length === 1 ? emplacements[0].id : ''),
    sens: avant?.sens ?? 'HAUSSE',
    quantite: '',
    uniteId: articleFixe ? (avant?.uniteId ?? '') : '',
    coutUnitaire: '',
    motifId: avant?.motifId ?? '',
    commentaire: '',
  })
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Valeurs>({ defaultValues: initiales() })
  const [type, article, emplacementId, sens, quantite, uniteId] = useWatch({
    control,
    name: ['type', 'article', 'emplacementId', 'sens', 'quantite', 'uniteId'],
  })

  // L'article choisi : ses unités (fiche) et son stock par emplacement (pour « Disponible »).
  const fiche = useLecture<FicheArticle>(article ? `/articles/${article.id}` : null)
  const stock = useLecture<StockArticle>(article ? `/articles/${article.id}/stock` : null)
  const ficheArticle = fiche.lecture.statut === 'pret' && !fiche.perime ? fiche.lecture.donnees : null
  const stockArticle = stock.lecture.statut === 'pret' && !stock.perime ? stock.lecture.donnees : null

  useEffect(() => signalerModification(isDirty), [isDirty, signalerModification])
  useEffect(() => {
    if (!champAFocaliser || isSubmitting) return
    if (champAFocaliser === 'article') champArticle.current?.focus()
    else setFocus(champAFocaliser)
  }, [champAFocaliser, isSubmitting, setFocus])

  const symboleBase = article?.uniteBase.symbole ?? ''
  const unites = ficheArticle
    ? [
        { id: '', nom: ficheArticle.uniteBase.nom, symbole: symboleBase, facteur: '1' },
        ...ficheArticle.conversions
          .filter((c) => !c.unite.archive)
          .map((c) => ({ id: c.unite.id, nom: c.unite.nom, symbole: c.unite.symbole, facteur: c.facteur })),
      ]
    : []
  const unite = unites.find((u) => u.id === uniteId)
  const symboleSaisi = unite?.symbole ?? symboleBase
  const quantiteNette = nombreSaisi(quantite)
  const enBase =
    unite && unite.id !== '' && FORMAT_QUANTITE_SAISIE.test(quantiteNette)
      ? multiplier(quantiteNette, unite.facteur)
      : null

  const sortante = type === 'SORTIE' || (type === 'AJUSTEMENT' && sens === 'BAISSE')
  const disponible =
    sortante && stockArticle && emplacementId
      ? (stockArticle.emplacements.find((e) => e.emplacement.id === emplacementId)?.quantite ?? '0')
      : null
  const avecCout =
    type === 'ENTREE' || type === 'STOCK_INITIAL' || (type === 'AJUSTEMENT' && sens === 'HAUSSE' && coutDemande)
  const typeMotif = type === 'STOCK_INITIAL' ? null : type
  const motifsProposes = motifs.filter((m) => m.type === typeMotif)
  const motifRequis = type === 'SORTIE' || type === 'AJUSTEMENT'
  const quantiteEnBase = (q: string) => `${formaterQuantite(q, langue)} ${symboleBase}`
  // Facteur (4 décimales) et conversion inexacte : écrits en entier, sans l'arrondi des quantités.
  const exact = (n: string) =>
    new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { maximumFractionDigits: 7 }).format(Number(n))

  /** Envoi d'une saisie valide ; autre : « Enregistrer et saisir un autre ». */
  const envoyer = async (v: Valeurs, autre: boolean) => {
    if (!v.article) return
    setErreurApi(null)
    setSucces(null)
    const corps = {
      type: v.type,
      articleId: v.article.id,
      emplacementId: v.emplacementId,
      quantite: nombreSaisi(v.quantite),
      uniteId: v.uniteId || undefined,
      sens: v.type === 'AJUSTEMENT' ? v.sens : undefined,
      coutUnitaire: avecCout && v.coutUnitaire.trim() ? nombreSaisi(v.coutUnitaire) : undefined,
      motifId: v.motifId || undefined,
      commentaire: v.commentaire.trim() || undefined,
    }
    try {
      const mouvement = await appelerApi<Mouvement>('/mouvements', {
        methode: 'POST',
        corps,
        entetes: { 'Idempotency-Key': cle.pour(corps) },
      })
      cle.reussite()
      enregistre(mouvement, autre)
      if (autre) {
        // Le reste (type, emplacement, motif) sert souvent au suivant : seul ce qui change est vidé.
        reset(initiales(v))
        setCoutDemande(false)
        setSucces(t('mouvements.saisie.enregistre', { numero: mouvement.numero }))
        stock.relire()
        setChampAFocaliser(articleFixe ? 'quantite' : 'article')
      }
    } catch (erreur) {
      cle.echec(erreur)
      refuser(erreur, v)
    }
  }

  /** Un refus de l'API : sous le champ concerné si on le connaît, sinon en haut du formulaire. */
  const refuser = (erreur: unknown, v: Valeurs) => {
    const champ = erreur instanceof ErreurApi ? CHAMP_DU_CODE[erreur.code] : undefined
    if (!(erreur instanceof ErreurApi) || !champ) {
      setErreurApi(erreur)
      return
    }
    let message: string | undefined
    if (erreur.code === 'STOCK_INSUFFISANT') {
      message = t('mouvements.saisie.stockInsuffisant', {
        disponible: quantiteEnBase(String(erreur.details.disponible ?? '0')),
      })
    }
    if (erreur.code === 'COUT_REQUIS' && v.type === 'AJUSTEMENT') {
      setCoutDemande(true)
      message = t('mouvements.saisie.coutPremierAjustement')
    }
    setError(champ, { type: erreur.code, message })
    setChampAFocaliser(champ)
  }

  /** Message d'un champ : celui de l'API d'abord, sinon celui de la règle non respectée. */
  const message = (erreur: FieldError | undefined, regles: Record<string, string>) =>
    erreur?.message || (erreur ? regles[erreur.type] : undefined)

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
        {titre}
        {/* Annoncé à chaque « Enregistrer et saisir un autre ». */}
        <div aria-live="polite">{succes && <SuccesFormulaire>{succes}</SuccesFormulaire>}</div>
        <ErreurFormulaire erreur={erreurApi} />
        <fieldset disabled={isSubmitting} className="flex min-w-0 flex-col">
          <form
            id={ID_FORMULAIRE}
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              // Un double clic arrive avant que le bouton soit grisé : le second envoi est ignoré.
              if (envoiEnCours.current) return
              envoiEnCours.current = true
              setChampAFocaliser(null)
              const autre = continuer.current
              void handleSubmit((v) => envoyer(v, autre))(e).finally(() => {
                envoiEnCours.current = false
              })
            }}
          >
            <FieldGroup>
              <Controller
                control={control}
                name="type"
                render={({ field }) => (
                  <ChoixOptions
                    legende={t('mouvements.saisie.type')}
                    nom={field.name}
                    valeur={field.value}
                    options={types.map((choix) => ({
                      valeur: choix,
                      libelle: t(`mouvements.types.${choix}`),
                      icone: ICONE_DU_TYPE[choix],
                    }))}
                    onChange={(choix) => {
                      field.onChange(choix)
                      // Un motif ne sert qu'à un type ; le coût demandé, qu'à l'ajustement refusé.
                      setValue('motifId', '')
                      setCoutDemande(false)
                      clearErrors()
                    }}
                  />
                )}
              />
              {type === 'STOCK_INITIAL' && (
                <p className="flex items-start gap-2 rounded-lg bg-alerte px-3 py-2 text-sm text-alerte-foreground">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {t('mouvements.saisie.stockInitialAide')}
                </p>
              )}

              <Field data-invalid={!!errors.article}>
                <FieldLabel htmlFor="mouvement-article">{t('mouvements.saisie.article')}</FieldLabel>
                <Controller
                  control={control}
                  name="article"
                  rules={{ validate: { requis: (a) => a !== null } }}
                  render={({ field }) => (
                    <ChoixArticle
                      id="mouvement-article"
                      valeur={field.value}
                      onChange={(a) => {
                        field.onChange(a)
                        setValue('uniteId', '')
                      }}
                      apresScan={() => setFocus('quantite')}
                      refChamp={(el) => {
                        field.ref(el)
                        champArticle.current = el
                      }}
                      invalide={!!errors.article}
                      descriptionIds="mouvement-article-aide"
                    />
                  )}
                />
                <FieldDescription id="mouvement-article-aide">{t('mouvements.saisie.articleAide')}</FieldDescription>
                <ErreurChamp
                  erreur={errors.article as FieldError | undefined}
                  message={message(errors.article as FieldError | undefined, {
                    requis: t('mouvements.saisie.articleRequis'),
                  })}
                />
              </Field>

              <Field data-invalid={!!errors.emplacementId}>
                <FieldLabel htmlFor="mouvement-emplacement">{t('mouvements.saisie.emplacement')}</FieldLabel>
                <SelectNatif
                  id="mouvement-emplacement"
                  aria-invalid={!!errors.emplacementId}
                  {...register('emplacementId', { required: true })}
                >
                  <option value="">{t('mouvements.saisie.choisir')}</option>
                  {emplacements.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nom}
                    </option>
                  ))}
                </SelectNatif>
                <ErreurChamp erreur={errors.emplacementId} message={errors.emplacementId?.message || undefined} />
                {emplacements.length === 0 && (
                  <ListeVide
                    texte={t('mouvements.saisie.aucunEmplacementActif')}
                    lien={peut('emplacements.gerer') ? '/parametres/emplacements' : null}
                    libelleLien={t('mouvements.saisie.creerEmplacement')}
                  />
                )}
              </Field>

              {type === 'AJUSTEMENT' && (
                <Controller
                  control={control}
                  name="sens"
                  render={({ field }) => (
                    <ChoixOptions
                      legende={t('mouvements.saisie.sens')}
                      nom={field.name}
                      valeur={field.value}
                      options={(['HAUSSE', 'BAISSE'] as const).map((choix) => ({
                        valeur: choix,
                        libelle: t(`mouvements.saisie.sens${choix}`),
                      }))}
                      onChange={field.onChange}
                    />
                  )}
                />
              )}

              <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
                <Field data-invalid={!!errors.quantite}>
                  <FieldLabel htmlFor="mouvement-quantite">{t('mouvements.saisie.quantite')}</FieldLabel>
                  <Input
                    id="mouvement-quantite"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={!!errors.quantite}
                    aria-describedby="mouvement-quantite-aide"
                    {...register('quantite', {
                      validate: {
                        format: (q) => FORMAT_QUANTITE_SAISIE.test(nombreSaisi(q)),
                        juste: (q) => !enBase || tombeJuste(multiplier(nombreSaisi(q), unite?.facteur ?? '1')),
                      },
                    })}
                  />
                  <div id="mouvement-quantite-aide" className="flex flex-col gap-0.5 text-sm text-muted-foreground">
                    {enBase && tombeJuste(enBase) && (
                      <span>{t('mouvements.saisie.enBase', { quantite: quantiteEnBase(enBase) })}</span>
                    )}
                    {disponible !== null && (
                      <span>{t('mouvements.saisie.disponible', { quantite: quantiteEnBase(disponible) })}</span>
                    )}
                  </div>
                  <ErreurChamp
                    erreur={errors.quantite}
                    message={message(errors.quantite, {
                      format: t('mouvements.saisie.quantiteInvalide'),
                      juste: t('mouvements.saisie.conversionInexacte', {
                        quantite: enBase ? `${exact(enBase)} ${symboleBase}` : '',
                      }),
                    })}
                  />
                </Field>
                <Field data-invalid={!!errors.uniteId}>
                  <FieldLabel htmlFor="mouvement-unite">{t('mouvements.saisie.unite')}</FieldLabel>
                  <SelectNatif
                    id="mouvement-unite"
                    disabled={unites.length <= 1}
                    aria-invalid={!!errors.uniteId}
                    {...register('uniteId')}
                  >
                    {unites.length === 0 ? (
                      <option value="">{symboleBase || '—'}</option>
                    ) : (
                      unites.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.id === ''
                            ? `${u.nom} (${u.symbole})`
                            : t('mouvements.saisie.uniteConvertie', {
                                nom: u.nom,
                                symbole: u.symbole,
                                facteur: exact(u.facteur),
                                base: symboleBase,
                              })}
                        </option>
                      ))
                    )}
                  </SelectNatif>
                  <ErreurChamp erreur={errors.uniteId} message={errors.uniteId?.message || undefined} />
                </Field>
              </div>

              {avecCout && (
                <Field data-invalid={!!errors.coutUnitaire}>
                  <FieldLabel htmlFor="mouvement-cout">
                    {t('mouvements.saisie.cout', { unite: symboleSaisi || t('mouvements.saisie.uniteSaisie') })}
                  </FieldLabel>
                  <div className="relative sm:max-w-xs">
                    <Input
                      id="mouvement-cout"
                      inputMode="decimal"
                      autoComplete="off"
                      className="pr-12"
                      aria-invalid={!!errors.coutUnitaire}
                      aria-describedby="mouvement-cout-aide"
                      {...register('coutUnitaire', {
                        validate: {
                          requis: (c) => c.trim() !== '',
                          format: (c) => FORMAT_COUT.test(nombreSaisi(c)),
                        },
                      })}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground"
                    >
                      {devise}
                    </span>
                  </div>
                  <FieldDescription id="mouvement-cout-aide">
                    {t('mouvements.saisie.coutAide', { devise })}
                  </FieldDescription>
                  <ErreurChamp
                    erreur={errors.coutUnitaire}
                    message={message(errors.coutUnitaire, {
                      requis: t('validation.requis'),
                      format: t('mouvements.saisie.coutInvalide'),
                    })}
                  />
                </Field>
              )}

              {typeMotif && (
                <Field data-invalid={!!errors.motifId}>
                  <FieldLabel htmlFor="mouvement-motif">
                    {t(motifRequis ? 'mouvements.saisie.motif' : 'mouvements.saisie.motifFacultatif')}
                  </FieldLabel>
                  <SelectNatif
                    id="mouvement-motif"
                    aria-invalid={!!errors.motifId}
                    {...register('motifId', { validate: { requis: (m) => !motifRequis || m !== '' } })}
                  >
                    <option value="">
                      {t(motifRequis ? 'mouvements.saisie.choisir' : 'mouvements.saisie.aucunMotif')}
                    </option>
                    {motifsProposes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nom}
                      </option>
                    ))}
                  </SelectNatif>
                  <ErreurChamp
                    erreur={errors.motifId}
                    message={message(errors.motifId, { requis: t('validation.requis') })}
                  />
                  {motifRequis && motifsProposes.length === 0 && (
                    <ListeVide
                      texte={t('mouvements.saisie.aucunMotifActif')}
                      lien={peut('entreprise.parametrer') ? '/parametres/motifs' : null}
                      libelleLien={t('mouvements.saisie.creerMotif')}
                    />
                  )}
                </Field>
              )}

              <Field data-invalid={!!errors.commentaire}>
                <FieldLabel htmlFor="mouvement-commentaire">{t('mouvements.saisie.commentaire')}</FieldLabel>
                <Textarea
                  id="mouvement-commentaire"
                  rows={2}
                  aria-invalid={!!errors.commentaire}
                  {...register('commentaire', { validate: { long: (c) => c.trim().length <= COMMENTAIRE_MAX } })}
                />
                <ErreurChamp
                  erreur={errors.commentaire}
                  message={message(errors.commentaire, { long: t('validation.tropLong') })}
                />
              </Field>
            </FieldGroup>
          </form>
        </fieldset>
      </div>

      {/* Hors de la zone qui défile : toujours au bas du panneau. */}
      <div className="flex flex-wrap gap-2 border-t border-border/60 px-6 py-3">
        <Button
          type="submit"
          form={ID_FORMULAIRE}
          disabled={isSubmitting}
          onClick={() => {
            continuer.current = false
            setEnCoursAutre(false)
          }}
        >
          {isSubmitting && !enCoursAutre && (
            <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          )}
          {t('mouvements.saisie.enregistrer')}
        </Button>
        <Button
          type="submit"
          form={ID_FORMULAIRE}
          variant="outline"
          disabled={isSubmitting}
          onClick={() => {
            continuer.current = true
            setEnCoursAutre(true)
          }}
        >
          {isSubmitting && enCoursAutre && (
            <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          )}
          {t('mouvements.saisie.enregistrerEtAutre')}
        </Button>
        <Button type="button" variant="ghost" onClick={fermer} disabled={isSubmitting}>
          {t('mouvements.saisie.annuler')}
        </Button>
      </div>
    </>
  )
}
