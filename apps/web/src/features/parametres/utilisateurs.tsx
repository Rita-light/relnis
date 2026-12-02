import { useState } from 'react'
import { Clock, MailPlus, Pencil, Plus, Send, TriangleAlert, UserX, Users, X } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { useSession } from '@/app/session/contexte-session'
import { AttenteLecture } from '@/shared/components/attente-lecture'
import { Carte } from '@/shared/components/carte'
import { ErreurFormulaire, SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { PanneauLateral } from '@/shared/components/panneau-lateral'
import { appelerApi } from '@/shared/lib/api'
import { useLecture } from '@/shared/lib/lecture'
import { usePanneau } from '@/shared/lib/panneau'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { dateCourte, nomComplet, type Invitation, type Personne } from './equipe'
import { PanneauInvitation } from './panneau-invitation'
import { PanneauPersonne } from './panneau-personne'

type ContenuPanneau = { type: 'invitation' } | { type: 'personne'; personne: Personne }

const CELLULE = 'py-2 pr-3'
const LIGNE = 'border-b border-border/40 transition-colors last:border-0 hover:bg-accent/40'

/** Onglet « Utilisateurs » (administrateur) : l'équipe, ses rôles et statuts, et les invitations en attente. */
export function Utilisateurs() {
  const { t, i18n } = useTranslation()
  const langue = i18n.resolvedLanguage ?? 'fr'
  const { etat } = useSession()
  const moi = etat.statut === 'connecte' ? etat.utilisateur.id : ''
  const equipe = useLecture<Personne[]>('/utilisateurs')
  const invitations = useLecture<Invitation[]>('/invitations')
  const panneau = usePanneau<ContenuPanneau>({ type: 'invitation' })
  const [message, setMessage] = useState<string | null>(null)
  const [erreur, setErreur] = useState<unknown>(null)
  const [afficherDesactives, setAfficherDesactives] = useState(false)
  const [annulation, setAnnulation] = useState<string | null>(null) // invitation dont on confirme l'annulation
  const [occupee, setOccupee] = useState<string | null>(null) // invitation en cours de renvoi ou d'annulation

  const ouvrir = (contenu: ContenuPanneau) => {
    setMessage(null)
    setErreur(null)
    panneau.ouvrir(contenu)
  }
  const termine = (texte: string) => {
    panneau.termine()
    setMessage(texte)
    equipe.relire()
    invitations.relire()
  }
  /** Renvoyer ou annuler une invitation, sans panneau : message (ou erreur) en haut de l'onglet. */
  const agirSur = async (invitation: Invitation, appel: () => Promise<unknown>, texte: string) => {
    setMessage(null)
    setErreur(null)
    setOccupee(invitation.id)
    try {
      await appel()
      setMessage(texte)
    } catch (e) {
      setErreur(e)
    } finally {
      setOccupee(null)
      setAnnulation(null)
      // L'équipe aussi : l'invitation a pu être acceptée entre-temps (la personne y apparaît alors).
      equipe.relire()
      invitations.relire()
    }
  }
  const renvoyer = (invitation: Invitation) =>
    agirSur(
      invitation,
      () =>
        appelerApi('/invitations', {
          methode: 'POST',
          corps: { courriel: invitation.courriel, role: invitation.role },
        }),
      t('parametres.utilisateurs.invitations.renvoyee', { courriel: invitation.courriel }),
    )
  const annuler = (invitation: Invitation) =>
    agirSur(
      invitation,
      () => appelerApi(`/invitations/${invitation.id}/annuler`, { methode: 'POST' }),
      t('parametres.utilisateurs.invitations.annulee', { courriel: invitation.courriel }),
    )

  const personnes = equipe.lecture.statut === 'pret' ? equipe.lecture.donnees : []
  const visibles = personnes.filter((p) => afficherDesactives || p.actif)

  return (
    <>
      <title>{`${t('parametres.onglets.utilisateurs')} · ${t('parametres.titre')} · Relnis`}</title>
      <div className="flex flex-col gap-6">
        {message && <SuccesFormulaire>{message}</SuccesFormulaire>}
        <ErreurFormulaire erreur={erreur} />

        <Carte titre={t('parametres.utilisateurs.titre')} icone={Users}>
          <p className="-mt-2 text-sm text-muted-foreground">{t('parametres.utilisateurs.description')}</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id="afficher-desactives"
                checked={afficherDesactives}
                onCheckedChange={(coche) => setAfficherDesactives(coche)}
              />
              <label htmlFor="afficher-desactives" className="text-sm">
                {t('parametres.utilisateurs.afficherDesactives', { nombre: personnes.filter((p) => !p.actif).length })}
              </label>
            </div>
            <Button variant="action" onClick={() => ouvrir({ type: 'invitation' })}>
              <Plus aria-hidden="true" />
              {t('parametres.utilisateurs.inviter')}
            </Button>
          </div>

          {equipe.lecture.statut !== 'pret' ? (
            <AttenteLecture lecture={equipe.lecture} relire={equipe.relire} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-muted-foreground">
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.nom')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('champs.courriel')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.role')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.derniereConnexion')}
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t('parametres.listes.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((personne) => (
                    <tr key={personne.id} className={cn(LIGNE, !personne.actif && 'text-muted-foreground')}>
                      <th scope="row" className={cn(CELLULE, 'text-left font-medium')}>
                        <span className="flex flex-wrap items-center gap-2">
                          {nomComplet(personne)}
                          {personne.id === moi && (
                            <span className="font-normal text-muted-foreground">
                              {t('parametres.utilisateurs.vous')}
                            </span>
                          )}
                          {!personne.actif && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                              <UserX aria-hidden="true" className="size-3" />
                              {t('parametres.utilisateurs.compteDesactive')}
                            </span>
                          )}
                        </span>
                      </th>
                      <td className={CELLULE}>{personne.courriel}</td>
                      <td className={CELLULE}>{t(`roles.${personne.role}`)}</td>
                      <td className={CELLULE}>
                        {personne.derniereConnexion
                          ? dateCourte(personne.derniereConnexion, langue)
                          : t('parametres.utilisateurs.jamais')}
                      </td>
                      <td className="py-1 text-right">
                        {/* Son propre accès ne se modifie pas ici (l'API le refuse aussi). */}
                        {personne.id !== moi && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t('parametres.utilisateurs.modifierAcces', { nom: nomComplet(personne) })}
                            onClick={() => ouvrir({ type: 'personne', personne })}
                          >
                            <Pencil aria-hidden="true" />
                            {t('parametres.listes.modifier')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>

        <Carte titre={t('parametres.utilisateurs.invitations.titre')} icone={MailPlus}>
          {invitations.lecture.statut !== 'pret' ? (
            <AttenteLecture lecture={invitations.lecture} relire={invitations.relire} />
          ) : invitations.lecture.donnees.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('parametres.utilisateurs.invitations.vide')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-muted-foreground">
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('champs.courriel')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.role')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.invitations.envoi')}
                    </th>
                    <th scope="col" className={cn(CELLULE, 'font-medium')}>
                      {t('parametres.utilisateurs.invitations.statut')}
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t('parametres.listes.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.lecture.donnees.map((invitation) => (
                    <tr key={invitation.id} className={LIGNE}>
                      <th scope="row" className={cn(CELLULE, 'text-left font-medium')}>
                        {invitation.courriel}
                      </th>
                      <td className={CELLULE}>{t(`roles.${invitation.role}`)}</td>
                      <td className={CELLULE}>
                        {t('parametres.utilisateurs.invitations.envoyeePar', {
                          date: dateCourte(invitation.envoyeeLe, langue),
                          nom: nomComplet(invitation.invitePar),
                        })}
                      </td>
                      <td className={CELLULE}>
                        {invitation.statut === 'EN_ATTENTE' ? (
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <Clock aria-hidden="true" className="size-4 shrink-0 text-primary" />
                            {t('parametres.utilisateurs.invitations.expireLe', {
                              date: dateCourte(invitation.expireLe, langue),
                            })}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-alerte px-2 py-0.5 text-xs text-alerte-foreground">
                            <TriangleAlert aria-hidden="true" className="size-3" />
                            {t('parametres.utilisateurs.invitations.expiree')}
                          </span>
                        )}
                      </td>
                      <td className="py-1 text-right">
                        {annulation === invitation.id ? (
                          <span className="inline-flex flex-wrap items-center justify-end gap-2">
                            <span className="text-sm">
                              {t('parametres.utilisateurs.invitations.confirmerAnnulation')}
                            </span>
                            <Button
                              variant="destructive"
                              size="sm"
                              autoFocus
                              disabled={occupee !== null}
                              onClick={() => void annuler(invitation)}
                            >
                              {t('parametres.utilisateurs.invitations.ouiAnnuler')}
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setAnnulation(null)}>
                              {t('parametres.utilisateurs.invitations.non')}
                            </Button>
                          </span>
                        ) : (
                          <span className="inline-flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={occupee !== null}
                              aria-label={t('parametres.utilisateurs.invitations.renvoyerA', {
                                courriel: invitation.courriel,
                              })}
                              onClick={() => void renvoyer(invitation)}
                            >
                              <Send aria-hidden="true" />
                              {t('parametres.utilisateurs.invitations.renvoyer')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={occupee !== null}
                              aria-label={t('parametres.utilisateurs.invitations.annulerA', {
                                courriel: invitation.courriel,
                              })}
                              onClick={() => setAnnulation(invitation.id)}
                            >
                              <X aria-hidden="true" />
                              {t('parametres.utilisateurs.invitations.annuler')}
                            </Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
      </div>

      <PanneauLateral panneau={panneau}>
        {panneau.contenu.type === 'invitation' ? (
          <PanneauInvitation
            key="invitation" // formulaire neuf à chaque ouverture
            fermer={panneau.fermer}
            termine={termine}
            signalerModification={panneau.signalerModification}
          />
        ) : (
          <PanneauPersonne
            key={panneau.contenu.personne.id}
            personne={panneau.contenu.personne}
            fermer={panneau.fermer}
            termine={termine}
            signalerModification={panneau.signalerModification}
          />
        )}
      </PanneauLateral>
    </>
  )
}
