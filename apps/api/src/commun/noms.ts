// Comparaison et tri des noms en JavaScript, pour les listes renvoyées en entier (listes de base,
// équipe). Les listes paginées trient dans la base, avec la collation francais_naturel (articles/liste.ts).

// Français du Canada, comme la base : accents à la canadienne (cote < côte < coté < côté).
const LANGUE = 'fr-CA';
// Ordre alphabétique ; les nombres comptent comme des nombres (« Zone 2 » avant « Zone 10 »).
const ORDRE = new Intl.Collator(LANGUE, { numeric: true });
// Même nom à la casse près (« Camion » = « camion ») ; les accents comptent (« Pâte » ≠ « Pate »).
const COMPARAISON = new Intl.Collator(LANGUE, { sensitivity: 'accent' });

/** Comparaison de deux noms dans l'ordre alphabétique (pour un tri). */
export const comparerNoms = (a: string, b: string) => ORDRE.compare(a, b);

/** Deux noms identiques aux majuscules près. */
export const memeNom = (a: string, b: string) =>
  COMPARAISON.compare(a, b) === 0;

/** Copie triée par nom, dans l'ordre alphabétique français. */
export const trierParNom = <T extends { nom: string }>(lignes: T[]) =>
  lignes.toSorted((a, b) => ORDRE.compare(a.nom, b.nom));

/** Copie de personnes triée par nom de famille, puis prénom (ordre alphabétique français). */
export const trierPersonnes = <T extends { nom: string; prenom: string }>(
  personnes: T[],
) =>
  personnes.toSorted(
    (a, b) => ORDRE.compare(a.nom, b.nom) || ORDRE.compare(a.prenom, b.prenom),
  );
