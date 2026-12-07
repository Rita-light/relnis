// Réponses de l'API lues par plusieurs fonctionnalités (articles, mouvements…).

/** La catégorie d'un article ; parent : sa catégorie principale, si c'est une sous-catégorie. */
export interface CategorieArticle {
  id: string
  nom: string
  parent: { id: string; nom: string } | null
}

/** Une ligne de GET /articles. */
export interface LigneArticle {
  id: string
  sku: string
  nom: string
  categorie: CategorieArticle | null
  uniteBase: { id: string; nom: string; symbole: string }
  prixVente: string | null // montant en texte (« 12.50 »)
  archive: boolean
  stock: string // total de tous les emplacements, en unité de base
  stockBas: boolean // total sous le seuil d'alerte
}

/** Réponse de GET /articles : une page et le nombre total d'articles trouvés. */
export interface PageArticles {
  articles: LigneArticle[]
  total: number
  page: number
  parPage: number
}

/** Une unité de GET /unites (et dans la fiche). */
export interface Unite {
  id: string
  nom: string
  symbole: string
  archive: boolean
}

/** Fiche d'un article : GET /articles/:id, et la réponse de POST et PATCH. */
export interface FicheArticle {
  id: string
  sku: string
  nom: string
  description: string | null
  categorie: (CategorieArticle & { archive: boolean }) | null
  uniteBase: Unite
  prixVente: string | null // montant en texte (« 12.50 »)
  seuilAlerte: string | null // quantité en texte, en unité de base (« 10.5 »)
  archive: boolean
  codesBarres: string[]
  /** 1 unite = facteur × l'unité de base (ex. 1 boîte = 25 pièces). */
  conversions: { unite: Unite; facteur: string }[]
  creeLe: string
  modifieLe: string
}

/** GET /articles/:id/stock : coût et valeurs seulement avec couts.voir (absents sinon). */
export interface StockArticle {
  total: string
  seuilAlerte: string | null
  stockBas: boolean
  emplacements: { emplacement: { id: string; nom: string; archive: boolean }; quantite: string; valeur?: string }[]
  coutUnitaire?: string
  valeur?: string
}

/** Un emplacement de GET /emplacements (archivés compris). */
export interface Emplacement {
  id: string
  nom: string
  archive: boolean
}
