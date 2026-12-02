import { useEffect, useState } from 'react'
import { CircleAlert, LoaderCircle, LogOut, RotateCw, UserRound } from 'lucide-react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useSession, type Role } from '@/app/session/contexte-session'
import { InputMotDePasse } from '@/shared/components/input-mot-de-passe'
import { JaugeSolidite } from '@/shared/components/jauge-solidite'
import { ErreurChamp, ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { appelerApi, ErreurApi } from '@/shared/lib/api'
import { aLeCode, cleErreur } from '@/shared/lib/erreurs'
import { prechargerSolidite, regleSolidite } from '@/shared/lib/solidite-mot-de-passe'
import { MOT_DE_PASSE_MAX, MOT_DE_PASSE_MIN, reglesTexte } from '@/shared/lib/validation'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { CaseConditions } from './case-conditions'

/** Ce que l'API montre d'une invitation (POST /auth/apercu-invitation). */
interface Apercu {
  courriel: string
  role: Role
  entreprise: { nom: string }
  invitePar: { prenom: string; nom: string }
}

type Lecture = { statut: 'chargement' } | { statut: 'erreur'; erreur: unknown } | { statut: 'pret'; apercu: Apercu }

/** Le lien ne mène à rien d'acceptable : invalide, expiré, ou l'adresse a déjà un compte. */
const lienRefuse = (erreur: unknown) =>
  aLeCode(erreur, 'JETON_INVALIDE') || aLeCode(erreur, 'JETON_EXPIRE') || aLeCode(erreur, 'COURRIEL_DEJA_UTILISE')

/** Page ouverte depuis le lien de l'invitation : /invitation?jeton=… */
export function AccepterInvitation() {
  const { t } = useTranslation()
  const jeton = useSearchParams()[0].get('jeton')
  const { etat, deconnecter, actualiser } = useSession()
  const naviguer = useNavigate()
  const [lecture, setLecture] = useState<Lecture>(() =>
    jeton ? { statut: 'chargement' } : { statut: 'erreur', erreur: new ErreurApi(400, 'JETON_INVALIDE') },
  )
  const [tour, setTour] = useState(0) // change à chaque « Réessayer »
  const [erreurDeconnexion, setErreurDeconnexion] = useState<unknown>(null)

  useEffect(() => {
    if (!jeton) return
    let abandonnee = false // page quittée, ou nouvel essai parti entre-temps
    void appelerApi<Apercu>('/auth/apercu-invitation', {
      methode: 'POST',
      corps: { jeton },
      sansRenouvellement: true,
    }).then(
      (apercu) => {
        if (!abandonnee) setLecture({ statut: 'pret', apercu })
      },
      (erreur: unknown) => {
        if (!abandonnee) setLecture({ statut: 'erreur', erreur })
      },
    )
    return () => {
      abandonnee = true
    }
  }, [jeton, tour])

  // Compte créé et connecté : la session se relit, puis l'accueil s'ouvre.
  const cree = () => {
    actualiser()
    void naviguer('/', { replace: true })
  }

  if (lecture.statut === 'erreur' && lienRefuse(lecture.erreur)) {
    const compteExiste = aLeCode(lecture.erreur, 'COURRIEL_DEJA_UTILISE')
    return (
      <div className="flex flex-col gap-4">
        <title>{`${t('invitation.titreInvalide')} · Relnis`}</title>
        <CircleAlert aria-hidden="true" className="size-10 text-destructive" />
        <h1 className="text-2xl font-semibold">{t('invitation.titreInvalide')}</h1>
        <p role="alert" className="text-sm text-muted-foreground">
          {compteExiste ? t('invitation.compteExiste') : t(cleErreur(lecture.erreur))}
        </p>
        {compteExiste ? (
          <Link to="/connexion" className={buttonVariants({ variant: 'action', size: 'lg' })}>
            {t('invitation.seConnecter')}
          </Link>
        ) : (
          <p className="text-sm text-muted-foreground">{t('invitation.demanderNouvelle')}</p>
        )}
      </div>
    )
  }

  // Quelqu'un d'autre est connecté ici (la personne invitée n'a pas encore de compte) : se déconnecter d'abord.
  if (etat.statut === 'connecte') {
    return (
      <div className="flex flex-col gap-4">
        <title>{`${t('invitation.titreConnecte')} · Relnis`}</title>
        <UserRound aria-hidden="true" className="size-10 text-primary" />
        <h1 className="text-2xl font-semibold">{t('invitation.titreConnecte')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('invitation.texteConnecte', { nom: `${etat.utilisateur.prenom} ${etat.utilisateur.nom}` })}
        </p>
        <ErreurFormulaire erreur={erreurDeconnexion} />
        <Button
          variant="action"
          size="lg"
          onClick={() => {
            setErreurDeconnexion(null)
            deconnecter().catch(setErreurDeconnexion)
          }}
        >
          <LogOut aria-hidden="true" />
          {t('invitation.seDeconnecter')}
        </Button>
        <Link to="/" className="text-center text-sm text-lien underline underline-offset-4">
          {t('invitation.retourAccueil')}
        </Link>
      </div>
    )
  }

  if (lecture.statut === 'erreur') {
    return (
      <div className="flex flex-col items-start gap-3">
        <title>{`${t('invitation.titreInvalide')} · Relnis`}</title>
        <ErreurFormulaire erreur={lecture.erreur} />
        <Button
          variant="outline"
          onClick={() => {
            setLecture({ statut: 'chargement' })
            setTour((n) => n + 1)
          }}
        >
          <RotateCw aria-hidden="true" />
          {t('commun.reessayer')}
        </Button>
      </div>
    )
  }

  if (lecture.statut === 'chargement' || etat.statut === 'chargement') {
    return (
      <div role="status" className="flex justify-center py-12 text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin motion-reduce:animate-none" />
        <span className="sr-only">{t('commun.chargement')}</span>
      </div>
    )
  }

  return (
    <FormulaireCompte
      jeton={jeton ?? ''}
      apercu={lecture.apercu}
      cree={cree}
      lienRefuse={(erreur) => setLecture({ statut: 'erreur', erreur })}
    />
  )
}

interface Valeurs {
  prenom: string
  nom: string
  motDePasse: string
  accepteConditions: boolean
}

/** Créer son compte : le courriel et le rôle viennent de l'invitation. */
function FormulaireCompte({
  jeton,
  apercu,
  cree,
  lienRefuse: signalerLienRefuse,
}: {
  jeton: string
  apercu: Apercu
  cree: () => void
  lienRefuse: (erreur: unknown) => void
}) {
  const { t } = useTranslation()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  // Mot de passe que l'API a jugé trop faible : c'est elle qui a le dernier mot.
  const [refuseParApi, setRefuseParApi] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Valeurs>({ defaultValues: { accepteConditions: false } })
  const motDePasse = useWatch({ control, name: 'motDePasse' }) // suivi pour la jauge
  const [prenom, nom] = useWatch({ control, name: ['prenom', 'nom'] })
  // Ce que la personne pourrait réutiliser dans son mot de passe : la jauge le décourage.
  const indices = [apercu.courriel, apercu.entreprise.nom, prenom, nom].filter((v): v is string => !!v)
  // Dictionnaires de la jauge téléchargés dès l'ouverture.
  useEffect(() => prechargerSolidite(), [])
  // Refusé par l'API : le curseur y va une fois l'envoi fini (un champ désactivé ne prend pas le focus).
  const motDePasseRefuse = errors.motDePasse?.type === 'MOT_DE_PASSE_TROP_FAIBLE'
  useEffect(() => {
    if (motDePasseRefuse && !isSubmitting) setFocus('motDePasse')
  }, [motDePasseRefuse, isSubmitting, setFocus])

  const creer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    try {
      await appelerApi('/auth/accepter-invitation', {
        methode: 'POST',
        corps: { jeton, ...valeurs },
        sansRenouvellement: true,
      })
      cree()
    } catch (erreur) {
      if (aLeCode(erreur, 'MOT_DE_PASSE_TROP_FAIBLE')) {
        setRefuseParApi(valeurs.motDePasse)
        setError('motDePasse', { type: 'MOT_DE_PASSE_TROP_FAIBLE' })
      } else if (lienRefuse(erreur)) {
        signalerLienRefuse(erreur) // lien devenu inutilisable entre-temps (déjà accepté, annulé…)
      } else {
        setErreurApi(erreur)
      }
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <title>{`${t('invitation.titre', { entreprise: apercu.entreprise.nom })} · Relnis`}</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('invitation.titre', { entreprise: apercu.entreprise.nom })}</h1>
        <p className="text-sm text-muted-foreground">
          {t('invitation.sousTitre', {
            invitant: `${apercu.invitePar.prenom} ${apercu.invitePar.nom}`,
            role: t(`roles.${apercu.role}`),
          })}
        </p>
      </div>

      <form noValidate onSubmit={(e) => void creer(e)}>
        {/* Pendant l'envoi, tout est bloqué. */}
        <fieldset disabled={isSubmitting} className="min-w-0">
          <FieldGroup>
            <ErreurFormulaire erreur={erreurApi} />

            <Field>
              <FieldLabel htmlFor="courriel">{t('champs.courriel')}</FieldLabel>
              <Input id="courriel" value={apercu.courriel} readOnly aria-describedby="aide-courriel" />
              <FieldDescription id="aide-courriel">{t('invitation.courrielFixe')}</FieldDescription>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.prenom}>
                <FieldLabel htmlFor="prenom">{t('champs.prenom')}</FieldLabel>
                <Input
                  id="prenom"
                  autoComplete="given-name"
                  aria-invalid={!!errors.prenom}
                  {...register('prenom', reglesTexte(100))}
                />
                <ErreurChamp erreur={errors.prenom} />
              </Field>
              <Field data-invalid={!!errors.nom}>
                <FieldLabel htmlFor="nom">{t('champs.nom')}</FieldLabel>
                <Input
                  id="nom"
                  autoComplete="family-name"
                  aria-invalid={!!errors.nom}
                  {...register('nom', reglesTexte(100))}
                />
                <ErreurChamp erreur={errors.nom} />
              </Field>
            </div>

            <Field data-invalid={!!errors.motDePasse}>
              <FieldLabel htmlFor="motDePasse">{t('champs.motDePasse')}</FieldLabel>
              <InputMotDePasse
                id="motDePasse"
                autoComplete="new-password"
                aria-invalid={!!errors.motDePasse}
                aria-describedby="aide-mot-de-passe"
                {...register('motDePasse', {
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
                motDePasse={motDePasse ?? ''}
                indices={indices}
                refuseParApi={!!motDePasse && motDePasse === refuseParApi}
              />
              <FieldDescription id="aide-mot-de-passe">
                {t('champs.aideMotDePasse', { min: MOT_DE_PASSE_MIN })}
              </FieldDescription>
              <ErreurChamp erreur={errors.motDePasse} min={MOT_DE_PASSE_MIN} />
            </Field>

            {/* Consentement obligatoire (Loi 25) : l'API en garde la preuve. */}
            <Controller
              name="accepteConditions"
              control={control}
              rules={{ validate: (coche) => coche }}
              render={({ field, fieldState }) => (
                <CaseConditions field={{ ...field, disabled: isSubmitting }} erreur={fieldState.error} />
              )}
            />

            <Button type="submit" variant="action" size="lg">
              {isSubmitting && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
              {t('invitation.creer')}
            </Button>
          </FieldGroup>
        </fieldset>
      </form>
    </div>
  )
}
