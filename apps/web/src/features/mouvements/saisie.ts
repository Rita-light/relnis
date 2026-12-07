import type { FieldError } from 'react-hook-form'
import type { FicheArticle } from '@/features/articles/types'
import type { ArticleChoisi } from './choix-article'
import type { TypeMouvement } from './types'

/** Le formulaire de saisie, tel que tapé (nombres avec la virgule en français, champs vides : ''). */
export interface Valeurs {
  type: TypeMouvement
  article: ArticleChoisi | null
  emplacementId: string
  sens: 'HAUSSE' | 'BAISSE'
  quantite: string
  uniteId: string // '' : l'unité de base
  coutUnitaire: string
  motifId: string
  commentaire: string
}

/** Message d'un champ : celui de l'API d'abord, sinon celui de la règle non respectée. */
export const messageDe = (erreur: FieldError | undefined, regles: Record<string, string>) =>
  erreur?.message || (erreur ? regles[erreur.type] : undefined)

/** Les unités proposées : la base (id ''), puis les unités secondaires actives de l'article. */
export const unitesDe = (fiche: FicheArticle | null, symboleBase: string) =>
  fiche
    ? [
        { id: '', nom: fiche.uniteBase.nom, symbole: symboleBase, facteur: '1' },
        ...fiche.conversions
          .filter((c) => !c.unite.archive)
          .map((c) => ({ id: c.unite.id, nom: c.unite.nom, symbole: c.unite.symbole, facteur: c.facteur })),
      ]
    : []
