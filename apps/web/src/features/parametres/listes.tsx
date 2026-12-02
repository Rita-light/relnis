import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardList,
  FolderTree,
  HardHat,
  MapPin,
  Ruler,
  SlidersHorizontal,
  Store,
  Truck,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ListeDeBase } from './liste-de-base'
import type { Champ, ConfigListe, Ligne, Option, Rangee } from './types-liste'

// Les 4 listes de base : chacune ne donne que ce qui la distingue (route, droit, champs, colonnes).

type TypeEmplacement = 'ENTREPOT' | 'MAGASIN' | 'VEHICULE' | 'CHANTIER'
type TypeMotif = 'ENTREE' | 'SORTIE' | 'AJUSTEMENT'

interface Emplacement extends Ligne {
  type: TypeEmplacement
  adresse: string | null
}
interface Categorie extends Ligne {
  parentId: string | null
}
interface Unite extends Ligne {
  symbole: string
}
interface Motif extends Ligne {
  type: TypeMotif
}

const ICONES_EMPLACEMENT: Record<TypeEmplacement, LucideIcon> = {
  ENTREPOT: Warehouse,
  MAGASIN: Store,
  VEHICULE: Truck,
  CHANTIER: HardHat,
}
const ICONES_MOTIF: Record<TypeMotif, LucideIcon> = {
  ENTREE: ArrowDownToLine,
  SORTIE: ArrowUpFromLine,
  AJUSTEMENT: SlidersHorizontal,
}
const TYPES_EMPLACEMENT = Object.keys(ICONES_EMPLACEMENT) as TypeEmplacement[]
const TYPES_MOTIF = Object.keys(ICONES_MOTIF) as TypeMotif[]

/** Un type, précédé de son icône en Océan. */
function AvecIcone({ icone: Icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icone aria-hidden="true" className="size-4 shrink-0 text-primary" />
      {children}
    </span>
  )
}

type CleListe = 'emplacements' | 'categories' | 'unites' | 'motifs'

const textesDe = (t: TFunction, cle: CleListe): ConfigListe<Ligne>['textes'] => ({
  titre: t(`parametres.${cle}.titre`),
  description: t(`parametres.${cle}.description`),
  ajouter: t(`parametres.${cle}.ajouter`),
  nouveau: t(`parametres.${cle}.nouveau`),
  modifier: t(`parametres.${cle}.modifier`),
  vide: t(`parametres.${cle}.vide`),
  archive: t(`parametres.${cle}.archive`),
})

const champNom = <T extends Ligne>(t: TFunction, max: number): Champ<T> => ({
  cle: 'nom',
  type: 'texte',
  max,
  libelle: t('parametres.listes.nom'),
})

export function Emplacements() {
  const { t } = useTranslation()
  const libelleType = (type: TypeEmplacement) => t(`parametres.emplacements.types.${type}`)

  return (
    <ListeDeBase<Emplacement>
      config={{
        chemin: '/emplacements',
        action: 'emplacements.gerer',
        icone: MapPin,
        textes: textesDe(t, 'emplacements'),
        champs: [
          champNom(t, 100),
          {
            cle: 'type',
            type: 'choix',
            libelle: t('parametres.emplacements.type'),
            options: () => TYPES_EMPLACEMENT.map((type) => ({ valeur: type, libelle: libelleType(type) })),
          },
          {
            cle: 'adresse',
            type: 'texte',
            max: 300,
            facultatif: true,
            libelle: t('parametres.emplacements.adresseFacultative'),
          },
        ],
        colonnes: [
          {
            titre: t('parametres.emplacements.type'),
            contenu: (e) => <AvecIcone icone={ICONES_EMPLACEMENT[e.type]}>{libelleType(e.type)}</AvecIcone>,
          },
          { titre: t('parametres.emplacements.adresse'), contenu: (e) => e.adresse ?? '—' },
        ],
      }}
    />
  )
}

/** Chaque catégorie principale, suivie de ses sous-catégories (en retrait). */
const rangerCategories = (lignes: Categorie[]): Rangee<Categorie>[] => {
  const rangees = lignes
    .filter((c) => c.parentId === null)
    .flatMap((principale) => [
      { ligne: principale },
      ...lignes.filter((c) => c.parentId === principale.id).map((ligne) => ({ ligne, sous: true })),
    ])
  // Sous-catégorie dont la parente n'est pas affichée : à la fin, toujours en retrait.
  const placees = new Set(rangees.map((r) => r.ligne.id))
  return [...rangees, ...lignes.filter((c) => !placees.has(c.id)).map((ligne) => ({ ligne, sous: true }))]
}

/**
 * Parentes possibles : les catégories principales actives (2 niveaux au plus), sauf elle-même.
 * Une catégorie qui a des sous-catégories reste principale : « Aucune » seulement.
 */
const parentesPossibles = (t: TFunction, lignes: Categorie[], categorie?: Categorie): Option[] => {
  const aucune = { valeur: '', libelle: t('parametres.categories.aucune') }
  if (categorie && lignes.some((c) => c.parentId === categorie.id)) return [aucune]
  const parentes = lignes.filter(
    (c) => c.parentId === null && c.id !== categorie?.id && (!c.archive || c.id === categorie?.parentId), // la parente actuelle reste proposée, même archivée
  )
  return [aucune, ...parentes.map((c) => ({ valeur: c.id, libelle: c.nom }))]
}

export function Categories() {
  const { t } = useTranslation()

  return (
    <ListeDeBase<Categorie>
      config={{
        chemin: '/categories',
        action: 'articles.gerer',
        icone: FolderTree,
        textes: textesDe(t, 'categories'),
        champs: [
          champNom(t, 100),
          {
            cle: 'parentId',
            type: 'choix',
            libelle: t('parametres.categories.parente'),
            aide: t('parametres.categories.parenteAide'),
            options: (lignes, categorie) => parentesPossibles(t, lignes, categorie),
          },
        ],
        colonnes: [],
        ranger: rangerCategories,
      }}
    />
  )
}

export function Unites() {
  const { t } = useTranslation()

  return (
    <ListeDeBase<Unite>
      config={{
        chemin: '/unites',
        action: 'articles.gerer',
        icone: Ruler,
        textes: textesDe(t, 'unites'),
        champs: [
          champNom(t, 50),
          {
            cle: 'symbole',
            type: 'texte',
            max: 10,
            libelle: t('parametres.unites.symbole'),
            aide: t('parametres.unites.symboleAide'),
          },
        ],
        colonnes: [{ titre: t('parametres.unites.symbole'), contenu: (u) => u.symbole }],
      }}
    />
  )
}

export function Motifs() {
  const { t } = useTranslation()
  const libelleType = (type: TypeMotif) => t(`parametres.motifs.types.${type}`)

  return (
    <ListeDeBase<Motif>
      config={{
        chemin: '/motifs',
        action: 'entreprise.parametrer',
        icone: ClipboardList,
        textes: textesDe(t, 'motifs'),
        champs: [
          champNom(t, 100),
          {
            cle: 'type',
            type: 'choix',
            libelle: t('parametres.motifs.type'),
            options: () => TYPES_MOTIF.map((type) => ({ valeur: type, libelle: libelleType(type) })),
          },
        ],
        colonnes: [
          {
            titre: t('parametres.motifs.type'),
            contenu: (m) => <AvecIcone icone={ICONES_MOTIF[m.type]}>{libelleType(m.type)}</AvecIcone>,
          },
        ],
        // Rangés par type (entrée, sortie, ajustement), puis par nom.
        ranger: (lignes) =>
          TYPES_MOTIF.flatMap((type) => lignes.filter((m) => m.type === type)).map((ligne) => ({ ligne })),
      }}
    />
  )
}
