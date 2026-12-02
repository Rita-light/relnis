import type { Prisma } from '../generated/prisma/client.js';

/**
 * Une écriture à la fois pour cette clé, jusqu'à la fin de la transaction (verrou consultatif de
 * PostgreSQL, libéré seul). Sans lui, deux requêtes simultanées vérifient chacune avant que l'autre
 * écrive (« vérifier puis écrire »). Ex. clé : « categories:<entreprise> ».
 */
export const verrouiller = (tx: Prisma.TransactionClient, cle: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${cle}, 0))`;
