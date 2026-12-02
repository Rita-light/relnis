import { useState } from 'react'
import { Archive, CornerDownRight, Pencil, Plus } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { usePeut } from '@/app/session/contexte-session'
import { Carte } from '@/shared/components/carte'
import { SuccesFormulaire } from '@/shared/components/messages-formulaire'
import { VERRE_MENU } from '@/shared/lib/effets'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Sheet, SheetContent } from '@/shared/ui/sheet'
import { AttenteLecture } from './attente-lecture'
import { ConfirmationQuitter } from './confirmation-quitter'
import { useLecture } from './lecture'
import { NoteLectureSeule } from './note-lecture-seule'
import { PanneauElement } from './panneau-element'
import { useQuitterSansEnregistrer } from './quitter-sans-enregistrer'
import type { ConfigListe, Ligne } from './types-liste'

/**
 * Une liste de base (emplacements, catégories, unités, motifs) : tableau, archivés sur demande,
 * ajout et modification dans un panneau latéral. Les boutons n'apparaissent qu'avec le droit de gérer.
 */
export function ListeDeBase<T extends Ligne>({ config }: { config: ConfigListe<T> }) {
  const { t } = useTranslation()
  const peutGerer = usePeut(config.action)
  const { lecture, relire } = useLecture<T[]>(config.chemin)
  const [afficherArchives, setAfficherArchives] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Le contenu reste en place pendant que le panneau se referme (animation).
  const [panneau, setPanneau] = useState<{ ligne?: T }>({})
  const [ouvert, setOuvert] = useState(false)
  // Saisie du panneau pas encore enregistrée : fermer le panneau ou quitter l'écran demande confirmation.
  const [modifie, setModifie] = useState(false)
  const [confirmerFermeture, setConfirmerFermeture] = useState(false)
  const navigation = useQuitterSansEnregistrer(ouvert && modifie)

  const ouvrir = (ligne?: T) => {
    setMessage(null)
    setModifie(false)
    setPanneau({ ligne })
    setOuvert(true)
  }
  const fermer = () => (modifie ? setConfirmerFermeture(true) : setOuvert(false))
  const termine = (texte: string) => {
    setModifie(false)
    setOuvert(false)
    setMessage(texte)
    relire()
  }
  const continuerSaisie = () => {
    setConfirmerFermeture(false)
    navigation.rester()
  }
  const abandonner = () => {
    setConfirmerFermeture(false)
    setModifie(false)
    setOuvert(false)
    navigation.partir() // si c'était un changement de page, il a lieu
  }

  const lignes = lecture.statut === 'pret' ? lecture.donnees : []
  const visibles = lignes.filter((l) => afficherArchives || !l.archive)
  const rangees = config.ranger ? config.ranger(visibles) : visibles.map((ligne) => ({ ligne, sous: false }))
  const idArchives = `archives-${config.chemin.slice(1)}`

  return (
    <>
      <title>{`${config.textes.titre} · ${t('parametres.titre')} · Relnis`}</title>
      <Carte titre={config.textes.titre} icone={config.icone}>
        <p className="-mt-2 text-sm text-muted-foreground">{config.textes.description}</p>
        {!peutGerer && <NoteLectureSeule />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id={idArchives}
              checked={afficherArchives}
              onCheckedChange={(coche) => setAfficherArchives(coche)}
            />
            <label htmlFor={idArchives} className="text-sm">
              {t('parametres.listes.afficherArchives', { nombre: lignes.filter((l) => l.archive).length })}
            </label>
          </div>
          {peutGerer && (
            <Button variant="action" onClick={() => ouvrir()}>
              <Plus aria-hidden="true" />
              {config.textes.ajouter}
            </Button>
          )}
        </div>
        {message && <SuccesFormulaire>{message}</SuccesFormulaire>}

        {lecture.statut !== 'pret' ? (
          <AttenteLecture lecture={lecture} relire={relire} />
        ) : rangees.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
            <config.icone aria-hidden="true" className="size-8 text-primary/60" />
            <p>{config.textes.vide}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {t('parametres.listes.nom')}
                  </th>
                  {config.colonnes.map(({ titre }) => (
                    <th key={titre} scope="col" className="py-2 pr-3 font-medium">
                      {titre}
                    </th>
                  ))}
                  {peutGerer && (
                    <th scope="col">
                      <span className="sr-only">{t('parametres.listes.actions')}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rangees.map(({ ligne, sous }) => (
                  <tr
                    key={ligne.id}
                    className={cn(
                      'border-b border-border/40 transition-colors last:border-0 hover:bg-accent/40',
                      ligne.archive && 'text-muted-foreground',
                    )}
                  >
                    <th scope="row" className="py-2 pr-3 text-left font-medium">
                      <span className={cn('flex items-center gap-2', sous && 'pl-5')}>
                        {sous && (
                          <CornerDownRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        {ligne.nom}
                        {ligne.archive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                            <Archive aria-hidden="true" className="size-3" />
                            {config.textes.archive}
                          </span>
                        )}
                      </span>
                    </th>
                    {config.colonnes.map(({ titre, contenu }) => (
                      <td key={titre} className="py-2 pr-3">
                        {contenu(ligne)}
                      </td>
                    ))}
                    {peutGerer && (
                      <td className="py-1 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t('parametres.listes.modifierNom', { nom: ligne.nom })}
                          onClick={() => ouvrir(ligne)}
                        >
                          <Pencil aria-hidden="true" />
                          {t('parametres.listes.modifier')}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      {peutGerer && (
        // ✕ et Échap passent par fermer() ; un clic à côté ne ferme pas (une saisie se perdrait par mégarde).
        <Sheet open={ouvert} onOpenChange={(ouvrir) => (ouvrir ? setOuvert(true) : fermer())} disablePointerDismissal>
          {/* Panneau en verre, à droite ; sur téléphone, presque toute la largeur. */}
          <SheetContent
            cote="droite"
            libelleFermer={t('parametres.listes.fermer')}
            className={cn(
              VERRE_MENU,
              'w-full gap-5 overflow-y-auto border-l border-border/60 p-6 text-popover-foreground sm:max-w-md',
            )}
          >
            <PanneauElement
              key={panneau.ligne?.id ?? 'ajout'} // formulaire neuf à chaque ouverture
              config={config}
              lignes={lignes}
              ligne={panneau.ligne}
              fermer={fermer}
              termine={termine}
              signalerModification={setModifie}
            />
            {/* Dans le panneau : la confirmation s'ouvre par-dessus. */}
            <ConfirmationQuitter
              ouverte={confirmerFermeture || navigation.enAttente}
              rester={continuerSaisie}
              quitter={abandonner}
            />
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
