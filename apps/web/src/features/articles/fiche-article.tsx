import { useEffect, useState, type ReactNode } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowLeftRight,
  Barcode,
  Info,
  Package,
  Pencil,
  Ruler,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { PageIntrouvable } from '@/app/page-introuvable'
import { usePeut, useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { Carte } from '@/shared/components/carte'
import { ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { PanneauLateral } from '@/shared/components/panneau-lateral'
import { TitrePage } from '@/shared/components/titre-page'
import { appelerApi, ErreurApi } from '@/shared/lib/api'
import { useLecture } from '@/shared/lib/lecture'
import { formaterPrix } from '@/shared/lib/montants'
import { usePanneau } from '@/shared/lib/panneau'
import { Button } from '@/shared/ui/button'
import { PanneauMouvement } from '@/features/mouvements/panneau-mouvement'
import { cheminCategorie } from './categories'
import { PanneauArticle } from './panneau-article'
import { CarteStock, DerniersMouvements } from './stock-article'
import type { EtatNavigation, FicheArticle as Fiche } from './types'

/** Une ligne « intitulé : valeur » de la fiche. */
function Ligne({ intitule, children }: { intitule: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm text-muted-foreground">{intitule}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

/** Fiche d'un article ; reconstruite à chaque article (rien de l'ancien ne reste affiché). */
export function FicheArticle() {
  const { id = '' } = useParams()
  return <Fiche key={id} id={id} />
}

/** Informations, codes-barres, unités secondaires ; modifier, archiver, supprimer pour qui gère. */
function Fiche({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const naviguer = useNavigate()
  const { etat } = useSession()
  const peutGerer = usePeut('articles.gerer')
  const { lecture, relire } = useLecture<Fiche>(`/articles/${id}`)
  const panneau = usePanneau(null)
  const peutSaisir = usePeut('mouvements.creer')
  const saisie = usePanneau(0) // numéro d'ouverture : un formulaire neuf à chaque fois
  const [versionStock, setVersionStock] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  // Transmis à l'arrivée (ex. article créé, stock de départ refusé) ; lu une fois, puis retiré de l'historique.
  const [avertissement] = useState(() => (location.state as EtatNavigation | null)?.avertissement ?? null)
  useEffect(() => {
    const recu = location.state as EtatNavigation | null
    if (recu?.avertissement) {
      void naviguer({ pathname: location.pathname }, { replace: true, state: { retour: recu.retour } })
    }
  }, [location, naviguer])
  const [erreurAction, setErreurAction] = useState<unknown>(null)
  const [confirmerSuppression, setConfirmerSuppression] = useState(false)
  const [occupe, setOccupe] = useState(false)

  const etatRecu = (location.state ?? {}) as EtatNavigation
  const retour = `/articles${etatRecu.retour ?? ''}`
  const langue = i18n.resolvedLanguage ?? 'fr'
  const locale = langue.startsWith('fr') ? 'fr-CA' : 'en-CA'
  const devise = etat.statut === 'connecte' ? etat.utilisateur.entreprise.devise : 'CAD'
  const nombre = (texte: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(Number(texte))
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(iso))

  // 404 (inconnu, ou d'une autre entreprise) ou 400 (adresse mal formée) : la page introuvable.
  if (
    lecture.statut === 'erreur' &&
    lecture.erreur instanceof ErreurApi &&
    [400, 404].includes(lecture.erreur.statut)
  ) {
    return <PageIntrouvable />
  }

  const lienRetour = (
    <Link to={retour} className="inline-flex items-center gap-1 self-start text-sm text-lien hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />
      {t('articles.fiche.retour')}
    </Link>
  )
  if (lecture.statut !== 'pret') {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        {lienRetour}
        <AttenteLecture lecture={lecture} relire={relire} />
      </div>
    )
  }
  const article = lecture.donnees

  /** Archiver, restaurer ou supprimer : un envoi à la fois ; un refus s'affiche en haut de la fiche. */
  const agir = async (appel: () => Promise<unknown>, apres: () => void) => {
    setMessage(null)
    setErreurAction(null)
    setOccupe(true)
    try {
      await appel()
      apres()
    } catch (erreur) {
      setErreurAction(erreur) // ex. ELEMENT_UTILISE : il a servi, l'archiver plutôt
      setConfirmerSuppression(false)
    } finally {
      setOccupe(false)
    }
  }
  const changerArchive = (archive: boolean) =>
    agir(
      () => appelerApi(`/articles/${article.id}`, { methode: 'PATCH', corps: { archive } }),
      () => {
        setMessage(t(archive ? 'articles.fiche.archiveFait' : 'articles.fiche.restaureFait'))
        relire()
      },
    )
  const supprimer = () =>
    agir(
      () => appelerApi(`/articles/${article.id}`, { methode: 'DELETE' }),
      () =>
        void naviguer(retour, {
          state: { message: t('articles.fiche.supprime', { nom: article.nom }) } satisfies EtatNavigation,
        }),
    )

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <title>{`${article.nom} · ${t('articles.titre')} · Relnis`}</title>
      {lienRetour}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <TitrePage icone={Package}>{article.nom}</TitrePage>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono">{article.sku}</span>
            {article.archive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                <Archive aria-hidden="true" className="size-3" />
                {t('articles.liste.archive')}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {peutSaisir && !article.archive && (
            <Button
              variant="outline"
              onClick={() => {
                setMessage(null)
                saisie.ouvrir(saisie.contenu + 1)
              }}
            >
              <ArrowLeftRight aria-hidden="true" />
              {t('mouvements.saisie.nouveau')}
            </Button>
          )}
          {peutGerer && (
            <Button
              variant="action"
              disabled={occupe}
              onClick={() => {
                setMessage(null)
                panneau.ouvrir(null)
              }}
            >
              <Pencil aria-hidden="true" />
              {t('articles.fiche.modifier')}
            </Button>
          )}
        </div>
      </div>
      {avertissement && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-alerte px-3 py-2 text-sm text-alerte-foreground"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {avertissement}
        </p>
      )}
      {message && <SuccesFormulaire>{message}</SuccesFormulaire>}
      <ErreurFormulaire erreur={erreurAction} />

      <Carte titre={t('articles.fiche.informations')} icone={Info}>
        <dl className="flex flex-col gap-3">
          <Ligne intitule={t('articles.fiche.categorie')}>
            {article.categorie
              ? article.categorie.archive
                ? t('articles.liste.categorieArchivee', { nom: cheminCategorie(article.categorie) })
                : cheminCategorie(article.categorie)
              : t('articles.liste.sansCategorie')}
          </Ligne>
          <Ligne intitule={t('articles.fiche.uniteBase')}>
            {`${article.uniteBase.nom} (${article.uniteBase.symbole})`}
          </Ligne>
          <Ligne intitule={t('articles.liste.prixVente')}>
            {article.prixVente ? formaterPrix(article.prixVente, devise, langue) : t('articles.liste.sansPrix')}
          </Ligne>
          <Ligne intitule={t('articles.fiche.seuilAlerte')}>
            {article.seuilAlerte
              ? `${nombre(article.seuilAlerte)} ${article.uniteBase.symbole}`
              : t('articles.fiche.sansSeuil')}
          </Ligne>
          <Ligne intitule={t('articles.fiche.description')}>
            {article.description ? (
              <span className="whitespace-pre-line">{article.description}</span>
            ) : (
              t('articles.fiche.sansDescription')
            )}
          </Ligne>
        </dl>
        <p className="text-xs text-muted-foreground">
          {t('articles.fiche.dates', { cree: date(article.creeLe), modifie: date(article.modifieLe) })}
        </p>
      </Carte>

      {/* Relues après chaque mouvement saisi ici. */}
      <CarteStock
        key={`stock-${versionStock}`}
        articleId={article.id}
        symbole={article.uniteBase.symbole}
        archive={article.archive}
      />
      <DerniersMouvements
        key={`mouvements-${versionStock}`}
        articleId={article.id}
        symbole={article.uniteBase.symbole}
      />

      <Carte titre={t('articles.fiche.codesBarres')} icone={Barcode}>
        {article.codesBarres.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('articles.fiche.aucunCode')}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {article.codesBarres.map((code) => (
              <li key={code} className="rounded-full bg-muted px-2.5 py-1 font-mono text-xs">
                {code}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte titre={t('articles.fiche.conversions')} icone={Ruler}>
        {article.conversions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('articles.fiche.aucuneConversion')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {article.conversions.map(({ unite, facteur }) => (
              <li key={unite.id}>
                {t('articles.fiche.conversion', {
                  unite: unite.nom,
                  facteur: nombre(facteur),
                  symbole: article.uniteBase.symbole,
                })}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      {peutGerer && (
        <div className="flex flex-col gap-3 border-t border-border/60 pt-5">
          <p className="text-sm text-muted-foreground">{t('articles.fiche.archivageAide')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={occupe} onClick={() => void changerArchive(!article.archive)}>
              {article.archive ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
              {t(article.archive ? 'articles.fiche.restaurer' : 'articles.fiche.archiver')}
            </Button>
            <Button variant="destructive" disabled={occupe} onClick={() => setConfirmerSuppression(true)}>
              <Trash2 aria-hidden="true" />
              {t('articles.fiche.supprimer')}
            </Button>
          </div>
          {confirmerSuppression && (
            <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm">{t('articles.fiche.confirmerSuppression', { nom: article.nom })}</p>
              <div className="flex gap-2">
                <Button variant="destructive" autoFocus disabled={occupe} onClick={() => void supprimer()}>
                  {t('articles.fiche.ouiSupprimer')}
                </Button>
                <Button variant="ghost" disabled={occupe} onClick={() => setConfirmerSuppression(false)}>
                  {t('articles.fiche.garder')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {peutGerer && (
        <PanneauLateral panneau={panneau} large>
          <PanneauArticle
            key={article.modifieLe} // formulaire neuf à chaque ouverture, avec la fiche à jour
            article={article}
            fermer={panneau.fermer}
            signalerModification={panneau.signalerModification}
            termine={() => {
              panneau.termine()
              setMessage(t('articles.fiche.enregistre'))
              relire()
            }}
          />
        </PanneauLateral>
      )}

      {peutSaisir && (
        <PanneauLateral panneau={saisie} large>
          <PanneauMouvement
            key={saisie.contenu} // formulaire neuf à chaque ouverture
            article={article}
            fermer={saisie.fermer}
            signalerModification={saisie.signalerModification}
            enregistre={(mouvement, continuer) => {
              if (!continuer) saisie.termine()
              setMessage(t('mouvements.saisie.enregistre', { numero: mouvement.numero }))
              setVersionStock((n) => n + 1)
            }}
          />
        </PanneauLateral>
      )}
    </div>
  )
}
