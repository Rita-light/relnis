import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Colonnes communes aux 4 listes de base (comme dans l'API). */
export interface Ligne {
  id: string
  nom: string
  archive: boolean
}

export interface Option {
  valeur: string
  libelle: string
}

/** Un champ du formulaire d'ajout et de modification. Laissé vide, il part à l'API en null. */
export type Champ<T> = { cle: keyof T & string; libelle: string; aide?: string } & (
  | { type: 'texte'; max: number; facultatif?: boolean }
  // Choix proposés selon toute la liste et l'élément modifié (absent : ajout).
  | { type: 'choix'; options: (lignes: T[], ligne?: T) => Option[] }
)

/** Une colonne du tableau, après le nom. */
export interface Colonne<T> {
  titre: string
  contenu: (ligne: T) => ReactNode
}

/** Une ligne du tableau ; sous : en retrait (sous-catégorie). */
export interface Rangee<T> {
  ligne: T
  sous?: boolean
}

/** Ce qui change d'une liste à l'autre ; tout le reste est commun (ListeDeBase). */
export interface ConfigListe<T extends Ligne> {
  chemin: string // route de l'API, ex. « /emplacements »
  action: string // droit de gérer cette liste
  icone: LucideIcon
  textes: {
    titre: string
    description: string
    ajouter: string
    nouveau: string // titre du panneau d'ajout
    modifier: string // titre du panneau de modification
    vide: string
    archive: string // pastille : « Archivé » ou « Archivée »
  }
  champs: Champ<T>[] // le nom en premier
  colonnes: Colonne<T>[]
  /** Ordre d'affichage ; par défaut, celui de l'API (alphabétique). */
  ranger?: (lignes: T[]) => Rangee<T>[]
}
