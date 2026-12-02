import { Prisma } from '../generated/prisma/client.js';

// Quantités et facteurs : en texte dans l'API, comme les montants (montants.ts).

/** Quantité reçue : 11 chiffres au plus avant le point, 3 après, comme les colonnes Decimal(14, 3). */
export const FORMAT_QUANTITE = /^\d{1,11}(\.\d{1,3})?$/;

/** Facteur d'une unité secondaire : plus grand que 0 ; 10 chiffres avant le point, 4 après (Decimal(14, 4)). */
export const FORMAT_FACTEUR = /^(?=.*[1-9])\d{1,10}(\.\d{1,4})?$/;

/** Nombre envoyé, sans zéros inutiles (ex. 2.500 → « 2.5 » ; 100.0000 → « 100 »). */
export const nombreTexte = (nombre: Prisma.Decimal) => nombre.toFixed();

/** Pour @Transform : « 2.50 » devient « 2.5 », comme la réponse. Invalide, il reste tel quel (refusé ensuite). */
export const nombreNormalise =
  (format: RegExp) =>
  ({ value }: { value: unknown }) =>
    typeof value === 'string' && format.test(value)
      ? nombreTexte(new Prisma.Decimal(value))
      : value;
