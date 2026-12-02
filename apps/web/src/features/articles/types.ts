/** Une ligne de GET /articles. */
export interface LigneArticle {
  id: string
  sku: string
  nom: string
  categorie: { id: string; nom: string } | null
  uniteBase: { id: string; nom: string; symbole: string }
  prixVente: string | null // montant en texte (« 12.50 »)
  archive: boolean
}

/** Réponse de GET /articles : une page et le nombre total d'articles trouvés. */
export interface PageArticles {
  articles: LigneArticle[]
  total: number
  page: number
  parPage: number
}

/** Une catégorie de GET /categories (2 niveaux : parentId null pour une principale). */
export interface Categorie {
  id: string
  nom: string
  parentId: string | null
  archive: boolean
}
