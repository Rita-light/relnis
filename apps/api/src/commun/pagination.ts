/** Tailles de page d'une liste paginée (articles, mouvements…). */
export const PAR_PAGE = [25, 50, 100] as const;
export type ParPage = (typeof PAR_PAGE)[number];
