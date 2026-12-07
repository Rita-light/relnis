export const TYPES_MOUVEMENT = ['ENTREE', 'SORTIE', 'AJUSTEMENT', 'STOCK_INITIAL'] as const
export type TypeMouvement = (typeof TYPES_MOUVEMENT)[number]

/** Un mouvement de GET /mouvements : coût et valeurs seulement avec couts.voir (absents sinon). */
export interface Mouvement {
  id: string
  numero: string // MVT-2026-000012
  type: TypeMouvement
  quantite: string // en unité de base, signée (« -3 »)
  quantiteSaisie: string // telle que tapée, dans uniteSaisie
  facteurSaisie: string
  commentaire: string | null
  creeLe: string
  article: { id: string; sku: string; nom: string; uniteBase: { symbole: string } }
  emplacement: { id: string; nom: string }
  uniteSaisie: { id: string; nom: string; symbole: string }
  motif: { id: string; nom: string } | null
  auteur: { id: string; prenom: string; nom: string }
  coutUnitaire?: string
  valeur?: string // signée : négative pour une sortie
  ecartRegularisation?: string
}

/** Réponse de GET /mouvements : une page et le nombre total trouvé. */
export interface PageMouvements {
  mouvements: Mouvement[]
  total: number
  page: number
  parPage: number
}

/** Un motif de GET /motifs (archivés compris) ; son type dit à quels mouvements il sert. */
export interface Motif {
  id: string
  nom: string
  type: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT'
  archive: boolean
}

/** Un emplacement de GET /emplacements (archivés compris). */
export interface Emplacement {
  id: string
  nom: string
  archive: boolean
}
