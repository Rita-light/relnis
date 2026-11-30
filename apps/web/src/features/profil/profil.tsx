import { useState } from 'react'
import { IdCard, LoaderCircle, Monitor, Moon, SlidersHorizontal, Sun, UserRound } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useSession, type Utilisateur } from '@/app/session/contexte-session'
import { choisirTheme, type ChoixTheme } from '@/app/theme'
import { reglesTexte } from '@/features/auth/validation'
import { LANGUES } from '@/i18n/langues'
import { Carte } from '@/shared/components/carte'
import { ChoixOptions } from '@/shared/components/choix-options'
import { TitrePage } from '@/shared/components/titre-page'
import { ErreurChamp, ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { appelerApi } from '@/shared/lib/api'
import { Button } from '@/shared/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { ChangerMotDePasse } from './changer-mot-de-passe'

type ChangementProfil = Partial<Pick<Utilisateur, 'prenom' | 'nom' | 'langue' | 'theme'>>

/** Envoie les champs changés ; l'API renvoie le profil complet (comme GET /auth/moi). */
const modifierProfil = (corps: ChangementProfil) => appelerApi<Utilisateur>('/auth/moi', { methode: 'PATCH', corps })

/** « Mon profil » : identité, préférences d'affichage, mot de passe. Pour tout le monde. */
export function Profil() {
  const { t } = useTranslation()
  const { etat } = useSession()
  if (etat.statut !== 'connecte') return null // RoutePrivee garantit déjà la connexion
  const { utilisateur } = etat

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <title>{`${t('profil.titre')} · Relnis`}</title>
      <TitrePage icone={UserRound}>{t('profil.titre')}</TitrePage>
      <Identite utilisateur={utilisateur} />
      <Preferences utilisateur={utilisateur} />
      <ChangerMotDePasse utilisateur={utilisateur} />
    </div>
  )
}

function Identite({ utilisateur }: { utilisateur: Utilisateur }) {
  const { t } = useTranslation()
  const { mettreAJour } = useSession()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  const [enregistre, setEnregistre] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { prenom: utilisateur.prenom, nom: utilisateur.nom } })

  const enregistrer = handleSubmit(async (valeurs) => {
    setErreurApi(null)
    setEnregistre(false)
    try {
      mettreAJour(await modifierProfil(valeurs)) // la barre du haut suit tout de suite
      setEnregistre(true)
    } catch (erreur) {
      setErreurApi(erreur)
    }
  })

  return (
    <Carte titre={t('profil.identite.titre')} icone={IdCard}>
      <form noValidate onSubmit={(e) => void enregistrer(e)}>
        <FieldGroup>
          <ErreurFormulaire erreur={erreurApi} />
          {enregistre && <SuccesFormulaire>{t('profil.identite.enregistre')}</SuccesFormulaire>}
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
          <Field>
            <FieldLabel htmlFor="courriel">{t('champs.courriel')}</FieldLabel>
            <Input id="courriel" value={utilisateur.courriel} readOnly aria-describedby="aide-courriel" />
            <FieldDescription id="aide-courriel">{t('profil.identite.courrielFixe')}</FieldDescription>
          </Field>
          <Button type="submit" disabled={isSubmitting} className="self-start">
            {isSubmitting && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
            {t('profil.enregistrer')}
          </Button>
        </FieldGroup>
      </form>
    </Carte>
  )
}

/** Mode d'affichage et langue : appliqués tout de suite, puis enregistrés dans le profil. */
function Preferences({ utilisateur }: { utilisateur: Utilisateur }) {
  const { t, i18n } = useTranslation()
  const { mettreAJour } = useSession()
  const [erreurApi, setErreurApi] = useState<unknown>(null)
  // Choix en cours d'envoi : affiché sans attendre la réponse de l'API.
  const [enAttente, setEnAttente] = useState<ChangementProfil>({})

  const changer = async (changement: { theme?: ChoixTheme; langue?: string }) => {
    setErreurApi(null)
    setEnAttente(changement)
    if (changement.theme) choisirTheme(changement.theme)
    if (changement.langue) void i18n.changeLanguage(changement.langue)
    try {
      mettreAJour(await modifierProfil(changement))
    } catch (erreur) {
      // Refusé : retour au choix enregistré, pour ne pas laisser croire qu'il est retenu.
      setErreurApi(erreur)
      choisirTheme(utilisateur.theme)
      void i18n.changeLanguage(utilisateur.langue)
    } finally {
      setEnAttente({})
    }
  }

  return (
    <Carte titre={t('profil.preferences.titre')} icone={SlidersHorizontal}>
      <ErreurFormulaire erreur={erreurApi} />
      <ChoixOptions<ChoixTheme>
        legende={t('profil.preferences.theme')}
        nom="theme"
        valeur={enAttente.theme ?? utilisateur.theme}
        options={[
          { valeur: 'CLAIR', libelle: t('profil.preferences.CLAIR'), icone: Sun },
          { valeur: 'SOMBRE', libelle: t('profil.preferences.SOMBRE'), icone: Moon },
          { valeur: 'SYSTEME', libelle: t('profil.preferences.SYSTEME'), icone: Monitor },
        ]}
        onChange={(theme) => void changer({ theme })}
      />
      <ChoixOptions<string>
        legende={t('profil.preferences.langue')}
        nom="langue"
        valeur={enAttente.langue ?? utilisateur.langue}
        options={LANGUES.map((l) => ({ valeur: l.code, libelle: l.nom, lang: l.code }))}
        onChange={(langue) => void changer({ langue })}
      />
    </Carte>
  )
}
