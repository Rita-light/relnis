import { Prisma } from '../generated/prisma/client.js';

// Montants : en texte dans l'API (ex. « 250.00 »), jamais en nombre à virgule flottante
// (en JavaScript, 0.1 + 0.2 donne 0.30000000000000004).

/** Montant reçu : 10 chiffres au plus avant le point, 2 après, comme les colonnes Decimal(12, 2). */
export const FORMAT_MONTANT = /^\d{1,10}(\.\d{1,2})?$/;

/** Montant envoyé, toujours avec 2 décimales (ex. 100 → « 100.00 »). */
export const montantTexte = (montant: Prisma.Decimal) => montant.toFixed(2);

/** Pour @Transform : « 250.5 » devient « 250.50 », comme la réponse. Invalide, il reste tel quel (refusé ensuite). */
export const montantNormalise = ({ value }: { value: unknown }) =>
  typeof value === 'string' && FORMAT_MONTANT.test(value)
    ? montantTexte(new Prisma.Decimal(value))
    : value;
