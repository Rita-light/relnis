import { Prisma } from '../generated/prisma/client.js';

/** Code d'erreur de la base renvoyé par Prisma (ex. P2002 : doublon ; P2003 : ligne utilisée). */
export const codePrisma = (erreur: unknown) =>
  erreur instanceof Prisma.PrismaClientKnownRequestError
    ? erreur.code
    : undefined;
