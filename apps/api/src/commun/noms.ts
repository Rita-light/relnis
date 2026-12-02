// Comparaison et tri des noms en JavaScript, pas dans la base : l'ordre de la base dépend
// de son système (sur certains, « eau » et « Électricité » passent après « Zinc »).

// Ordre alphabétique français ; les nombres comptent comme des nombres (« Zone 2 » avant « Zone 10 »).
const ORDRE = new Intl.Collator('fr', { numeric: true });
// Même nom à la casse près (« Camion » = « camion ») ; les accents comptent (« Pâte » ≠ « Pate »).
const COMPARAISON = new Intl.Collator('fr', { sensitivity: 'accent' });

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
