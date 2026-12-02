// Petit fichier à part : le menu et les routes l'importent sans télécharger la page.

/**
 * Actions qui ouvrent « Paramètres » (une suffit) : l'administrateur, et le gestionnaire pour les
 * catégories et les unités. Chaque onglet n'autorise ensuite que ses propres modifications.
 */
export const ACTIONS_PARAMETRES = [
  'entreprise.parametrer',
  'emplacements.gerer',
  'articles.gerer',
  'utilisateurs.gerer',
] as const
