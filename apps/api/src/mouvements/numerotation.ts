import type { Prisma } from '../generated/prisma/client.js';

/** L'année d'une date dans le fuseau de l'entreprise (31 décembre 22 h à Montréal : déjà le 1er janvier en UTC). */
export const anneeDans = (fuseauHoraire: string, date: Date) =>
  Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: fuseauHoraire,
      year: 'numeric',
    }).format(date),
  );

/**
 * Prochain numéro, sans trou : le compteur de l'année avance dans la transaction (verrou de ligne
 * jusqu'à la fin ; annulée, la transaction rend le numéro). À appeler en dernier, le plus court possible.
 */
export async function prochainNumero(
  tx: Prisma.TransactionClient,
  entrepriseId: string,
  type: 'MVT' | 'TR',
  annee: number,
) {
  const [{ dernier }] = await tx.$queryRaw<{ dernier: number }[]>`
    INSERT INTO compteurs (entreprise_id, type, annee, dernier_numero)
    VALUES (${entrepriseId}::uuid, ${type}, ${annee}, 1)
    ON CONFLICT (entreprise_id, type, annee) DO UPDATE SET dernier_numero = compteurs.dernier_numero + 1
    RETURNING dernier_numero AS dernier`;
  return `${type}-${annee}-${String(dernier).padStart(6, '0')}`;
}
