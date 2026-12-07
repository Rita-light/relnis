// Les réponses de l'API lues aussi par d'autres fonctionnalités sont dans shared/types.ts.
export type { CategorieArticle, FicheArticle, LigneArticle, PageArticles, StockArticle, Unite } from '@/shared/types'

/** Une catégorie de GET /categories (2 niveaux : parentId null pour une principale). */
export interface Categorie {
  id: string
  nom: string
  parentId: string | null
  archive: boolean
}

/** Ce que la liste transmet en ouvrant une fiche ; ce que la fiche transmet en y revenant. */
export interface EtatNavigation {
  retour?: string // recherche, filtres et page de la liste (ex. « ?recherche=vis&page=2 »)
  message?: string // à afficher sur la liste (ex. après une suppression)
  avertissement?: string // à afficher sur la fiche (ex. article créé, stock de départ refusé)
}

/** Un mouvement, tel que la fiche en montre les derniers (GET /mouvements?articleId=…). */
export interface MouvementRecent {
  id: string
  numero: string
  type: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT' | 'STOCK_INITIAL'
  quantite: string // en unité de base, signée
  quantiteSaisie: string
  uniteSaisie: { symbole: string }
  emplacement: { nom: string }
  creeLe: string
}
