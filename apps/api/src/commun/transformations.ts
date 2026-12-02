// Nettoyages réutilisés par les DTO, avec @Transform(...).

/** Retire les espaces au début et à la fin. */
export const sansEspacesAutour = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Sans espaces autour et en majuscules (ex. un SKU : « pvc-12 » → « PVC-12 »). */
export const majusculesSansEspacesAutour = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Chaque texte d'une liste sans espaces autour (ex. des codes-barres). */
export const chacunSansEspacesAutour = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v))
    : value;

/** Texte sans espaces autour ; vide, il devient null (le champ est effacé). */
export const texteOuNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** Courriel sans espaces et en minuscules : Marie@… et marie@… sont la même adresse. */
export const courrielNormalise = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
